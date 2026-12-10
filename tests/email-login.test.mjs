import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createD1 } from "./helpers/d1.mjs";
import { handleEmailLogin, sendCode, testLoginCode, codesPerDay, openCodesPerDay, networkCodesPerDay } from "../src/email-login.js";
import { emailConfigured, emailSender, signInCodeEmail, passkeyAddedEmail, emailChangedEmail } from "../src/email-sender.js";
import { withTimeZone } from "../src/user-time.js";
import { ensureTenancy, inviteUser, signInEmailUser, setUserDisabled, _resetTenancyForTest } from "../src/tenancy.js";
import { resolvePrincipal, handleSignOutEverywhere, isPublicPath } from "../src/dashboard-auth.js";

const ORIGIN = "https://aurin.health";
// The owner's notice at half the day's codes (email-login.js warnAtHalf) is kept apart from the codes.
const halfWarnings = [];
const MIGRATION = ["0014_passkeys_email_codes.sql", "0027_email_code_limits.sql"].map(name => readFileSync(new URL("../migrations/" + name, import.meta.url), "utf8")).join("\n");

async function setup(extra = {}) {
  _resetTenancyForTest();
  const sent = [];
  const env = { SESSION_SECRET: "test-secret-key", OWNER_EMAIL: "owner@example.com", DB: createD1(), EMAIL: { send: async message => { (/polovina kódů/.test(message.subject) ? halfWarnings : sent).push(message); return { messageId: "m" + sent.length }; } }, EMAIL_FROM: "noreply@aurin.health", ...extra };
  await ensureTenancy(env.DB, env);
  env.DB.sqlite.exec(MIGRATION);
  return { env, sent };
}
const request = (path, body, { origin = ORIGIN, lang, ip, cookie } = {}) => new Request(ORIGIN + path, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", ...(lang ? { "X-Interface-Language": lang } : {}), ...(ip ? { "CF-Connecting-IP": ip } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
async function start(env, email, options) {
  const pending = [];
  const response = await handleEmailLogin(request("/auth/email/start", { email }, options), env, "/auth/email/start", { waitUntil: p => pending.push(p) });
  await Promise.all(pending);
  return response;
}
const verify = (env, email, code, options) => handleEmailLogin(request("/auth/email/verify", { email, code }, options), env, "/auth/email/verify");
// What a browser or URLSession sends to `path` of a Set-Cookie: the name=value when its Path covers it.
const sentTo = (setCookie, path) => {
  const cookiePath = /;\s*Path=([^;]*)/i.exec(setCookie)?.[1] || "/";
  return path === cookiePath || path.startsWith(cookiePath.endsWith("/") ? cookiePath : cookiePath + "/") ? setCookie.split(";")[0] : "";
};
const codeIn = message => message.text.match(/\b(\d{6})\b/)[1];
// Runs `work` as if the clock showed `time` (the handlers read Date.now()).
async function at(time, work) {
  const real = Date.now;
  Date.now = () => time;
  try { return await work(); } finally { Date.now = real; }
}
async function quietly(work) {
  const original = console.warn;
  console.warn = () => {};
  try { return await work(); } finally { console.warn = original; }
}

test("e-mail sign-in stays off until the binding and the sender address exist", async () => {
  assert.equal(emailConfigured({}), false);
  assert.equal(emailConfigured({ EMAIL: { send() {} } }), false);
  assert.equal(emailConfigured({ EMAIL: { send() {} }, EMAIL_FROM: "not an address" }), false);
  assert.equal(emailConfigured({ EMAIL_FROM: "noreply@aurin.health" }), false);
  assert.equal(emailConfigured({ EMAIL: { send() {} }, EMAIL_FROM: " noreply@aurin.health " }), true);
  assert.equal(emailSender({ EMAIL_FROM: " noreply@aurin.health " }), "noreply@aurin.health");
  const { env } = await setup({ EMAIL_FROM: "" });
  assert.equal((await start(env, "owner@example.com")).status, 404);
  assert.equal(await handleEmailLogin(request("/auth/google", {}), env, "/auth/google"), null);
});

test("the sign-in screen learns whether e-mail sign-in is on (the test server sends none)", async () => {
  assert.equal(isPublicPath("/auth/email"), true);
  const ask = env => handleEmailLogin(new Request(ORIGIN + "/auth/email"), env, "/auth/email");
  const off = await setup({ EMAIL_FROM: "" });
  assert.deepEqual(await (await ask(off.env)).json(), { enabled: false });
  const on = await setup();
  const response = await ask(on.env);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(await response.json(), { enabled: true });
});

test("an invited address gets a code and signs in with it once", async () => {
  const { env, sent } = await setup();
  await inviteUser(env.DB, "friend@example.com", 1);
  const response = await start(env, " Friend@Example.com ");
  assert.deepEqual(await response.json(), { status: "ok" });
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "friend@example.com");
  assert.deepEqual(sent[0].from, { email: "noreply@aurin.health", name: "Aurin" });
  const code = codeIn(sent[0]);
  assert.match(sent[0].subject, new RegExp("^" + code + " je tvůj kód"));
  assert.match(sent[0].html, new RegExp(code));
  // Only a keyed hash is stored, never the code itself.
  const row = env.DB.sqlite.prepare("SELECT * FROM email_login_codes").get();
  assert.ok(row.code_hash && !JSON.stringify(row).includes(code));

  const login = await verify(env, "friend@example.com", code.slice(0, 3) + " " + code.slice(3));
  assert.equal(login.status, 200);
  const cookie = login.headers.get("Set-Cookie").split(";")[0];
  const principal = await resolvePrincipal(new Request(ORIGIN + "/app", { headers: { Cookie: cookie } }), env);
  const user = env.DB.sqlite.prepare("SELECT id, role, last_login_at FROM users WHERE email = 'friend@example.com'").get();
  // Signing in counts as activity: accounts unused for two years are deleted by last_login_at.
  assert.ok(user.last_login_at);
  assert.deepEqual(principal, { kind: "user", userId: user.id, epoch: 0 });
  assert.equal(user.role, "user");
  assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM user_invites").get().n, 0, "the invitation is used up");
  assert.equal((await verify(env, "friend@example.com", code)).status, 400, "a code works once");
});

test("addresses without access get the same answer and no e-mail", async () => {
  const { env, sent } = await setup();
  await inviteUser(env.DB, "blocked@example.com", 1);
  const blocked = await signInEmailUser(env.DB, env, "blocked@example.com");
  await setUserDisabled(env.DB, env, blocked.id, true);
  for (const email of ["stranger@example.com", "blocked@example.com"]) {
    const response = await start(env, email);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
  }
  assert.equal(sent.length, 0);
  assert.equal(env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM email_login_codes").get().n, 0);
  assert.equal((await verify(env, "stranger@example.com", "123456")).status, 400);
  assert.equal((await start(env, "not-an-email")).status, 400);
  assert.equal((await start(env, "owner@example.com", { origin: "https://evil.example" })).status, 403);
});

test("the owner signs in by code as the admin, in the language of the app", async () => {
  const { env, sent } = await setup();
  await start(env, "owner@example.com", { lang: "en" });
  assert.match(sent[0].subject, /^\d{6} is your Aurin sign-in code$/);
  assert.match(sent[0].html, /<html lang="en">/);
  const response = await verify(env, "owner@example.com", codeIn(sent[0]));
  assert.equal(response.status, 200);
  assert.equal(env.DB.sqlite.prepare("SELECT role FROM users WHERE email = 'owner@example.com'").get().role, "admin");
});

test("five wrong tries use the code up", async () => {
  const { env, sent } = await setup();
  await start(env, "owner@example.com");
  const code = codeIn(sent[0]), wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await (await verify(env, "owner@example.com", wrong)).json()).message, "Kód nesedí nebo už neplatí. Zkontroluj ho, nebo si nech poslat nový.");
  const late = await verify(env, "owner@example.com", code);
  assert.equal(late.status, 400, "the right code is refused after five wrong tries");
  assert.equal((await verify(env, "owner@example.com", "12345")).status, 400);
});

test("a wrong code gets the same answer whether or not a code was sent", async () => {
  const { env, sent } = await setup();
  await start(env, "owner@example.com");
  const wrong = codeIn(sent[0]) === "000000" ? "111111" : "000000";
  const issued = await verify(env, "owner@example.com", wrong), none = await verify(env, "nobody@example.com", wrong);
  assert.equal(issued.status, none.status);
  assert.equal((await issued.json()).message, (await none.json()).message);
});

test("codes expire after ten minutes", async () => {
  const { env, sent } = await setup();
  await start(env, "owner@example.com");
  env.DB.sqlite.exec("UPDATE email_login_codes SET expires_at = expires_at - 601");
  assert.equal((await verify(env, "owner@example.com", codeIn(sent[0]))).status, 400);
});

test("an address gets at most one code a minute and ten a day", async () => {
  const { env, sent } = await setup();
  const now = Date.parse("2026-10-07T08:00:00Z");
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now }), true);
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now: now + 30_000 }), false);
  for (let i = 1; i < 10; i++) assert.equal(await sendCode(env, "owner@example.com", "cs", { now: now + i * 61_000 }), true);
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now: now + 11 * 61_000 }), false, "the eleventh code of the day");
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now: Date.parse("2026-10-08T00:01:00Z") }), true, "a new day");
  assert.equal(sent.length, 11);
  // A new code replaces the old one and resets the tries.
  const latest = codeIn(sent.at(-1)), earlier = codeIn(sent.at(-2));
  if (latest !== earlier) assert.equal((await verify(env, "owner@example.com", earlier)).status, 400);
});

test("a failed e-mail never shows in the answer", async () => {
  const { env } = await setup({ EMAIL: { send: async () => { throw Object.assign(new Error("Domain not onboarded"), { code: "E_SENDER_DOMAIN_NOT_AVAILABLE" }); } } });
  const errors = [], original = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  try { assert.deepEqual(await (await start(env, "owner@example.com")).json(), { status: "ok" }); }
  finally { console.error = original; }
  assert.deepEqual(errors, ["Sign-in code e-mail failed E_SENDER_DOMAIN_NOT_AVAILABLE"]);
});

test("e-mail texts in Czech and English", () => {
  const cs = signInCodeEmail("cs", "042137"), en = signInCodeEmail("en", "042137");
  assert.equal(cs.subject, "042137 je tvůj kód pro přihlášení do Aurinu");
  assert.match(cs.text, /Platí 10 minut/);
  assert.equal(en.subject, "042137 is your Aurin sign-in code");
  const notice = passkeyAddedEmail("en", "Apple Passwords (iPhone)", new Date("2026-10-07T08:00:00Z"));
  assert.match(notice.text, /“Apple Passwords \(iPhone\)” was added to your Aurin account on 7 October 2026 at 10:00 CEST\./);
  assert.match(passkeyAddedEmail("cs", "iPhone", new Date("2026-10-07T08:00:00Z")).text, /7\. října 2026 v 10:00 SELČ/);
  assert.match(passkeyAddedEmail("cs", "<b>x</b>").html, /&lt;b&gt;x&lt;\/b&gt;/);
});

test("security notices tell the time in the user's own zone and name it", async () => {
  const at = new Date("2026-10-07T08:00:00Z");
  assert.match(passkeyAddedEmail("en", "iPhone", at, "America/New_York").text, /on 7 October 2026 at 04:00 GMT-4\./);
  assert.match(await withTimeZone("Europe/London", () => passkeyAddedEmail("en", "iPhone", at).text), /at 09:00 BST\./);
  assert.match(emailChangedEmail("en", "new@example.com", at, "Asia/Tokyo").text, /on 7 October 2026 at 17:00 GMT\+9\./);
  assert.match(emailChangedEmail("cs", "new@example.com", at).text, /se 7\. října 2026 v 10:00 SELČ změnil/);
});

test("App Review: the review address gets the fixed code, which still needs sending and works once", async () => {
  const { env, sent } = await setup({ APP_REVIEW_EMAIL: "Review@Example.com", APP_REVIEW_CODE: "246810", APP_REVIEW_UNTIL: "2999-12-31" });
  await inviteUser(env.DB, "review@example.com", 1);
  assert.equal((await verify(env, "review@example.com", "246810")).status, 400, "no code sent yet");
  await start(env, "review@example.com");
  assert.equal(codeIn(sent[0]), "246810");
  assert.equal((await verify(env, "review@example.com", "246810")).status, 200);
  assert.equal((await verify(env, "review@example.com", "246810")).status, 400, "used up");
  // Anyone else still gets a random code.
  await inviteUser(env.DB, "friend@example.com", 1);
  await start(env, "friend@example.com");
  assert.notEqual(codeIn(sent[1]), "246810");
});

test("App Review: wrong codes lock the fixed code for the day only, and the owner hears of the lock", async () => {
  const { env, sent } = await setup({ APP_REVIEW_EMAIL: "review@example.com", APP_REVIEW_CODE: "246810", APP_REVIEW_UNTIL: "2999-12-31" });
  await inviteUser(env.DB, "review@example.com", 1);
  const t0 = Date.parse("2026-10-07T08:00:00Z");
  let caller = 0;
  const guess = (code, time) => at(time, () => verify(env, "review@example.com", code, { ip: "198.51.100." + (++caller) }));
  const alerts = () => sent.filter(message => message.to === "owner@example.com");
  // Twenty wrong tries, over five sendings of the code.
  for (let round = 0; round < 5; round++) {
    const time = t0 + round * 61_000;
    await at(time, () => start(env, "review@example.com", { ip: "203.0.113." + round }));
    for (let i = 0; i < 4; i++) {
      assert.equal(alerts().length, 0);
      assert.equal((await guess("000000", time + 1000)).status, 400);
    }
  }
  assert.equal(alerts().length, 1, "the try that locked the address");
  assert.match(alerts()[0].subject, /App Review/);
  assert.doesNotMatch(alerts()[0].text, /246810/);
  assert.equal((await guess("246810", t0 + 5 * 61_000)).status, 429, "locked for the day");
  assert.equal(alerts().length, 1);
  // The next day the reviewer signs in again.
  const tomorrow = Date.parse("2026-10-08T00:01:00Z");
  await at(tomorrow, () => start(env, "review@example.com"));
  assert.equal((await guess("246810", tomorrow + 1000)).status, 200);
  // Another address locked the same way is nothing the owner hears of.
  await inviteUser(env.DB, "friend@example.com", 1);
  for (let round = 0; round < 5; round++) {
    const time = tomorrow + round * 61_000;
    await at(time, () => start(env, "friend@example.com", { ip: "203.0.113." + (10 + round) }));
    const wrong = codeIn(sent.at(-1)) === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) await at(time + 1000, () => verify(env, "friend@example.com", wrong, { ip: "198.51.100." + (++caller) }));
  }
  assert.equal(alerts().length, 1);
});

test("OPEN_SIGNUP: any address gets a code and an account", async () => {
  const { env, sent } = await setup({ OPEN_SIGNUP: "true" });
  await start(env, "stranger@example.com");
  assert.equal(sent.length, 1);
  assert.equal((await verify(env, "stranger@example.com", codeIn(sent[0]))).status, 200);
  assert.ok(env.DB.sqlite.prepare("SELECT id FROM users WHERE email = 'stranger@example.com'").get());
});

test("one caller starts at most five sign-ins a minute, whatever the addresses", async () => {
  const { env, sent } = await setup({ OPEN_SIGNUP: "true" });
  for (let i = 0; i < 5; i++) assert.equal((await start(env, "person" + i + "@example.com", { ip: "203.0.113.5" })).status, 200);
  const refused = await start(env, "person5@example.com", { ip: "203.0.113.5" });
  assert.equal(refused.status, 429);
  assert.deepEqual(await refused.json(), { message: "Příliš mnoho pokusů o přihlášení. Zkus to za chvíli." });
  assert.equal(sent.length, 5);
  assert.equal((await start(env, "person5@example.com", { ip: "203.0.113.6" })).status, 200, "another caller");
  assert.equal(sent.length, 6);
  // Verifying a code is not limited by this: the code itself allows five tries.
  assert.equal((await verify(env, "person0@example.com", codeIn(sent[0]), { ip: "203.0.113.5" })).status, 200);
});

test("all codes together stay under the day's budget (EMAIL_CODES_PER_DAY, 500 by default)", async () => {
  assert.equal(codesPerDay({}), 500);
  assert.equal(codesPerDay({ EMAIL_CODES_PER_DAY: "20" }), 20);
  assert.equal(codesPerDay({ EMAIL_CODES_PER_DAY: "nonsense" }), 500);
  const { env, sent } = await setup({ EMAIL_CODES_PER_DAY: "2" });
  for (const email of ["a@example.com", "b@example.com", "c@example.com"]) await inviteUser(env.DB, email, 1);
  const now = Date.parse("2026-10-07T08:00:00Z");
  assert.equal(await sendCode(env, "a@example.com", "cs", { now }), true);
  assert.equal(await sendCode(env, "b@example.com", "cs", { now }), true);
  const warnings = [], original = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
  try { assert.equal(await sendCode(env, "c@example.com", "cs", { now }), false, "the third code of the day"); }
  finally { console.warn = original; }
  assert.deepEqual(warnings, ["Sign-in code e-mail budget of the day is used up"]);
  assert.equal(sent.length, 2);
  // The next day the budget is back.
  assert.equal(await sendCode(env, "c@example.com", "cs", { now: Date.parse("2026-10-08T00:01:00Z") }), true);
  assert.equal(sent.length, 3);
});

test("one caller starts at most fifty sign-ins a day, and an IPv6 caller is its whole /64", async () => {
  // A budget big enough that one caller's share of it (a twentieth) is no limit here.
  const { env, sent } = await setup({ OPEN_SIGNUP: "true", EMAIL_CODES_PER_DAY: "2000" });
  const t0 = Date.parse("2026-10-07T00:00:00Z"), answers = [];
  // 24 an hour, under the minute and hour limits.
  for (let i = 0; i < 51; i++) answers.push((await at(t0 + i * 150_000, () => start(env, "p" + i + "@example.com", { ip: "203.0.113.5" }))).status);
  assert.deepEqual(answers.slice(0, 50), Array(50).fill(200));
  assert.equal(answers[50], 429, "the fifty-first of the day");
  assert.equal(sent.length, 50);
  assert.equal((await at(Date.parse("2026-10-08T00:00:30Z"), () => start(env, "p51@example.com", { ip: "203.0.113.5" }))).status, 200, "a new day");
  for (let i = 0; i < 5; i++) assert.equal((await at(t0, () => start(env, "v" + i + "@example.com", { ip: "2001:db8:1:2::" + (i + 1) }))).status, 200);
  assert.equal((await at(t0, () => start(env, "v5@example.com", { ip: "2001:0DB8:0001:0002:ffff:1:2:3" }))).status, 429, "another address of the same /64");
  assert.equal((await at(t0, () => start(env, "v6@example.com", { ip: "2001:db8:1:3::1" }))).status, 200, "the next /64");
});

test("addresses that get a code only through OPEN_SIGNUP use at most four fifths of the day's budget", async () => {
  assert.equal(openCodesPerDay({}), 400);
  assert.equal(openCodesPerDay({ EMAIL_CODES_PER_DAY: "5" }), 4);
  assert.equal(openCodesPerDay({ EMAIL_CODES_PER_DAY: "1" }), 0);
  const { env, sent } = await setup({ OPEN_SIGNUP: "true", EMAIL_CODES_PER_DAY: "5" });
  await inviteUser(env.DB, "member@example.com", 1);
  await signInEmailUser(env.DB, env, "member@example.com");
  const now = Date.parse("2026-10-07T08:00:00Z");
  for (let i = 0; i < 4; i++) assert.equal(await sendCode(env, "junk" + i + "@example.com", "cs", { now }), true);
  assert.equal(await quietly(() => sendCode(env, "junk4@example.com", "cs", { now })), false, "the open share is used up");
  assert.equal(await sendCode(env, "member@example.com", "cs", { now }), true, "an account still gets its code");
  assert.equal(await quietly(() => sendCode(env, "owner@example.com", "cs", { now })), false, "then the whole budget is used");
  assert.equal(sent.length, 5);
  // The page answers the same either way.
  assert.deepEqual(await (await quietly(() => start(env, "junk5@example.com"))).json(), { status: "ok" });
});

test("at half the day's codes for new addresses the owner gets one notice that day, and the code still goes out", async () => {
  const { env, sent } = await setup({ OPEN_SIGNUP: "true", EMAIL_CODES_PER_DAY: "10" });
  halfWarnings.length = 0;
  const now = Date.parse("2026-10-07T08:00:00Z");
  for (let i = 0; i < 3; i++) assert.equal(await sendCode(env, "n" + i + "@example.com", "cs", { now }), true);
  assert.equal(halfWarnings.length, 0, "3 of 8");
  assert.equal(await quietly(() => sendCode(env, "n3@example.com", "cs", { now })), true);
  assert.equal(halfWarnings.length, 1, "4 of 8");
  assert.equal(halfWarnings[0].to, "owner@example.com");
  assert.match(halfWarnings[0].text, /odešlo 4 z 8 kódů pro nové adresy/);
  for (let i = 4; i < 8; i++) await quietly(() => sendCode(env, "n" + i + "@example.com", "cs", { now }));
  assert.equal(halfWarnings.length, 1, "once a day");
  assert.equal(sent.length, 8);
});

test("a half-budget notice that fails to go out is tried again with the next code", async () => {
  const { env } = await setup({ OPEN_SIGNUP: "true", EMAIL_CODES_PER_DAY: "10" });
  halfWarnings.length = 0;
  const send = env.EMAIL.send;
  let fail = true;
  env.EMAIL.send = async message => { if (fail && /polovina kódů/.test(message.subject)) throw new Error("down"); return send(message); };
  const now = Date.parse("2026-10-07T08:00:00Z");
  const errors = console.error;
  console.error = () => {};
  try { for (let i = 0; i < 4; i++) assert.equal(await quietly(() => sendCode(env, "n" + i + "@example.com", "cs", { now })), true, "the code goes out anyway"); }
  finally { console.error = errors; }
  assert.equal(halfWarnings.length, 0);
  fail = false;
  await quietly(() => sendCode(env, "n4@example.com", "cs", { now }));
  assert.equal(halfWarnings.length, 1);
});

test("the half-budget notice starts again the next day", async () => {
  const { env, sent } = await setup({ OPEN_SIGNUP: "true", EMAIL_CODES_PER_DAY: "10" });
  halfWarnings.length = 0;
  const now = Date.parse("2026-10-07T08:00:00Z");
  for (let i = 0; i < 8; i++) await quietly(() => sendCode(env, "n" + i + "@example.com", "cs", { now }));
  assert.equal(halfWarnings.length, 1, "once a day");
  assert.equal(sent.length, 8);
  await quietly(() => sendCode(env, "x@example.com", "cs", { now: Date.parse("2026-10-08T08:00:00Z") }));
  assert.equal(halfWarnings.length, 1, "a new day starts from nothing");
});

test("one caller takes at most a twentieth of the day's sign-in codes (point 4)", async () => {
  assert.equal(networkCodesPerDay({}), 25);
  assert.equal(networkCodesPerDay({ EMAIL_CODES_PER_DAY: "40" }), 10, "never fewer than ten");
  const { env, sent } = await setup({ OPEN_SIGNUP: "true", EMAIL_CODES_PER_DAY: "200" });
  const t0 = Date.parse("2026-10-07T00:00:00Z");
  for (let i = 0; i < 11; i++) await at(t0 + i * 150_000, () => quietly(() => start(env, "p" + i + "@example.com", { ip: "203.0.113.5" })));
  assert.equal(sent.length, 10, "the caller's ten of the day");
  await at(t0, () => start(env, "other@example.com", { ip: "203.0.113.6" }));
  assert.equal(sent.length, 11, "another caller still gets one");
  // An IPv6 caller is its whole /48 here: the /64s of one site share its ten.
  for (let i = 0; i < 11; i++) await at(t0 + i * 150_000, () => quietly(() => start(env, "v" + i + "@example.com", { ip: "2001:db8:7:" + i.toString(16) + "::1" })));
  assert.equal(sent.length, 21);
  await at(t0, () => start(env, "w@example.com", { ip: "2001:db8:8::1" }));
  assert.equal(sent.length, 22, "the next /48");
});

test("someone who spends the day's codes locks out neither known devices nor App Review (point 4)", async () => {
  const { env, sent } = await setup({ OPEN_SIGNUP: "true", EMAIL_CODES_PER_DAY: "5", APP_REVIEW_EMAIL: "review@example.com", APP_REVIEW_CODE: "246810", APP_REVIEW_UNTIL: "2999-12-31" });
  const t0 = Date.parse("2026-10-07T08:00:00Z");
  // A member who signed in on this phone yesterday, and the review account.
  await inviteUser(env.DB, "member@example.com", 1);
  await inviteUser(env.DB, "review@example.com", 1);
  await at(t0 - 86_400_000, () => start(env, "member@example.com"));
  const signedIn = await at(t0 - 86_400_000, () => verify(env, "member@example.com", codeIn(sent[0])));
  const cookie = signedIn.headers.getSetCookie().map(value => sentTo(value, "/auth/email/start")).filter(value => value.startsWith("aurin_known=")).join("; ");
  assert.ok(cookie, "the phone is a known device");
  // Someone uses up the whole day's budget.
  for (let i = 0; i < 4; i++) await sendCode(env, "junk" + i + "@example.com", "cs", { now: t0 });
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now: t0 }), true);
  assert.equal(await quietly(() => sendCode(env, "member@example.com", "cs", { now: t0 + 120_000 })), false, "the day's codes are gone");
  const before = sent.length;
  await at(t0 + 120_000, () => start(env, "member@example.com", { cookie }));
  assert.equal(sent.length, before + 1, "the member's own phone still gets a code");
  await at(t0 + 120_000, () => start(env, "review@example.com"));
  assert.equal(codeIn(sent.at(-1)), "246810", "and App Review its fixed code");
});

test("a known device whose own budget is used up still gets a code from the shared one", async () => {
  const { env, sent } = await setup({ EMAIL_CODES_PER_DAY: "2" });
  const t0 = Date.parse("2026-10-07T08:00:00Z");
  await at(t0 - 86_400_000, () => start(env, "owner@example.com"));
  const signedIn = await at(t0 - 86_400_000, () => verify(env, "owner@example.com", codeIn(sent[0])));
  const cookie = signedIn.headers.getSetCookie().map(value => sentTo(value, "/auth/email/start")).filter(value => value.startsWith("aurin_known=")).join("; ");
  for (let i = 0; i < 2; i++) await at(t0 + i * 61_000, () => start(env, "owner@example.com", { cookie }));
  assert.equal(sent.length, 3, "the known devices' two of the day");
  await at(t0 + 2 * 61_000, () => start(env, "owner@example.com", { cookie }));
  assert.equal(sent.length, 4, "then one of the shared budget");
});

test("with OPEN_SIGNUP, accounts opened today draw on the open share (point 4)", async () => {
  const { env, sent } = await setup({ OPEN_SIGNUP: "true", EMAIL_CODES_PER_DAY: "5" });
  const now = Date.now();
  await signInEmailUser(env.DB, env, "fresh@example.com");
  for (let i = 0; i < 4; i++) assert.equal(await sendCode(env, "junk" + i + "@example.com", "cs", { now }), true);
  assert.equal(await quietly(() => sendCode(env, "fresh@example.com", "cs", { now })), false, "an account from today is no older member");
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now }), true, "the reserved code is still there");
  assert.equal(sent.length, 5);
});

test("a send that is refused leaves the address's pending code as it was", async () => {
  const { env, sent } = await setup({ EMAIL_CODES_PER_DAY: "1" });
  const now = Date.parse("2026-10-07T08:00:00Z");
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now }), true);
  assert.equal(await quietly(() => sendCode(env, "owner@example.com", "cs", { now: now + 61_000 })), false, "the day's budget is used up");
  assert.equal(env.DB.sqlite.prepare("SELECT day_count FROM email_login_codes").get().day_count, 1, "nor is it counted for the address");
  assert.equal((await at(now + 120_000, () => verify(env, "owner@example.com", codeIn(sent[0])))).status, 200);
});

test("when the e-mail with a new code fails, the code before it still works", async () => {
  const sent = [];
  let down = false;
  const { env } = await setup({ EMAIL: { send: async message => { if (down) throw new Error("down"); sent.push(message); return { messageId: "m" }; } } });
  const now = Date.parse("2026-10-07T08:00:00Z");
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now }), true);
  const wrong = codeIn(sent[0]) === "000000" ? "111111" : "000000";
  assert.equal((await at(now + 10_000, () => verify(env, "owner@example.com", wrong))).status, 400);
  down = true;
  await assert.rejects(sendCode(env, "owner@example.com", "cs", { now: now + 61_000 }), /down/);
  assert.equal(env.DB.sqlite.prepare("SELECT attempts FROM email_login_codes").get().attempts, 1, "its tries so far still count");
  assert.equal((await at(now + 120_000, () => verify(env, "owner@example.com", codeIn(sent[0])))).status, 200);
});

test("one caller checks at most ten codes a minute, thirty an hour and a hundred a day", async () => {
  const { env } = await setup();
  const t0 = Date.parse("2026-10-07T00:00:00Z"), ip = "203.0.113.7";
  for (let i = 0; i < 10; i++) assert.equal((await at(t0, () => verify(env, "x" + i + "@example.com", "123456", { ip }))).status, 400);
  const refused = await at(t0, () => verify(env, "x10@example.com", "123456", { ip }));
  assert.equal(refused.status, 429);
  assert.deepEqual(await refused.json(), { message: "Příliš mnoho pokusů o přihlášení. Zkus to za chvíli." });
  assert.equal((await at(t0, () => verify(env, "x10@example.com", "123456", { ip: "2001:db8::1" }))).status, 400, "another caller");
  // One every 100 seconds: the thirty-first of the hour is refused.
  const hourly = [];
  for (let i = 0; i < 31; i++) hourly.push((await at(t0 + i * 100_000, () => verify(env, "h" + i + "@example.com", "123456", { ip: "203.0.113.8" }))).status);
  assert.deepEqual(hourly, [...Array(30).fill(400), 429]);
  // From the next hour on, 27 an hour: ninety more, then the day's limit.
  const answers = [];
  for (let i = 0; i < 100; i++) answers.push((await at(t0 + 3_600_000 + i * 130_000, () => verify(env, "y" + i + "@example.com", "123456", { ip }))).status);
  assert.deepEqual(answers, [...Array(90).fill(400), ...Array(10).fill(429)], "a hundred a day in all");
});

test("after twenty wrong codes in a day an address is locked until midnight (UTC)", async () => {
  const { env, sent } = await setup();
  const t0 = Date.parse("2026-10-07T08:00:00Z");
  let caller = 0;
  const guess = (code, time) => at(time, () => verify(env, "owner@example.com", code, { ip: "198.51.100." + (++caller) }));
  // Five codes with four wrong tries each: each code alone would still allow a fifth.
  for (let round = 0; round < 5; round++) {
    const time = t0 + round * 61_000;
    assert.equal(await sendCode(env, "owner@example.com", "cs", { now: time }), true);
    const wrong = codeIn(sent.at(-1)) === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) assert.equal((await guess(wrong, time + 1000)).status, 400);
  }
  const locked = await guess(codeIn(sent.at(-1)), t0 + 5 * 61_000);
  assert.equal(locked.status, 429, "even the right code");
  assert.deepEqual(await locked.json(), { message: "Na tenhle e-mail bylo zadáno příliš mnoho špatných kódů. Zkus to zítra." });
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now: t0 + 6 * 61_000 }), false, "no code goes out while it is locked");
  assert.equal(sent.length, 5);
  const tomorrow = Date.parse("2026-10-08T00:01:00Z");
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now: tomorrow }), true);
  assert.equal((await guess(codeIn(sent.at(-1)), tomorrow + 1000)).status, 200, "a new day");
});

test("a right code is no failure: nineteen wrong ones and a sign-in leave nineteen", async () => {
  const { env, sent } = await setup();
  const t0 = Date.parse("2026-10-07T08:00:00Z");
  let caller = 0;
  const guess = (code, time) => at(time, () => verify(env, "owner@example.com", code, { ip: "198.51.100." + (++caller) }));
  for (let round = 0; round < 5; round++) {
    const time = t0 + round * 61_000;
    await sendCode(env, "owner@example.com", "cs", { now: time });
    const wrong = codeIn(sent.at(-1)) === "000000" ? "111111" : "000000";
    for (let i = 0; i < (round === 4 ? 3 : 4); i++) await guess(wrong, time + 1000);
  }
  assert.equal((await guess(codeIn(sent.at(-1)), t0 + 5 * 61_000)).status, 200);
  assert.equal(env.DB.sqlite.prepare("SELECT fail_count FROM email_login_codes").get().fail_count, 19);
});

test("a stranger's wrong codes lock out only devices that never signed in with the address", async () => {
  const { env, sent } = await setup();
  const t0 = Date.parse("2026-10-07T08:00:00Z");
  // The owner's phone signed in once and keeps the device cookie (also after signing out).
  await at(t0, () => start(env, "owner@example.com", { ip: "192.0.2.1" }));
  const first = await at(t0 + 1000, () => verify(env, "owner@example.com", codeIn(sent.at(-1)), { ip: "192.0.2.1" }));
  assert.equal(first.status, 200);
  const cookie = first.headers.getSetCookie().find(c => c.startsWith("aurin_known=")).split(";")[0];
  assert.match(first.headers.getSetCookie().find(c => c.startsWith("aurin_known=")), /HttpOnly; Secure; SameSite=Lax/);
  // A stranger spends the address's codes and wrong tries from many callers.
  let caller = 0;
  for (let round = 0; round < 5; round++) {
    const time = t0 + 120_000 + round * 61_000;
    await sendCode(env, "owner@example.com", "cs", { now: time });
    const wrong = codeIn(sent.at(-1)) === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) await at(time + 1000, () => verify(env, "owner@example.com", wrong, { ip: "198.51.100." + (++caller) }));
  }
  const later = t0 + 10 * 61_000;
  assert.equal((await at(later, () => verify(env, "owner@example.com", "123456", { ip: "198.51.100.200" }))).status, 429, "the stranger stays locked");
  assert.equal(await sendCode(env, "owner@example.com", "cs", { now: later }), false, "no code for a device without the cookie");
  // The owner's phone still gets a code and signs in.
  const before = sent.length;
  await at(later, () => start(env, "owner@example.com", { ip: "192.0.2.1", cookie }));
  assert.equal(sent.length, before + 1);
  assert.equal((await at(later + 1000, () => verify(env, "owner@example.com", codeIn(sent.at(-1)), { ip: "192.0.2.1", cookie }))).status, 200);
  // A cookie made for another address, or forged, counts for nothing.
  const forged = "aurin_known=" + "a".repeat(24) + ".bad";
  assert.equal((await at(later + 120_000, () => verify(env, "owner@example.com", "123456", { ip: "192.0.2.9", cookie: forged }))).status, 429);
});

test("signing out everywhere ends the other devices' exemption, not the caller's", async () => {
  const { env, sent } = await setup();
  const t0 = Date.parse("2026-10-07T08:00:00Z");
  const signIn = async (ip, time) => {
    await at(time, () => start(env, "owner@example.com", { ip }));
    const ok = await at(time + 1000, () => verify(env, "owner@example.com", codeIn(sent.at(-1)), { ip }));
    return ok.headers.getSetCookie().find(c => c.startsWith("aurin_known="));
  };
  const phoneSet = await signIn("192.0.2.1", t0), laptop = sentTo(await signIn("192.0.2.2", t0 + 61_000), "/auth/email/start");
  const phone = sentTo(phoneSet, "/app/api/account/sign-out-everywhere");
  assert.ok(phone, "the account routes see the device cookie");
  let caller = 0;
  for (let round = 0; round < 5; round++) {
    const time = t0 + 180_000 + round * 61_000;
    await sendCode(env, "owner@example.com", "cs", { now: time });
    const wrong = codeIn(sent.at(-1)) === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) await at(time + 1000, () => verify(env, "owner@example.com", wrong, { ip: "198.51.100." + (++caller) }));
  }
  // The phone signs out everywhere: it gets a fresh device cookie, the laptop's no longer counts.
  const id = env.DB.sqlite.prepare("SELECT id FROM users WHERE email='owner@example.com'").get().id;
  const url = new URL("https://aurin.health/app/api/account/sign-out-everywhere");
  const out = await handleSignOutEverywhere(new Request(url, { method: "POST", headers: { Origin: url.origin, Cookie: phone } }), env, url, { signedIn: true, user: { id } });
  const fresh = sentTo(out.headers.getSetCookie().find(c => c.startsWith("aurin_known=")), "/auth/email/start");
  assert.notEqual(fresh, phone);
  const later = t0 + 12 * 61_000;
  let before = sent.length;
  await at(later, () => start(env, "owner@example.com", { ip: "192.0.2.2", cookie: laptop }));
  assert.equal(sent.length, before, "the laptop gets no code past the daily limit");
  assert.equal((await at(later + 1000, () => verify(env, "owner@example.com", "123456", { ip: "192.0.2.2", cookie: laptop }))).status, 429);
  before = sent.length;
  // A cookie from before (Path=/auth/email, sent first there) does not hide the fresh one.
  await at(later + 61_000, () => start(env, "owner@example.com", { ip: "192.0.2.1", cookie: phone + "; " + fresh }));
  assert.equal(sent.length, before + 1, "the phone still gets a code");
  assert.equal((await at(later + 62_000, () => verify(env, "owner@example.com", codeIn(sent.at(-1)), { ip: "192.0.2.1", cookie: fresh }))).status, 200);  // A signed-in device without a device cookie gets none; a session alone never mints one.
  const bare = await handleSignOutEverywhere(new Request(url, { method: "POST", headers: { Origin: url.origin } }), env, url, { signedIn: true, user: { id } });
  assert.ok(!bare.headers.getSetCookie().some(c => c.startsWith("aurin_known=")));
});

test("with STAGING_TEST_TAG set, only name+tag addresses are test addresses; a stranger spends none of the day's test codes", async () => {
  const tagged = { ENVIRONMENT: "staging", STAGING_TEST_CODE: "246810", STAGING_TEST_TAG: "Qx7k", OPEN_SIGNUP: "true", EMAIL: undefined, EMAIL_FROM: "" };
  assert.equal(testLoginCode(tagged, "a@test.aurin.health"), null);
  assert.equal(testLoginCode(tagged, "a+nope@test.aurin.health"), null);
  assert.equal(testLoginCode(tagged, "a+qx7k@test.aurin.health"), "246810");
  assert.equal(testLoginCode(tagged, "sample1+qx7k@test.aurin.health"), "246810");
  const { env } = await setup(tagged);
  await start(env, "stranger@test.aurin.health");
  const spent = env.DB.sqlite.prepare("SELECT COUNT(*) AS n FROM request_limits WHERE key='email-codes:test:day'").get().n;
  assert.equal(spent, 0);
  assert.equal((await verify(env, "stranger@test.aurin.health", "246810")).status, 400);
  assert.equal((await start(env, "a+qx7k@test.aurin.health")).status, 200);
  assert.equal((await verify(env, "a+qx7k@test.aurin.health", "246810")).status, 200);
});

test("a test run on the test server may ask for more codes from one caller, but the test codes of the day stay capped; the live server keeps the old limit", async () => {
  const staging = { ENVIRONMENT: "staging", STAGING_TEST_CODE: "246810", OPEN_SIGNUP: "true", EMAIL: undefined, EMAIL_FROM: "" };
  const t0 = Date.parse("2026-12-10T08:00:00Z"), ip = "203.0.113.77";
  const { env } = await setup(staging);
  const answers = [];
  for (let i = 0; i < 12; i++) answers.push((await at(t0 + i * 10_000, () => start(env, "run" + i + "@test.aurin.health", { ip }))).status);
  assert.deepEqual(answers, Array(12).fill(200), "past the 5 a minute of an ordinary caller");
  // A real address from the same caller still has the ordinary limit.
  const real = [];
  for (let i = 0; i < 6; i++) real.push((await at(t0 + 200_000 + i * 1000, () => start(env, "real" + i + "@example.com", { ip }))).status);
  assert.equal(real[5], 429, "an ordinary address keeps 5 a minute");
  // The live server (no test code there) gives test-looking addresses no extra room.
  const live = await setup({ OPEN_SIGNUP: "true" });
  const liveAnswers = [];
  for (let i = 0; i < 6; i++) liveAnswers.push((await at(t0 + i * 1000, () => start(live.env, "run" + i + "@test.aurin.health", { ip }))).status);
  assert.equal(liveAnswers[5], 429);
});

test("test addresses sign in with the fixed code on the test server only, with no e-mail", async () => {
  const staging = { ENVIRONMENT: "staging", STAGING_TEST_CODE: "246810", OPEN_SIGNUP: "true", EMAIL: undefined, EMAIL_FROM: "" };
  // Fail closed: the live server's settings (no ENVIRONMENT, or "production"), a bad code, another domain.
  assert.equal(testLoginCode({ STAGING_TEST_CODE: "246810" }, "a@test.aurin.health"), null);
  assert.equal(testLoginCode({ ENVIRONMENT: "production", STAGING_TEST_CODE: "246810" }, "a@test.aurin.health"), null);
  assert.equal(testLoginCode({ ENVIRONMENT: "staging", STAGING_TEST_CODE: "12345" }, "a@test.aurin.health"), null);
  assert.equal(testLoginCode(staging, "a@aurin.health"), null);
  assert.equal(testLoginCode(staging, "a@test.aurin.health.evil.com"), null);
  assert.equal(testLoginCode(staging, "a@xtest.aurin.health"), null);
  assert.equal(testLoginCode(staging, "@test.aurin.health"), null);
  assert.equal(testLoginCode(staging, "a@test.aurin.health"), "246810");
  assert.equal(testLoginCode({ ...staging, OWNER_EMAIL: "boss@test.aurin.health" }, "boss@test.aurin.health"), null);

  // The live server: the same request is refused as before, and the fixed code signs nobody in.
  const live = await setup({ STAGING_TEST_CODE: "246810", OPEN_SIGNUP: "true" });
  assert.equal((await start(live.env, "a@test.aurin.health")).status, 200);
  assert.equal(live.sent.length, 1);
  assert.notEqual(codeIn(live.sent[0]), "246810");
  assert.equal((await verify(live.env, "a@test.aurin.health", "246810")).status, 400);
  const liveOff = await setup({ STAGING_TEST_CODE: "246810", EMAIL_FROM: "" });
  assert.equal((await start(liveOff.env, "a@test.aurin.health")).status, 404);

  // The test server without e-mail: test addresses get in, others get no code.
  const { env, sent } = await setup(staging);
  assert.deepEqual(await (await handleEmailLogin(new Request(ORIGIN + "/auth/email"), env, "/auth/email")).json(), { enabled: true });
  assert.equal((await start(env, "a@test.aurin.health")).status, 200);
  assert.equal((await verify(env, "a@test.aurin.health", "135791")).status, 400);
  const ok = await verify(env, "a@test.aurin.health", "246810");
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).created, true);
  // Used up: the same code needs a new "send code" first.
  assert.equal((await verify(env, "a@test.aurin.health", "246810")).status, 400);
  assert.equal((await start(env, "someone@example.com")).status, 200);
  assert.equal((await verify(env, "someone@example.com", "246810")).status, 400);
  assert.equal(sent.length, 0);
  // The usual limits hold: one code a minute per address.
  assert.equal((await start(env, "b@test.aurin.health")).status, 200);
  assert.equal(await sendCode(env, "b@test.aurin.health"), false);
  // All test addresses share 100 codes a day, so the one code can't be guessed address by address.
  for (let i = 0; i < 98; i++) assert.equal(await sendCode(env, `t${i}@test.aurin.health`), true, String(i));
  assert.equal(await quietly(() => sendCode(env, "last@test.aurin.health")), false);
});
