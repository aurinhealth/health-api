// Apple Weather (WeatherKit REST API) for the forecast of the week plan's place.
// Secrets: WEATHERKIT_KEY_ID and WEATHERKIT_KEY_P8 (the .p8 of a key with
// WeatherKit, developer.apple.com → Keys) and APPLE_TEAM_ID; WEATHERKIT_SERVICE_ID
// may name another identifier than the app's bundle ID. Without the key the
// forecast comes from Open-Meteo (adaptive-week.js), which suits only tests and
// local runs: its free tier is for non-commercial use.
//
// The answers keep the shape of Open-Meteo's: a WMO weather code, °C, km/h, mm
// and a probability in %, so environmentFor and the app read both alike.
import { pkcs8FromP8 } from "./push.js";
import { localDate, localDateTime, timeZone } from "./user-time.js";

const API = "https://weatherkit.apple.com/api/v1/weather/en/";
const JWT_TTL_S = 30 * 60;
let cachedJwt = null;

export const weatherKitConfigured = env => Boolean(env?.WEATHERKIT_KEY_ID && env.WEATHERKIT_KEY_P8 && env.APPLE_TEAM_ID);

const base64url = bytes => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const textBytes = value => new TextEncoder().encode(value);

// The developer token: ES256 with the WeatherKit key, valid for an hour, reused for half of it.
export async function weatherKitJwt(env, now = Date.now()) {
  const team = String(env.APPLE_TEAM_ID).trim(), kid = String(env.WEATHERKIT_KEY_ID).trim();
  const service = String(env.WEATHERKIT_SERVICE_ID || "health.aurin.app").trim();
  const id = kid + "|" + team + "|" + service + "|" + env.WEATHERKIT_KEY_P8, iat = Math.floor(now / 1000);
  if (cachedJwt && cachedJwt.id === id && iat - cachedJwt.iat >= 0 && iat - cachedJwt.iat < JWT_TTL_S) return cachedJwt.token;
  const key = await crypto.subtle.importKey("pkcs8", pkcs8FromP8(env.WEATHERKIT_KEY_P8), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = base64url(textBytes(JSON.stringify({ alg: "ES256", kid, id: team + "." + service })));
  const claims = base64url(textBytes(JSON.stringify({ iss: team, iat, exp: iat + 2 * JWT_TTL_S, sub: service })));
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, textBytes(header + "." + claims)));
  const token = header + "." + claims + "." + base64url(signature);
  cachedJwt = { id, iat, token };
  return token;
}

// Apple's condition codes as the nearest WMO code (WeatherText in the app, environmentFor).
const WMO = {
  Clear: 0, Hot: 0, Frigid: 0, MostlyClear: 1, PartlyCloudy: 2, Breezy: 2, Windy: 2,
  MostlyCloudy: 3, Cloudy: 3, Fog: 45, Foggy: 45, Haze: 45, Smoke: 45, Smoky: 45, Dust: 45, BlowingDust: 45,
  Drizzle: 51, FreezingDrizzle: 56, Rain: 61, MixedRainfall: 61, HeavyRain: 65, FreezingRain: 66, Sleet: 66,
  Flurries: 71, Snow: 73, HeavySnow: 75, BlowingSnow: 75, Blizzard: 75,
  SunShowers: 80, ScatteredShowers: 80, Showers: 80, SunFlurries: 85, SnowShowers: 85, ScatteredSnowShowers: 85,
  MixedRainAndSnow: 85, MixedRainAndSleet: 85, MixedSnowAndSleet: 85, WintryMix: 85,
  IsolatedThunderstorms: 95, ScatteredThunderstorms: 95, Thunderstorm: 95, Thunderstorms: 95, StrongStorms: 95,
  SevereThunderstorm: 99, Hail: 96, TropicalStorm: 99, Hurricane: 99, Tornado: 99
};
export const wmoCode = condition => WMO[condition] ?? null;

const num = v => Number.isFinite(Number(v)) ? Number(v) : null;
const shift = (date, n) => new Date(Date.parse(date + "T12:00:00Z") + n * 86400000).toISOString().slice(0, 10);

async function weather(env, location, params, fetchImpl) {
  const query = new URLSearchParams({ timezone: timeZone(), ...params });
  const url = API + Number(location.latitude) + "/" + Number(location.longitude) + "?" + query;
  const r = await fetchImpl(url, { headers: { Authorization: "Bearer " + await weatherKitJwt(env) }, signal: AbortSignal.timeout(6000) });
  if (!r.ok) {
    console.error("WeatherKit HTTP " + r.status + " " + (await r.text().catch(() => "")).slice(0, 200));
    throw new Error("no forecast");
  }
  return r.json();
}

// The days start..end (the user's dates) as weekWeather returns them: {date: {code, max, min, wind, rain, rainProb, source}}.
export function dailyFromWeatherKit(data, start, end) {
  const out = {};
  for (const d of data?.forecastDaily?.days || []) {
    // forecastStart is the user's midnight in UTC; the day is that of its local noon.
    const date = localDate(new Date(Date.parse(d.forecastStart) + 12 * 3600000));
    if (!date || date < start || date > end) continue;
    const chance = num(d.precipitationChance);
    out[date] = {
      code: wmoCode(d.conditionCode), max: num(d.temperatureMax), min: num(d.temperatureMin),
      wind: num(d.windSpeedMax ?? d.daytimeForecast?.windSpeed), rain: num(d.precipitationAmount),
      rainProb: chance == null ? null : Math.round(chance * 100), source: "apple"
    };
  }
  return out;
}

// The hours as Open-Meteo's hourly arrays (local "YYYY-MM-DDTHH:00"), for pickHours.
export function hourlyFromWeatherKit(data) {
  const hours = data?.forecastHourly?.hours || [];
  return {
    time: hours.map(h => localDateTime(h.forecastStart)),
    temperature_2m: hours.map(h => num(h.temperature)),
    weather_code: hours.map(h => wmoCode(h.conditionCode))
  };
}

const bound = date => date + "T00:00:00Z";

// The week plan's days with their best hours outside (concept Weather, Petr
// 2026-11-16): a day with 2+ dry daylight hours stays outdoors even when the
// day as a whole says rain. Only days the hourly forecast covers whole get
// `outdoors`; the rest keep the daily rule (environmentFor).
export async function weatherKitWeek(env, location, start, fetchImpl = fetch) {
  const end = shift(start, 6);
  const data = await weather(env, location, {
    dataSets: "forecastDaily,forecastHourly",
    dailyStart: bound(shift(start, -1)), dailyEnd: bound(shift(end, 2)),
    hourlyStart: bound(shift(start, -1)), hourlyEnd: bound(shift(end, 2))
  }, fetchImpl);
  const out = dailyFromWeatherKit(data, start, end);
  for (const d of detailFromWeatherKit(data, start, -Infinity).week) {
    if (out[d.date] && d.outdoors) out[d.date].outdoors = d.outdoors;
  }
  return out;
}

export async function weatherKitHours(env, location, date, fetchImpl = fetch) {
  const data = await weather(env, location, { dataSets: "forecastHourly", hourlyStart: bound(shift(date, -1)), hourlyEnd: bound(shift(date, 2)) }, fetchImpl);
  return hourlyFromWeatherKit(data);
}

// The weather's detail in the app (WeatherDetails): the temperature now, the
// next 24 hours from the one running now (past midnight too, each with its
// date so the app marks the new day; Petr 2026-11-07), and the next seven days,
// each with all its hours. Hours: {hour, temp, code, rainProb}. Now: {temp, code,
// wind (km/h), windDirection (° it blows from), daylight} for the detail's sky.
const NEXT_HOURS = 24;
export function detailFromWeatherKit(data, start, now = Date.now()) {
  const end = shift(start, 6), days = dailyFromWeatherKit(data, start, end);
  const hours = (data?.forecastHourly?.hours || []).map(h => {
    const at = Date.parse(h.forecastStart), local = localDateTime(h.forecastStart), chance = num(h.precipitationChance);
    return { at, date: local.slice(0, 10), hour: Number(local.slice(11, 13)), temp: num(h.temperature), code: wmoCode(h.conditionCode), rainProb: chance == null ? null : Math.round(chance * 100),
      rain: num(h.precipitationAmount), wind: num(h.windSpeed) };
  }).filter(h => Number.isFinite(h.at) && h.temp != null).sort((a, b) => a.at - b.at);
  // Sunrise and sunset by the day's date, for the time outdoors.
  const sun = {};
  for (const d of data?.forecastDaily?.days || []) {
    const date = localDate(new Date(Date.parse(d.forecastStart) + 12 * 3600000));
    if (date) sun[date] = { sunrise: Date.parse(d.sunrise) || null, sunset: Date.parse(d.sunset) || null };
  }
  // A day without its sun times (polar night) has no time outdoors.
  const sunOf = date => (date in sun ? (sun[date].sunrise && sun[date].sunset ? sun[date] : null) : undefined);
  const out = h => ({ hour: h.hour, temp: Math.round(h.temp), code: h.code, rainProb: h.rainProb });
  const current = data?.currentWeather, temp = num(current?.temperature);
  return {
    now: temp == null ? null : {
      temp: Math.round(temp), code: wmoCode(current.conditionCode),
      wind: num(current.windSpeed) == null ? null : Math.round(num(current.windSpeed)),
      windDirection: num(current.windDirection) == null ? null : Math.round(num(current.windDirection)) % 360,
      daylight: typeof current.daylight === "boolean" ? current.daylight : null,
      feelsLike: num(current.temperatureApparent) == null ? null : Math.round(num(current.temperatureApparent)),
      // When Apple measured it ("Updated 9:41").
      asOf: typeof current.asOf === "string" ? current.asOf : null
    },
    // From the hour that is running now.
    next: hours.filter(h => h.date >= start && h.at > now - 3600000).slice(0, NEXT_HOURS).map(h => ({ ...out(h), date: h.date })),
    // Best hours outside only for a day the forecast covers whole (23 h on a
    // clock change): a cut day would lose its dry afternoon and go indoors.
    week: Object.keys(days).sort().map(date => {
      const own = hours.filter(h => h.date === date);
      return {
        date, ...days[date], hours: own.map(out),
        outdoors: own.length >= 23 ? {
          ride: outdoorWindow(hours, date, "ride", sunOf(date)),
          run: outdoorWindow(hours, date, "run", sunOf(date))
        } : undefined
      };
    })
  };
}

// The best time outdoors on one day (Today's weather sheet, redesign D): the
// longest run of 2+ daylight hours, from 7:00 or sunrise to sunset, when a ride
// or a run fits outside. Practice limits from the cycling and running coaches
// (2026-11-19), with the plan's own limits (adaptive-week.js environmentFor):
// rain chance under 70 %, no storm, ride from 8° and wind under 35 km/h, run
// from 0° and under 50 km/h; dry = under 0.2 mm (ride) or 0.5 mm (run) an hour.
// A ride also waits for the road to dry: 3 mm or more in the 24 h before is
// indoors; 1 mm in the 6 h before needs 3 dry hours that were 10° or warmer,
// else 6. (The coaches' "wet road under 3° stays indoors" is already covered by
// the 8° limit.) Hours: {at, hour, temp, code, rainProb (%), rain (mm), wind
// (km/h)}, sorted, including the day before. Sun: {sunrise, sunset} in ms;
// null when the day has no sun times (polar night): no window then. Without
// the day at all (undefined), from 7:00 to midnight. Null when nothing fits
// or the forecast lacks the numbers.
export function outdoorWindow(hours, date, sport, sun = undefined) {
  if (sun === null || (sun && (sun.sunrise == null || sun.sunset == null))) return null;
  const ride = sport === "ride", HOUR = 3600000;
  const from = sun?.sunrise ?? -Infinity, to = sun?.sunset ?? Infinity;
  const ok = h => {
    if (h.date !== date || h.hour < 7 || h.at < from || h.at + HOUR > to) return false;
    if (h.temp == null || h.wind == null || h.rain == null) return false;
    if ((h.rainProb ?? 0) >= 70 || (h.code ?? 0) >= 95) return false;
    if (h.temp < (ride ? 8 : 0) || h.wind >= (ride ? 35 : 50) || h.rain >= (ride ? 0.2 : 0.5)) return false;
    if (!ride) return true;
    // The hours before by time, so a missing hour doesn't stretch the look-back.
    const before = n => hours.filter(x => x.at >= h.at - n * HOUR && x.at < h.at);
    const sum = list => list.reduce((t, x) => t + (x.rain ?? 0), 0);
    if (sum(before(24)) >= 3) return false;
    if (sum(before(6)) < 1) return true;
    const dry = n => { const list = before(n); return list.length === n && list.every(x => (x.rain ?? 0) < 0.2); };
    const warm = before(3).length === 3 && before(3).every(x => x.temp != null && x.temp >= 10);
    return warm ? dry(3) : dry(6);
  };
  let best = null, start = null;
  hours.forEach((h, i) => {
    const good = ok(h);
    const fits = good && (start == null || h.at === hours[i - 1].at + HOUR);
    if (fits && start == null) start = i;
    if (!fits) start = good ? i : null;
    if (start != null) {
      const length = i - start + 1;
      if (length >= 2 && (!best || length > best.length)) best = { length, start: hours[start].hour, end: h.hour + 1 };
    }
  });
  return best && { start: best.start, end: best.end };
}

export async function weatherKitDetail(env, location, date, fetchImpl = fetch) {
  const data = await weather(env, location, {
    dataSets: "currentWeather,forecastDaily,forecastHourly",
    dailyStart: bound(shift(date, -1)), dailyEnd: bound(shift(date, 8)),
    hourlyStart: bound(shift(date, -1)), hourlyEnd: bound(shift(date, 8))
  }, fetchImpl);
  return detailFromWeatherKit(data, date);
}
