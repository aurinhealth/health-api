import test from "node:test";
import assert from "node:assert/strict";
import { generateStrengthPlan } from "../src/strength-generator.js";
import { sessionOf } from "../src/gym-compose.js";
import { markGymForMorning, morningGym, decideMorningGym, gymChanges, changesReason } from "../src/gym-morning.js";
import { readGymPlan, writeStrengthPlanToDb, saveGymPlan, planValues, cancelGymPlan } from "../src/gym-plan-store.js";
import { handleGymPlanApi } from "../src/routes-gym.js";
import { storeLocalEvent } from "../src/local-workouts.js";
import { updateAthleteState } from "../src/athlete-state.js";
import { localToday } from "../src/user-time.js";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";
import { withLang } from "../src/lang.js";

const date = new Date(Date.parse(localToday() + "T12:00:00Z") + 864e5).toISOString().slice(0, 10);
const shift = n => new Date(Date.parse(date + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const shiftToday = n => new Date(Date.parse(localToday() + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const history = [-16, -13, -10, -7, -5, -3].map(shift).flatMap(d => ["Dumbbell Bench Press", "Seated Cable Row", "Leg Press", "Cable Curl"].map(exercise => ({ workout_date: d, exercise, actual_kg: 20, actual_reps: 8, set_no: 1 })));
const context = () => ({ status: "ok", date, cycling: { recentActivities: [], plannedWorkouts: [], recentRideTss: 0 }, strength: { recentCompletedSets: history, plannedSessions: [] }, athleteState: { status: "active", memories: [] }, trainingSetup: { experience: "regular", warmup: false, stretching: false, cardio: "none" } });
const setup = async () => {
  const env = { DB: scopedDb(createD1(), 1), USER_ID: 1, USER_IS_OWNER: true, OPENAI_API_KEY: "test", COACH_FIRST_GYM: "true" };
  const week = generateStrengthPlan(context(), { durationMinutes: 60 });
  await writeStrengthPlanToDb(env.DB, week);
  return { env, week };
};
// The coach keeps the exercises and drops a set of the last one.
const ask = async (env, req) => { const f = JSON.parse(req.input.slice(req.input.indexOf("{"))); return { text: JSON.stringify({ name: "Coach day", exercises: f.session.map((e, i, a) => ({ name: e.name, sets: i === a.length - 1 ? Math.max(1, e.sets - 1) : e.sets })), why: "Back first today." }) }; };
const options = { build: async () => context(), ask, date };
const stored = async env => JSON.stringify((await readGymPlan(env.DB, date)).values);
const offered = async () => {
  const made = await setup();
  await markGymForMorning(made.env, date);
  const before = await stored(made.env), view = await morningGym(made.env, options);
  assert.equal(view.state, "offered");
  return { ...made, before, view };
};

test("the coach's morning edit is offered and the plan stays as it was", async () => {
  const { env, before, view } = await offered();
  assert.ok(view.changes.length);
  assert.match(view.reason, /^Back first today\./);
  assert.equal(await stored(env), before);
  let asked = 0;
  const again = await morningGym(env, { ...options, ask: async () => { asked++; } });
  assert.deepEqual(again, view, "the same suggestion on every open");
  assert.equal(asked, 0);
});

test("Apply changes saves them, Undo brings the plan back exactly", async () => {
  const { env, before, view } = await offered();
  const synced = [];
  const sync = async values => { synced.push(JSON.stringify(values)); };
  assert.deepEqual(await decideMorningGym(env, "apply", { date, sync }), { state: "applied", count: view.changes.length });
  const after = await stored(env);
  assert.notEqual(after, before);
  assert.deepEqual(gymChanges(JSON.parse(before), JSON.parse(after)), view.changes, "the card names what really changed");
  assert.equal(JSON.parse(after)[2][3], JSON.parse(before)[2][3], "the workout keeps its name");
  assert.equal((await decideMorningGym(env, "apply", { date, sync })).state, "applied", "a repeated tap changes nothing");
  assert.equal((await decideMorningGym(env, "undo", { date, sync })).state, "offered");
  assert.equal(await stored(env), before);
  assert.deepEqual(synced, [after, before]);
});

test("Keep plan ends it for the day", async () => {
  const { env, before } = await offered();
  assert.deepEqual(await decideMorningGym(env, "keep", { date }), { state: "none" });
  assert.deepEqual(await morningGym(env, options), { state: "none" });
  assert.equal(await stored(env), before);
  await assert.rejects(decideMorningGym(env, "apply", { date }));
  assert.equal(await stored(env), before);
});

test("the athlete's own edit wins over the suggestion", async () => {
  const { env, before } = await offered(), own = JSON.parse(before);
  own[7][3] = "99";
  await saveGymPlan(env.DB, date, own);
  assert.deepEqual(await morningGym(env, options), { state: "edited" });
  assert.deepEqual(await decideMorningGym(env, "apply", { date }), { state: "edited" });
  assert.equal((await readGymPlan(env.DB, date)).values[7][3], "99");
});

test("the day's own warm-up choices stay after Apply changes and Undo", async () => {
  const { env, before } = await offered(), own = JSON.parse(before);
  own[5] = ["Rozcvička a protažení", JSON.stringify({ off: ["warmup"], day: true })];
  await saveGymPlan(env.DB, date, own);
  const mine = JSON.stringify((await readGymPlan(env.DB, date)).values[5]);
  assert.equal((await decideMorningGym(env, "apply", { date })).state, "applied");
  assert.equal(JSON.stringify((await readGymPlan(env.DB, date)).values[5]), mine);
  assert.equal((await decideMorningGym(env, "undo", { date })).state, "offered");
  assert.equal(JSON.stringify((await readGymPlan(env.DB, date)).values[5]), mine);
});

test("a workout open in the app with no set done yet is left alone", async () => {
  const { env, before } = await offered(), running = JSON.parse(before);
  running[5] = ["Rozcvička a protažení", "{}", "", new Date(Date.now() - 60000).toISOString(), ""];
  await saveGymPlan(env.DB, date, running);
  assert.deepEqual(await morningGym(env, options), { state: "none" });
  await assert.rejects(decideMorningGym(env, "apply", { date }));
});

test("Apply and Keep plan at the same moment end in one of them, whole", async () => {
  const { env, before } = await offered();
  await Promise.allSettled([decideMorningGym(env, "keep", { date }), decideMorningGym(env, "apply", { date })]);
  const { status } = await env.DB.prepare("SELECT status FROM gym_morning_changes WHERE user_id=? AND workout_date=?").bind(1, date).first();
  assert.equal(await stored(env) === before, status === "kept");
});

test("an edit after Apply changes is never undone", async () => {
  const { env } = await offered();
  await decideMorningGym(env, "apply", { date });
  const own = (await readGymPlan(env.DB, date)).values;
  own[7][3] = "99";
  await saveGymPlan(env.DB, date, own);
  assert.deepEqual(await decideMorningGym(env, "undo", { date }), { state: "none" });
  assert.equal((await readGymPlan(env.DB, date)).values[7][3], "99");
});

test("a started or cancelled workout shows and changes nothing", async () => {
  const { env, before } = await offered(), started = JSON.parse(before);
  started[7][5] = "20"; started[7][6] = "8"; started[7][8] = "TRUE";
  await saveGymPlan(env.DB, date, started);
  assert.deepEqual(await morningGym(env, options), { state: "none" });
  await assert.rejects(decideMorningGym(env, "apply", { date }));
  assert.equal((await readGymPlan(env.DB, date)).values[7][8], "TRUE");
  const other = await offered();
  await cancelGymPlan(other.env.DB, date);
  assert.deepEqual(await morningGym(other.env, options), { state: "none" });
});

test("a day changed before the morning, no mark, the flag off or a sick athlete gets no suggestion", async () => {
  const { env } = await setup(), never = { ...options, build: async () => assert.fail("nothing is built") };
  assert.deepEqual(await morningGym(env, never), { state: "none" });
  await markGymForMorning(env, date);
  await updateAthleteState(env.DB, { status: "sick" });
  assert.deepEqual(await morningGym(env, never), { state: "none" });
  await updateAthleteState(env.DB, { status: "active" });
  const own = (await readGymPlan(env.DB, date)).values;
  own[7][3] = "99";
  await saveGymPlan(env.DB, date, own);
  assert.deepEqual(await morningGym(env, never), { state: "none" });
  assert.equal(await markGymForMorning({ ...env, COACH_FIRST_GYM: undefined }, date), false);
  assert.equal(await markGymForMorning(env, localToday()), false, "only a later day");
});

test("requests at the same moment run the coach once (audit 2026-11-24)", async () => {
  const { env } = await setup();
  await markGymForMorning(env, date);
  let asked = 0;
  const once = async (e, req) => { asked++; return ask(e, req); };
  const views = await Promise.all([1, 2, 3].map(() => morningGym(env, { ...options, ask: once })));
  assert.equal(asked, 1);
  assert.equal(views.filter(v => v.state === "offered").length, 1);
  assert.equal((await morningGym(env, options)).state, "offered");
});

test("without the coach the weights from the newest sets are still offered", async () => {
  const { env, week } = await setup();
  await markGymForMorning(env, date);
  const first = sessionOf(week)[0].name, before = Number(String(week.rows.find(r => r[0] === "WORK" && r[1] === first)[3]).replace(",", "."));
  const newer = [...history, ...[1, 2, 3].map(set_no => ({ workout_date: shift(-1), exercise: first, type: "WORK", completed: 1, actual_kg: before / 2, actual_reps: 8, rpe: 8, set_no }))];
  const view = await morningGym(env, { build: async () => ({ ...context(), strength: { recentCompletedSets: newer, plannedSessions: [] } }), ask: async () => { throw new Error("model down"); }, date });
  const change = view.changes.find(c => c.kind === "weight" && c.exercise === first);
  assert.equal(change.from, before);
  assert.ok(change.to < before);
  assert.doesNotMatch(view.reason, /Back first/);
});

test("a failed try is not repeated the same day", async () => {
  const { env } = await setup();
  await markGymForMorning(env, date);
  assert.deepEqual(await morningGym(env, { ...options, build: async () => { throw new Error("down"); } }), { state: "none" });
  assert.deepEqual(await morningGym(env, options), { state: "none" });
});

const row = (exercise, set, kg, reps = "8") => ["WORK", exercise, String(set), String(kg), reps, "", "", "", "FALSE", "", ""];
const values = rows => planValues({ date, planName: "Legs", rows });

test("the card names each kind of change", () => {
  const before = values([row("Leg Press", 1, 50), row("Leg Press", 2, 50), row("Seated Cable Row", 1, 40), row("Cable Curl", 1, 15)]);
  assert.deepEqual(gymChanges(before, before), []);
  assert.deepEqual(gymChanges(before, values([row("Leg Press", 1, 52.5, "10"), row("Seated Cable Row", 1, 40), row("Cable Curl", 1, 15)])), [
    { kind: "weight", exercise: "Leg Press", from: 50, to: 52.5 },
    { kind: "sets", exercise: "Leg Press", from: 2, to: 1 },
    { kind: "reps", exercise: "Leg Press", fromReps: "8", toReps: "10" }
  ]);
  assert.deepEqual(gymChanges(before, values([row("Leg Press", 1, 50), row("Leg Press", 2, 50), row("Seated Cable Row", 1, 40)])), [{ kind: "removed", exercise: "Cable Curl" }]);
  const reordered = values([row("Seated Cable Row", 1, 40), row("Leg Press", 1, 50), row("Leg Press", 2, 50), row("Cable Curl", 1, 15)]);
  assert.deepEqual(gymChanges(before, reordered), [], "the order alone is not offered");
});

test("sides, pulleys and set details do not pose as other changes", () => {
  const side = (n, s, kg = 10) => { const r = row("DB row", n, kg); r[13] = s; return r; };
  const pair = [side(1, "L"), side(1, "P"), side(2, "L"), side(2, "P")];
  assert.deepEqual(gymChanges(values(pair), values([...pair, side(3, "L")])), [], "one more for the weaker side");
  const cable = (kg, ratio) => { const r = row("Cable Curl", 1, kg); r[15] = ratio; return r; };
  assert.deepEqual(gymChanges(values([cable(32.5, "1")]), values([cable(65, "2")])), []);
  const superset = row("Seated Cable Row", 1, 40); superset[12] = "A";
  assert.deepEqual(gymChanges(values([row("Seated Cable Row", 1, 40), row("Cable Curl", 1, 15)]), values([superset, row("Cable Curl", 1, 17.5)])).map(c => c.kind), ["weight", "details"]);
});

test("the reason is at most two sentences", () => {
  const weight = { kind: "weight", from: 50, to: 52.5 }, sets = { kind: "sets", from: 3, to: 2 };
  assert.equal(changesReason([sets], "One. Two. Three."), "One.");
  assert.match(changesReason([sets, weight], "One. Two."), /^One\. [^.]+\.$/);
  assert.doesNotMatch(changesReason([weight], "One."), /One/);
});

test("the route needs a signed-in athlete and the app's origin, and changes the day's calendar event", async () => {
  const raw = createD1(), env = { DB: scopedDb(raw, 1), USER_ID: 1, USER_IS_OWNER: true, COACH_FIRST_GYM: "true" };
  raw.sqlite.exec("CREATE TABLE health_datapoints (id INTEGER PRIMARY KEY,user_id INTEGER,source_family TEXT,data_type TEXT,start_time TEXT,sample_time TEXT,end_time TEXT,external_id TEXT,payload_json TEXT,updated_at TEXT,UNIQUE(user_id,source_family,data_type,external_id))");
  const week = generateStrengthPlan(context(), { durationMinutes: 60 }), today = localToday(), url = new URL("https://aurin.health/app/api/gym/morning");
  const call = async (method, body, { origin = url.origin, signedIn = true } = {}) => {
    const r = await handleGymPlanApi(new Request(url, { method, headers: { Origin: origin, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, {}, url, { signedIn }, {});
    return { status: r.status, body: await r.json() };
  };
  assert.equal((await call("GET", null, { signedIn: false })).status, 401);
  assert.equal((await call("POST", { action: "apply" }, { origin: "https://evil.example" })).status, 403);
  assert.deepEqual((await call("GET")).body, { date: today, state: "none" });
  assert.equal((await call("POST", { action: "apply", date: shiftToday(-1) })).status, 409, "yesterday's card");
  assert.equal((await call("POST", { action: "apply" })).status, 409);
  // A suggestion for today, as the morning stored it.
  await writeStrengthPlanToDb(env.DB, { ...week, date: today });
  const source = (await readGymPlan(env.DB, today)).values, plan = source.map(r => [...r]);
  for (const r of plan.slice(7)) if (r[0] === "WORK") r[3] = "42";
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS gym_morning_changes (user_id INTEGER NOT NULL, workout_date TEXT NOT NULL, status TEXT NOT NULL, source_json TEXT, plan_json TEXT, view_json TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (user_id, workout_date))").run();
  await env.DB.prepare("INSERT INTO gym_morning_changes(user_id,workout_date,status,source_json,plan_json,view_json) VALUES(?,?,'offered',?,?,?)").bind(1, today, JSON.stringify(source), JSON.stringify(plan), JSON.stringify({ reason: "Why.", changes: gymChanges(source, plan) })).run();
  await storeLocalEvent(env.DB, { external_id: "health-strength-" + today, category: "WORKOUT", type: "WeightTraining", name: "Gym", start_date_local: today + "T17:30:00", moving_time: 3600 });
  assert.equal((await call("GET")).body.state, "offered");
  assert.equal((await call("POST", { action: "apply" })).body.state, "applied");
  const event = JSON.parse((await env.DB.prepare("SELECT event_json FROM local_workouts WHERE user_id=? AND event_key=?").bind(1, "health-strength-" + today).first()).event_json);
  assert.equal(event.start_date_local, today + "T17:30:00");
  assert.match(event.description, /42 kg/);
});

// The morning rebuild chooses no exercises: the rules' reasons for a choice (the
// gym tomorrow, a full body) are not why the week planned this session.
test("the applied workout is explained by the week plan, not by another choice", async () => {
  const { env } = await setup();
  await markGymForMorning(env, date);
  const build = async () => { const c = context(); c.strength.plannedSessions = [{ date: shift(1), exercises: ["Leg Extension"], sets: {}, loads: {} }]; return c; };
  assert.equal((await morningGym(env, { ...options, build })).state, "offered");
  await decideMorningGym(env, "apply", { date, sync: async () => {} });
  const text = (await readGymPlan(env.DB, date)).values[3][1];
  assert.match(text, /The week plan chose this workout|Trénink vybral týdenní plán/);
  assert.doesNotMatch(text, /Navazuje na posilovnu|It follows on|v plné dávce|at a full dose|Cviky se liší|The exercises differ/);
  assert.match(text, /Časový plán|Time plan/);
});

test("a hard ride tomorrow still says why the legs get fewer sets, in every language", () => {
  const c = context();
  const start = shift(1) + "T09:00:00";
  c.cycling.plannedWorkouts = [{ id: "1", date: shift(1), start, type: "Ride", name: "VO2max 5x4", durationHours: 1.5, tss: 110, cycling: true }];
  const exercises = sessionOf(generateStrengthPlan(context(), { durationMinutes: 60 }));
  const words = { cs: /Trénink vybral týdenní plán\. .+ Proto mají nohy/, en: /The week plan chose this workout\. .+ So the legs get/, de: /Der Wochenplan .+ Deshalb bekommen die Beine/, fr: /plan de la semaine\. .+ Les jambes ont donc/, es: /plan de la semana .+ Por eso las piernas/ };
  for (const [code, want] of Object.entries(words)) assert.match(withLang(code, () => generateStrengthPlan(c, { durationMinutes: 60, weekSession: true, coachSession: { exercises, name: "Full Body", why: null } }).rationale), want);
});
