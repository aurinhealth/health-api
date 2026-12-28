import test from "node:test";
import assert from "node:assert/strict";
import { createD1 } from "./helpers/d1.mjs";
import { countCoachStart, warmDue, warmPopularCoaches, WARM_STARTS, WARM_WRITES } from "../src/coach-warm.js";
import { askCoach } from "../src/coach-assistant.js";
import { athleteFocus } from "../src/athlete-focus.js";
import { withLang, withUnits } from "../src/lang.js";
import { recordOpsEvent } from "../src/ops-report.js";

const noon = new Date("2026-12-28T11:00:00Z");
const row = async (db, service, count, day) => { await recordOpsEvent(db, "coach-start", service, "", count); if (day) db.sqlite.prepare("UPDATE ops_events SET day=? WHERE service=?").run(day, service); };

test("chats are counted by sport and language, never by user", async () => {
  const db = createD1();
  await withLang("cs", () => countCoachStart({ DB: db, USER_ID: 7 }, { sport: "running", event: { name: "Praha" } }));
  await withLang("en", () => countCoachStart({ DB: db }, null));
  await countCoachStart({ DB: db, COACH_EVAL: true }, { sport: "running" });
  // Imperial units add their own words to the instructions: the kept text would not help.
  await withLang("en", () => withUnits("imperial", () => countCoachStart({ DB: db }, { sport: "running" })));
  assert.deepEqual(db.sqlite.prepare("SELECT service,count,last_message FROM ops_events ORDER BY service").all().map(r => ({ ...r })),
    [{ service: "-|en", count: 1, last_message: "" }, { service: "running|cs", count: 1, last_message: "" }]);
});

test("only a sport and language with enough chats in the last 7 days is kept warm, by day only", async () => {
  const db = createD1(), asked = [], warm = async (_, { sport }) => { asked.push(sport); return { model: "gpt-6.2-sol", usage: { input_tokens: 18000, input_tokens_details: { cached_tokens: 17990 }, output_tokens: 16 } }; };
  const env = { DB: db, OPENAI_API_KEY: "test" };
  await row(db, "running|cs", WARM_STARTS, "2026-12-22");
  await row(db, "cycling|cs", WARM_STARTS - 1, "2026-12-28");
  await row(db, "swimming|en", 90, "2026-12-21");
  const done = await warmPopularCoaches(env, { now: noon, warm });
  assert.deepEqual(asked, ["running"]);
  assert.ok(done[0].usd > 0 && done[0].usd < 0.003, "a read costs a fraction of a cent");
  assert.equal(db.sqlite.prepare("SELECT grp FROM ai_spend_groups").get().grp, "system");
  assert.deepEqual(await warmPopularCoaches({ ...env, COACH_WARM: "false" }, { now: noon, warm }), []);
  assert.equal(warmDue(new Date("2026-12-28T11:05:00Z")), false);
  assert.equal(warmDue(new Date("2026-12-28T03:00:00Z")), false);
  assert.equal(warmDue(new Date("2026-12-28T21:00:00Z")), false);
  assert.deepEqual(await warmPopularCoaches(env, { now: noon, warm: async () => { throw new Error("OpenAI 500"); } }), [], "a failure stops nothing");
});

test("the warm request starts exactly like a first chat message, without any athlete's data", async () => {
  const original = globalThis.fetch, bodies = [];
  globalThis.fetch = async (_, init) => { bodies.push(JSON.parse(init.body)); return Response.json({ model: "gpt-6.2-sol", usage: { input_tokens: 10, output_tokens: 1 }, output: [{ content: [{ type: "output_text", text: "{}" }] }] }); };
  try {
    for (const language of ["cs", "en"]) for (const focus of [athleteFocus({ mainSport: "running", eventName: "Praha", eventDate: "2027-05-02" }, "2026-10-05"), athleteFocus({}, "2026-10-05"), null]) await withLang(language, async () => {
      bodies.length = 0;
      const db = createD1();
      await askCoach({ OPENAI_API_KEY: "test" }, "Naplánuj mi týden", { date: "2026-10-05", week: [] }, { task: "planning", actions: true, focus });
      // Counted the way a chat counts it: an athlete without a chosen sport has "general".
      await countCoachStart({ DB: db }, focus);
      db.sqlite.prepare("UPDATE ops_events SET count=?,day=?").run(WARM_STARTS, "2026-12-28");
      await warmPopularCoaches({ DB: db, OPENAI_API_KEY: "test" }, { now: noon });
      const [chat, warm] = bodies;
      assert.deepEqual(warm.input[0], chat.input[0]);
      for (const key of ["model", "reasoning", "prompt_cache_options", "text", "store", "tools"]) assert.deepEqual(warm[key], chat[key], key);
      assert.equal(warm.input.length, 2); assert.equal(warm.input[1].content, "OK");
    });
  } finally { globalThis.fetch = original; }
});

test("a cache that does not hold is written at most a few times a day, and each run leaves its price", async () => {
  const db = createD1(), env = { DB: db, OPENAI_API_KEY: "test" }, now = new Date(); now.setUTCHours(11, 0, 0, 0);
  await row(db, "running|cs", WARM_STARTS);
  let calls = 0;
  const warm = async () => { calls++; return { model: "gpt-6.2-sol", usage: { input_tokens: 18000, input_tokens_details: { cache_write_tokens: 17990 }, output_tokens: 16 } }; };
  for (let i = 0; i < WARM_WRITES + 5; i++) await warmPopularCoaches(env, { now, warm });
  assert.equal(calls, WARM_WRITES);
  const kept = db.sqlite.prepare("SELECT count,last_message FROM ops_events WHERE kind='coach-warm'").get();
  assert.equal(kept.count, WARM_WRITES); assert.match(kept.last_message, /^read 0, written 17990, 0\.04\d* USD$/);
});
