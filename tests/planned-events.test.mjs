import test from "node:test";
import assert from "node:assert/strict";
import { movePlannedEvent, deletePlannedEvent, eventIdOf, shiftEventStart, reconcileCancelledGymPlans } from "../src/planned-events.js";
import { readGymPlan, writeStrengthPlanToDb } from '../src/gym-plan-store.js';
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb } from "../src/tenancy.js";

async function setup() {
  const raw = createD1();
  raw.sqlite.exec(`CREATE TABLE health_datapoints (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, source_family TEXT, data_type TEXT, external_id TEXT, sample_time TEXT, start_time TEXT, end_time TEXT, value_numeric REAL, value_unit TEXT, payload_json TEXT, record_role TEXT, updated_at TEXT);
    CREATE TABLE workout_schedule_links (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, workout_id TEXT, scheduled_date TEXT, intervals_event_id TEXT);`);
  const event = { id: 77, name: "Threshold 4×8", start_date_local: "2026-10-02T17:30:00" };
  raw.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,sample_time,start_time,payload_json) VALUES(1,'intervals','planned-workout','planned:77',?,?,?)").run(event.start_date_local, event.start_date_local, JSON.stringify(event));
  raw.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,sample_time,start_time,payload_json) VALUES(2,'intervals','planned-workout','planned:77','2026-10-02','2026-10-02','{}')").run();
  raw.sqlite.prepare("INSERT INTO workout_schedule_links(user_id,workout_id,scheduled_date,intervals_event_id) VALUES(1,'pfd-x','2026-10-02','77')").run();
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, ...init }); return new Response(init.method === "PUT" ? JSON.stringify({ id: 77, start_date_local: JSON.parse(init.body).start_date_local }) : "", { status: 200 }); };
  return { raw, env: { DB: scopedDb(raw, 1), INTERVALS_API_KEY: "key" }, calls, fetchImpl };
}

test("ids and start times", () => {
  assert.equal(eventIdOf("planned:123"), "123");
  assert.equal(eventIdOf("../x"), null);
  assert.equal(shiftEventStart("2026-10-02T17:30:00", "2026-10-04"), "2026-10-04T17:30:00");
  assert.equal(shiftEventStart(null, "2026-10-04"), "2026-10-04T00:00:00");
});

test("moving a planned workout changes Intervals.icu first, then the local copy", async () => {
  const { raw, env, calls, fetchImpl } = await setup();
  const r = await movePlannedEvent(env, { eventId: "planned:77", date: "2026-10-04" }, fetchImpl);
  assert.equal(r.status, "ok");
  assert.equal(calls[0].method, "PUT");
  assert.match(calls[0].url, /\/athlete\/0\/events\/77$/);
  assert.deepEqual(JSON.parse(calls[0].body), { start_date_local: "2026-10-04T17:30:00" });
  const row = raw.sqlite.prepare("SELECT start_time,payload_json FROM health_datapoints WHERE user_id=1").get();
  assert.equal(row.start_time, "2026-10-04T17:30:00");
  assert.equal(JSON.parse(row.payload_json).name, "Threshold 4×8");
  assert.equal(raw.sqlite.prepare("SELECT scheduled_date FROM workout_schedule_links").get().scheduled_date, "2026-10-04");
  // Another user's copy is untouched.
  assert.equal(raw.sqlite.prepare("SELECT start_time FROM health_datapoints WHERE user_id=2").get().start_time, "2026-10-02");
});

test("deleting removes the event in Intervals.icu and locally; a refused call keeps everything", async () => {
  const { raw, env, calls, fetchImpl } = await setup();
  await assert.rejects(deletePlannedEvent(env, { eventId: "77" }, async () => new Response("", { status: 403 })), /HTTP 403/);
  assert.equal(raw.sqlite.prepare("SELECT COUNT(*) n FROM health_datapoints WHERE user_id=1").get().n, 1);
  await deletePlannedEvent(env, { eventId: "77" }, fetchImpl);
  assert.equal(calls[0].method, "DELETE");
  assert.equal(raw.sqlite.prepare("SELECT COUNT(*) n FROM health_datapoints WHERE user_id=1").get().n, 0);
  assert.equal(raw.sqlite.prepare("SELECT COUNT(*) n FROM health_datapoints WHERE user_id=2").get().n, 1);
  assert.equal(raw.sqlite.prepare("SELECT COUNT(*) n FROM workout_schedule_links").get().n, 0);
});

test('deleting a strength event also cancels the local workout, including remote 404; a refusal keeps it active', async()=>{
  const {raw,env}=await setup();
  await writeStrengthPlanToDb(env.DB,{date:'2026-10-02',rows:[['WORK','Squat','1','60','8']]});
  const event={id:77,type:'WeightTraining',start_date_local:'2026-10-02T17:30:00'};
  raw.sqlite.prepare('UPDATE health_datapoints SET payload_json=? WHERE user_id=1').run(JSON.stringify(event));
  await assert.rejects(deletePlannedEvent(env,{eventId:'77'},async()=>new Response('',{status:403})));
  assert.equal((await readGymPlan(env.DB,'2026-10-02')).cancelled,false);
  await deletePlannedEvent(env,{eventId:'77'},async()=>new Response('',{status:404}));
  assert.equal((await readGymPlan(env.DB,'2026-10-02')).cancelled,true);
});

test('external cancellation is reconciled; cycling deletion, past events, another gym event and a moved event do not cancel a local plan',async()=>{
  const {env}=await setup();
  const event={id:77,type:'WeightTraining',start_date_local:'2026-10-04T17:30:00'};
  const previous=[{external_id:'planned:77',payload_json:JSON.stringify(event)}];
  await reconcileCancelledGymPlans(env.DB,previous,[{...event,start_date_local:'2026-10-05T17:30:00'}],'2026-10-04');
  assert.equal((await readGymPlan(env.DB,'2026-10-04')).cancelled,false);
  await reconcileCancelledGymPlans(env.DB,previous,[{...event,id:78}],'2026-10-04');
  assert.equal((await readGymPlan(env.DB,'2026-10-04')).cancelled,false);
  await reconcileCancelledGymPlans(env.DB,previous,[],'2026-10-05');
  await reconcileCancelledGymPlans(env.DB,[{payload_json:JSON.stringify({...event,type:'Ride'})}],[],'2026-10-04');
  assert.equal((await readGymPlan(env.DB,'2026-10-04')).cancelled,false);
  await reconcileCancelledGymPlans(env.DB,previous,[],'2026-10-04');
  assert.equal((await readGymPlan(env.DB,'2026-10-04')).cancelled,true);
  await assert.rejects(reconcileCancelledGymPlans(env.DB,previous,{},'2026-10-04'));
});

test('moving a strength event takes its unfinished gym plan to the new day', async()=>{
  const {raw,env,fetchImpl}=await setup();
  await writeStrengthPlanToDb(env.DB,{date:'2026-10-02',planName:'Horní tělo',rows:[['WORK','Bench press','1','60','8']]});
  raw.sqlite.prepare('UPDATE health_datapoints SET payload_json=? WHERE user_id=1').run(JSON.stringify({id:77,type:'WeightTraining',start_date_local:'2026-10-02T17:30:00'}));
  const r=await movePlannedEvent(env,{eventId:'planned:77',date:'2026-10-04'},fetchImpl);
  assert.equal(r.gymPlanMoved,true);
  assert.equal((await readGymPlan(env.DB,'2026-10-02')).stored,false);
  const moved=await readGymPlan(env.DB,'2026-10-04');
  assert.equal(moved.stored,true);assert.equal(moved.values[2][1],'2026-10-04');assert.match(moved.values[1][0],/04\. 10\. 2026/);assert.equal(moved.values[7][1],'Bench press');
});

test('a gym plan with logged sets, or a target day with its own plan, stays put', async()=>{
  const {raw,env,fetchImpl}=await setup();
  await writeStrengthPlanToDb(env.DB,{date:'2026-10-02',rows:[['WORK','Squat','1','60','8','60','8','7','TRUE']]});
  raw.sqlite.prepare('UPDATE health_datapoints SET payload_json=? WHERE user_id=1').run(JSON.stringify({id:77,type:'WeightTraining',start_date_local:'2026-10-02T17:30:00'}));
  assert.equal((await movePlannedEvent(env,{eventId:'77',date:'2026-10-04'},fetchImpl)).gymPlanMoved,false);
  assert.equal((await readGymPlan(env.DB,'2026-10-02')).stored,true);
  // A ride is never treated as gym.
  raw.sqlite.prepare('UPDATE health_datapoints SET payload_json=? WHERE user_id=1').run(JSON.stringify({id:77,type:'Ride',start_date_local:'2026-10-04T17:30:00'}));
  assert.equal((await movePlannedEvent(env,{eventId:'77',date:'2026-10-05'},fetchImpl)).gymPlanMoved,false);
});

test("a move can set the time of day, or leave the day without one", async () => {
  const { calls, env, fetchImpl } = await setup();
  await movePlannedEvent(env, { eventId: "77", date: "2026-10-05", time: "07:00" }, fetchImpl);
  assert.deepEqual(JSON.parse(calls[0].body), { start_date_local: "2026-10-05T07:00:00" });
  await movePlannedEvent(env, { eventId: "77", date: "2026-10-06", time: null }, fetchImpl);
  assert.deepEqual(JSON.parse(calls[1].body), { start_date_local: "2026-10-06T00:00:00" });
  await assert.rejects(movePlannedEvent(env, { eventId: "77", date: "2026-10-06", time: "25:00" }, fetchImpl), /time|čas/i);
});

test("moving a strength event with overwrite replaces target gym plan and event without leaving it cancelled", async () => {
  const { raw, env, fetchImpl } = await setup();
  await writeStrengthPlanToDb(env.DB, { date: "2026-10-02", planName: "Horní tělo", rows: [["WORK", "Bench press", "1", "60", "8"]] });
  raw.sqlite.prepare("UPDATE health_datapoints SET payload_json=? WHERE user_id=1 AND external_id='planned:77'")
    .run(JSON.stringify({ id: 77, type: "WeightTraining", start_date_local: "2026-10-02T17:30:00" }));

  await writeStrengthPlanToDb(env.DB, { date: "2026-10-04", planName: "Nohy", rows: [["WORK", "Squat", "1", "80", "8"]] });
  raw.sqlite.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,sample_time,start_time,payload_json) VALUES(1,'intervals','planned-workout','planned:88','2026-10-04T00:00:00','2026-10-04T00:00:00',?)")
    .run(JSON.stringify({ id: 88, type: "WeightTraining", start_date_local: "2026-10-04T00:00:00" }));

  const moved = await movePlannedEvent(env, { eventId: "planned:77", date: "2026-10-04", overwrite: true }, fetchImpl);
  assert.equal(moved.gymPlanMoved, true);
  assert.equal((await readGymPlan(env.DB, "2026-10-02")).stored, false);
  const target = await readGymPlan(env.DB, "2026-10-04");
  assert.equal(target.stored, true);
  assert.equal(target.cancelled, false);
  assert.equal(target.values[2][3], "Horní tělo");
  assert.equal(raw.sqlite.prepare("SELECT COUNT(*) n FROM health_datapoints WHERE user_id=1 AND external_id='planned:88'").get().n, 0);

  // Target with logged sets still rejects even when overwrite is true
  await writeStrengthPlanToDb(env.DB, { date: "2026-10-05", planName: "Nohy", rows: [["WORK", "Squat", "1", "80", "8", "80", "8", "8", "TRUE"]] });
  await assert.rejects(movePlannedEvent(env, { eventId: "planned:77", date: "2026-10-05", overwrite: true }, fetchImpl), /logged|zapsan/i);
  assert.equal((await readGymPlan(env.DB, "2026-10-04")).stored, true);
});
