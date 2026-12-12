// Signing in with a one-time code sent by e-mail.
// POST /auth/email/start { email } answers the same way for every address, so the
// page never tells who has access; the code is sent in the background, and only to
// active users, invited addresses and the owner (anyone, with OPEN_SIGNUP). A network that
// opened its new accounts for today hears so only in verify, after the code. POST /auth/email/verify
// { email, code } signs in. A code is valid for 10 minutes and allows 5 tries, and after
// 20 wrong codes in a day (UTC) an address is locked until midnight. An address gets at most
// one code a minute and 10 a day. A device that once signed in with the address (the signed
// KNOWN_COOKIE, set at sign-in and kept through "Odhlásit se") is not held by that lock or by
// the 10 a day: a stranger who spends them on someone's address locks out only the devices
// that never signed in with it. Such a device has its own 10 codes and 20 tries a day. One caller (an IPv4 address or an IPv6 /64, ip-rate-limit.js)
// starts at most 5 sign-ins a minute, 30 an hour and 50 a day, and checks at most 10 codes a
// minute, 30 an hour and 100 a day. All codes together stay under EMAIL_CODES_PER_DAY (500) a
// day, of which addresses that get a code only through OPEN_SIGNUP (and accounts opened today)
// use at most four fifths, so made-up addresses cannot use up the codes of people with an account
// or an invitation, and one caller gets at most a twentieth of the day's codes. Known devices
// have a day's budget of their own, and the fixed App Review code takes from no budget, so
// someone who spends the day's codes still locks out neither (security review 2026-11-04, point 4).
// Codes for moving an account to another address have their own day's budget
// (EMAIL_CHANGE_CODES_PER_DAY, 100), so they never take from the codes for signing in, and one
// account asks for at most 2 a minute, 5 an hour and 10 a day, one caller for 5, 20 and 30.
import { signText, sessionSecret, timingSafeEqualString, signedInResponse, userSessionCookie, knownDevice, knownDeviceCookie, heldKnownDevice, keepOnlyPushToken } from "./dashboard-auth.js";
import { allowClient, allowRequest, releaseRequest, callerSite } from "./ip-rate-limit.js";
import { normalizeEmail, plainEmail, emailCodeAccess, signInEmailUser, changeUserEmail, SignupLimited, ownerEmail } from "./tenancy.js";
import { emailConfigured, sendEmail, signInCodeEmail, emailChangeCodeEmail, emailChangedEmail, emailTakenEmail, stepUpCodeEmail, ownerNoticeEmail } from "./email-sender.js";
import { siteLang } from "./site-pages.js";
import { reviewCodeActive } from "./app-review.js";
import { L, storedLanguage } from "./lang.js";
import { isStaging } from "./staging.js";

const CODE_SECONDS = 10 * 60;
const RESEND_SECONDS = 60;
const MAX_ATTEMPTS = 5;
const MAX_SENDS_PER_DAY = 10;
const MAX_FAILED_PER_DAY = 20;
const DEFAULT_CODES_PER_DAY = 500;
const RESERVED_SHARE = 0.2;
// One caller's share of the day's codes; a mobile operator's shared address (many people behind
// one IPv4) still gets 25 a day, and a returning user's own phone (a known device) is not counted.
const NETWORK_SHARE = 0.05;
const DEFAULT_CHANGE_CODES_PER_DAY = 100;
const DEFAULT_STEP_UP_CODES_PER_DAY = 500;
// Per caller: asking for a code, and checking one.
export const START_LIMITS = { minute: 5, hour: 30, day: 50 };
export const VERIFY_LIMITS = { minute: 10, hour: 30, day: 100 };
// Asking for a code for a test address (testLoginCode: the test server, @test.aurin.health): a test run
// opens many sessions from one cloud address, which the limit above refused on 2026-12-10. The day's
// budget of test codes (TEST_CODES_PER_DAY, in sendCode) still caps them all, so guessing the one fixed
// code by cycling addresses gets no more tries than before; nothing is e-mailed.
export const TEST_START_LIMITS = { minute: 20, hour: 100, day: 200 };
// Asking for a code to move the account to another address: per account, and per caller.
export const CHANGE_USER_LIMITS = { minute: 2, hour: 5, day: 10 };
export const CHANGE_CLIENT_LIMITS = { minute: 5, hour: 20, day: 30 };
const STALE_SECONDS = 2 * 24 * 60 * 60;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EXPIRED = () => L("Kód už neplatí. Nech si poslat nový.", "That code has expired. Send a new one.");
// One answer for a wrong, used-up or never-sent code, so a wrong try never shows whether a code
// went out to the address (that would tell who has an account).
const NOT_ACCEPTED = () => L("Kód nesedí nebo už neplatí. Zkontroluj ho, nebo si nech poslat nový.", "That code is wrong or has expired. Check it or send a new one.");
const TOO_MANY = () => L("Příliš mnoho pokusů o přihlášení. Zkus to za chvíli.", "Too many sign-in attempts. Try again in a moment.");
const LOCKED_TODAY = () => L("Na tenhle e-mail bylo zadáno příliš mnoho špatných kódů. Zkus to zítra.", "Too many wrong codes were entered for this email. Try again tomorrow.");
const today = now => new Date(now).toISOString().slice(0, 10);

const MAX_KNOWN_TRIES_PER_DAY = 20;

const json = (body, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export function requestLanguage(request) {
  const asked = String(request.headers.get("X-Interface-Language") || "").slice(0, 2);
  return asked === "cs" || asked === "en" ? asked : siteLang(request);
}

export async function handleEmailLogin(request, env, pathname, ctx) {
  // The app's sign-in screen asks whether to offer e-mail at all (LoginView.swift): the test server sends none.
  if (pathname === "/auth/email" && request.method === "GET") return json({ enabled: emailConfigured(env) || Boolean(testLoginCode(env)) });
  if (pathname !== "/auth/email/start" && pathname !== "/auth/email/verify") return null;
  if (request.method !== "POST") return json({ message: L("Použij POST.", "Use POST.") }, 405);
  if (!emailConfigured(env) && !testLoginCode(env)) return json({ message: L("Přihlášení kódem z e-mailu není zapnuté.", "Signing in with an email code isn't turned on.") }, 404);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return json({ message: L("Neplatný původ požadavku.", "Invalid request origin.") }, 403);
  const body = await request.json().catch(() => ({}));
  const email = normalizeEmail(body?.email);
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return json({ message: L("Zadej platný e-mail.", "Enter a valid email.") }, 400);
  if (pathname === "/auth/email/start") {
    const testAddress = Boolean(testLoginCode(env, email));
    if (!(await allowClient(env.DB, request, sessionSecret(env), testAddress ? "email-test" : "email", Date.now(), testAddress ? TEST_START_LIMITS : START_LIMITS))) return json({ message: TOO_MANY() }, 429);
    // A network that opened its new accounts for today (NEW_ACCOUNT_LIMITS, tenancy.js) is told
    // so only after the code, in verify: an answer here that differed for a new address would
    // tell anyone on such a network which addresses have an account.
    const known = await knownDevice(request, env, email);
    // Whether a code goes out (and how long that takes) stays out of the answer.
    const network = await networkKey(request, sessionSecret(env));
    const work = sendCode(env, email, requestLanguage(request), { known, network }).catch(error => console.error("Sign-in code e-mail failed", error?.code || error?.message));
    if (ctx?.waitUntil) ctx.waitUntil(work); else await work;
    return json({ status: "ok" });
  }
  if (!(await allowClient(env.DB, request, sessionSecret(env), "email-verify", Date.now(), VERIFY_LIMITS))) return json({ message: TOO_MANY() }, 429);
  return verifyCode(env, email, body?.code, await knownDevice(request, env, email), request);
}

// The caller for its share of the day's codes: its site (callerSite). Keyed hash, so no address is stored.
async function networkKey(request, secret) {
  return (await signText("email-share:" + callerSite(request.headers.get("CF-Connecting-IP")), String(secret || ""))).slice(0, 32);
}

function randomCode() {
  // Rejection sampling keeps all 1,000,000 codes equally likely.
  const limit = Math.floor(0x100000000 / 1e6) * 1e6, buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer); while (buffer[0] >= limit);
  return String(buffer[0] % 1e6).padStart(6, "0");
}

// Only a keyed hash of the code is stored; it is tied to the address and to what the code is for
// (signing in, or moving a given account to this address), so one never works as the other.
function codeHash(env, email, code, purpose = "email-code") {
  return signText(purpose + ":" + email + ":" + code, sessionSecret(env));
}

// App Review: APP_REVIEW_EMAIL gets the fixed code APP_REVIEW_CODE (six digits, a secret) instead
// of a random one, so Apple's reviewer can sign in without the inbox, but only until the end of
// the APP_REVIEW_UNTIL day (UTC); without that date it gets a random code like anyone (app-review.js).
// The usual limits still apply: the code works only after "send code", for 10 minutes and 5 tries,
// and MAX_FAILED_PER_DAY wrong tries lock the address until midnight (UTC) like any other; the owner
// then gets an e-mail, since the reviewer cannot sign in that day and someone may be guessing the code.
// Never for the owner (here) or an admin (fixedReviewCode): their sign-in stays on random codes.
export function reviewCode(env, email, now = Date.now()) {
  const address = normalizeEmail(env?.APP_REVIEW_EMAIL), code = String(env?.APP_REVIEW_CODE || "").trim();
  if (!address || address !== email || address === normalizeEmail(env?.OWNER_EMAIL)) return null;
  return /^\d{6}$/.test(code) && reviewCodeActive(env, now) ? code : null;
}

// Test accounts on the test server only: an address at TEST_DOMAIN (no mail server) signs in with
// the fixed code STAGING_TEST_CODE (six digits, a Worker secret of health-api-staging) and no e-mail
// goes out, so a test run can open new accounts without an inbox, Apple or Google. Off unless the
// server is the test server (ENVIRONMENT "staging") and the secret holds six digits; the live
// server has neither. Every limit of the e-mail sign-in still applies (as for the App Review code).
// The owner never gets it. All test addresses together get TEST_CODES_PER_DAY codes a day, so the
// one shared code cannot be guessed by cycling through addresses (security review 2026-11-19).
// With the secret STAGING_TEST_TAG set, only "name+<tag>@test.aurin.health" is a test address, so a
// stranger cannot use up those codes or guess at the code (audit 2026-11-24 point 9); unset, any name.
const TEST_DOMAIN = "@test.aurin.health";
const TEST_CODES_PER_DAY = 100;
export function testLoginCode(env, email = null) {
  const code = String(env?.STAGING_TEST_CODE || "").trim();
  if (!isStaging(env) || !/^\d{6}$/.test(code)) return null;
  if (email !== null && !(email.endsWith(TEST_DOMAIN) && email.length > TEST_DOMAIN.length && email !== ownerEmail(env))) return null;
  const tag = String(env?.STAGING_TEST_TAG || "").trim().toLowerCase();
  if (email !== null && tag && !email.slice(0, -TEST_DOMAIN.length).toLowerCase().endsWith("+" + tag)) return null;
  return code;
}

async function fixedReviewCode(db, env, email, now) {
  const code = reviewCode(env, email, now) || testLoginCode(env, email);
  if (!code) return null;
  const user = await db.prepare("SELECT role FROM users WHERE email=?").bind(email).first();
  return user?.role === "admin" ? null : code;
}

// Returns true when a code went out. network: the caller's key (clientKey), whose share of the day it takes.
export async function sendCode(env, email, lang = "cs", { now = Date.now(), code, known = null, network = null } = {}) {
  const access = await emailCodeAccess(env.DB, env, email, now);
  if (!access) return false;
  const review = code ? null : await fixedReviewCode(env.DB, env, email, now);
  // The test server's test addresses (testLoginCode): nothing to send, the code is known.
  const test = Boolean(review) && review === testLoginCode(env, email);
  if (!test && !emailConfigured(env)) return false;
  const sent = code || review || randomCode();
  return (await claimAndSend(env.DB, env, email, sent, "email-code", test ? null : signInCodeEmail(lang, sent), now, { open: access === "open", known, network, review: Boolean(review), test })) === "sent";
}

// `open`: the address gets a code only because anyone may sign up, so it draws on the open share.
// `change`: a code for moving an account to this address, which draws on its own budget only.
// `stepUp`: a code confirming it's you (step-up.js), on its own budget too; `email` is then the
// account's own row ("step-up:<id>") and `to` its address, so these codes, their day's limit and
// their wrong tries never touch the address's sign-in codes.
// `known`: the nonce of a device that signed in with the address (knownDevice); it has its own
// day's codes instead of the address's, the address's lock does not hold it, and its codes come
// from a day's budget of their own (then from the shared one). `network`: the caller (networkKey),
// at most NETWORK_SHARE of the day's sign-in codes, and as much of the known devices' ones. `review`: the fixed App Review code, outside every budget of the day.
// Returns "sent", or why not: "resend" (one went out less than a minute ago), "daily" (the day's
// codes are used up), "locked" (too many wrong codes today) or "budget" (all codes of the day).
async function claimAndSend(db, env, email, code, purpose, message, now, { open = false, change = false, stepUp = false, known = null, network = null, review = false, test = false, to = email } = {}) {
  const seconds = Math.floor(now / 1000), day = today(now);
  let shared = false;
  // The address's own limits are checked first, so a code it would not get spends no budget.
  const current = await db.prepare("SELECT sent_at, day, day_count, fail_day, fail_count FROM email_login_codes WHERE email=?").bind(email).first();
  if (current && current.sent_at > seconds - RESEND_SECONDS) return "resend";
  if (!known && current && current.fail_day === day && current.fail_count >= MAX_FAILED_PER_DAY) return "locked";
  if (!known && current && current.day === day && current.day_count >= MAX_SENDS_PER_DAY) return "daily";
  if (known && !(await allowRequest(db, "email-known-codes:" + known, { day: MAX_SENDS_PER_DAY }, now))) return "daily";
  // All codes together: the budget of a day, so an open sign-up cannot turn the sender into a spam
  // source. The open share is claimed first: a refusal there never takes from the shared budget.
  if (stepUp) {
    if (!(await allowRequest(db, "email-codes:step-up:day", { day: stepUpCodesPerDay(env) }, now))) { console.warn("Step-up code budget of the day is used up"); return "budget"; }
  } else if (change) {
    if (!(await allowRequest(db, "email-codes:change:day", { day: changeCodesPerDay(env) }, now))) { console.warn("E-mail change code budget of the day is used up"); return "budget"; }
  } else if (test) {
    if (!(await allowRequest(db, "email-codes:test:day", { day: TEST_CODES_PER_DAY }, now))) { console.warn("Test sign-in codes of the day are used up"); return "budget"; }
  } else if (review) {
    // The fixed App Review code: outside every budget of the day.
  } else if (known && (!network || await allowRequest(db, "email-codes:network-known:" + network, { day: networkCodesPerDay(env) }, now))
    && await allowRequest(db, "email-codes:known-device:day", { day: codesPerDay(env) }, now)) {
    // A known device's own budget; once it (or the caller's share of it) is used up, the code
    // still comes from the shared budget below.
  } else {
    if (network && !(await allowRequest(db, "email-codes:network:" + network, { day: networkCodesPerDay(env) }, now))) { console.warn("Sign-in codes of the day for one caller are used up"); return "budget"; }
    if (open && !(await allowRequest(db, "email-codes:open:day", { day: openCodesPerDay(env) }, now))) { console.warn("Sign-in code e-mail budget of the day for new addresses is used up"); return "budget"; }
    if (!(await allowRequest(db, "email-codes:day", { day: codesPerDay(env) }, now))) { console.warn("Sign-in code e-mail budget of the day is used up"); return "budget"; }
    shared = true;
  }
  // Claimed before sending, so two quick requests never send two codes or pass the daily limit; the
  // code it replaces is read in the same transaction, to put it back if the e-mail does not go out.
  const hash = await codeHash(env, email, code, purpose);
  const [before, claimed] = await db.batch([
    db.prepare("SELECT code_hash, expires_at, attempts FROM email_login_codes WHERE email=?").bind(email),
    db.prepare(`INSERT INTO email_login_codes(email, code_hash, expires_at, attempts, sent_at, day, day_count) VALUES(?, ?, ?, 0, ?, ?, 1)
    ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0, sent_at = excluded.sent_at,
      day_count = CASE WHEN day = excluded.day THEN day_count + 1 ELSE 1 END, day = excluded.day
    WHERE email_login_codes.sent_at <= ? AND (email_login_codes.day IS NOT excluded.day OR email_login_codes.day_count < ?)`)
      .bind(email, hash, seconds + CODE_SECONDS, seconds, day, seconds - RESEND_SECONDS, known ? Number.MAX_SAFE_INTEGER : MAX_SENDS_PER_DAY)
  ]);
  // Another request claimed it a moment ago.
  if (!(Number(claimed.meta?.changes) > 0)) return "resend";
  await db.prepare("DELETE FROM email_login_codes WHERE sent_at < ?").bind(seconds - STALE_SECONDS).run().catch(() => {});
  try {
    if (message) await sendEmail(env, { to, ...message });
  } catch (error) {
    // Nobody got the new code: the one before it works again, and tries on either still count.
    const previous = before.results?.[0];
    await db.prepare("UPDATE email_login_codes SET code_hash = ?, expires_at = ?, attempts = attempts + ? WHERE email = ? AND code_hash = ?")
      .bind(previous?.code_hash ?? null, Number(previous?.expires_at) || 0, Number(previous?.attempts) || 0, email, hash).run().catch(() => {});
    throw error;
  }
  // After the code went out, so the owner's notice never holds it up.
  if (shared) await warnAtHalf(db, env, open ? "open" : "day", open ? openCodesPerDay(env) : codesPerDay(env), now);
  return "sent";
}

// Half of a day's sign-in codes gone (all, or those for new addresses): the owner hears of it
// once that day, while sign-up still works, as bots asking for codes would use it up (security
// review 2026-11-09, F3). Never stops the code it follows.
async function warnAtHalf(db, env, budget, limit, now) {
  try {
    const row = await db.prepare("SELECT day, day_count FROM request_limits WHERE key = ?").bind(budget === "open" ? "email-codes:open:day" : "email-codes:day").first();
    const used = row?.day === today(now) ? Number(row.day_count) || 0 : 0;
    const to = ownerEmail(env);
    if (used * 2 < limit || !to || !(await allowRequest(db, "email-codes:warned", { day: 1 }, now))) return;
    const which = budget === "open" ? "pro nové adresy" : "pro přihlášení";
    console.warn(`Half of the day's sign-in codes (${budget}) are used: ${used} of ${limit}`);
    // A notice that did not go out gives its slot back, so the next code tries again.
    await sendEmail(env, { to, ...ownerNoticeEmail(`Aurin: dnes je pryč polovina kódů ${which}`, [
      `Dnes (UTC) odešlo ${used} z ${limit} kódů ${which}. Když dojdou, registrace e-mailem do půlnoci UTC nepůjde (Apple a Google fungují dál).`,
      "Když to není nárůst skutečných uživatelů, můžou to být boti: v Cloudflare se podívej do Security → Events na /auth/email/start. Rozpočet zvedneš proměnnou EMAIL_CODES_PER_DAY ve Workeru."
    ]) }).catch(async error => { await releaseRequest(db, "email-codes:warned", now); throw error; });
  } catch (error) {
    console.error("Half-budget warning failed", error?.code || error?.message);
  }
}

// What the user reads when a code did not go out (claimAndSend's reason).
export function codeRefusal(reason) {
  if (reason === "locked") return json({ message: LOCKED_TODAY() }, 429);
  if (reason === "daily") return json({ message: L("Kódů na dnešek už bylo moc. Zkus to zítra.", "Too many codes for today. Try again tomorrow.") }, 429);
  if (reason === "budget") return json({ message: L("Kód teď nejde poslat. Zkus to později.", "A code can't be sent right now. Try again later.") }, 429);
  return json({ message: L("Kód jsme poslali před chvílí. Další můžeš chtít za minutu.", "We sent a code a moment ago. You can ask for another in a minute.") }, 429);
}

export const codesPerDay = env => { const n = Number(env?.EMAIL_CODES_PER_DAY); return Number.isInteger(n) && n > 0 ? n : DEFAULT_CODES_PER_DAY; };
// What addresses that get a code only through OPEN_SIGNUP may use of it; the rest is kept for the others.
export const openCodesPerDay = env => { const all = codesPerDay(env); return all - Math.ceil(all * RESERVED_SHARE); };
export const networkCodesPerDay = env => Math.max(10, Math.ceil(codesPerDay(env) * NETWORK_SHARE));
export const changeCodesPerDay = env => { const n = Number(env?.EMAIL_CHANGE_CODES_PER_DAY); return Number.isInteger(n) && n > 0 ? n : DEFAULT_CHANGE_CODES_PER_DAY; };
// Codes confirming it's you go only to the account's own address, never to one typed in; their own
// budget keeps deleting and downloading the data working when the e-mail change codes run out.
export const stepUpCodesPerDay = env => { const n = Number(env?.EMAIL_STEP_UP_CODES_PER_DAY); return Number.isInteger(n) && n > 0 ? n : DEFAULT_STEP_UP_CODES_PER_DAY; };

async function verifyCode(env, email, input, known = null, request = null) {
  const refused = await useCode(env.DB, env, email, input, "email-code", known);
  if (refused) return refused;
  let user;
  try { user = await signInEmailUser(env.DB, env, email, { request }); }
  catch (error) {
    if (!(error instanceof SignupLimited)) throw error;
    // The network filled up while the code was on its way: the code works again,
    // so it is not lost along with the sign-in.
    await env.DB.prepare("UPDATE email_login_codes SET code_hash = ?, attempts = MAX(attempts - 1, 0) WHERE email = ? AND code_hash IS NULL")
      .bind(await codeHash(env, email, String(input || "").replace(/[\s-]/g, ""), "email-code"), email).run().catch(() => {});
    return json({ message: error.message }, 429);
  }
  if (!user) return json({ message: L("Tento e-mail nemá do Aurinu přístup.", "This email doesn't have access to Aurin.") }, 403);
  // This device signed in with the address: a stranger's wrong codes no longer lock it out.
  const response = await signedInResponse(user.id, env, { status: "ok", created: user.created });
  const device = await knownDeviceCookie(env.DB, env, user.id);
  if (device) response.headers.append("Set-Cookie", device);
  return response;
}

// Checks and uses up a code; returns the refusal, or null when the code was right.
async function useCode(db, env, email, input, purpose, known = null) {
  const code = String(input || "").replace(/[\s-]/g, "");
  if (!/^\d{6}$/.test(code)) return json({ message: L("Kód má šest číslic.", "The code has six digits.") }, 400);
  const time = Date.now(), now = Math.floor(time / 1000), day = today(time);
  // A known device: its own tries a day instead of the address's lock.
  if (known && !(await allowRequest(db, "email-known-tries:" + known, { day: MAX_KNOWN_TRIES_PER_DAY }, time))) return json({ message: LOCKED_TODAY() }, 429);
  // Every try is counted before the comparison, for the code and for the address's day, so
  // parallel guesses cannot get past either limit; a right code takes its try back below.
  const row = await db.prepare(`UPDATE email_login_codes SET attempts = attempts + 1,
      fail_count = CASE WHEN fail_day IS ? THEN fail_count + 1 ELSE 1 END, fail_day = ?
    WHERE email = ? AND code_hash IS NOT NULL AND expires_at > ? AND attempts < ? AND (fail_day IS NOT ? OR fail_count < ?)
    RETURNING code_hash, attempts, fail_count`).bind(day, day, email, now, MAX_ATTEMPTS, day, known ? Number.MAX_SAFE_INTEGER : MAX_FAILED_PER_DAY).first();
  if (!row) {
    if (known) return json({ message: NOT_ACCEPTED() }, 400);
    const locked = await db.prepare("SELECT email FROM email_login_codes WHERE email = ? AND fail_day = ? AND fail_count >= ?").bind(email, day, MAX_FAILED_PER_DAY).first();
    return locked ? json({ message: LOCKED_TODAY() }, 429) : json({ message: NOT_ACCEPTED() }, 400);
  }
  if (!timingSafeEqualString(row.code_hash, await codeHash(env, email, code, purpose))) {
    if (Number(row.fail_count) === MAX_FAILED_PER_DAY && purpose === "email-code" && await fixedReviewCode(db, env, email, time)) await reviewLockedNotice(env, day);
    return json({ message: NOT_ACCEPTED() }, 400);
  }
  // Used up, so the same code never signs in twice.
  const used = await db.prepare("UPDATE email_login_codes SET code_hash = NULL, fail_count = MAX(fail_count - 1, 0) WHERE email = ? AND code_hash = ? RETURNING email").bind(email, row.code_hash).first();
  if (!used) return json({ message: EXPIRED() }, 400);
  return null;
}

// The wrong try that locked the App Review address for the day: the owner hears of it.
async function reviewLockedNotice(env, day) {
  const to = String(env.OWNER_EMAIL || "").trim();
  if (!to || !emailConfigured(env)) { console.warn("App Review address locked for the day", day); return; }
  await sendEmail(env, { to, subject: "Aurin: účet pro App Review je dnes zamčený", text: `Na e-mail účtu pro App Review dnes (${day}, UTC) někdo zadal ${MAX_FAILED_PER_DAY} špatných kódů, takže se na něj do půlnoci UTC nejde přihlásit kódem. Zítra se zámek sám uvolní.\n\n`
    + "Jestli to nebyl recenzent Applu ani ty, někdo kód hádá: změň tajemství APP_REVIEW_CODE a nový kód dej do poznámek pro App Review v App Store Connect." })
    .catch(error => console.error("App Review lock notice failed", error?.code || error?.message));
}

const CHANGE_REFUSED = {
  invalid: [() => L("Zadej platný e-mail.", "Enter a valid email."), 400],
  same: [() => L("Tohle je tvůj současný e-mail.", "That's your current email."), 400],
  owner: [() => L("E-mail správce aplikace se mění v nastavení Workeru (OWNER_EMAIL).", "The app owner's email is changed in the Worker settings (OWNER_EMAIL)."), 400],
  taken: [() => L("Tenhle e-mail už má jiný účet.", "Another account already uses this email."), 409],
  missing: [() => L("Účet nebyl nalezen.", "Account not found."), 404]
};
export const emailChangeRefusal = error => json({ message: CHANGE_REFUSED[error][0]() }, CHANGE_REFUSED[error][1]);

// Settings → Account: moving the account to another address. The code goes to the new address,
// so only someone who reads it can move the account there; the old address is told afterwards.
//   POST /app/api/account/email/start { email }        sends the code
//   POST /app/api/account/email/verify { email, code } changes the address
// stepUp: the "confirm it's you" check (step-up.js), asked after the address passed the checks that
// need no confirmation, and before anything looks the address up.
export async function handleEmailChange(request, env, url, session, ctx, stepUp = null) {
  if (url.pathname !== "/app/api/account/email/start" && url.pathname !== "/app/api/account/email/verify") return null;
  if (request.method !== "POST") return json({ message: L("Použij POST.", "Use POST.") }, 405);
  if (!session.signedIn || !session.user) return json({ message: L("Přihlášení vypršelo. Přihlas se znovu.", "Your session has expired. Sign in again.") }, 401);
  if (!emailConfigured(env)) return json({ message: L("Posílání e-mailů není zapnuté.", "Sending emails isn't turned on.") }, 404);
  if (request.headers.get("Origin") !== new URL(request.url).origin) return json({ message: L("Neplatný původ požadavku.", "Invalid request origin.") }, 403);
  const db = env.RAW_DB || env.DB, user = session.user, body = await request.json().catch(() => ({}));
  // The code lives in the account's own row, not the address's (as step-up codes do), and is bound to
  // the address: a free and a taken address then answer alike at every step, and asking to move here
  // never touches another account's sign-in code.
  const email = normalizeEmail(body?.email), row = "email-change:" + user.id, purpose = row + ":" + email;
  if (email.length > 254 || !EMAIL_PATTERN.test(email) || !plainEmail(body?.email)) return emailChangeRefusal("invalid");
  if (url.pathname === "/app/api/account/email/start") {
    if (email === normalizeEmail(user.email)) return emailChangeRefusal("same");
    // The owner's own account only: the owner's address answers like any taken one (Gemini review 2026-11-25),
    // and changeUserEmail still refuses it on confirm.
    if (user.isOwner) return emailChangeRefusal("owner");
    const unconfirmed = stepUp ? await stepUp() : null;
    if (unconfirmed) return unconfirmed;
    // Per account and per caller, before any address is looked up, so rotating addresses runs into them.
    const time = Date.now();
    if (!(await allowRequest(db, "email-change:user:" + user.id, CHANGE_USER_LIMITS, time)) || !(await allowClient(db, request, sessionSecret(env), "email-change", time, CHANGE_CLIENT_LIMITS))) {
      return json({ message: L("Příliš mnoho žádostí o změnu e-mailu. Zkus to později.", "Too many email change requests. Try again later.") }, 429);
    }
    const code = randomCode(), lang = requestLanguage(request);
    // Another account has the address (security review 2026-11-09, F5): the same claim, answers and
    // timing as for any address (the mail goes out after the answer), but instead of the code it gets a
    // notice in its own account's language, at most one a day. Any address gets at most
    // MAX_SENDS_PER_DAY mails a day from changes, whichever accounts ask. Keyed hashes, so no address is stored.
    const sent = await claimAndSend(db, env, row, code, purpose, null, time, { change: true, to: email });
    if (sent !== "sent") return codeRefusal(sent);
    const keyOf = async name => name + ":" + (await signText(name + ":" + email, sessionSecret(env))).slice(0, 32);
    const mail = (async () => {
      if (!(await allowRequest(db, await keyOf("email-change-to"), { day: MAX_SENDS_PER_DAY }, time))) return;
      const holder = await db.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
      // The owner's address never gets a change code, also before the owner's first sign-in.
      if (!holder && email === ownerEmail(env)) return;
      if (holder && !(await allowRequest(db, await keyOf("email-taken"), { day: 1 }, time))) return;
      await sendEmail(env, { to: email, ...(holder ? emailTakenEmail(await storedLanguage(db, holder.id)) : emailChangeCodeEmail(lang, code)) });
    })().catch(error => console.error("E-mail change mail failed", error?.code || error?.message));
    if (ctx?.waitUntil) ctx.waitUntil(mail); else await mail;
    return json({ status: "ok" });
  }
  const refused = await useCode(db, env, row, body?.code, purpose);
  if (refused) return refused;
  const known = await heldKnownDevice(request, env, db, user.id);
  const changed = await changeUserEmail(db, env, user.id, email);
  if (changed.error) return emailChangeRefusal(changed.error);
  // As with signing out the other devices (dashboard-auth.js signedOutElsewhere): only this phone keeps the notifications.
  if (body && typeof body === "object" && "pushToken" in body) await keepOnlyPushToken(db, user.id, body.pushToken);
  await notifyOldAddress(env, changed, requestLanguage(request), ctx);
  // The change signs every other device out (session_epoch); this one gets a fresh cookie, and
  // a known device stays one for the new address.
  const response = json({ status: "ok", email: changed.email });
  response.headers.append("Set-Cookie", await userSessionCookie(db, user.id, sessionSecret(env)));
  const device = known ? await knownDeviceCookie(db, env, user.id) : null;
  if (device) response.headers.append("Set-Cookie", device);
  return response;
}

// Confirming it's you before a sensitive change (step-up.js): a code to the account's own address.
// The code lives in the account's own row ("step-up:<id>"), with its own day's limits and wrong
// tries and its own budget, so a stolen session asking for codes or guessing them never locks the
// owner out of signing in by e-mail. App Review's address gets the fixed review code here too: the
// reviewer can delete the account.
// Returns { sent: true }, { pending: true } when a code went out less than a minute ago (still good
// to type in), or the refusal.
const stepUpRow = user => "step-up:" + Number(user.id);
export const STEP_UP_VERIFY_USER_LIMITS = { minute: 5, hour: 15, day: 30 };

export async function sendStepUpCode(request, env, user) {
  const db = env.RAW_DB || env.DB, email = normalizeEmail(user.email), time = Date.now();
  if (!(await allowRequest(db, "step-up:user:" + user.id, CHANGE_USER_LIMITS, time)) || !(await allowClient(db, request, sessionSecret(env), "step-up", time, CHANGE_CLIENT_LIMITS))) {
    return { refused: json({ message: L("Příliš mnoho žádostí o kód. Zkus to později.", "Too many code requests. Try again later.") }, 429) };
  }
  const code = await fixedReviewCode(db, env, email, time) || randomCode();
  const sent = await claimAndSend(db, env, stepUpRow(user), code, "step-up:" + user.id, stepUpCodeEmail(requestLanguage(request), code), time, { stepUp: true, to: email });
  if (sent === "sent") return { sent: true };
  if (sent === "resend") return { pending: true };
  return { refused: codeRefusal(sent) };
}

// The refusal, or null when the code sent by sendStepUpCode was right (and is now used up).
export async function useStepUpCode(request, env, user, input) {
  const db = env.RAW_DB || env.DB, time = Date.now();
  if (!(await allowRequest(db, "step-up-verify:user:" + user.id, STEP_UP_VERIFY_USER_LIMITS, time)) || !(await allowClient(db, request, sessionSecret(env), "step-up-verify", time, VERIFY_LIMITS))) {
    return json({ message: L("Příliš mnoho pokusů. Zkus to za chvíli.", "Too many attempts. Try again in a moment.") }, 429);
  }
  return useCode(db, env, stepUpRow(user), input, "step-up:" + user.id);
}

// zone: the account's time zone when someone else (an admin) made the change.
export async function notifyOldAddress(env, { previous, email }, lang, ctx, zone) {
  if (!emailConfigured(env) || !previous) return;
  const notice = sendEmail(env, { to: previous, ...emailChangedEmail(lang, email, new Date(), zone) }).catch(error => console.error("E-mail change notice failed", error?.code || error?.message));
  if (ctx?.waitUntil) ctx.waitUntil(notice); else await notice;
}
