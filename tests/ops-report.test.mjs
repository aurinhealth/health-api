import test from "node:test";
import assert from "node:assert/strict";
import { createD1 } from "./helpers/d1.mjs";
import { countOpsEvent, OPS_EVENT_WAIT_MS, recordOpsEvent, withOpsScope, sendDailyOpsReport, opsReport, aiReport, aiSummary, aiText, callPrices, aiData, routeName, stuckAccountDeletions, accountStats, accountsReport } from "../src/ops-report.js";
import { parseSlow } from "../src/ops-report-html.js";
import { ensureAiUsage } from "../src/ai-usage.js";
import { ensureStoreColumns } from "../src/app-store.js";

test("errors a sync job logs and swallows are counted for its service", async () => {
  const db = createD1();
  await withOpsScope(db, "whoop", async () => { console.error("WHOOP sleep failed", "401"); console.error("WHOOP recovery failed", "401"); });
  await withOpsScope(db, "wahoo", async () => {});
  await assert.rejects(withOpsScope(db, "intervals-recent", async () => { throw new Error("boom"); }));
  const rows = db.sqlite.prepare("SELECT kind,service,count FROM ops_events ORDER BY service").all().map(r => ({ ...r }));
  assert.deepEqual(rows, [{ kind: "sync", service: "intervals-recent", count: 1 }, { kind: "sync", service: "whoop", count: 2 }]);
});

test("the morning e-mail lists yesterday's problems once and stays away on a good day", async () => {
  const db = createD1(), sent = [];
  const env = { DB: db, OWNER_EMAIL: "owner@example.com", EMAIL_FROM: "noreply@aurin.health", EMAIL: { send: async message => { sent.push(message); return { messageId: "1" }; } } };
  const now = new Date("2026-10-16T06:00:00Z");
  assert.equal((await sendDailyOpsReport(env, now)).sent, false);
  await recordOpsEvent(db, "sync", "whoop", "x");
  db.sqlite.exec("UPDATE ops_events SET day='2026-10-15' WHERE kind='sync'");
  await recordOpsEvent(db, "server", "GET /app/api/today", "HTTP 500");
  db.sqlite.exec("UPDATE ops_events SET day='2026-10-15' WHERE kind='server'");
  // Already handled today (the quiet run above wrote its mark): nothing more until tomorrow.
  assert.equal((await sendDailyOpsReport(env, now)).already, true);
  const tomorrow = await sendDailyOpsReport({ ...env }, new Date("2026-10-17T06:00:00Z"));
  assert.equal(tomorrow.sent, false);
  db.sqlite.exec("UPDATE ops_events SET day='2026-10-17' WHERE kind!='report'");
  const result = await sendDailyOpsReport(env, new Date("2026-10-18T06:10:00Z"));
  assert.equal(result.sent, true);
  assert.equal(sent.length, 1);
  assert.match(sent[0].text, /WHOOP: 1×/);
  assert.match(sent[0].text, /GET \/app\/api\/today: 1×/);
  assert.equal(sent[0].to, "owner@example.com");
  assert.match(sent[0].html, /^<!doctype html>/);
});

test("the report warns when account places are 80 % full", () => {
  assert.equal(opsReport([], { places: 200, used: 150, free: 50 }, "2026-10-15"), null);
  assert.match(opsReport([], { places: 200, used: 160, free: 40 }, "2026-10-15").text, /Obsazeno 160 z 200 \(80 %\)/);
  assert.equal(routeName("/app/api/workouts/123/feedback"), "/app/api/workouts/:id/feedback");
});

test("the AI section lists yesterday's cost per account with the most used features and the month against the cap", () => {
  const text = aiReport([
    { who: "Ty", feature: "assistant", calls: 10, cost: 0.08, input: 150000, cached: 90000 },
    { who: "Ty", feature: "food-photo", calls: 3, cost: 0.02 },
    { who: "Účet #6, TestFlight", feature: "screen-text", calls: 21, cost: 0.003 }
  ], [{ who: "Ty", cost: 1, owner: true }, { who: "Účet #6, TestFlight", cost: 0.004 }, { who: "Účet #9, Pro", cost: 3 }], 4);
  assert.match(text, /Útrata AI včera: 0\.10 \$, 34 dotazů, z cache 60 % vstupu/);
  assert.match(text, /- Ty: 0\.10 \$, chat s koučem 10×, jídlo z fotky 3×/);
  assert.match(text, /- Účet #6, TestFlight: 0\.3 ¢, věty kouče na obrazovkách 21×/, "below a cent in cents, not 0.00 $");
  assert.match(text, /Za měsíc \(strop 4\.00 \$ na účet\): Účet #9, Pro 3\.00 \$ \(75 %\), Ty 1\.00 \$ \(25 %\), ostatní 1 účet dohromady 0\.4 ¢/, "by name only the owner and accounts past half the cap");
  assert.ok(text.indexOf("Ty:") < text.indexOf("Účet #6"));
  assert.doesNotMatch(text, /@/);
  assert.equal(aiReport([], [], 4), null);
  assert.match(opsReport([], null, "2026-10-15", text).text, /Útrata AI včera/);
});

test("the AI section gives the average and p95 price of a call by group and feature", async () => {
  const calls = [...Array.from({ length: 19 }, () => ({ group: "Pro", feature: "assistant", cost: 0.02 })), { group: "Pro", feature: "assistant", cost: 0.12 },
    { group: "týden zdarma", feature: "screen-text", cost: 0.001 }];
  assert.deepEqual(callPrices(calls).map(p => [p.name, p.calls, Math.round(p.average * 1000) / 1000, p.p95]), [["Pro, chat s koučem", 20, 0.025, 0.02], ["týden zdarma, věty kouče na obrazovkách", 1, 0.001, 0.001]]);
  calls.push({ group: "Pro", feature: "assistant", cost: 0.2 });
  assert.equal(callPrices(calls)[0].p95, 0.12);
  const ai = aiSummary([{ who: "Účet #9, Pro", feature: "assistant", calls: 21, cost: 0.7 }], [], 5, calls);
  assert.match(aiText(ai), /Cena jednoho dotazu podle skupiny\n- Pro, chat s koučem: průměr 0\.03 \$, p95 0\.12 \$ \(21×\)/);
  assert.match(opsReport([], null, "2026-11-02", ai).html, /Cena jednoho dotazu podle skupiny/);
  // From the log: the group of each call, never an e-mail.
  const db = createD1();
  db.sqlite.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
  db.sqlite.exec("INSERT INTO users (id, email, created_at) VALUES (1, 'owner@example.com', '2026-10-01 08:00:00'), (14, 'free@x.cz', '2026-10-01 08:00:00')");
  await ensureAiUsage(db);
  await ensureStoreColumns(db);
  const add = db.sqlite.prepare("INSERT INTO ai_usage (user_id, day, feature, model, cost_usd) VALUES (?, '2026-11-02', ?, 'gpt', ?)");
  add.run(1, "assistant", 0.07); add.run(14, "screen-text", 0.001); add.run(14, "screen-text", 0.003);
  const { calls: logged } = await aiData({ DB: db, OWNER_EMAIL: "owner@example.com" }, "2026-11-02", Date.parse("2026-11-03T06:00:00Z"));
  assert.deepEqual(logged.map(c => c.group).sort(), ["Ty", "bez nákupu", "bez nákupu"]);
});

test("the AI report names accounts by number and group, never by e-mail", async () => {
  const db = createD1();
  db.sqlite.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
  db.sqlite.exec("INSERT INTO users (id, email, created_at) VALUES (1, 'Owner@example.com', '2026-10-01 08:00:00'), (6, 'tester@x.cz', '2026-10-01 08:00:00'), (12, 'new@x.cz', '2026-11-01 08:00:00'), (14, 'free@x.cz', '2026-10-01 08:00:00')");
  await ensureAiUsage(db);
  await ensureStoreColumns(db);
  db.sqlite.prepare("INSERT INTO subscriptions (user_id, plan, valid_until, product_id, store_environment, free_trial, testflight) VALUES (6, 'free', NULL, NULL, NULL, 0, 1)").run();
  const add = db.sqlite.prepare("INSERT INTO ai_usage (user_id, day, feature, model, cost_usd) VALUES (?, '2026-11-02', ?, 'gpt', ?)");
  add.run(1, "assistant", 0.07); add.run(6, "screen-text", 0.002); add.run(12, "workout-pick", 0.0002); add.run(14, "screen-text", 0.001); add.run(99, "screen-text", 0.001);
  const env = { DB: db, OWNER_EMAIL: "owner@example.com" };
  const { rows, month } = await aiData(env, "2026-11-02", Date.parse("2026-11-03T06:00:00Z"));
  assert.deepEqual([...new Set(rows.map(r => r.who))].sort(), ["Ty", "Účet #12, nový účet", "Účet #14, bez nákupu", "Účet #6, TestFlight", "Účet #99, smazaný"]);
  assert.deepEqual(month.filter(m => m.owner).map(m => m.who), ["Ty"]);
  const report = opsReport([], null, "2026-11-02", aiSummary(rows, month, 5));
  assert.doesNotMatch(report.text + report.html, /@x\.cz|@example\.com/);
});

test("the morning e-mail comes as a page too: what matters today first, slow requests with a traffic light", () => {
  const rows = [
    { kind: "sync", service: "sync", count: 2, last_message: "D1_ERROR: Internal error in D1 DB storage caused object to be reset; reference = x" },
    { kind: "slow", service: "GET /app/api/coach/revision", count: 20, last_message: "10133 ms, 176 dotazů, 22373 řádků; čekání: D1 900 ms, Intervals 8100 ms" },
    { kind: "slow", service: "GET /app/api/today", count: 56, last_message: "3800 ms, 113 dotazů, 7923 řádků" },
    ...Array.from({ length: 7 }, (_, i) => ({ kind: "slow", service: `GET /app/api/x${i}`, count: 1, last_message: "3100 ms, 5 dotazů, 5 řádků" })),
    { kind: "slow", service: "GET /app/api/<script>", count: 1, last_message: "3000 ms, 1 dotazů, 1 řádků" }
  ];
  const ai = aiSummary([{ who: "Ty", feature: "assistant", calls: 1, cost: 0.07 }, { who: "Účet #6, TestFlight", feature: "screen-text", calls: 21, cost: 0.003 }], [{ who: "Ty", cost: 0.45, owner: true }, { who: "Účet #6, TestFlight", cost: 0.01 }], 5);
  const { html, text } = opsReport(rows, null, "2026-11-02", ai, [], "Účty a AI (bez tebe)\n- Účtů: 2\n\nNávrhy\n- Limity stačí, není potřeba nic měnit.");
  assert.match(html, /2 věci k řešení/);
  assert.match(html, /Revize týdne trvalo až 10,1 s \(20×\)/);
  assert.match(html, /Google Health 2× selhal kvůli chybě D1 u Cloudflare/);
  assert.match(html, /🔴 Revize týdne/);
  assert.match(html, /🟠 Dnes/);
  assert.match(html, />Intervals</, "the longest wait of the request");
  assert.match(html, /Čekal na/);
  assert.doesNotMatch(opsReport([rows[2]], null, "2026-11-02").html, /Čekal na/, "no waits column before the requests say what they waited for");
  assert.match(html, /Další: /, "the rest of the slow list in one line");
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /Ty 0\.45 \$ \(9 %\), ostatní 1 účet dohromady 0\.01 \$/);
  assert.match(html, /Účty a limity 🟢/);
  assert.match(text, /Pomalé požadavky a úlohy/, "the plain text stays for mail apps without HTML");
  assert.match(opsReport([], null, "2026-11-02", null, [], "Účty a AI (bez tebe)\n- Účtů: 2\n\nNávrhy\n- Limity stačí, není potřeba nic měnit.").html, /Vše v pořádku/);
  assert.deepEqual(parseSlow("4255 ms, 256 dotazů, 36926 řádků"), { ms: 4255, rows: 36926, waited: null });
});

test("account deletions that keep failing are in the morning e-mail", async () => {
  const db = createD1();
  assert.deepEqual(await stuckAccountDeletions(db), []);
  db.sqlite.exec("CREATE TABLE account_deletions (user_id INTEGER PRIMARY KEY, requested_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)");
  assert.deepEqual(await stuckAccountDeletions(db), []);
  db.sqlite.exec("ALTER TABLE account_deletions ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0; ALTER TABLE account_deletions ADD COLUMN last_error TEXT; ALTER TABLE account_deletions ADD COLUMN retry_after TEXT;");
  db.sqlite.exec("INSERT INTO account_deletions (user_id, requested_at, attempts, last_error) VALUES (5, '2026-10-10 08:00:00', 4, 'User data database is offline'), (6, '2026-10-11 08:00:00', 1, 'timeout')");
  const stuck = await stuckAccountDeletions(db);
  assert.deepEqual(stuck.map(r => r.user_id), [5]);
  const text = opsReport([], null, "2026-10-15", null, stuck).text;
  assert.match(text, /Nedokončená smazání účtů/);
  assert.match(text, /- účet #5 smazaný 2026-10-10: 4× selhalo \(naposledy: User data database is offline\)/);
  assert.equal(opsReport([], null, "2026-10-15", null, []), null);
});

test("every morning: accounts and AI against what Pro brings in, with a proposal for each limit", async () => {
  const db = createD1();
  db.sqlite.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
  db.sqlite.exec("INSERT INTO users (id, email, created_at) VALUES (1, 'owner@example.com', '2026-10-01'), (2, 'paid@x.cz', '2026-10-01'), (3, 'free@x.cz', '2026-10-27'), (4, 'trial@x.cz', '2026-10-28'), (5, 'pilot@x.cz', '2026-10-01')");
  await ensureAiUsage(db);
  await ensureStoreColumns(db);
  const until = new Date(Date.now() + 86400000).toISOString();
  db.sqlite.prepare("INSERT INTO subscriptions (user_id, plan, valid_until, product_id, store_environment, free_trial) VALUES (2, 'ai', ?, 'health.aurin.app.pro.monthly', 'Production', 0), (4, 'ai', ?, 'health.aurin.app.pro.yearly', 'Production', 1)").run(until, until);
  db.sqlite.prepare("INSERT INTO subscriptions (user_id, plan, valid_until, product_id, store_environment, free_trial, offer_type) VALUES (5, 'ai', ?, 'health.aurin.app.pro.yearly', 'Production', 0, 3)").run(until);
  const add = db.sqlite.prepare("INSERT INTO ai_usage (user_id, day, feature, model, cost_usd) VALUES (?, ?, 'assistant', ?, ?)");
  add.run(1, "2026-10-28", "gpt-6-sol", 9);
  add.run(2, "2026-10-28", "gpt-6-sol", 1);
  add.run(3, "2026-10-28", "gpt-6-sol", 2);
  add.run(3, "2026-10-01", "carried-over", 0.5);
  const env = { DB: db, OWNER_EMAIL: "owner@example.com", AI_MONTHLY_LIMIT_USD: "6", AI_UNPAID_LIMIT_SHARE: "0.5" };
  const stats = await accountStats(env, "2026-10-28");
  assert.deepEqual([stats.accounts, stats.newWeek, stats.aiUsersWeek, stats.paidMonthly, stats.paidYearly, stats.gift, stats.trial], [4, 2, 2, 1, 0, 1, 1], "an offer code is the pilot or a gift, not revenue");
  assert.equal(stats.monthUsd, 3, "the owner and carried-over rows are not spending");
  assert.deepEqual(stats.nearCap, [], "an unpaid account at 83 % of its small brake is the brake working");
  db.sqlite.prepare("INSERT INTO ai_usage (user_id, day, feature, model, cost_usd) VALUES (5, '2026-10-28', 'assistant', 'gpt-6-sol', 5)").run();
  const pilot = await accountStats(env, "2026-10-28");
  assert.deepEqual(pilot.nearCap.map(({ cost, limit }) => ({ cost, limit })), [{ cost: 5, limit: 6 }], "a paying account (an offer code on the yearly product) at 83 % of the same brake");

  const limits = { monthly: 6, unpaidShare: 0.5, totalAlert: 10, totalLimit: 30 };
  const daily = accountsReport({ ...stats, nearCap: pilot.nearCap }, limits);
  assert.match(daily, /Platí: 1 \(měsíčně 1, ročně 0\), pilot a dárky 1, ve zkušebním týdnu 1/);
  assert.match(daily, /Pro vydělá asi 7\.80 \$ za měsíc, strop na účet 6\.00 \$, bez placení 3\.00 \$/);
  assert.doesNotMatch(daily, /pilot@x\.cz/, 'no e-mail addresses in the ops mail');
  assert.match(daily, /Návrhy\n- Účet #\d+ má za měsíc 5\.00 \$ z 6\.00 \$ \(83 %\)\. Jestli je to běžné používání, zvedni AI_MONTHLY_LIMIT_USD z 6\.00 \$ na 8\.00 \$/);
  const quiet = { ...stats, nearCap: [] };
  assert.match(accountsReport(quiet, limits), /Návrhy\n- Limity stačí, není potřeba nic měnit\./, "the numbers come every day, quiet or not");
  const grouped = accountsReport({ ...quiet, groups: [{ grp: "paid", cost_usd: 1.2, brake_usd: 10 }, { grp: "free", cost_usd: 4, brake_usd: 5 }] }, limits);
  assert.match(grouped, /AI včera podle skupin: platící 1\.20 \$ z 10\.00 \$, bez nákupu 4\.00 \$ z 5\.00 \$/);
  assert.match(grouped, /Skupina „bez nákupu“ včera vyčerpala 80 % své denní pojistky/);
  assert.match(accountsReport({ ...quiet, monthUsd: 10 }, limits), /AI tento měsíc vyjde asi na 11\.07 \$, víc, než Pro vydělá \(7\.80 \$ za 1 platících\)\. Sniž COACH_WEEKLY_MESSAGES/);
  assert.match(accountsReport({ ...quiet, totalYesterdayUsd: 22 }, limits), /Včera padlo 73 % denní brzdy pro všechny\. Než AI vypne všem, zvedni AI_TOTAL_DAILY_LIMIT_USD na 45\.00 \$ a AI_TOTAL_DAILY_ALERT_USD na 15\.00 \$/);
  assert.match(accountsReport({ ...quiet, accounts: 18 }, limits), /Účtů je 18 z 20 testerů/);
});

test("the morning e-mail says where yesterday's barcode scans were found and what went to Open Food Facts", () => {
  const rows = [
    { kind: "barcode", service: "saved", count: 2 }, { kind: "barcode", service: "world", count: 5 },
    { kind: "barcode", service: "off-live", count: 1 }, { kind: "barcode", service: "missing", count: 2 },
    { kind: "off-share", service: "sent", count: 1 }, { kind: "off-share", service: "exists", count: 1 }
  ];
  const { text, html } = opsReport(rows, null, "2026-11-05");
  assert.match(text, /Čárové kódy včera\n- 10 skenů: uložené u nás 2, světový katalog 5, živě z Open Food Facts 1, nenalezeno 2 \(20 %\)/);
  assert.match(text, /Schválené potraviny do Open Food Facts: přidáno 1, už tam hodnoty měly 1/);
  assert.match(html, /Čárové kódy včera/);
  assert.match(html, /• 10 skenů/);
  assert.equal(opsReport([], null, "2026-11-05"), null, "no scans, no e-mail");
});

test("a slow request keeps the day's slowest message, other kinds the last one", async () => {
  const db = createD1();
  await recordOpsEvent(db, "slow", "GET /app/api/coach/pick", "4000 ms, 10 dotazů, 5 řádků");
  await recordOpsEvent(db, "slow", "GET /app/api/coach/pick", "10023 ms, 430 dotazů, 21177 řádků; čekání: AI 4905 ms");
  await recordOpsEvent(db, "slow", "GET /app/api/coach/pick", "3500 ms, 8 dotazů, 4 řádků");
  // A night job is flagged for its rows: the run that read the most stays.
  await recordOpsEvent(db, "slow", "cron sync", "900 ms, 5 dotazů, 5000000 řádků");
  await recordOpsEvent(db, "slow", "cron sync", "8000 ms, 450 dotazů, 20000 řádků");
  await recordOpsEvent(db, "sync", "whoop", "first");
  await recordOpsEvent(db, "sync", "whoop", "second");
  const rows = db.sqlite.prepare("SELECT kind, count, last_message FROM ops_events ORDER BY kind, service").all().map(r => ({ ...r }));
  assert.deepEqual(rows, [
    { kind: "slow", count: 3, last_message: "10023 ms, 430 dotazů, 21177 řádků; čekání: AI 4905 ms" },
    { kind: "slow", count: 2, last_message: "900 ms, 5 dotazů, 5000000 řádků" },
    { kind: "sync", count: 2, last_message: "second" }
  ]);
});

test("the month line measures each account against its own cap: an unpaid one at 1.25 USD shows blocked, the owner the paid one", async () => {
  const db = createD1();
  db.sqlite.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP)");
  db.sqlite.exec("INSERT INTO users (id, email, created_at) VALUES (1, 'owner@example.com', '2026-10-01 08:00:00'), (6, 'tester@x.cz', '2026-10-01 08:00:00'), (9, 'pro@x.cz', '2026-10-01 08:00:00')");
  await ensureAiUsage(db);
  await ensureStoreColumns(db);
  db.sqlite.prepare("INSERT INTO subscriptions (user_id, plan, valid_until, product_id, store_environment, free_trial, testflight) VALUES (1, 'free', NULL, NULL, NULL, 0, 1), (6, 'free', NULL, NULL, NULL, 0, 1), (9, 'ai', '2026-12-31T00:00:00Z', 'pro.monthly', 'Production', 0, 0)").run();
  const add = db.sqlite.prepare("INSERT INTO ai_usage (user_id, day, feature, model, cost_usd) VALUES (?, '2026-11-23', 'assistant', 'gpt', ?)");
  add.run(1, 1.32); add.run(6, 1.32); add.run(9, 1.32);
  const env = { DB: db, OWNER_EMAIL: "owner@example.com", AI_MONTHLY_LIMIT_USD: "5", AI_UNPAID_LIMIT_USD: "1.25", AI_UNPAID_LIMIT_SHARE: "0.5" };
  const { rows, month } = await aiData(env, "2026-11-23", Date.parse("2026-11-24T06:00:00Z"));
  const report = opsReport([], null, "2026-11-23", aiSummary(rows, month, 5));
  assert.match(report.text, /Účet #6, TestFlight 1\.32 \$ \(106 % z 1\.25 \$, AI zablokované\)/);
  assert.match(report.html, /Účet #6, TestFlight má za měsíc 106 % stropu AI/);
  assert.match(report.text, /Ty 1\.32 \$ \(26 %\)/, "the owner has a paying account's cap");
});

test("a burst of slow and failed requests is one write a route, with every request counted and the slowest kept", async () => {
  const db = createD1(), ends = [];
  let writes = 0, clock = 0;
  const prepare = db.prepare;
  db.prepare = sql => { if (/INSERT INTO ops_events/.test(sql)) writes++; return prepare(sql); };
  const wait = () => new Promise(resolve => ends.push(resolve)), options = { wait, now: () => clock };
  const first = countOpsEvent(db, "slow", "GET /a", "2000 ms", options);
  // A later request does not wait for the first one's write.
  for (const ms of [9000, 3000]) await countOpsEvent(db, "slow", "GET /a", `${ms} ms`, options);
  await countOpsEvent(db, "server", "GET /a", "boom", options);
  assert.equal(ends.length, 1);
  ends[0](); await first;
  const rows = () => db.sqlite.prepare("SELECT kind,service,count,last_message FROM ops_events ORDER BY kind").all().map(r => Object.values(r).join("|"));
  assert.deepEqual(rows(), ["server|GET /a|1|boom", "slow|GET /a|3|9000 ms"]);
  assert.equal(writes, 2);
  // A request cut off while it waited: the next one after a while writes its events too.
  countOpsEvent(db, "server", "GET /b", "lost", options);
  clock = OPS_EVENT_WAIT_MS * 11;
  const next = countOpsEvent(db, "server", "GET /b", "found", options);
  assert.equal(ends.length, 3);
  ends[2](); await next;
  assert.ok(rows().includes("server|GET /b|2|found"));
});

test("a busy database is asked again, so a burst's counts are not lost", async () => {
  const db = createD1(), prepare = db.prepare;
  let refused = 0;
  await recordOpsEvent(db, "server", "GET /a", "first");
  db.prepare = sql => { const statement = prepare(sql); return /INSERT INTO ops_events/.test(sql) && refused++ === 0 ? { bind: () => ({ run: async () => { throw new Error("D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window."); } }) } : statement; };
  await countOpsEvent(db, "server", "GET /a", "second", { wait: async () => {} });
  assert.equal(db.sqlite.prepare("SELECT count FROM ops_events").get().count, 2);
});
