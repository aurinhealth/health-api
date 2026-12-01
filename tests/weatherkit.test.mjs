import test from 'node:test';
import assert from 'node:assert/strict';
import { dailyFromWeatherKit, detailFromWeatherKit as dailyDetail, outdoorWindow, hourlyFromWeatherKit, wmoCode, weatherKitWeek, weatherKitJwt, weatherKitConfigured } from '../src/weatherkit.js';
import { pickHours, weekWeather, weatherReason, environmentFor } from '../src/adaptive-week.js';
import { withTimeZone } from '../src/user-time.js';

const p8 = async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  return { pair, p8: '-----BEGIN PRIVATE KEY-----\n' + btoa(String.fromCharCode(...der)) + '\n-----END PRIVATE KEY-----' };
};
const decode = part => JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));

test('Apple days become the week plan\'s days in the user\'s zone', () => withTimeZone('Europe/Prague', () => {
  const data = { forecastDaily: { days: [
    { forecastStart: '2026-10-25T23:00:00Z', conditionCode: 'PartlyCloudy', temperatureMax: 14.2, temperatureMin: 6.1, precipitationAmount: 0.4, precipitationChance: 0.3, windSpeedMax: 18 },
    { forecastStart: '2026-10-26T23:00:00Z', conditionCode: 'Thunderstorms', temperatureMax: 9, temperatureMin: 3, precipitationAmount: 5, precipitationChance: 0.8, daytimeForecast: { windSpeed: 30 } },
    { forecastStart: '2026-11-02T23:00:00Z', conditionCode: 'Clear', temperatureMax: 9, temperatureMin: 3 }
  ] } };
  const days = dailyFromWeatherKit(data, '2026-10-26', '2026-11-01');
  assert.deepEqual(Object.keys(days), ['2026-10-26', '2026-10-27']);
  assert.deepEqual(days['2026-10-26'], { code: 2, max: 14.2, min: 6.1, wind: 18, rain: 0.4, rainProb: 30, source: 'apple' });
  assert.equal(days['2026-10-27'].code, 95);
  assert.equal(days['2026-10-27'].wind, 30);
}));

test('Apple hours give the card its five hours in local time', () => withTimeZone('Europe/Prague', () => {
  const hours = Array.from({ length: 24 }, (_, h) => ({ forecastStart: new Date(Date.UTC(2026, 9, 26, h - 1)).toISOString().replace('.000', ''), temperature: h + 0.4, conditionCode: 'Rain' }));
  const picked = pickHours(hourlyFromWeatherKit({ forecastHourly: { hours } }), '2026-10-26');
  assert.deepEqual(picked.map(h => h.hour), [8, 11, 14, 17, 20]);
  assert.deepEqual(picked[0], { hour: 8, temp: 8, code: 61 });
}));

test('unknown conditions have no code', () => {
  assert.equal(wmoCode('Clear'), 0);
  assert.equal(wmoCode('Something new'), null);
});

test('the developer token names the key, the team and the app', async () => {
  const { pair, p8: key } = await p8();
  const env = { WEATHERKIT_KEY_ID: 'KEY123', WEATHERKIT_KEY_P8: key, APPLE_TEAM_ID: 'TEAM456' };
  assert.equal(weatherKitConfigured(env), true);
  assert.equal(weatherKitConfigured({ APPLE_TEAM_ID: 'TEAM456' }), false);
  const token = await weatherKitJwt(env, Date.UTC(2026, 9, 26));
  const [h, c, s] = token.split('.');
  assert.deepEqual(decode(h), { alg: 'ES256', kid: 'KEY123', id: 'TEAM456.health.aurin.app' });
  const claims = decode(c);
  assert.equal(claims.iss, 'TEAM456');
  assert.equal(claims.sub, 'health.aurin.app');
  assert.equal(claims.exp - claims.iat, 3600);
  const sig = Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, sig, new TextEncoder().encode(h + '.' + c)));
});

test('the week asks Apple with the token and the user\'s zone', async () => {
  const { p8: key } = await p8();
  const env = { WEATHERKIT_KEY_ID: 'K', WEATHERKIT_KEY_P8: key, APPLE_TEAM_ID: 'T' };
  let seen;
  const fetchImpl = async (url, init) => { seen = { url: new URL(url), auth: init.headers.Authorization }; return Response.json({ forecastDaily: { days: [] } }); };
  await withTimeZone('Europe/Prague', () => weatherKitWeek(env, { latitude: 50.08, longitude: 14.42 }, '2026-10-26', fetchImpl));
  assert.equal(seen.url.pathname, '/api/v1/weather/en/50.08/14.42');
  assert.equal(seen.url.searchParams.get('dataSets'), 'forecastDaily,forecastHourly');
  assert.equal(seen.url.searchParams.get('timezone'), 'Europe/Prague');
  assert.match(seen.auth, /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/);
});

test('a failed Apple forecast leaves the week without weather', async () => {
  const { p8: key } = await p8();
  const env = { WEATHERKIT_KEY_ID: 'K2', WEATHERKIT_KEY_P8: key, APPLE_TEAM_ID: 'T' };
  const original = globalThis.fetch, error = console.error;
  globalThis.fetch = async () => new Response('nope', { status: 401 });
  console.error = () => {};
  try { assert.deepEqual(await weekWeather({ latitude: 1, longitude: 2 }, '2026-10-26', env), {}); }
  finally { globalThis.fetch = original; console.error = error; }
});

test('the detail: now, the hours from now and seven days with their hours', () => withTimeZone('Europe/Prague', () => {
  const hours = [];
  for (let d = 0; d < 9; d++) for (let h = 0; h < 24; h++) {
    const at = Date.UTC(2026, 9, 26 + d, h - 1);
    hours.push({ forecastStart: new Date(at).toISOString().replace('.000', ''), temperature: 10 + h / 10, conditionCode: 'Cloudy', precipitationChance: 0.25 });
  }
  const days = Array.from({ length: 9 }, (_, d) => ({ forecastStart: new Date(Date.UTC(2026, 9, 25 + d, 23)).toISOString().replace('.000', ''), conditionCode: 'Clear', temperatureMax: 12, temperatureMin: 3, precipitationChance: 0.1 }));
  const now = Date.UTC(2026, 9, 26, 13, 20); // 14:20 in Prague
  const detail = dailyDetail({ currentWeather: { temperature: 12.6, conditionCode: 'PartlyCloudy', windSpeed: 17.6, windDirection: 315.4, daylight: true }, forecastDaily: { days }, forecastHourly: { hours } }, '2026-10-26', now);
  assert.deepEqual(detail.now, { temp: 13, code: 2, wind: 18, windDirection: 315, daylight: true, feelsLike: null, asOf: null });
  // The next 24 hours go on past midnight, each with its date.
  assert.equal(detail.next.length, 24);
  assert.equal(detail.next[0].hour, 14);
  assert.deepEqual(detail.next[0], { hour: 14, temp: 11, code: 3, rainProb: 25, date: '2026-10-26' });
  assert.deepEqual(detail.next[10], { hour: 0, temp: 10, code: 3, rainProb: 25, date: '2026-10-27' });
  assert.equal(detail.next.at(-1).hour, 13);
  assert.deepEqual(detail.week.map(d => d.date), ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01']);
  // A day keeps all its hours.
  assert.deepEqual(detail.week[1].hours.map(h => h.hour), Array.from({ length: 24 }, (_, i) => i));
}));

test('the reason names what decided the day', () => {
  assert.match(weatherReason('2026-10-28', 'ride', { max: 6, wind: 10, rain: 0, rainProb: 10, code: 3 }), /Nejvýš 6°, pod tvým minimem 8°/);
  assert.match(weatherReason('2026-10-28', 'run', { max: 12, wind: 60, rain: 0, rainProb: 10, code: 3 }), /Vítr až 60 km\/h/);
  assert.match(weatherReason('2026-10-28', 'run', { max: 12, wind: 10, rain: 4.5, rainProb: 90, code: 61 }), /Naprší 4,5 mm/);
  assert.match(weatherReason('2026-10-28', 'run', { max: 12, wind: 10, rain: 0.5, rainProb: 40, code: 61 }), /Nejvýš 12°, déšť na 40 %/);
  assert.match(weatherReason('2026-10-28', 'run', { max: 20, wind: 10, rain: 0, rainProb: 20, code: 99 }), /bouřky/);
  assert.match(weatherReason('2026-10-28', 'run', { max: 12, wind: 10, rain: 2, rainProb: 80, code: 61 }), /Déšť na 80 %, nad tvým limitem 70 %/);
});

test('a dry window keeps a rainy day outdoors (item 14)', () => {
  const day = { max: 12, wind: 10, rain: 6, rainProb: 80, code: 61, outdoors: { ride: { start: 13, end: 16 }, run: null } };
  assert.equal(environmentFor('2026-10-28', 'ride', day).environment, 'outdoor');
  assert.match(weatherReason('2026-10-28', 'ride', day), /Aspoň 2 suché hodiny za světla, nejvýš 12°/);
  assert.equal(environmentFor('2026-10-28', 'run', day).environment, 'indoor');
  assert.match(weatherReason('2026-10-28', 'run', day), /Naprší 6 mm/);
  // No window and nothing over a limit: the reason says why.
  assert.match(weatherReason('2026-10-28', 'run', { ...day, rain: 1, rainProb: 40 }), /Za světla nejsou 2 suché hodiny/);
  // Without the hours (Open-Meteo, a day past the hourly forecast) the daily rule stays.
  assert.equal(environmentFor('2026-10-28', 'ride', { max: 12, wind: 10, rain: 6, rainProb: 80, code: 61 }).environment, 'indoor');
  assert.equal(environmentFor('2026-10-28', 'ride', { max: 12, wind: 10, rain: 0, rainProb: 10, code: 3 }).environment, 'outdoor');
});

// Hours of 2026-11-20 in Prague (UTC+1) with their rain, for the time outdoors.
const day = (overrides = {}) => Array.from({ length: 24 }, (_, hour) => ({
  at: Date.UTC(2026, 10, 19, 23 + hour), date: '2026-11-20', hour, temp: 12, code: 2, rainProb: 10, rain: 0, wind: 15, ...(overrides[hour] || {})
}));
const sun = { sunrise: Date.UTC(2026, 10, 20, 6, 30), sunset: Date.UTC(2026, 10, 20, 15, 10) };

test('the time outdoors is daylight from 7:00 or sunrise to sunset', () => {
  // Sunrise 7:30 local, sunset 16:10: whole hours 8:00 to 16:00.
  assert.deepEqual(outdoorWindow(day(), '2026-11-20', 'run', sun), { start: 8, end: 16 });
  // Without the sun's times, from 7:00 to midnight.
  assert.deepEqual(outdoorWindow(day(), '2026-11-20', 'run'), { start: 7, end: 24 });
  // Polar night: the day has no sun times, so no time outdoors.
  assert.equal(outdoorWindow(day(), '2026-11-20', 'run', null), null);
  assert.equal(outdoorWindow(day(), '2026-11-20', 'run', { sunrise: null, sunset: null }), null);
});

test('the longest dry stretch of 2+ hours wins; one dry hour is no window', () => {
  const wet = { rain: 1.2, rainProb: 90 };
  const hours = day({ 9: wet, 12: wet, 13: wet, 14: wet, 16: wet });
  assert.deepEqual(outdoorWindow(hours, '2026-11-20', 'run', sun), { start: 10, end: 12 });
  const rainy = day(Object.fromEntries([8, 10, 12, 14].map(h => [h, wet])));
  assert.equal(outdoorWindow(rainy, '2026-11-20', 'run', sun), null);
});

test('a ride needs 8°, little wind and a road that has dried', () => {
  assert.equal(outdoorWindow(day(Object.fromEntries(Array.from({ length: 24 }, (_, h) => [h, { temp: 6 }]))), '2026-11-20', 'ride', sun), null);
  assert.deepEqual(outdoorWindow(day(Object.fromEntries(Array.from({ length: 24 }, (_, h) => [h, { temp: 6 }]))), '2026-11-20', 'run', sun), { start: 8, end: 16 });
  // 2 mm at 7:00: at 12° the road is dry after 3 dry hours, so from 11:00.
  assert.deepEqual(outdoorWindow(day({ 7: { rain: 2 } }), '2026-11-20', 'ride', sun), { start: 11, end: 16 });
  // At 9° it takes 6 dry hours, so from 14:00.
  assert.deepEqual(outdoorWindow(day(Object.fromEntries(Array.from({ length: 24 }, (_, h) => [h, h === 7 ? { rain: 2, temp: 9 } : { temp: 9 }]))), '2026-11-20', 'ride', sun), { start: 14, end: 16 });
  // 3 mm in the night before keeps the whole day indoors.
  assert.equal(outdoorWindow(day({ 2: { rain: 3.5 } }), '2026-11-20', 'ride', sun), null);
  // The drying hours count, not the hour itself: 9° while drying, 11° at 11:00, so 6 hours.
  assert.deepEqual(outdoorWindow(day(Object.fromEntries(Array.from({ length: 24 }, (_, h) => [h, h === 7 ? { rain: 2, temp: 9 } : { temp: h < 11 ? 9 : 11 }]))), '2026-11-20', 'ride', sun), { start: 14, end: 16 });
  // A missing hour doesn't stretch the look-back: 3.5 mm at 2:00 still keeps the day indoors.
  assert.equal(outdoorWindow(day({ 2: { rain: 3.5 } }).filter(h => h.hour !== 5), '2026-11-20', 'ride', sun), null);
  // A run doesn't wait for the road.
  assert.deepEqual(outdoorWindow(day({ 7: { rain: 2 } }), '2026-11-20', 'run', sun), { start: 8, end: 16 });
});
