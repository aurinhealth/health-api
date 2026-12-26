import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { scopedDb, PERSONAL_TABLES } from "../src/tenancy.js";
import { consentStatus, saveConsent, CONSENT_VERSION, AI_CONSENT_VERSION } from "../src/consent.js";
import { assertAIAccess, subscriptionStatus } from "../src/subscription.js";
import { serverSource } from "./helpers/server-source.mjs";

const migration = readFileSync(new URL("../migrations/0013_cookbook_and_consents.sql", import.meta.url), "utf8");
function setup({ owner = false } = {}) {
  const raw = createD1();
  raw.sqlite.exec(migration);
  return { raw, env: { DB: scopedDb(raw, 2), USER_ID: 2, USER_IS_OWNER: owner, CONSENT_REQUIRED: true } };
}

test("nothing is allowed before the user consents", async () => {
  const { env } = setup();
  const status = await consentStatus(env);
  assert.equal(status.needed, true);
  assert.equal(status.health, null);
  assert.equal(status.aiAllowed, false);
});

test("health consent is recorded with its version; AI stays off unless chosen", async () => {
  const { raw, env } = setup();
  const { consent } = await saveConsent(env, { health: true, ai: false });
  assert.equal(consent.needed, false);
  assert.equal(consent.health.version, CONSENT_VERSION);
  assert.ok(Date.parse(consent.health.grantedAt));
  assert.equal(consent.aiAllowed, false);
  assert.equal(raw.sqlite.prepare("SELECT COUNT(*) n FROM user_consents WHERE user_id=2 AND kind='health'").get().n, 1);
});

test("AI consent can be given and taken back; the withdrawal is kept", async () => {
  const { raw, env } = setup();
  await saveConsent(env, { health: true });
  assert.equal((await saveConsent(env, { ai: true })).consent.aiAllowed, true);
  assert.equal((await saveConsent(env, { ai: false })).consent.aiAllowed, false);
  assert.ok(raw.sqlite.prepare("SELECT withdrawn_at FROM user_consents WHERE user_id=2 AND kind='ai'").get().withdrawn_at);
  assert.equal((await saveConsent(env, { ai: true })).consent.aiAllowed, true);
});

test("a new health text asked again: AI holds only when its box is ticked again", async () => {
  const { env } = setup();
  await saveConsent(env, { health: true, ai: true });
  assert.equal((await saveConsent(env, { health: true, ai: false })).consent.aiAllowed, false);
  const { consent } = await saveConsent(env, { health: true, ai: true });
  assert.equal(consent.aiAllowed, true);
  assert.equal(consent.ai.version, AI_CONSENT_VERSION);
});

test("health consent cannot be refused here, and AI needs it first", async () => {
  const { env } = setup();
  await assert.rejects(saveConsent(env, { ai: true }), /Nejdřív/);
  await assert.rejects(saveConsent(env, { health: false }), /Soukromí a data/);
  await assert.rejects(saveConsent(env, {}), /Chybí/);
});

test("an older version of the health text asks again", async () => {
  const { raw, env } = setup();
  raw.sqlite.exec("INSERT INTO user_consents VALUES (2,'health','2020-01-01','2020-01-01T00:00:00Z',NULL)");
  const status = await consentStatus(env);
  assert.equal(status.needed, true);
  assert.equal(status.health.version, "2020-01-01");
});

test("AI for a user runs only with their AI consent; the owner's until he turns it off", async () => {
  const { env } = setup();
  await saveConsent(env, { health: true });
  await assert.rejects(assertAIAccess(env), e => e.status === 403 && e.consent === true);
  assert.equal((await subscriptionStatus(env)).aiAccess, false);
  await saveConsent(env, { ai: true });
  await assertAIAccess(env);
  const owner = setup({ owner: true }).env;
  await assertAIAccess(owner);
  await saveConsent(owner, { health: true, ai: false });
  await assert.rejects(assertAIAccess(owner), e => e.consent === true);
});

test("with the paywall on, a free AI feature needs only the consent, the rest Pro", async () => {
  const { env } = setup();
  const paid = { ...env, AI_PAYWALL_ENABLED: "true" };
  await saveConsent(env, { health: true });
  await assert.rejects(assertAIAccess(paid, "technique"), e => e.status === 403 && e.consent === true, "no consent: not even a free feature");
  await saveConsent(env, { ai: true });
  await assertAIAccess(paid, "technique");
  await assert.rejects(assertAIAccess(paid, "assistant"), e => e.status === 402);
  await assert.rejects(assertAIAccess(paid), e => e.status === 402, "no feature named: Pro");
});

test("a Pro feature offers Pro before it asks for the AI consent; free and trial ones ask for the consent first", async () => {
  const outcome = async (pro, ai, feature) => {
    const { env } = setup();
    // The pilot (paywall off) gives everyone Pro, the same plan 'ai' as a purchase.
    const user = pro ? env : { ...env, AI_PAYWALL_ENABLED: "true" };
    await saveConsent(env, { health: true, ai });
    return assertAIAccess(user, feature).then(() => "runs", e => e.consent ? `consent ${e.status}` : `pro ${e.status}`);
  };
  for (const feature of ["assistant", "week-plan", null]) {
    assert.equal(await outcome(true, true, feature), "runs", String(feature));
    assert.equal(await outcome(true, false, feature), "consent 403", String(feature));
    assert.equal(await outcome(false, true, feature), "pro 402", String(feature));
    assert.equal(await outcome(false, false, feature), "pro 402", `${feature}: no consent asked for what it cannot run`);
  }
  for (const feature of ["technique", "food-photo"]) for (const pro of [true, false]) {
    assert.equal(await outcome(pro, true, feature), "runs", feature);
    assert.equal(await outcome(pro, false, feature), "consent 403", feature);
  }
});

test("the owner is not asked; he runs the app", async () => {
  const { env } = setup({ owner: true });
  const status = await consentStatus(env);
  assert.equal(status.needed, false);
  assert.equal(status.aiAllowed, true);
});

test("consents are personal data: exported and deleted with the account", () => {
  assert.ok("user_consents" in PERSONAL_TABLES);
});


test("the consent gate fails closed: any env with a database needs consent, whether or not it says CONSENT_REQUIRED", async () => {
  const { raw } = setup();
  const unmarked = { DB: scopedDb(raw, 2), USER_ID: 2 };
  assert.equal((await subscriptionStatus(unmarked)).aiAccess, false);
  await assert.rejects(assertAIAccess(unmarked), e => e.status === 403 && e.consent === true);
  // An anonymous request (no user database, the raw one at hand) is closed too.
  assert.equal((await subscriptionStatus({ DB: null, RAW_DB: raw })).aiAccess, false);
  // The owner has consent until he turns it off; a bare env without any database (tests, scripts) is not a user.
  assert.equal((await subscriptionStatus({ ...unmarked, USER_IS_OWNER: true })).aiAccess, true);
  assert.equal((await subscriptionStatus({ OPENAI_API_KEY: "sk" })).aiAccess, true);
});

test("an AI consent stores the AI text's own version; it does not ask for health again", async () => {
  const { AI_CONSENT_VERSION } = await import("../src/consent.js");
  const { env } = setup();
  await saveConsent(env, { health: true, ai: true });
  const c = await consentStatus(env);
  assert.equal(c.ai.version, AI_CONSENT_VERSION);
  assert.equal(c.health.version, CONSENT_VERSION);
  assert.equal(c.needed, false);
  assert.equal(c.aiAllowed, true);
});

test("product news e-mails: not asked, then yes or no, and health pause leaves the choice alone", async () => {
  const { raw, env } = setup();
  assert.equal((await consentStatus(env)).productEmails, null);
  assert.equal((await saveConsent(env, { health: true, ai: false, productEmails: true })).consent.productEmails, true);
  assert.equal((await saveConsent(env, { productEmails: false })).consent.productEmails, false);
  assert.ok(raw.sqlite.prepare("SELECT withdrawn_at FROM user_consents WHERE user_id=2 AND kind='product_emails'").get().withdrawn_at);
  assert.equal((await saveConsent(env, { productEmails: true })).consent.productEmails, true);
  await assert.rejects(saveConsent(env, { productEmails: "yes" }));
});

// The history of consents (security test 2026-12-23, P1 and P2).
const history = readFileSync(new URL("../migrations/0043_consent_events.sql", import.meta.url), "utf8");
const events = raw => raw.sqlite.prepare("SELECT kind, action, version, source FROM consent_events WHERE user_id=2 ORDER BY id").all().map(e => ({ ...e }));
const pause = async () => new Promise(resolve => setTimeout(resolve, 3));

test("every consent given, taken back and given again stays in the history", async () => {
  const { raw, env } = setup();
  raw.sqlite.exec(history);
  await saveConsent(env, { health: true, ai: true }); await pause();
  await saveConsent(env, { ai: false }); await pause();
  await saveConsent(env, { ai: false }); await pause();
  await saveConsent(env, { ai: true, aiText: "2026-12-23" });
  assert.deepEqual(events(raw).map(e => `${e.kind} ${e.action} ${e.version}`), [
    `health given ${CONSENT_VERSION}`, `ai given ${AI_CONSENT_VERSION}`, `ai withdrawn ${AI_CONSENT_VERSION}`, "ai given 2026-12-23"
  ]);
  await saveConsent(env, { ai: true, aiText: "2026-12-23" });
  assert.equal(events(raw).length, 4, "the same choice again adds nothing");
  assert.ok(events(raw).every(e => e.source === "change"));
  assert.throws(() => raw.sqlite.exec("UPDATE consent_events SET at='2020-01-01'"), /never changed/);
});

test("a consent refused from the start is no consent given", async () => {
  const { raw, env } = setup();
  raw.sqlite.exec(history);
  await saveConsent(env, { health: true, ai: false, productEmails: false });
  assert.deepEqual(events(raw).map(e => `${e.kind} ${e.action}`), ["health given", "ai withdrawn", "product_emails withdrawn"]);
});

test("the history starts from the state kept so far, once", () => {
  const { raw } = setup();
  raw.sqlite.exec(`INSERT INTO user_consents VALUES (2,'health','2026-10-11','2026-10-12T08:00:00Z',NULL),
    (2,'ai','2026-10-11','2026-10-12T08:00:00Z','2026-11-01T08:00:00Z'), (2,'product_emails','2026-11-25','2026-11-26T08:00:00Z','2026-11-26T08:00:00Z')`);
  raw.sqlite.exec(history);
  raw.sqlite.exec(history);
  assert.deepEqual(events(raw).map(e => `${e.kind} ${e.action} ${e.source}`), ["health given before", "ai given before_unsure", "ai withdrawn before", "product_emails withdrawn before"]);
});

test("the AI consent is kept under the text the app showed", async () => {
  const { env } = setup();
  assert.equal((await saveConsent(env, { health: true, ai: true })).consent.ai.version, "2026-11-10", "builds that say nothing show the older text");
  assert.equal((await saveConsent(env, { ai: true, aiText: "2026-12-23" })).consent.ai.version, "2026-12-23");
  assert.equal((await saveConsent(env, { ai: true, aiText: "2099-01-01" })).consent.ai.version, "2026-11-10");
});

test("the history is exported, kept while health data is paused and deleted with the account", async () => {
  const { PAUSE_DELETE_ORDER } = await import("../src/health-pause.js");
  const { purgeUserData } = await import("../src/account-data.js");
  assert.ok("consent_events" in PERSONAL_TABLES);
  assert.ok(!PAUSE_DELETE_ORDER.includes("consent_events"));
  const { raw, env } = setup();
  raw.sqlite.exec(history);
  await saveConsent(env, { health: true });
  await purgeUserData(env.DB, 2);
  assert.deepEqual(events(raw), []);
});

test("the health consent is kept under the text the app showed, and either text holds", async () => {
  const { env } = setup();
  const older = (await saveConsent(env, { health: true })).consent;
  assert.deepEqual([older.health.version, older.needed], [CONSENT_VERSION, false]);
  const newer = (await saveConsent(env, { health: true, healthText: "2026-12-23" })).consent;
  assert.deepEqual([newer.health.version, newer.needed], ["2026-12-23", false]);
});

test("an AI consent refused twice before the history began is never shown as surely given", () => {
  const { raw } = setup();
  raw.sqlite.exec("INSERT INTO user_consents VALUES (2,'ai','2026-11-10','2026-12-01T08:00:00Z','2026-12-05T08:00:00Z')");
  raw.sqlite.exec(history);
  assert.ok(!events(raw).some(e => e.action === "given" && e.source !== "before_unsure"));
});
