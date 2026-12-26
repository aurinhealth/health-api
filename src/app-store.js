// Aurin Pro bought in the iPhone app (StoreKit 2, ProStore.swift). The app
// sends each signed transaction (a JWS) to POST /app/api/subscription/transaction
// and Apple sends App Store Server Notifications V2 to /webhooks/app-store
// (renewals, expiry, refunds, revocation). Both are checked here against
// Apple's certificate chain, without a key or a call to Apple: the x5c chain in
// the JWS header must end in Apple Root CA - G3 (pinned by its SHA-256), the
// intermediate and the leaf must carry Apple's marker extensions, each
// certificate must be signed by the next and valid when the JWS was signed, and
// the leaf's key must have signed the JWS. Then the subscriptions row of the
// account is set: plan 'ai' with valid_until = expiresDate, or 'free' when the
// purchase was refunded or revoked.
// The account is found by the appAccountToken the app passes to the purchase
// (a random UUID per account, appAccountToken below) or, for an offer code
// redeemed outside the app (no token), by the account that sent the
// transaction first; later notifications find it by the original transaction id.
// Worker settings (wrangler secret put or vars, see docs/app-store.md):
// APP_STORE_APP_ID: the app's Apple ID from App Store Connect (App Information).
//   Once it is set the store counts as set up (checkoutAvailable) and production
//   notifications must name this app.
// APP_STORE_BUNDLE_ID: optional, health.aurin.app unless set.
import { L } from './lang.js';
import { packProducts, savePackTransaction, refundPackTransaction } from './coach-packs.js';
import { isStaging } from './staging.js';
import { isReviewAccount } from './app-review.js';

// SHA-256 of Apple Root CA - G3 (https://www.apple.com/certificateauthority/).
export const APPLE_ROOT_CA_G3 = '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179';
const LEAF_MARKER = '1.2.840.113635.100.6.11.1';
const INTERMEDIATE_MARKER = '1.2.840.113635.100.6.2.1';

export const bundleId = env => String(env?.APP_STORE_BUNDLE_ID || 'health.aurin.app');
// The two plans of the subscription group "Aurin Pro" (App Store Connect).
export const proProducts = env => [bundleId(env) + '.pro.monthly', bundleId(env) + '.pro.yearly'];
export const storeConfigured = env => Boolean(String(env?.APP_STORE_APP_ID || '').trim());

const refuse = (message, status = 400) => Object.assign(new Error(message), { status });

// ---- DER, just enough for X.509 ----
function tlv(bytes, at) {
  const tag = bytes[at];
  let length = bytes[at + 1], header = 2;
  if (length & 0x80) {
    const n = length & 0x7f;
    if (n < 1 || n > 4) throw refuse('Bad certificate');
    length = 0;
    for (let i = 0; i < n; i++) length = length * 256 + bytes[at + 2 + i];
    header += n;
  }
  const start = at + header, end = start + length;
  if (end > bytes.length) throw refuse('Bad certificate');
  return { tag, start, end, raw: bytes.subarray(at, end), body: bytes.subarray(start, end) };
}
function children(node) {
  const out = [];
  for (let at = 0; at < node.body.length;) { const child = tlv(node.body, at); out.push(child); at = child.end; }
  return out;
}
function oid(body) {
  const parts = [Math.floor(body[0] / 40), body[0] % 40];
  let value = 0;
  for (let i = 1; i < body.length; i++) { value = value * 128 + (body[i] & 0x7f); if (!(body[i] & 0x80)) { parts.push(value); value = 0; } }
  return parts.join('.');
}
function derTime(node) {
  const text = new TextDecoder().decode(node.body);
  // UTCTime YYMMDDHHMMSSZ (years 1950–2049) or GeneralizedTime YYYYMMDDHHMMSSZ.
  const full = node.tag === 0x17 ? (Number(text.slice(0, 2)) >= 50 ? '19' : '20') + text : text;
  return Date.UTC(+full.slice(0, 4), +full.slice(4, 6) - 1, +full.slice(6, 8), +full.slice(8, 10), +full.slice(10, 12), +full.slice(12, 14));
}

function parseCertificate(der) {
  const cert = tlv(der, 0);
  const [tbs, algorithm, signature] = children(cert);
  const fields = children(tbs);
  const rest = fields[0].tag === 0xa0 ? fields.slice(1) : fields;
  const [, , issuer, validity, subject, spki, ...more] = rest;
  const [notBefore, notAfter] = children(validity);
  const extensions = [];
  const wrapper = more.find(node => node.tag === 0xa3);
  if (wrapper) for (const ext of children(children(wrapper)[0])) extensions.push(oid(children(ext)[0].body));
  const keyAlgorithm = children(children(spki)[0]);
  return {
    der, tbs: tbs.raw, issuer: issuer.raw, subject: subject.raw, spki: spki.raw,
    curve: keyAlgorithm[1] ? oid(keyAlgorithm[1].body) : null,
    signatureAlgorithm: oid(children(algorithm)[0].body),
    // A BIT STRING: the first byte counts unused bits.
    signature: signature.body.subarray(1),
    notBefore: derTime(notBefore), notAfter: derTime(notAfter), extensions
  };
}

const CURVES = { '1.2.840.10045.3.1.7': ['P-256', 32], '1.3.132.0.34': ['P-384', 48] };
const HASHES = { '1.2.840.10045.4.3.2': 'SHA-256', '1.2.840.10045.4.3.3': 'SHA-384' };

// An ECDSA signature in DER (SEQUENCE of r and s) as WebCrypto's r||s.
function rawSignature(der, size) {
  const [r, s] = children(tlv(der, 0)).map(node => node.body);
  const out = new Uint8Array(size * 2);
  const put = (value, offset) => { const v = value.subarray(Math.max(0, value.length - size)); if (value.length - v.length && value.subarray(0, value.length - v.length).some(b => b)) throw refuse('Bad signature'); out.set(v, offset + size - v.length); };
  put(r, 0); put(s, size);
  return out;
}

async function publicKey(cert) {
  const curve = CURVES[cert.curve];
  if (!curve) throw refuse('Unsupported key');
  return crypto.subtle.importKey('spki', cert.spki, { name: 'ECDSA', namedCurve: curve[0] }, false, ['verify']);
}

async function signedBy(cert, issuer) {
  const hash = HASHES[cert.signatureAlgorithm], curve = CURVES[issuer.curve];
  if (!hash || !curve) throw refuse('Unsupported certificate signature');
  if (!equalBytes(cert.issuer, issuer.subject)) return false;
  return crypto.subtle.verify({ name: 'ECDSA', hash }, await publicKey(issuer), rawSignature(cert.signature, curve[1]), cert.tbs);
}

const equalBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const hex = buffer => [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('');
const base64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
const base64url = text => base64(String(text).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '='));
const json = bytes => JSON.parse(new TextDecoder().decode(bytes));

// The payload of a JWS signed by Apple's App Store, or an error with status 400.
// roots: SHA-256 fingerprints of the trusted root (Apple's; the tests pass their own).
export async function verifyAppStoreJws(jws, { roots = [APPLE_ROOT_CA_G3] } = {}) {
  const parts = String(jws || '').split('.');
  if (parts.length !== 3) throw refuse(L('Neplatný doklad o nákupu.', 'Invalid purchase record.'));
  let header, payload;
  try { header = json(base64url(parts[0])); payload = json(base64url(parts[1])); } catch { throw refuse(L('Neplatný doklad o nákupu.', 'Invalid purchase record.')); }
  if (header.alg !== 'ES256' || !Array.isArray(header.x5c) || header.x5c.length !== 3) throw refuse(L('Neplatný doklad o nákupu.', 'Invalid purchase record.'));
  const bad = () => refuse(L('Doklad o nákupu nepodepsal App Store.', 'The purchase record is not signed by the App Store.'));
  let leaf, intermediate, root;
  try { [leaf, intermediate, root] = header.x5c.map(c => parseCertificate(base64(c))); } catch { throw bad(); }
  const fingerprint = hex(await crypto.subtle.digest('SHA-256', root.der));
  if (!roots.map(r => String(r).toLowerCase().replace(/:/g, '')).includes(fingerprint)) throw bad();
  if (!leaf.extensions.includes(LEAF_MARKER) || !intermediate.extensions.includes(INTERMEDIATE_MARKER)) throw bad();
  // Valid when it was signed: an old transaction stays readable after a certificate expires.
  const at = Number(payload.signedDate) || Date.now();
  if ([leaf, intermediate, root].some(c => at < c.notBefore || at > c.notAfter)) throw bad();
  if (!(await signedBy(leaf, intermediate)) || !(await signedBy(intermediate, root)) || !(await signedBy(root, root))) throw bad();
  const signature = base64url(parts[2]);
  if (signature.length !== 64) throw bad();
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await publicKey(leaf), signature, new TextEncoder().encode(parts[0] + '.' + parts[1]));
  if (!ok) throw bad();
  return payload;
}

// ---- The subscriptions row ----
// free_trial: the transaction is a free week (Apple's introductory offer, or a
// free promotional one), which gets the reduced AI limits (ai-limit-share.js).
// offer_type: Apple's offerType of the transaction (2 promotional, 3 offer code:
// the pilot's discount or a gift), whose AI spending is counted apart.
// testflight: 1 while the app the account last used is a TestFlight build
// (Apple's signed AppTransaction says Sandbox), its AI counted with TestFlight's.
// install_hash: SHA-256 of that build's appTransactionId (one Apple Account's
// download of the app), so one TestFlight install marks one account (saveAppInstall).
// first_download_at: the day this Apple Account first downloaded Aurin from the
// App Store (AppTransaction.originalPurchaseDate), for the owner's overview.
const COLUMNS = ['first_download_at TEXT', 'app_account_token TEXT', 'original_transaction_id TEXT', 'product_id TEXT', 'store_environment TEXT', 'store_signed_at INTEGER', 'auto_renew INTEGER', 'updated_at TEXT', 'free_trial INTEGER', 'offer_type INTEGER', 'testflight INTEGER', 'install_hash TEXT'];
// The columns are added the first time a statement misses them, so a request
// costs no schema statements once they are there.
export async function ensureStoreColumns(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS subscriptions (user_id INTEGER PRIMARY KEY,plan TEXT NOT NULL DEFAULT 'free',valid_until TEXT)").run();
  for (const column of COLUMNS) await db.prepare('ALTER TABLE subscriptions ADD COLUMN ' + column).run().catch(() => { /* already there */ });
  await db.prepare('CREATE INDEX IF NOT EXISTS subscriptions_app_account_token ON subscriptions(app_account_token)').run();
  await db.prepare('CREATE INDEX IF NOT EXISTS subscriptions_original_transaction ON subscriptions(original_transaction_id)').run();
  await db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS subscriptions_install_hash ON subscriptions(install_hash)').run();
  // claimOriginal's table, filled from the rows already there in the same step.
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS store_originals (original_transaction_id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, signed_at INTEGER NOT NULL)'),
    db.prepare('INSERT OR IGNORE INTO store_originals(original_transaction_id,user_id,signed_at) SELECT original_transaction_id,user_id,COALESCE(store_signed_at,0) FROM subscriptions WHERE original_transaction_id IS NOT NULL')
  ]);
  // revoked_at: the newest refund Apple signed for the subscription (claimOriginal).
  await db.prepare('ALTER TABLE store_originals ADD COLUMN revoked_at INTEGER').run().catch(() => { /* already there */ });
}
export async function withColumns(db, work) {
  try { return await work(); } catch (error) {
    if (!/no such (column|table)|has no column/i.test(String(error?.message || error))) throw error;
    await ensureStoreColumns(db);
    return work();
  }
}

// The account's random UUID that the app passes to every purchase, made the first time it is asked for.
export async function appAccountToken(env) {
  return withColumns(env.DB, () => accountToken(env));
}
async function accountToken(env) {
  const row = await env.DB.prepare('SELECT app_account_token FROM subscriptions WHERE user_id=?').bind(env.USER_ID).first();
  if (row?.app_account_token) return row.app_account_token;
  const token = crypto.randomUUID();
  await env.DB.prepare("INSERT INTO subscriptions(user_id,plan,app_account_token) VALUES(?,'free',?) ON CONFLICT(user_id) DO UPDATE SET app_account_token=COALESCE(subscriptions.app_account_token,excluded.app_account_token)").bind(env.USER_ID, token).run();
  return (await env.DB.prepare('SELECT app_account_token FROM subscriptions WHERE user_id=?').bind(env.USER_ID).first())?.app_account_token || token;
}

// PRO_TESTER_EMAILS (Worker secret, separated by commas or spaces) lists the TestFlight
// testers who have Pro without a purchase once the paywall is on; the App
// Review account never, so the reviewer still meets the paywall. Petr, 10 Nov 2026.
// The owner and the AI_PAID_LIMIT_USER_IDS accounts (ai-limit-share.js) have Pro without a
// purchase too, so it does not end when their Sandbox subscription runs out; the owner on the
// live server only, so the test server still shows him the paywall. Petr, 8 Dec 2026.
export function proTester(env) {
  if (isReviewAccount(env)) return false;
  if (env?.USER_IS_OWNER === true && !isStaging(env)) return true;
  // The coach evaluation (coach-eval.js) runs on the test server, whose paywall is on (#1632): it measures the Pro coach.
  if (env?.COACH_EVAL === true && isStaging(env)) return true;
  if (Number(env?.USER_ID) > 0 && String(env?.AI_PAID_LIMIT_USER_IDS || '').split(/[,\s]+/).some(id => id !== '' && Number(id) === Number(env.USER_ID))) return true;
  const email = String(env?.USER_EMAIL || '').trim().toLowerCase();
  return Boolean(email) && String(env?.PRO_TESTER_EMAILS || '').split(/[,\s]+/).some(listed => listed.toLowerCase() === email);
}

// PRO_TESTFLIGHT=true (Worker secret) gives Pro to every account last seen on a
// TestFlight build, also the anonymous testers of the public link; their AI group
// stays "testflight". Only a record with appTransactionId (iOS 18.4 and later) gives Pro:
// one without it is the same signed text for any account, so one copy would make any
// number of new accounts Pro (penetration test 2026-11-10); such an account still counts
// with TestFlight for AI limits (saveAppInstall). App Review uses the same Sandbox: the review account is left
// out, a reviewer's own new account is not (Review Notes ask for the review account;
// switch it off if Apple says the paywall is missing). Petr, 10 Nov 2026.
const testflightPro = (env, row) => env?.PRO_TESTFLIGHT === 'true' && testflightInstall(row) && !isReviewAccount(env);
// Last seen on a TestFlight build whose appTransactionId this account holds.
const testflightInstall = row => Number(row?.testflight) === 1 && Boolean(row?.install_hash);

// Pro: a listed tester, a TestFlight account with PRO_TESTFLIGHT, or a purchase that counts.
export function proActive(env, row, now = Date.now()) {
  return proTester(env) || testflightPro(env, row) || purchaseActive(env, row, now);
}

// Pro bought and not expired; alone, it is what Settings shows (storePurchase).
// A Sandbox purchase (TestFlight, sandbox testers) costs nothing, so on the live
// server it counts for the owner (testing the paid app), the App Review account and
// the one account of a TestFlight install (saveAppInstall): the app told such a tester
// "Aurin Pro is active" while the server refused the coach (a tester, 26 Dec 2026).
// Nobody gets Pro before buying, so App Review still meets the paywall, also with an
// account of its own (PRO_TESTFLIGHT did not, rejected 30 Nov 2026). The AI limits stay
// those of the group "testflight" (ai-limit-share.js). On the test server it counts for
// everyone; a Sandbox coach pack still only there (coach-packs.js counts).
function purchaseActive(env, row, now = Date.now()) {
  if (!(row?.plan === 'ai' && row.valid_until && Date.parse(row.valid_until) > now)) return false;
  return row.store_environment !== 'Sandbox' || isStaging(env) || env?.USER_IS_OWNER === true || isReviewAccount(env) || testflightInstall(row);
}

// The account's plan row as proActive reads it; null without one.
export async function subscriptionRow(env) {
  const db = env.DB, id = env.USER_ID ?? db.userId;
  return withColumns(db, () => db.prepare('SELECT plan,valid_until,store_environment,testflight,install_hash FROM subscriptions WHERE user_id=?').bind(id).first());
}

// What the App Store says about the account's purchase, for /app/api/subscription.
export async function storePurchase(env) {
  if (!env?.DB || !(Number(env.USER_ID) > 0)) return null;
  const row = await withColumns(env.DB, () => env.DB.prepare('SELECT plan,valid_until,product_id,store_environment,auto_renew,original_transaction_id,testflight,install_hash FROM subscriptions WHERE user_id=?').bind(env.USER_ID).first());
  if (!row?.original_transaction_id) return null;
  const active = purchaseActive(env, row);
  return { active, productId: row.product_id, expiresAt: row.valid_until, environment: row.store_environment, autoRenew: row.auto_renew == null ? null : row.auto_renew === 1 };
}

const ENVIRONMENTS = new Set(['Production', 'Sandbox']);

// A pack of extra coach messages (coach-packs.js), not the subscription.
const isPack = (env, tx) => packProducts(bundleId(env)).includes(tx.productId);

// Checks a decoded transaction belongs to this app and plan.
function checkTransaction(env, tx) {
  if (tx.bundleId !== bundleId(env)) throw refuse(L('Nákup patří jiné aplikaci.', 'The purchase belongs to another app.'));
  if (!proProducts(env).includes(tx.productId) && !isPack(env, tx)) throw refuse(L('Neznámý tarif.', 'Unknown plan.'));
  // Xcode's local StoreKit testing signs with its own key, which never verifies above.
  if (!ENVIRONMENTS.has(tx.environment)) throw refuse(L('Nákup z neznámého prostředí.', 'Purchase from an unknown environment.'));
  if (!tx.originalTransactionId) throw refuse(L('Neplatný doklad o nákupu.', 'Invalid purchase record.'));
}

// plan and valid_until from a transaction (and its renewal info for the grace period).
function planOf(tx, renewal, type) {
  const expires = Number(tx.expiresDate) || 0;
  const grace = Number(renewal?.gracePeriodExpiresDate) || 0;
  if (tx.revocationDate) return { plan: 'free', validUntil: new Date(Number(tx.revocationDate)).toISOString() };
  if (type === 'EXPIRED' || type === 'GRACE_PERIOD_EXPIRED') return { plan: 'free', validUntil: expires ? new Date(expires).toISOString() : null };
  const until = Math.max(expires, grace);
  return until ? { plan: 'ai', validUntil: new Date(until).toISOString() } : { plan: 'free', validUntil: null };
}

const signedAtOf = tx => Number(tx.signedDate) || Date.now();

// One row per original transaction (one subscription of one Apple ID): the
// account it belongs to and the newest record Apple signed for it. Claimed in
// one statement, so two accounts sending the same purchase at once cannot both
// get it, and an older record never undoes a newer one, even when the account's
// row held another subscription in between (refunded, another purchase, then
// the old record again). Apple's own notifications (fromApple) move the mark
// whichever account holds it. Account 0 holds a subscription Apple refunded
// before any account sent it (handleAppStoreNotification): the record from
// before the refund is then an older one, and a newer one (bought again) gives
// the subscription to the account that sends it. revoked_at keeps the signed
// time of the newest refund, which signed_at loses when the subscription is
// bought again (keepEndedPurchases needs it).
// 'ok': the newest record so far, write it; 'stale': an older one; 'taken': another account's.
async function claimOriginal(db, userId, tx, fromApple = false) {
  const original = String(tx.originalTransactionId);
  const result = await withColumns(db, () => db.prepare('INSERT INTO store_originals(original_transaction_id,user_id,signed_at,revoked_at) VALUES(?,?,?,?) ON CONFLICT(original_transaction_id) DO UPDATE SET user_id=CASE WHEN store_originals.user_id=0 THEN excluded.user_id ELSE store_originals.user_id END,signed_at=excluded.signed_at,revoked_at=COALESCE(excluded.revoked_at,store_originals.revoked_at) WHERE (? OR store_originals.user_id IN (0,excluded.user_id)) AND store_originals.signed_at<=excluded.signed_at')
    .bind(original, userId, signedAtOf(tx), tx.revocationDate ? signedAtOf(tx) : null, fromApple ? 1 : 0).run());
  if (result.meta.changes) return 'ok';
  if (fromApple) return 'stale';
  const holder = await db.prepare('SELECT user_id FROM store_originals WHERE original_transaction_id=?').bind(original).first();
  return [0, Number(userId)].includes(Number(holder?.user_id)) ? 'stale' : 'taken';
}

// The statements that settle an account's purchases, run in the batch that
// deletes the account (account-data.js): all or nothing, and none of its rows is
// left for one of Apple's notifications to find while the rest of its data is
// still being deleted. A subscription that no longer gives Pro (refunded, run
// out) stays under account 0 with its newest signed time, so its records from
// before give nothing to a new account. The running one goes with the account,
// and the person's new account may restore it (saveAppTransaction); if it was
// refunded once and bought again, it stays under account 0 from that refund on,
// so only the records from before the refund give nothing. A refund that comes
// later finds no account and is remembered like any other (handleAppStoreNotification).
export function keepEndedPurchases(db, userId, now = Date.now()) {
  return [
    db.prepare("UPDATE store_originals SET user_id=0 WHERE user_id=? AND original_transaction_id NOT IN (SELECT original_transaction_id FROM subscriptions WHERE user_id=? AND plan='ai' AND valid_until>? AND original_transaction_id IS NOT NULL)").bind(userId, userId, new Date(now).toISOString()),
    db.prepare('UPDATE store_originals SET user_id=0,signed_at=revoked_at WHERE user_id=? AND revoked_at IS NOT NULL').bind(userId),
    // Bounded like every delete of an account's data (account-data.js); an account has a few of these rows.
    db.prepare('DELETE FROM store_originals WHERE rowid IN (SELECT rowid FROM store_originals WHERE user_id = ? LIMIT ?)').bind(userId, 100),
    db.prepare('DELETE FROM subscriptions WHERE rowid IN (SELECT rowid FROM subscriptions WHERE user_id = ? LIMIT ?)').bind(userId, 1)
  ];
}

// The cron's cleanup: a purchase kept under account 0 is forgotten KEPT_DAYS
// after its newest record, when every older record of it has run out (a period
// is a year at most; Aurin extends no renewal dates), so it would give no Pro anyway.
const KEPT_DAYS = 400;
export async function forgetEndedPurchases(db, now = Date.now()) {
  try { return Number((await db.prepare('DELETE FROM store_originals WHERE user_id=? AND signed_at<?').bind(0, now - KEPT_DAYS * 864e5).run())?.meta?.changes) || 0; }
  catch (error) { if (/no such table/i.test(String(error?.message))) return 0; throw error; }
}

// Writes the transaction to the row of userId, unless a newer one of the same
// subscription is there already (claimOriginal keeps the order of each
// subscription). Another subscription takes the row's place only while it gives Pro,
// or while the row's own gives none (an expired TestFlight purchase does not
// push out the App Store one). A Sandbox one never pushes out a running App
// Store one: a paying tester's TestFlight purchase would end their Pro (proActive).
async function write(db, userId, tx, renewal, type) {
  const { plan, validUntil } = planOf(tx, renewal, type);
  const signedAt = signedAtOf(tx);
  const now = new Date().toISOString();
  const autoRenew = renewal && renewal.autoRenewStatus != null ? (Number(renewal.autoRenewStatus) === 1 ? 1 : 0) : null;
  await withColumns(db, () => db.prepare("INSERT INTO subscriptions(user_id,plan,valid_until,original_transaction_id,product_id,store_environment,store_signed_at,auto_renew,updated_at,free_trial,offer_type) VALUES(?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET plan=excluded.plan,valid_until=excluded.valid_until,original_transaction_id=excluded.original_transaction_id,product_id=excluded.product_id,store_environment=excluded.store_environment,store_signed_at=excluded.store_signed_at,auto_renew=COALESCE(excluded.auto_renew,subscriptions.auto_renew),updated_at=excluded.updated_at,free_trial=excluded.free_trial,offer_type=excluded.offer_type WHERE subscriptions.store_signed_at IS NULL OR (subscriptions.original_transaction_id IS excluded.original_transaction_id AND subscriptions.store_signed_at<=excluded.store_signed_at) OR (subscriptions.original_transaction_id IS NOT excluded.original_transaction_id AND ((excluded.plan='ai' AND excluded.valid_until>? AND NOT (excluded.store_environment='Sandbox' AND subscriptions.store_environment IS NOT 'Sandbox' AND subscriptions.plan='ai' AND subscriptions.valid_until>?)) OR subscriptions.plan<>'ai' OR subscriptions.valid_until IS NULL OR subscriptions.valid_until<=?))")
    .bind(userId, plan, validUntil, String(tx.originalTransactionId), tx.productId, tx.environment, signedAt, autoRenew, now, Number(tx.offerType) === 1 || tx.offerDiscountType === 'FREE_TRIAL' ? 1 : 0, Number(tx.offerType) > 0 ? Number(tx.offerType) : null, now, now, now).run());
  return { plan, validUntil };
}

// POST /app/api/subscription/transaction {signedTransaction}: a purchase, a
// renewal, a restore or a redeemed code the app saw (Transaction.updates).
export async function saveAppTransaction(env, body, options = {}) {
  const tx = await verifyAppStoreJws(body?.signedTransaction, options);
  checkTransaction(env, tx);
  const mine = await appAccountToken(env);
  const theirs = String(tx.appAccountToken || '').toLowerCase();
  // Bought under another account: refused while that account exists. Once it is
  // deleted (its row and token are gone), the person's new account may restore the
  // purchase: the first one to send it keeps it (claimOriginal), unless the
  // purchase had ended or was refunded by then (keepEndedPurchases); a pack stays spent.
  if (theirs && theirs !== mine.toLowerCase() && await (env.RAW_DB || env.DB).prepare('SELECT 1 FROM subscriptions WHERE app_account_token=?').bind(theirs).first()) throw refuse(L('Tento nákup patří jinému účtu Aurin.', 'This purchase belongs to another Aurin account.'), 409);
  if (isPack(env, tx)) return savePackTransaction(env, tx);
  // An offer code redeemed outside the app has no token: the first account to send it keeps it.
  const claim = await claimOriginal(env.RAW_DB || env.DB, env.USER_ID, tx);
  if (claim === 'taken') throw refuse(L('Tento nákup patří jinému účtu Aurin.', 'This purchase belongs to another Aurin account.'), 409);
  if (claim === 'stale') return { status: 'ok', stale: true, productId: tx.productId, environment: tx.environment };
  await linkStoreEvents(env.RAW_DB || env.DB, env.USER_ID, String(tx.originalTransactionId));
  const saved = await write(env.DB, env.USER_ID, tx, null, null);
  return { status: 'ok', plan: saved.plan, validUntil: saved.validUntil, productId: tx.productId, environment: tx.environment };
}

// POST /app/api/subscription/install {signedAppTransaction}: the app's
// AppTransaction, signed by Apple, says whether this install came from
// TestFlight (receiptType Sandbox) or the App Store (Production). A TestFlight
// tester without a test purchase is then counted with TestFlight, not with the
// accounts without a purchase. Written only when it changes.
// One TestFlight install marks one account: every account signed in on it
// sends the same appTransactionId, whose hash is unique among the rows, so
// accounts made in bulk cannot all join the testers with one record. A record
// without the id has nothing to hold it by and marks as before.
export async function saveAppInstall(env, body, options = {}) {
  const app = await verifyAppStoreJws(body?.signedAppTransaction, options);
  if (app.bundleId !== bundleId(env)) throw refuse(L('Doklad patří jiné aplikaci.', 'The record belongs to another app.'));
  if (!ENVIRONMENTS.has(app.receiptType)) throw refuse(L('Doklad z neznámého prostředí.', 'Record from an unknown environment.'));
  let testflight = app.receiptType === 'Sandbox' ? 1 : 0;
  // The App Review account's purchase counts without it (purchaseActive), so it never
  // keeps the install from an account the reviewer makes on the same phone.
  const hash = testflight && app.appTransactionId && !isReviewAccount(env) ? hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(app.appTransactionId)))) : null;
  // Sandbox records always carry 2013-08-01, so only an App Store download has a date.
  const downloaded = app.receiptType === 'Production' && Number(app.originalPurchaseDate) > 0 ? new Date(Number(app.originalPurchaseDate)).toISOString().slice(0, 10) : null;
  const save = (flag, install) => withColumns(env.DB, () => env.DB.prepare("INSERT INTO subscriptions(user_id,plan,testflight,install_hash,first_download_at) VALUES(?,'free',?,?,?) ON CONFLICT(user_id) DO UPDATE SET testflight=excluded.testflight,install_hash=excluded.install_hash,first_download_at=COALESCE(excluded.first_download_at,subscriptions.first_download_at) WHERE subscriptions.testflight IS NOT excluded.testflight OR subscriptions.install_hash IS NOT excluded.install_hash OR (excluded.first_download_at IS NOT NULL AND subscriptions.first_download_at IS NOT excluded.first_download_at)").bind(env.USER_ID, flag, install, downloaded).run());
  try { await save(testflight, hash); } catch (error) {
    // Another account holds this install.
    if (!/UNIQUE constraint/i.test(String(error?.message || error))) throw error;
    testflight = 0;
    await save(0, null);
  }
  return { status: 'ok', testflight: testflight === 1 };
}

// ---- The history of Apple's notifications ----
// One row per notification Apple signed for this app (deduplicated by its
// notificationUUID, as Apple resends), written before anything below decides
// to leave it, so a purchase no account has sent yet keeps its history too:
// user_id is then 0 and original_transaction_id links it once an account
// holds the subscription (store_originals). Only what the owner's overview
// needs (what happened, when, to which plan, and since 2026-11-28 the price,
// currency, App Store country and purchase vs renewal for the revenue estimate
// net of VAT; the page shows the country only summed up), never the account's
// token. Kept STORE_EVENT_DAYS, deleted with the account (PERSONAL_TABLES).
const STORE_EVENT_DAYS = 730;
const STORE_EVENTS = 'CREATE TABLE IF NOT EXISTS store_events (notification_uuid TEXT PRIMARY KEY, user_id INTEGER NOT NULL DEFAULT 0, original_transaction_id TEXT, type TEXT NOT NULL, subtype TEXT, product_id TEXT, environment TEXT, ownership TEXT, free_trial INTEGER, offer_type INTEGER, auto_renew INTEGER, expiration_intent INTEGER, expires_at INTEGER, revoked_at INTEGER, signed_at INTEGER NOT NULL, price INTEGER, currency TEXT, storefront TEXT, reason TEXT)';
const PRICE_COLUMNS = ['price INTEGER', 'currency TEXT', 'storefront TEXT', 'reason TEXT'];

export async function ensureStoreEvents(db) {
  await db.prepare(STORE_EVENTS).run();
  for (const column of PRICE_COLUMNS) await db.prepare('ALTER TABLE store_events ADD COLUMN ' + column).run().catch(() => { /* already there */ });
  await db.batch([
    db.prepare(STORE_EVENTS),
    db.prepare('CREATE INDEX IF NOT EXISTS store_events_user ON store_events(user_id, signed_at)'),
    db.prepare('CREATE INDEX IF NOT EXISTS store_events_original ON store_events(original_transaction_id)')
  ]);
}

export async function recordStoreEvent(db, note, tx, renewal, userId = 0) {
  const uuid = String(note?.notificationUUID || '');
  if (!uuid) return false;
  const data = note.data || {};
  const num = value => value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
  const statement = () => db.prepare('INSERT INTO store_events(notification_uuid,user_id,original_transaction_id,type,subtype,product_id,environment,ownership,free_trial,offer_type,auto_renew,expiration_intent,expires_at,revoked_at,signed_at,price,currency,storefront,reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(notification_uuid) DO NOTHING')
    .bind(uuid, Number(userId) || 0, tx?.originalTransactionId != null ? String(tx.originalTransactionId) : null, String(note.notificationType || ''), note.subtype ? String(note.subtype) : null,
      tx?.productId ? String(tx.productId) : null, String(data.environment || tx?.environment || '') || null, tx?.inAppOwnershipType ? String(tx.inAppOwnershipType) : null,
      tx ? (Number(tx.offerType) === 1 || tx.offerDiscountType === 'FREE_TRIAL' ? 1 : 0) : null, num(tx?.offerType),
      renewal?.autoRenewStatus != null ? (Number(renewal.autoRenewStatus) === 1 ? 1 : 0) : null, num(renewal?.expirationIntent),
      num(tx?.expiresDate), num(tx?.revocationDate), num(note.signedDate) || Date.now(),
      num(tx?.price), tx?.currency ? String(tx.currency).slice(0, 3) : null, tx?.storefront ? String(tx.storefront).slice(0, 3) : null, tx?.transactionReason ? String(tx.transactionReason) : null);
  try { await statement().run(); } catch (error) {
    if (!/no such table|has no column/i.test(String(error?.message || error))) throw error;
    await ensureStoreEvents(db);
    await statement().run();
  }
  return true;
}

// The history Apple sent before an account held the subscription joins that
// account, so it is exported and deleted with it.
export async function linkStoreEvents(db, userId, original) {
  if (!(Number(userId) > 0) || !original) return;
  await db.prepare('UPDATE store_events SET user_id=? WHERE original_transaction_id=? AND user_id=?').bind(Number(userId), String(original), 0).run()
    .catch(error => { if (!/no such table/i.test(String(error?.message))) console.error('Store events not linked', error?.message || error); });
}

// The cron's cleanup of the history older than STORE_EVENT_DAYS.
export async function forgetOldStoreEvents(db, now = Date.now()) {
  try { return Number((await db.prepare('DELETE FROM store_events WHERE signed_at<?').bind(now - STORE_EVENT_DAYS * 864e5).run())?.meta?.changes) || 0; }
  catch (error) { if (/no such table/i.test(String(error?.message))) return 0; throw error; }
}

// POST /webhooks/app-store: App Store Server Notifications V2 ({signedPayload}).
// Apple retries an answer other than 2xx, so a notification for an account we
// do not know (yet) is answered 200 and left: the app sends that purchase itself.
export async function handleAppStoreNotification(request, env, options = {}) {
  let body;
  try { body = await request.json(); } catch { return Response.json({ status: 'error', message: 'Bad request' }, { status: 400 }); }
  try {
    const note = await verifyAppStoreJws(body?.signedPayload, options);
    const data = note.data || {};
    if (note.notificationType === 'TEST') return Response.json({ status: 'ok', test: true });
    if (data.bundleId !== bundleId(env)) return Response.json({ status: 'error', message: 'Wrong app' }, { status: 400 });
    if (data.environment === 'Production' && storeConfigured(env) && String(data.appAppleId) !== String(env.APP_STORE_APP_ID).trim()) return Response.json({ status: 'error', message: 'Wrong app' }, { status: 400 });
    const tx = data.signedTransactionInfo ? await verifyAppStoreJws(data.signedTransactionInfo, options) : null;
    const renewal = tx && data.signedRenewalInfo ? await verifyAppStoreJws(data.signedRenewalInfo, options) : null;
    if (tx) checkTransaction(env, tx);
    // The holder known so far (the account whose token the purchase carries);
    // a later notification of the same subscription finds it through store_originals.
    const known = tx?.appAccountToken ? await withColumns(env.DB, () => env.DB.prepare('SELECT user_id FROM subscriptions WHERE app_account_token=?').bind(String(tx.appAccountToken).toLowerCase()).first()) : null;
    const owner = known || (tx ? await withColumns(env.DB, () => env.DB.prepare('SELECT user_id FROM store_originals WHERE original_transaction_id=?').bind(String(tx.originalTransactionId)).first()) : null);
    // The history only feeds the owner's overview: it never holds up Pro.
    await recordStoreEvent(env.DB, note, tx, renewal, owner?.user_id).catch(error => console.error('Store event not kept', error?.message || error));
    if (!tx) return Response.json({ status: 'ok', ignored: note.notificationType });
    // A refunded pack stops counting; nothing else about a pack needs the server.
    if (isPack(env, tx)) return Response.json({ status: 'ok', refunded: tx.revocationDate || note.notificationType === 'REFUND' ? await refundPackTransaction(env.DB, tx) : false });
    const original = String(tx.originalTransactionId);
    const byToken = known;
    const rows = byToken ? [byToken] : (await withColumns(env.DB, () => env.DB.prepare('SELECT user_id FROM subscriptions WHERE original_transaction_id=?').bind(original).all())).results || [];
    // The holder, also when its row holds another subscription by now.
    const held = owner || rows[0];
    let holder = Number(held?.user_id) || 0;
    // No account has sent this purchase (yet). Its refund is remembered, so the
    // record from before it gives nothing later; an account that sent it in the
    // same moment is read back and loses Pro below. A refund of a period that
    // has run out is left: its record gives no Pro anyway, and remembering it
    // would make the paid period's record, signed before it, an older one.
    if (!holder && tx.revocationDate && Number(tx.expiresDate) > Date.now()) {
      await claimOriginal(env.DB, 0, tx, true);
      holder = Number((await env.DB.prepare('SELECT user_id FROM store_originals WHERE original_transaction_id=?').bind(original).first())?.user_id) || 0;
    }
    if (!holder) return Response.json({ status: 'ok', unknown: true });
    if (await claimOriginal(env.DB, holder, tx, true) === 'stale') return Response.json({ status: 'ok', stale: true });
    await linkStoreEvents(env.DB, holder, original);
    // Pro goes to the holder only; its end also reaches a copy made before claimOriginal.
    const { plan } = planOf(tx, renewal, note.notificationType);
    const targets = new Set([holder, ...(plan === 'free' ? rows.map(row => Number(row.user_id)) : [])]);
    for (const userId of targets) await write(env.DB, userId, tx, renewal, note.notificationType);
    return Response.json({ status: 'ok', plan });
  } catch (error) {
    if (error.status) return Response.json({ status: 'error', message: error.message }, { status: error.status });
    throw error;
  }
}
