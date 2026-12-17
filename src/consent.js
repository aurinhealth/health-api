// Consents under GDPR: health data (Art. 9) needs the user's explicit consent,
// and it covers sending data to OpenAI for the AI features (stored as a second
// kind, 'ai', given together with it). Each is stored with the version of the text the user agreed to and when
// (user_consents, migration 0013), so the consent can be shown later. A new
// version of the health text asks everyone again.
import { usageStatements } from './usage-stats.js';
import { L } from './lang.js';
import { deleteFormShares } from './form-share.js';

// 2026-11-06: the sources as examples (WHOOP, Ultrahuman, Wahoo too), breathing,
// blood oxygen, temperature, steps and the journal named (legal review
// 2026-11-05, point 4).
export const CONSENT_VERSION = '2026-11-06';
// The AI text has its own version, stored with each AI consent, so it shows
// which text was agreed to (art. 7(1) GDPR). 2026-11-04: the coach's daily
// summary on Today, Training and Food named in the text (Today audit point 11).
// 2026-11-06: the coach's memory and the journal's sensitive items named.
// 2026-11-10: its own card under the health box, naming OpenAI (USA) at its box
// and that OpenAI does not train on it (release 1.0.1 point 1). The health text
// only lost the AI paragraph that moved there, so CONSENT_VERSION stays: under
// '2026-11-06' builds up to 553 showed the AI paragraph inside the health text,
// builds from 1.0.1 show it on the AI card (both texts in git history of
// ios-native/Aurin/Screens/SetupFlowView.swift, consentPoints).
// 1.1.1 (UX review 2026-12-10): same four points, but the consent is given by the
// button "Agree and continue" with the sentence "By tapping Agree and continue, you
// agree that Aurin processes your health data as described above." right over it;
// earlier builds used a tick box "I agree that Aurin processes my health data as
// described above.". The processing did not change, so the version stays.
// A new AI version does not ask again: only the health version does. Its page
// sends the AI box as ticked, so an AI consent to an older text ends there
// unless it is ticked again.
export const AI_CONSENT_VERSION = '2026-11-10';
// E-mails about new Aurin features (audit of restrictions 2026-11-25, point 1):
// customers' soft opt-in (§ 7(3) of Czech Act 480/2004 Coll.), kept as a third
// kind. Given = may be sent, withdrawn = refused, no row = never asked (accounts
// from before it, which the app asks once and which get nothing until they say
// yes). The version is the date of the sign-up text with the opt-out. Nothing
// sends these e-mails yet: a lawyer confirms the texts first.
export const PRODUCT_EMAILS_VERSION = '2026-11-25';
// Usage statistics (usage-stats.js): 'usage' is saved once the app has told
// the account (legitimate interest, not a consent); withdrawn = objection.
// My form: sharing the measurements of filmed sets (no video) so their accuracy can be
// checked (form-share.js). Its own kind, off until the tester says yes; given = shared,
// withdrawn = refused (and what was shared is deleted), no row = never asked.
export const FORM_SHARE_VERSION = '2026-12-10';
export const CONSENT_KINDS = ['health', 'ai'];

async function consentRows(db, userId) {
  try {
    return (await db.prepare('SELECT kind, version, granted_at, withdrawn_at FROM user_consents WHERE user_id = ?').bind(userId).all()).results || [];
  } catch (error) {
    if (/no such table/i.test(String(error?.message))) return [];
    throw error;
  }
}

// health/ai: {version, grantedAt} while given, otherwise null. `needed`: the app
// asks before showing anything (in the setup guide, or once for an account set
// up earlier). The owner runs the app and decides how data is used, so he is not
// asked; he set the AI up himself, so for him AI counts as allowed until he turns it off.
export async function consentStatus(env) {
  const userId = env.USER_ID ?? env.DB?.userId;
  const rows = userId ? await consentRows(env.DB, userId) : [];
  const given = kind => {
    const row = rows.find(r => r.kind === kind && !r.withdrawn_at);
    return row ? { version: row.version, grantedAt: row.granted_at } : null;
  };
  const health = given('health'), ai = given('ai');
  const aiWithdrawn = rows.some(r => r.kind === 'ai' && r.withdrawn_at);
  return {
    version: CONSENT_VERSION,
    health,
    ai,
    // Health data paused in Settings (health-pause.js): the app shows the paused
    // screen instead of asking as for a new account.
    paused: !health && rows.some(r => r.kind === 'health' && r.withdrawn_at),
    needed: env.USER_IS_OWNER !== true && health?.version !== CONSENT_VERSION,
    aiAllowed: Boolean(ai) || (env.USER_IS_OWNER === true && !aiWithdrawn),
    productEmails: productEmailsChoice(rows),
    // "Share usage data": true while counted, false once turned off, null when the app has not told it yet.
    usage: usageChoice(rows),
    // A yes to an older text does not count: the app asks again.
    formShare: rows.some(r => r.kind === 'form_share' && !r.withdrawn_at && r.version !== FORM_SHARE_VERSION) ? null : choice(rows, 'form_share')
  };
}

function usageChoice(rows) {
  const row = rows.find(r => r.kind === 'usage');
  return row ? !row.withdrawn_at : null;
}

// true while wanted, false once refused, null when never asked.
function choice(rows, kind) {
  const row = rows.find(r => r.kind === kind);
  return row ? !row.withdrawn_at : null;
}
const productEmailsChoice = rows => choice(rows, 'product_emails');

// {health:true}, {ai:true|false}, {productEmails:true|false} and/or {formShare:true|false}. Health consent can only be given here;
// it is taken back by pausing health data (health-pause.js) or deleting the account.
export async function saveConsent(env, input = {}) {
  const userId = env.USER_ID ?? env.DB?.userId;
  if (!userId) throw new Error(L('Přihlas se do aplikace.', 'Sign in to the app.'));
  if (input.health !== undefined && input.health !== true) throw new Error(L('Bez souhlasu se zpracováním údajů o zdraví aplikace fungovat nemůže. Souhlas odvoláš v Nastavení → Soukromí a data.', 'The app can\'t work without consent to process health data. To withdraw it, go to Settings → Privacy and data.'));
  if (input.ai !== undefined && typeof input.ai !== 'boolean') throw new Error(L('Neplatná volba souhlasu s AI.', 'Invalid AI consent choice.'));
  if (input.productEmails !== undefined && typeof input.productEmails !== 'boolean') throw new Error(L('Neplatná volba e-mailů o novinkách.', 'Invalid product news choice.'));
  if (input.usage !== undefined && typeof input.usage !== 'boolean') throw new Error(L('Neplatná volba sdílení údajů o používání.', 'Invalid usage data choice.'));
  if (input.formShare !== undefined && typeof input.formShare !== 'boolean') throw new Error(L('Neplatná volba sdílení měření.', 'Invalid choice for sharing measurements.'));
  if (input.health === undefined && input.ai === undefined && input.productEmails === undefined && input.usage === undefined && input.formShare === undefined) throw new Error(L('Chybí volba souhlasu.', 'No consent choice given.'));
  if (input.formShare === true && !input.health && !(await consentStatus(env)).health) throw new Error(L('Nejdřív je potřeba souhlas se zpracováním údajů o zdraví.', 'Consent to process health data comes first.'));
  if (input.ai !== undefined && !input.health && !(await consentStatus(env)).health) throw new Error(L('Nejdřív je potřeba souhlas se zpracováním údajů o zdraví.', 'Consent to process health data comes first.'));
  const now = new Date().toISOString();
  const grant = kind => env.DB.prepare('INSERT INTO user_consents (user_id, kind, version, granted_at, withdrawn_at) VALUES (?, ?, ?, ?, NULL) ON CONFLICT(user_id, kind) DO UPDATE SET version = excluded.version, granted_at = excluded.granted_at, withdrawn_at = NULL').bind(userId, kind, kind === 'ai' ? AI_CONSENT_VERSION : CONSENT_VERSION, now);
  const statements = [];
  if (input.health === true) statements.push(grant('health'));
  if (input.ai === true) statements.push(grant('ai'));
  if (input.ai === false) statements.push(env.DB.prepare("INSERT INTO user_consents (user_id, kind, version, granted_at, withdrawn_at) VALUES (?, 'ai', ?, ?, ?) ON CONFLICT(user_id, kind) DO UPDATE SET withdrawn_at = excluded.withdrawn_at").bind(userId, AI_CONSENT_VERSION, now, now));
  if (input.productEmails !== undefined) statements.push(productEmailsStatement(env.DB, userId, input.productEmails, now));
  if (input.usage !== undefined) statements.push(...usageStatements(env.DB, userId, input.usage, now));
  if (input.formShare === true) statements.push(env.DB.prepare("INSERT INTO user_consents (user_id, kind, version, granted_at, withdrawn_at) VALUES (?, 'form_share', ?, ?, NULL) ON CONFLICT(user_id, kind) DO UPDATE SET version = excluded.version, granted_at = excluded.granted_at, withdrawn_at = NULL").bind(userId, FORM_SHARE_VERSION, now));
  if (input.formShare === false) statements.push(env.DB.prepare("INSERT INTO user_consents (user_id, kind, version, granted_at, withdrawn_at) VALUES (?, 'form_share', ?, ?, ?) ON CONFLICT(user_id, kind) DO UPDATE SET withdrawn_at = excluded.withdrawn_at").bind(userId, FORM_SHARE_VERSION, now, now));
  await env.DB.batch(statements);
  // Sharing taken back: what was shared is deleted with it.
  if (input.formShare === false) await deleteFormShares(env.DB);
  return { status: 'ok', consent: await consentStatus(env) };
}

export function productEmailsStatement(db, userId, wanted, now = new Date().toISOString()) {
  return wanted
    ? db.prepare("INSERT INTO user_consents (user_id, kind, version, granted_at, withdrawn_at) VALUES (?, 'product_emails', ?, ?, NULL) ON CONFLICT(user_id, kind) DO UPDATE SET version = excluded.version, granted_at = excluded.granted_at, withdrawn_at = NULL").bind(userId, PRODUCT_EMAILS_VERSION, now)
    : db.prepare("INSERT INTO user_consents (user_id, kind, version, granted_at, withdrawn_at) VALUES (?, 'product_emails', ?, ?, ?) ON CONFLICT(user_id, kind) DO UPDATE SET withdrawn_at = excluded.withdrawn_at").bind(userId, PRODUCT_EMAILS_VERSION, now, now);
}
