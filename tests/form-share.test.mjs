import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb, PERSONAL_TABLES } from "../src/tenancy.js";
import { consentStatus, saveConsent, FORM_SHARE_VERSION } from "../src/consent.js";
import { parseFormShare, saveFormShare, deleteFormShares, tidyFormShares, KEEP_DAYS, PER_DAY } from "../src/form-share.js";
import { KEPT_TABLES } from "../src/health-pause.js";

const migration = readFileSync(new URL("../migrations/0013_cookbook_and_consents.sql", import.meta.url), "utf8");
const frame = t => [t, ...Array.from({ length: 30 }, (_, i) => i % 7 === 0 ? null : 0.123456)];
const set = (extra = {}) => ({
  exercise: "Lat pulldown", move: "pulldown", app: "1.1.2 (700)", lens: "wide", view: "side", aspect: 0.5625, countedOnly: false,
  byHand: true, reps: [{ start: 1, peak: 2.04999, end: 3, ok: true, value: 30 }], frames: [frame(0), frame(0.066)], ...extra
});
function setup() {
  const raw = createD1();
  raw.sqlite.exec(migration);
  return { raw, env: { DB: scopedDb(raw, 2), USER_ID: 2, USER_IS_OWNER: false } };
}

test("only known fields are kept and numbers are rounded", () => {
  const p = parseFormShare(set({ note: "my knee hurts", name: "Petr", logged: { reps: 10, kg: 42.5 }, exercise: " Lat\u202e pulldown\u0007 " }));
  assert.equal(p.exercise, "Lat pulldown");
  assert.deepEqual(Object.keys(p.summary).sort(), ["app", "aspect", "byHand", "countedOnly", "lens", "move", "reps", "view"]);
  assert.equal(p.summary.app, "1.1.2 (700)");
  assert.equal(parseFormShare(set({ move: "<img>", app: "=HYPERLINK(1)", lens: "tele", view: "top" })).summary.move, null);
  assert.deepEqual((({ app, lens, view }) => [app, lens, view])(parseFormShare(set({ app: "=HYPERLINK(1)", lens: "tele", view: "top" })).summary), [null, null, null]);
  assert.equal(p.summary.reps[0].peak, 2.05);
  assert.equal(p.frames[0][2], 0.123);
  assert.equal(p.frames[0][1], null);
});

test("a broken set is refused", () => {
  assert.throws(() => parseFormShare(set({ exercise: "" })));
  assert.throws(() => parseFormShare(set({ frames: [] })));
  assert.throws(() => parseFormShare(set({ frames: [[0, 1, 2]] })));
  assert.throws(() => parseFormShare(set({ frames: [frame("now")] })));
  assert.throws(() => parseFormShare(set({ frames: [[0, ...Array.from({ length: 30 }, () => "x")]] })));
  assert.throws(() => parseFormShare(set({ reps: [{ start: 1 }] })));
  assert.throws(() => parseFormShare(set({ frames: Array.from({ length: 3001 }, (_, i) => frame(i / 30)) })));
});

test("sharing is off until asked; yes and no are both remembered", async () => {
  const { env } = setup();
  assert.equal((await consentStatus(env)).formShare, null);
  await assert.rejects(saveConsent(env, { formShare: true }), "the health consent comes first");
  await saveConsent(env, { health: true });
  assert.equal((await saveConsent(env, { formShare: true })).consent.formShare, true);
  assert.equal((await saveConsent(env, { formShare: false })).consent.formShare, false);
  await assert.rejects(saveConsent(env, { formShare: "yes" }));
});

test("sets are stored per user, and taking the consent back deletes them", async () => {
  const { raw, env } = setup();
  const other = scopedDb(raw, 3);
  await saveConsent(env, { health: true, formShare: true });
  await saveFormShare(env.DB, set());
  await saveFormShare(env.DB, set());
  await saveFormShare(other, set());
  const count = id => raw.sqlite.prepare("SELECT COUNT(*) n FROM form_shares WHERE user_id=?").get(id).n;
  assert.equal(count(2), 2);
  const row = raw.sqlite.prepare("SELECT * FROM form_shares WHERE user_id=2").get();
  assert.equal(JSON.parse(row.summary_json).byHand, true);
  assert.equal(JSON.parse(row.frames_json).length, 2);
  await saveConsent(env, { formShare: false });
  assert.equal(count(2), 0);
  assert.equal(count(3), 1, "another user's sets stay");
});

test("old sets go and a day has a limit", async () => {
  const { raw, env } = setup();
  const old = new Date(Date.now() - (KEEP_DAYS + 2) * 86400000);
  await saveFormShare(env.DB, set(), old);
  await saveFormShare(env.DB, set());
  assert.equal(raw.sqlite.prepare("SELECT COUNT(*) n FROM form_shares WHERE user_id=2").get().n, 1);
  for (let i = 1; i < PER_DAY; i++) await saveFormShare(env.DB, set());
  await assert.rejects(saveFormShare(env.DB, set()), error => error.limit === true);
});

test("deleting before anything was shared is fine", async () => {
  const { env } = setup();
  await deleteFormShares(env.DB);
});

test("shared sets are personal data: deleted with the account and when health data is paused", () => {
  assert.ok(PERSONAL_TABLES.form_shares);
  assert.equal(KEPT_TABLES.has("form_shares"), false);
});

test("a yes to an older text asks again", async () => {
  const { raw, env } = setup();
  await saveConsent(env, { health: true, formShare: true });
  raw.sqlite.prepare("UPDATE user_consents SET version='2026-01-01' WHERE kind='form_share'").run();
  assert.equal((await consentStatus(env)).formShare, null);
  assert.equal((await saveConsent(env, { formShare: true })).consent.formShare, true);
  assert.equal(raw.sqlite.prepare("SELECT version FROM user_consents WHERE kind='form_share'").get().version, FORM_SHARE_VERSION);
});

test("the nightly tidy drops old sets, and all of them when sharing is off", async () => {
  const { raw, env } = setup();
  const count = () => raw.sqlite.prepare("SELECT COUNT(*) n FROM form_shares WHERE user_id=2").get().n;
  await tidyFormShares(env.DB, true);
  await saveFormShare(env.DB, set());
  raw.sqlite.prepare("UPDATE form_shares SET created_at=?").run(new Date(Date.now() - (KEEP_DAYS + 1) * 86400000).toISOString());
  await saveFormShare(scopedDb(raw, 3), set());
  raw.sqlite.prepare("INSERT INTO form_shares(user_id,created_at,exercise,summary_json,frames_json) VALUES(2,?,'x','{}','[]')").run(new Date().toISOString());
  assert.equal(count(), 2);
  await tidyFormShares(env.DB, true);
  assert.equal(count(), 1, "only the old one went");
  await tidyFormShares(env.DB, false);
  assert.equal(count(), 0);
  assert.equal(raw.sqlite.prepare("SELECT COUNT(*) n FROM form_shares WHERE user_id=3").get().n, 1);
});

test("pausing health data takes the sharing back, and never invents a refusal", () => {
  const source = readFileSync(new URL("../src/health-pause.js", import.meta.url), "utf8");
  assert.match(source, /UPDATE user_consents SET withdrawn_at = \? WHERE user_id = \? AND kind = 'form_share' AND withdrawn_at IS NULL/);
});

test("the route takes a set only from a tester who said yes", async () => {
  const { handleGymToolsApi } = await import("../src/routes-gym.js");
  const { raw, env } = setup();
  const origin = "https://staging.aurin.health";
  const send = async (body, e = env, from = origin) => {
    const url = new URL(origin + "/app/api/gym/form/share");
    const request = new Request(url, { method: "POST", headers: { Origin: from, "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
    const response = await handleGymToolsApi(request, e, {}, url, { signedIn: true, user: { id: 2, email: "t@test.aurin.health" } }, {});
    return { status: response.status, body: await response.json() };
  };
  const count = () => raw.sqlite.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name='form_shares'").get().n && raw.sqlite.prepare("SELECT COUNT(*) n FROM form_shares").get().n;
  assert.equal((await send(set(), env, "https://evil.example")).status, 403);
  assert.equal((await send(set())).status, 403, "not a tester");
  env.USER_EMAIL = "t@test.aurin.health";
  env.PRO_TESTER_EMAILS = "a@test.aurin.health, t@test.aurin.health";
  assert.equal((await send(set())).status, 403, "no consent yet");
  assert.equal(count(), 0);
  await saveConsent(env, { health: true, formShare: true });
  const ok = await send(set());
  assert.equal(ok.status, 200);
  assert.equal(count(), 1);
  assert.equal((await send("x".repeat(700_001))).status, 413);
  const bad = await send({ frames: "no" });
  assert.equal(bad.status, 400);
  await saveConsent(env, { formShare: false });
  assert.equal((await send(set())).status, 403);
  assert.equal(count(), 0);
});

test("the export reads shared sets in small pages", async () => {
  const { exportPages } = await import("../src/account-data.js");
  const { raw, env } = setup();
  await saveConsent(env, { health: true, formShare: true });
  for (let i = 0; i < 23; i++) await saveFormShare(env.DB, set());
  const pages = [];
  for await (const page of exportPages(env.DB, 2)) if (page.table === "form_shares") pages.push(page.rows.length);
  assert.deepEqual(pages, [10, 10, 3]);
});
