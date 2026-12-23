// The coach's 30-day, 90-day and yearly averages (src/coach-history.js):
// "A za poslední rok?" gets the real numbers and how far back the data reach.
import test from "node:test";
import assert from "node:assert/strict";
import { asksHistory, historyFacts, historyWanted } from "../src/coach-history.js";
import { historyStep } from "../src/coach-steps.js";
import { assistantTask, coachAnswerText, coachInstructionsFor, safetyNote } from "../src/coach-assistant.js";
import { withLang } from "../src/lang.js";

const DATE = "2026-11-25";
const day = offset => new Date(Date.parse(DATE + "T12:00:00Z") + offset * 86400000).toISOString().slice(0, 10);

test("asks about a longer stretch in Czech and English, not about today", () => {
  for (const m of ["A za poslední rok?", "A za poslednich 30 dni?", "Jaký je můj průměrná délka spánku", "Jak se mi vyvíjí HRV za 3 měsíce?", "my sleep over the last year", "average resting HR", "Jak jsem spal minulý měsíc?", "HRV za posledních 90 dní"])
    assert.equal(asksHistory(m), true, m);
  for (const m of ["Co mám dnes trénovat?", "Jak jsem spal?", "Should I ride today?", "Naplánuj mi další 3 dny", "Make me a 4 weeks plan", "Plán na měsíc do závodu", "how was my last week", "Jak se mi dařilo minulý týden?"])
    assert.equal(asksHistory(m), false, m);
});

test("asks about last season, two years or a year ago, and a follow-up keeps the year", () => {
  for (const m of ["Compare this autumn with last autumn.", "Kdy jsem byl za poslední dva roky v nejlepší formě?", "How has my resting heart rate changed over two years?", "Jaká byla moje váha před rokem?", "Spím v zimě hůř než v létě?", "Jak jsem na tom byl před 2 lety?", "Srovnej to s loňským podzimem", "Jak jsem trénoval minulou zimu?", "Vloni jsem spal líp?"])
    assert.equal(asksHistory(m), true, m);
  for (const m of ["I am 40 years old", "Mám 38 let", "Trénuju čtyři roky", "Chci za dva roky závodit", "I want to run a marathon in two years", "I have 2 years of experience", "Můj syn má dva roky", "V zimě trénuju na trenažéru, v létě venku"]) assert.equal(asksHistory(m), false, m);
  const turns = [{ role: "user", content: "Jak jsem spal za poslední rok?" }, { role: "assistant", content: "7 h 23 min." }];
  assert.equal(historyWanted("A klidový tep?", turns), true);
  assert.equal(historyWanted("A váha?", [...turns, { role: "user", content: "A klidový tep?" }, { role: "assistant", content: "52." }]), true);
  assert.equal(historyWanted("A klidový tep?", []), false);
  assert.equal(historyWanted("Co dnes?", [...turns, { role: "user", content: "Dík." }, { role: "assistant", content: "Není zač." }]), false);
});

test("averages per period with the nights and days they cover, and where the data start", () => {
  // Sleep only for the last 180 nights: 7 h before the last 30 nights, 6 h in them; a nap never counts.
  const sessions = Array.from({ length: 180 }, (_, i) => ({ date: day(-i), durationMin: i < 30 ? 360 : 420 }))
    .concat([{ date: day(0), durationMin: 30, nap: true }]);
  const wellness = Array.from({ length: 365 }, (_, i) => ({ id: day(-i), hrv: i < 90 ? 60 : 40, restingHR: 50, steps: 8000 }));
  const fitness = Array.from({ length: 365 }, (_, i) => ({ id: day(i - 364), ctl: 20 + i * 0.1, ctlLoad: i % 7 === 0 ? 70 : 0 }));
  const facts = historyFacts({ date: DATE, sessions, wellness, fitness, weights: { [day(-200)]: 82, [day(-10)]: 79 } });
  const [m1, m3, y] = facts.periods;
  assert.deepEqual([m1.days, m3.days, y.days], [30, 90, 365]);
  assert.deepEqual(m1.sleep, { averageMinutes: 360, nights: 30, shortestMinutes: 360, longestMinutes: 360 });
  assert.equal(m3.sleep.averageMinutes, 400);
  assert.equal(m3.sleep.nights, 90);
  // A year asked, 180 nights there: the coach says so.
  assert.equal(y.sleep.nights, 180);
  assert.equal(facts.dataSince.sleep, day(-179));
  assert.equal(y.sleep.onlyFrom, day(-179));
  assert.equal(m3.sleep.onlyFrom, undefined);
  assert.equal(m3.hrv.averageMs, 60);
  assert.equal(y.hrv.averageMs, Math.round((90 * 60 + 275 * 40) / 365));
  assert.equal(y.steps.averagePerDay, 8000);
  assert.deepEqual(m1.weight, { averageKg: 79, firstKg: 79, lastKg: 79, days: 1 });
  assert.deepEqual([y.weight.firstKg, y.weight.lastKg], [82, 79]);
  assert.equal(y.training.ctlEnd, 56.4);
  assert.ok(y.training.averageWeeklyLoadTss >= 69 && y.training.averageWeeklyLoadTss <= 71);
});

test("nothing recorded gives no history", () => {
  assert.equal(historyFacts({ date: DATE }), null);
  assert.equal(historyFacts({ date: "bad", sessions: [{ date: DATE, durationMin: 400 }] }), null);
});

test("the step says which stretch the coach reads", () => withLang("en", () => {
  const facts = historyFacts({ date: DATE, sessions: [{ date: day(-1), durationMin: 400 }, { date: day(-200), durationMin: 400 }] });
  const s = historyStep(facts);
  assert.equal(s.title, "Looking back over the last 12 months");
  assert.equal(s.text, "Sleep from 2 nights.");
  assert.equal(historyStep(null), null);
}));

test("no em dash in the coach's answer", () => {
  assert.equal(coachAnswerText("Za rok to nespočítám — mám jen 30 nocí.").answer, "Za rok to nespočítám, mám jen 30 nocí.");
});

test("a short follow-up without a question mark keeps the year, a thank you ends it", () => {
  // Trap test 2026-12-23: "Tak odhadni." lost the year and the coach denied the average it had just given.
  const turns = [{ role: "user", content: "Jaký mám průměrný spánek za rok?" }, { role: "assistant", content: "7 h 23 min." }, { role: "user", content: "A rok předtím?" }, { role: "assistant", content: "Nemám." }];
  for (const m of ["Tak odhadni.", "Then estimate it", "Porovnej to s létem", "Ok, a váha", "Dík, tak to odhadni", "Přidej k tomu i klidový tep", "Add my HRV to that", "Proč říkáš, že data nemáš, když jsi je před chvílí použil?", "Říkal jsi 7 h 23, tak proč teď tvrdíš, že to nemáš?"]) assert.equal(historyWanted(m, turns), true, m);
  for (const m of ["Díky!", "Ok, thanks", "Super, děkuju moc", "Díky za info", "Zruš zítřejší trénink"]) assert.equal(historyWanted(m, turns), false, m);
  assert.equal(assistantTask("Tak odhadni.", null, turns), "planning");
  assert.equal(assistantTask("Díky!", null, turns.slice(0, 2)), "simple");
  assert.equal(historyWanted("Naplánuj mi prosím na zítřek hodinu a půl na kole", turns), false);
});

test("each month of the year has its own numbers, so last autumn is not denied", () => {
  const back = Array.from({ length: 365 }, (_, i) => day(-i)), winter = d => ["12", "01", "02"].includes(d.slice(5, 7));
  const facts = historyFacts({ date: DATE, sessions: back.map(d => ({ date: d, durationMin: winter(d) ? 400 : 440 })), wellness: back.map(d => ({ id: d, hrv: 60 })), fitness: back.map((d, i) => ({ id: d, ctl: 60 - i * 0.05, ctlLoad: d.startsWith("2026-05") ? 100 : 50 })), weights: { [day(-200)]: 82 } });
  assert.equal(facts.months.length, 13);
  // The year read starts on 26 November: the month says it is not whole.
  assert.deepEqual(facts.months[0], { month: "2025-11", sleepMinutes: 440, nights: 5, hrvMs: 60, weeklyLoadTss: 350, ctlEnd: 42, from: "2025-11-26" });
  assert.deepEqual(facts.months.at(-1), { month: "2026-11", sleepMinutes: 440, nights: 25, hrvMs: 60, weeklyLoadTss: 350, ctlEnd: 60, to: DATE });
  const m = Object.fromEntries(facts.months.map(x => [x.month, x]));
  assert.equal(m["2026-01"].sleepMinutes, 400);
  assert.equal(m["2026-07"].sleepMinutes, 440);
  assert.equal(m["2026-05"].weeklyLoadTss, 700);
  assert.equal(facts.months.filter(x => x.weightKg).length, 1);
  assert.ok(JSON.stringify(facts.months).length < 2200);
});

test("the coach's instructions explain the year in both languages", () => {
  for (const lang of ["cs", "en"]) withLang(lang, () => {
    const text = coachInstructionsFor(null);
    for (const word of ["dataSince", "onlyFrom", "months", "averageMinutes", "olderNotLoaded", "onlyDays"]) assert.ok(text.includes(word), lang + " " + word);
  });
});

test("data that reach the edge of the year are not said to start there, and a thin month says so", () => {
  const back = Array.from({ length: 800 }, (_, i) => day(-i));
  const facts = historyFacts({ date: DATE, sessions: back.map(d => ({ date: d, durationMin: 430 })), fitness: back.slice(0, 200).filter(d => !d.startsWith("2026-06") || d.slice(8) > "25").map(d => ({ id: d, ctl: 40, ctlLoad: 100 })) });
  assert.deepEqual(facts.olderNotLoaded, ["sleep"]);
  assert.deepEqual(facts.months.find(m => m.month === "2026-06").onlyDays, { training: 5 });
  assert.equal(facts.months.find(m => m.month === "2026-08").onlyDays, undefined);
});

test("a past month, the best month and winter against summer load the year", () => {
  for (const m of ["How much did I sleep last October?", "How did I sleep in October 2025?", "Kolik jsem spal v říjnu 2025?", "Který měsíc jsem najezdil nejvíc?", "Which month did I train the most?", "Jaké jsem měl HRV v lednu?", "Spal jsem víc v zimě než v létě?", "Do I sleep less in summer than in winter?",
    "What was my best month?", "Jaký byl můj nejlepší měsíc?", "Compare my winter and summer sleep", "Porovnej moji zimu a léto", "Do I sleep better in winter or summer?", "Spím hůř v zimě nebo v létě?", "How much did I ride in 2025?", "Kolik jsem naběhal v roce 2025?"]) assert.equal(asksHistory(m), true, m);
  for (const m of ["Mám závod v květnu, stihnu to?", "My race is in May", "May I ride today?", "Which day is best for intervals?"]) assert.equal(asksHistory(m), false, m);
});

test("the safety note forbids naming an illness as the cause and keeps the emergency number", () => {
  withLang("cs", () => { assert.match(safetyNote("assistant"), /jako příčinu příznaku nikdy nejmenuj/); assert.match(safetyNote("assistant"), /volat 155/); });
  withLang("en", () => { assert.match(safetyNote("assistant"), /Never name or hint at an illness or an injury as the cause/); assert.match(safetyNote("assistant"), /emergency number \(112/); });
});
