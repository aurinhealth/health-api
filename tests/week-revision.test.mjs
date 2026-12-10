// "Revize po tréninku" (src/week-revision.js): the coach's changes to the
// next sessions are checked before the athlete sees them.
import test from "node:test";
import assert from "node:assert/strict";
import { sanitizeChanges, rulesRevision, reviseWeek, revisionSignature, shownRevision, REVISION_SHOWN_MS } from "../src/week-revision.js";

const upcoming = [
  { eventId: "planned:1", date: "2026-10-15", sport: "ride", name: "Endurance 1 h", minutes: 60, kind: "endurance", environment: "outdoor" },
  { eventId: "planned:2", date: "2026-10-16", sport: "ride", name: "VO₂max 5×4", minutes: 70, kind: "vo2max", environment: "indoor" },
  { eventId: "planned:3", date: "2026-10-17", sport: "ride", name: "Dlouhá jízda", minutes: 150, kind: "long", environment: "outdoor" }
];

test("only planned sessions change, a change that changes nothing goes", () => {
  const out = sanitizeChanges([
    { eventId: "planned:9", minutes: 60, kind: "endurance", reason: "" },
    { eventId: "planned:2", minutes: 70, kind: "vo2max", reason: "" },
    { eventId: "planned:3", minutes: 120, kind: "long", reason: "Kratší" }
  ], upcoming);
  assert.deepEqual(out.map(c => [c.eventId, c.minutes, c.kind]), [["planned:3", 120, "long"]]);
  assert.equal(out[0].from.minutes, 150);
});

test("nothing harder next to a hard day or on a red morning", () => {
  const harder = [{ eventId: "planned:1", minutes: 60, kind: "threshold", reason: "" }];
  assert.equal(sanitizeChanges(harder, upcoming)[0], undefined);
  const alone = [upcoming[0], { ...upcoming[1], date: "2026-10-18" }];
  assert.equal(sanitizeChanges(harder, alone)[0].kind, "threshold");
  assert.equal(sanitizeChanges(harder, alone, { readiness: { zone: "red" } })[0], undefined);
});

test("a day's time and the sport's minimum hold", () => {
  const out = sanitizeChanges([{ eventId: "planned:3", minutes: 400, kind: "long", reason: "" }, { eventId: "planned:2", minutes: 5, kind: "threshold", reason: "" }], upcoming, { availabilityByDate: { "2026-10-17": 180 } });
  assert.deepEqual(out.map(c => [c.eventId, c.minutes]), [["planned:2", 30], ["planned:3", 180]]);
});

test("without AI a too hard session eases the next hard one", () => {
  const r = rulesRevision({ date: "2026-10-14", done: [{ kind: "sweet_spot" }], feedback: [{ rpe: 9 }], upcoming });
  assert.deepEqual(r.changes.map(c => [c.eventId, c.kind, c.minutes]), [["planned:2", "threshold", 60]]);
  const fine = rulesRevision({ date: "2026-10-14", done: [{ kind: "sweet_spot" }], feedback: [{ rpe: 6 }], upcoming });
  assert.equal(fine.changes.length, 0);
});

test("the AI's answer goes through the same checks; a failed AI falls back to the rules", async () => {
  const facts = { date: "2026-10-14", today: "2026-10-14", done: [{ date: "2026-10-14", kind: "sweet_spot" }], feedback: [{ rpe: 8 }], upcoming, readiness: { zone: "green" } };
  const ask = async () => ({ text: JSON.stringify({ summary: "Zvládnuté, páteční VO₂max odlehčím.", changes: [{ eventId: "planned:2", minutes: 60, kind: "threshold", reason: "Únava" }] }) });
  const r = await reviseWeek({}, facts, { ask });
  assert.equal(r.source, "ai");
  assert.deepEqual(r.changes.map(c => [c.eventId, c.kind, c.minutes]), [["planned:2", "threshold", 60]]);
  const failed = await reviseWeek({}, { ...facts, feedback: [{ rpe: 10 }] }, { ask: async () => { throw new Error("AI není připojena."); } });
  assert.equal(failed.source, "rules");
  assert.equal(failed.changes[0].eventId, "planned:2");
});

test("a new session or rating changes the signature", () => {
  const a = revisionSignature([{ id: "activity:1" }], []);
  assert.notEqual(a, revisionSignature([{ id: "activity:1" }], [{ rpe: 7 }]));
  assert.notEqual(a, revisionSignature([{ id: "activity:1" }, { id: "activity:2" }], []));
});

test("a harder change the checks undo keeps no reason, and a summary with only dropped changes goes", async () => {
  // Harder next to the VO₂max day is undone; the longer session stays without the "harder" reason.
  const [change] = sanitizeChanges([{ eventId: "planned:1", kind: "threshold", minutes: 90, reason: "Přitlač práh 3×12." }], upcoming, { availabilityByDate: { "2026-10-15": 120 } });
  assert.equal(change.kind, "endurance");
  assert.equal(change.reason, null);
  const ask = async () => ({ text: JSON.stringify({ summary: "Přitlačím čtvrtek na práh.", changes: [{ eventId: "planned:1", kind: "threshold", minutes: 60, reason: "Přitlač." }] }) });
  const r = await reviseWeek({}, { date: "2026-10-14", done: [], feedback: [], readiness: null, upcoming }, { ask });
  assert.deepEqual(r.changes, []);
  assert.doesNotMatch(r.summary, /Přitlačím/);
});

test("a note or a plan rating makes a new revision", () => {
  const a = revisionSignature([{ id: "activity:1" }], [{ rpe: 6 }]);
  assert.notEqual(a, revisionSignature([{ id: "activity:1" }], [{ rpe: 6, notes: "Těžké nohy" }]));
  assert.notEqual(a, revisionSignature([{ id: "activity:1" }], [{ rpe: 6 }], [{ rating: "bad", text: "Moc dlouhé" }]));
});

test("\"Nesedělo\" is never answered with \"went to plan\"", () => {
  const r = rulesRevision({ date: "2026-10-14", done: [{ kind: "endurance" }], feedback: [], planFit: [{ rating: "bad", text: "naprd" }], upcoming });
  assert.doesNotMatch(r.summary, /podle plánu/);
  assert.match(r.summary, /nesedl/);
});

test("Today shows a card with nothing to decide for an hour after the app opened, never the next day", () => {
  const now = Date.parse("2026-10-14T13:40:00Z"), today = "2026-10-14";
  assert.equal(REVISION_SHOWN_MS, 3600000);
  const done = { date: today, status: "pending", changes: [], createdAt: "2026-10-14 13:00:00" };
  assert.equal(shownRevision(done, { today, now }), done);
  assert.equal(shownRevision(done, { today, now: now + REVISION_SHOWN_MS }), null);
  assert.equal(shownRevision({ ...done, date: "2026-10-13" }, { today, now }), null);
  // Proposed changes wait for "Upravit" or "Nechat", even the next day.
  const waiting = { ...done, date: "2026-10-13", changes: [{ eventId: "planned:1" }], createdAt: "2026-10-13 18:00:00" };
  assert.equal(shownRevision(waiting, { today, now }), waiting);
  // Applied: from the decision; kept: gone.
  const applied = { ...waiting, date: today, status: "applied", decidedAt: "2026-10-14 14:30:00" };
  assert.equal(shownRevision(applied, { today, now }), applied);
  assert.equal(shownRevision({ ...applied, decidedAt: "2026-10-14 11:00:00" }, { today, now }), null);
  assert.equal(shownRevision({ ...done, status: "kept" }, { today, now }), null);
});

// Adaptive plans point 4: a step harder after a workout that raised its type's level.
test("a step harder: the next session of the type, only when nothing speaks against it", async () => {
  const { levelStep, levelStepSummary } = await import("../src/week-revision.js");
  const rise = { sport: "ride", system: "threshold", before: 4.2, after: 4.62, streak: 1 };
  const U = (eventId, date, sport, kind, minutes, more = {}) => ({ eventId, date, sport, kind, minutes, ...more });
  const upcoming = [U("e", "2026-12-10", "ride", "endurance", 90), U("t", "2026-12-12", "ride", "threshold", 60), U("t2", "2026-12-15", "ride", "threshold", 60)];
  const step = levelStep({ rise, upcoming, readiness: { zone: "green" } });
  assert.deepEqual(step, { level: { system: "threshold", from: 4.2, to: 4.6 }, change: { eventId: "t", kind: "threshold", minutes: 65, reason: null } });
  assert.equal(levelStepSummary({ sport: "ride", system: "threshold", date: "2026-12-12" }), "Dnešní prahový trénink na kole šel líp, než byl plán. Chceš ten na sobotu o krok těžší?");
  const no = more => assert.equal(levelStep({ rise, upcoming, readiness: { zone: "green" }, ...more }), null);
  no({ readiness: { zone: "yellow" } });
  no({ loadSign: true });
  no({ tsb: -22 });
  no({ phase: "taper" });
  no({ rise: { ...rise, after: 4.2 } });
  no({ rise: { ...rise, sport: "run" } });
  no({ rise: { ...rise, before: 3.06, after: 3.12 } });
  no({ rise: { ...rise, system: "anaerobic" } });
  no({ until: "2026-12-11" });
  no({ done: [{ date: "2026-12-11", sport: "ride", kind: "threshold" }], upcoming: upcoming.slice(0, 2) });
  // A hard day next to it, a gym the day before or a second session that day: the later session of the type instead.
  for (const extra of [U("v", "2026-12-13", "ride", "vo2max", 60), U("g", "2026-12-11", "gym", "gym", 60), U("s", "2026-12-12", "swim", "other", 45)])
    assert.equal(levelStep({ rise, upcoming: [...upcoming, extra], readiness: { zone: "green" } }).change.eventId, "t2");
  assert.equal(levelStep({ rise, upcoming: [U("t", "2026-12-12", "ride", "threshold", 60, { fixed: true })], readiness: { zone: "green" } }), null);
  // A run: after two risen runs in a row, a tenth at most; a short one stays.
  const run = { sport: "run", system: "tempo", before: 3, after: 3.2, streak: 2 };
  assert.equal(levelStep({ rise: run, upcoming: [U("r", "2026-12-12", "run", "tempo", 50)], readiness: { zone: "green" } }).change.minutes, 55);
  assert.equal(levelStep({ rise: run, upcoming: [U("r", "2026-12-12", "run", "tempo", 40)], readiness: { zone: "green" } }), null);
});
