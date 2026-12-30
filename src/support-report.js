// "Nahlásit problém" in the app's Settings: the user's description, an
// optional screenshot and the app's diagnostics (versions, connections, last
// errors, the week's failed requests), with what the server knows went wrong
// for the user (serverSnapshot). Stored per user (migrations/0016_support_reports.sql)
// and e-mailed to the operator (CONTACT_EMAIL, else OWNER_EMAIL) when e-mail
// is set up, led by the findings worth a look (reportFindings).
// "Navrhnout funkci" goes the same way with kind "idea": just the text and the
// app version, no screenshot and no server snapshot; it shares the daily limit.
// "How are your first days with Aurin?" on Today (kind "first_days"): the tapped
// answer at once, the optional text after it, with the app version only. The
// answer counts once per account and stays out of the reports' limits.
// The e-mail opens with where the report came from (reportWhere): the device and
// app, the screens before it, the Apple Watch and its app, the last requests;
// also without diagnostics, from the request's own headers (client).
import { L } from "./lang.js";
import { emailConfigured, sendEmail } from "./email-sender.js";
import { signText, sessionSecret, timingSafeEqualString } from "./dashboard-auth.js";
import { appOrigin } from "./app-origin.js";

export const MAX_MESSAGE = 4000;
// Base64 of the JPEG; under D1's 2 MB value limit with room for the rest.
export const MAX_SCREENSHOT_BASE64 = 1_400_000;
export const MAX_DIAGNOSTICS = 32_000;
export const DAILY_REPORTS = 5;
const MIN_GAP_SECONDS = 20;

async function ensure(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS support_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    message TEXT NOT NULL,
    screenshot_base64 TEXT,
    diagnostics_json TEXT,
    emailed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_support_reports_user ON support_reports(user_id, created_at DESC)").run();
}

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// The answers of the first days question, in the operator's e-mail as on the button.
const FIRST_DAYS = { lost: "Not sure where to start", broken: "Something didn't work", missing: "Something's missing", good: "Going well", other: "Something else" };
const FIRST_DAYS_TEXTS = 3;
const NOT_FIRST_DAYS = "COALESCE(json_extract(diagnostics_json,'$.kind'),'')<>'first_days'";

function validateFirstDays(body) {
  const answer = typeof body.answer === "string" && Object.hasOwn(FIRST_DAYS, body.answer) ? body.answer : null;
  if (!answer) throw fail(L("Neplatná odpověď.", "Invalid answer."));
  const text = typeof body.message === "string" ? body.message.trim() : "";
  if (text.length > MAX_MESSAGE) throw fail(L("Popis je příliš dlouhý.", "The description is too long."));
  const app = Object.fromEntries(["app", "ios", "language"].filter(key => typeof body.diagnostics?.[key] === "string").map(key => [key, body.diagnostics[key].replace(/[\x00-\x1f\x7f]+/g, " ").slice(0, 40)]));
  return { message: FIRST_DAYS[answer] + (text ? `\n\n${text}` : ""), screenshot: null, diagnostics: JSON.stringify({ ...app, kind: "first_days", answer, ...(text ? { text: true } : {}) }), idea: true, firstDays: true, text: Boolean(text) };
}

// The checked report, or an error with its HTTP status.
export function validateReport(body) {
  if (body?.kind === "first_days") return validateFirstDays(body);
  const idea = body?.kind === "idea";
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (message.length < 3) throw fail(idea ? L("Napiš svůj nápad.", "Describe your idea.") : L("Popiš, co se stalo.", "Describe what happened."));
  if (message.length > MAX_MESSAGE) throw fail(L("Popis je příliš dlouhý.", "The description is too long."));
  let screenshot = null;
  if (!idea && body.screenshot != null && body.screenshot !== "") {
    if (typeof body.screenshot !== "string") throw fail(L("Snímek obrazovky není platný obrázek.", "The screenshot isn't a valid image."));
    screenshot = body.screenshot.replace(/^data:image\/jpeg;base64,/i, "").replace(/\s+/g, "");
    if (screenshot.length > MAX_SCREENSHOT_BASE64) throw fail(L("Snímek je příliš velký. Vyber menší obrázek.", "The image is too large. Choose a smaller one."), 413);
    // JPEG only: base64 of the FF D8 FF start marker.
    if (!/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(screenshot)) throw fail(L("Snímek obrazovky není platný obrázek.", "The screenshot isn't a valid image."));
  }
  let diagnostics = null;
  if (body.diagnostics != null) {
    if (typeof body.diagnostics !== "object" || Array.isArray(body.diagnostics)) throw fail(L("Diagnostika není platná.", "The diagnostics aren't valid."));
    diagnostics = JSON.stringify(body.diagnostics);
    if (diagnostics.length > MAX_DIAGNOSTICS) throw fail(L("Diagnostika je příliš velká.", "The diagnostics are too large."), 413);
  }
  // The kind is kept with the diagnostics, so the table needs no new column.
  // Only the server names it: a sent one could pass a report off as the first days answer, which has no daily limit.
  if (idea || diagnostics) diagnostics = JSON.stringify({ ...(diagnostics ? JSON.parse(diagnostics) : {}), kind: idea ? "idea" : undefined });
  return { message, screenshot, diagnostics, idea };
}

// A few reports a day per user, not two in a row.
async function assertAllowed(db, idea) {
  const row = await db.prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN created_at>=datetime('now',?) THEN 1 ELSE 0 END) AS recent FROM support_reports WHERE user_id=? AND created_at>=datetime('now','-1 day') AND " + NOT_FIRST_DAYS).bind(`-${MIN_GAP_SECONDS} seconds`, db.userId).first();
  if (Number(row?.n || 0) >= DAILY_REPORTS) throw fail(L("Dnešní limit hlášení je vyčerpaný. Zkus to zítra, nebo napiš na podporu e-mailem.", "You've reached today's report limit. Try again tomorrow, or email support."), 429);
  if (Number(row?.recent || 0) > 0) throw fail(idea ? L("Před chvílí odešel návrh. Další pošli za pár sekund.", "An idea was sent a moment ago. Send another in a few seconds.") : L("Před chvílí odešlo hlášení. Další pošli za pár sekund.", "A report was sent a moment ago. Send another in a few seconds."), 429);
}

const cut = (value, length = 300) => value == null ? null : String(value).slice(0, length);

// What the server knows went wrong for this user: every sync's state with its
// last error and failed steps, and sends to other apps that failed in the last
// two weeks. Times are UTC.
export async function serverSnapshot(db) {
  const all = async (sql, ...args) => (await db.prepare(sql).bind(...args).all().catch(() => null))?.results || [];
  const syncs = (await all("SELECT sync_name, status, finished_at, updated_at, details_json FROM sync_status WHERE user_id=? ORDER BY sync_name", db.userId)).map(row => {
    let details = {};
    try { details = JSON.parse(row.details_json || "{}") || {}; } catch {}
    const problems = (Array.isArray(details.results) ? details.results : []).filter(r => r?.status && !/^(ok|done|completed|skipped)$/.test(r.status)).slice(0, 5)
      .map(r => ({ source: cut(r.source, 40), status: cut(r.status, 40), message: cut(r.message) }));
    const lastError = details.lastError || details.error;
    return { name: row.sync_name, status: row.status, finishedAt: row.finished_at, updatedAt: row.updated_at, ...(lastError ? { lastError: cut(lastError) } : {}), ...(details.lastErrorAt ? { lastErrorAt: details.lastErrorAt } : {}), ...(problems.length ? { problems } : {}) };
  });
  const failedSends = (await all("SELECT destination, activity_key, status, message, attempts, updated_at FROM sync_sends WHERE user_id=? AND status IN ('error','unknown') AND updated_at>=datetime('now','-14 days') ORDER BY updated_at DESC LIMIT 10", db.userId))
    .map(r => ({ destination: r.destination, activity: cut(r.activity_key, 80), status: r.status, message: cut(r.message), attempts: r.attempts, updatedAt: r.updated_at }));
  return { syncs, failedSends };
}

// One line for each thing worth a look, from the app's diagnostics and the
// server's snapshot; empty when nothing stands out.
export function reportFindings(diagnostics, server, now = Date.now()) {
  const d = diagnostics && typeof diagnostics === "object" ? diagnostics : {};
  const out = [];
  const connections = Array.isArray(d.connections) ? d.connections.filter(c => c?.connected) : [];
  for (const c of connections) {
    if (c.needsReconnect) out.push(`${c.id}: needs reconnecting${c.lastError ? ` (${c.lastError})` : ""}`);
    else if (c.lastError) out.push(`${c.id}: last error ${c.lastErrorAt || ""} ${c.lastError}`);
    const hours = Math.floor((now - Date.parse(c.lastSuccessAt)) / 3_600_000);
    if (hours >= 24) out.push(`${c.id}: nothing new for ${hours} h (last ${c.lastSuccessAt})`);
    if (Array.isArray(c.missingPermissions) && c.missingPermissions.length) out.push(`${c.id}: missing permissions ${c.missingPermissions.join(", ")}`);
  }
  const apple = d.appleHealth;
  if (apple?.on === false && connections.some(c => c.id === "apple")) out.push("apple: switched off on the iPhone, while the account still has it connected");
  if (apple?.lastError) out.push(`apple: ${apple.lastError}`);
  for (const [screen, message] of Object.entries(d.lastErrors && typeof d.lastErrors === "object" ? d.lastErrors : {})) out.push(`on screen (${screen}): ${message}`);
  const recent = Array.isArray(d.recentErrors) ? d.recentErrors : [];
  const crashes = Array.isArray(d.crashes) ? d.crashes : [];
  if (crashes.length) out.push(`${crashes.length} crash(es) in the app in the last two weeks, latest ${[crashes[0].at, crashes[0].app, crashes[0].exception, crashes[0].signal != null ? `signal ${crashes[0].signal}` : null, Array.isArray(crashes[0].frames) ? crashes[0].frames[0] : null].filter(v => v != null && v !== "").join(" ")}`);
  const hangs = Array.isArray(d.hangs) ? d.hangs : [];
  if (hangs.length) out.push(`${hangs.length} freeze(s) in the app in the last two weeks, latest ${[hangs[0].at, hangs[0].app, hangs[0].seconds != null ? `${hangs[0].seconds} s` : null, Array.isArray(hangs[0].frames) ? hangs[0].frames[0] : null].filter(v => v != null && v !== "").join(" ")}`);
  if (recent.length) out.push(`${recent.length} failed request(s) in the app this week, latest ${[recent[0].at, recent[0].path, recent[0].status, recent[0].message].filter(v => v != null && v !== "").join(" ")}`);
  for (const s of server?.syncs || []) {
    if (/^(error|broken|partial)$/.test(s.status) || s.problems?.length) out.push(`server sync ${s.name}: ${s.status}${s.lastError ? ` (${s.lastError})` : ""}${(s.problems || []).map(p => `; ${p.source} ${p.status}${p.message ? ` ${p.message}` : ""}`).join("")}`);
  }
  if (server?.failedSends?.length) out.push(`${server.failedSends.length} send(s) to other apps failed in the last two weeks`);
  const slow = (Array.isArray(d.recentRequests) ? d.recentRequests : []).filter(r => Number(r?.ms) >= SLOW_MS);
  if (slow.length) out.push(`${slow.length} slow request(s) just before the report, slowest ${requestLine(slow.reduce((a, b) => Number(b.ms) > Number(a.ms) ? b : a))}`);
  const watch = d.appleWatch && typeof d.appleWatch === "object" ? d.appleWatch : null;
  if (watch?.app && d.app && watch.app !== d.app) out.push(`watch: runs Aurin ${watch.app}, the iPhone ${d.app}`);
  if (watch?.aurinInstalled && watch.app && watch.signedIn === false) out.push("watch: not signed in on its own (nothing without the iPhone nearby)");
  const watchErrors = Array.isArray(watch?.recentErrors) ? watch.recentErrors : [];
  if (watchErrors.length) out.push(`watch: ${watchErrors.length} failed request(s) this week, latest ${[watchErrors[0].at, watchErrors[0].path, watchErrors[0].status, watchErrors[0].message].filter(v => v != null && v !== "").join(" ")}`);
  const days = watch?.sentAt ? Math.floor((now - Date.parse(watch.sentAt)) / 86_400_000) : 0;
  if (days >= 3) out.push(`watch: its app last reported ${days} days ago (${watch.sentAt}), so it has not been opened since`);
  if (d.offline === true) out.push("the phone was offline");
  return out.map(line => cut(line, 400));
}

const SLOW_MS = 3000;
const hhmm = at => typeof at === "string" && /T\d\d:\d\d/.test(at) ? at.slice(11, 16) : null;
const requestLine = r => [r.path, r.status ?? "no answer", r.ms != null ? `${r.ms} ms` : null, hhmm(r.at) && `(${hhmm(r.at)})`].filter(v => v != null && v !== "").join(" ");
// "today 10:01 → training/muscle 10:02"; an older app sends names without times.
const trail = list => (Array.isArray(list) ? list : []).slice(-6).map(e => typeof e === "string" ? e : [e?.screen, hhmm(e?.at)].filter(Boolean).join(" ")).filter(Boolean).map(v => cut(v, 80)).join(" → ");

// The screen the report is about: the last one before Settings opened, or the
// Settings page itself when the user went into one.
// On the watch (the user's answer to "Kde se to stalo"): the watch's last page.
export function reportScreen(diagnostics) {
  const watch = diagnostics?.happenedOn === "watch";
  const source = watch ? diagnostics?.appleWatch?.screens : diagnostics?.screens;
  const list = Array.isArray(source) ? source : [];
  const names = list.map(e => typeof e === "string" ? e : e?.screen).filter(v => typeof v === "string" && v);
  const last = names.filter(name => name !== "settings").at(-1);
  if (watch) return last ? `Apple Watch, ${cut(last, 60)}` : "Apple Watch";
  return last ? cut(last, 60) : null;
}

// Where the report came from, one line each, from the app's diagnostics and
// the request's headers (client): the device and app, the screens, the watch,
// the last requests. Times are UTC.
export function reportWhere(diagnostics, client) {
  const d = diagnostics && typeof diagnostics === "object" ? diagnostics : null;
  const out = [];
  if (d?.happenedOn === "watch" || d?.happenedOn === "iphone") out.push(`Happened on (the user's answer): ${d.happenedOn === "watch" ? "Apple Watch" : "iPhone"}`);
  if (d?.app || d?.deviceModel || d?.ios) {
    out.push(`Sent from: iPhone app, Aurin ${d.app || "?"}, ${d.deviceModel || d.device || "iPhone"}, iOS ${d.ios || "?"}${d.demo ? ", demo" : ""}`);
  } else if (client?.userAgent || client?.api) {
    out.push(`Sent from: ${client.api ? "iPhone app" : "unknown client"} without diagnostics${client.userAgent ? ` (${client.userAgent})` : ""}`);
  }
  const screens = trail(d?.screens);
  if (screens) out.push(`Screens before the report (UTC): ${screens}`);
  const watch = d?.appleWatch && typeof d.appleWatch === "object" ? d.appleWatch : null;
  if (watch) {
    if (!watch.paired) out.push("Apple Watch: none paired");
    else if (!watch.aurinInstalled) out.push("Apple Watch: paired, Aurin not on it");
    else if (!watch.app) out.push(`Apple Watch: Aurin on it${watch.reachable ? ", in reach" : ""}; no details (the watch app is older or not opened yet)`);
    else {
      const pages = trail(watch.screens);
      out.push(`Apple Watch: Aurin ${watch.app}, watchOS ${watch.watchOS || "?"}, ${watch.model || "?"}, ${watch.signedIn ? "signed in" : "not signed in"}, ${watch.reachable ? "in reach" : "out of reach"}${watch.todayDate ? `, shows ${watch.todayDate}` : ""}${pages ? `; last pages: ${pages}` : ""}`);
    }
  }
  const requests = (Array.isArray(d?.recentRequests) ? d.recentRequests : []).slice(0, 3);
  if (requests.length) out.push(`Last requests: ${requests.map(requestLine).join("; ")}`);
  return out.map(line => cut(line, 600));
}

const escape = value => String(value).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function ideaEmail(env, { id, message, parsed, who }) {
  const what = parsed?.kind === "first_days" ? "first days" : "feature idea";
  const app = [parsed?.app && `Aurin ${parsed.app}`, parsed?.ios && `iOS ${parsed.ios}`, parsed?.language].filter(Boolean).map(v => cut(v, 40)).join(", ");
  const text = [`Aurin ${what} #${id}`, `From: ${who}`, ...(app ? [`App: ${app}`] : []), "", message].join("\n");
  const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif"><p><strong>Aurin ${what} #${id}</strong><br>From: ${escape(who)}${app ? `<br>App: ${escape(app)}` : ""}</p><p style="white-space:pre-wrap">${escape(message)}</p></body></html>`;
  return { subject: `Aurin: ${what} #${id} from ${env.USER_EMAIL || "user " + (env.USER_ID ?? "")}`, text, html };
}

// The e-mail carries what the user wrote and the hints, never the screenshot or
// the diagnostics: those stay with the report in the database, which goes with
// the account and a health data pause (privacy policy), and a signed link opens
// them for 30 days (Gemini review 2026-11-25, Petr chose this).
function reportEmail(env, { id, message, diagnostics, screenshot, idea }, link = null) {
  let parsed = null;
  try { parsed = diagnostics ? JSON.parse(diagnostics) : null; } catch {}
  const who = `${env.USER_EMAIL || "?"} (user ${env.USER_ID ?? env.DB?.userId})`;
  if (idea) return ideaEmail(env, { id, message, parsed, who });
  const findings = reportFindings(parsed, parsed?.server);
  const where = reportWhere(parsed, parsed?.client);
  const screen = reportScreen(parsed);
  const stored = [screenshot ? `screenshot (${Math.round(screenshot.length * 0.75 / 1024)} kB)` : null, diagnostics ? "diagnostics" : null].filter(Boolean);
  const kept = stored.length ? `With the report: ${stored.join(" and ")}${link ? `, for 30 days at ${link}` : ` (support_reports #${id})`}.` : "No screenshot or diagnostics.";
  const text = [`Aurin problem report #${id}`, `From: ${who}`, ...where, "", message, "", findings.length ? ["Worth a look:", ...findings.map(f => `- ${f}`)].join("\n") : "Nothing stands out in the diagnostics.", "", kept].join("\n");
  const html = `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif"><p><strong>Aurin problem report #${id}</strong><br>From: ${escape(who)}${where.map(line => `<br>${escape(line)}`).join("")}</p><p style="white-space:pre-wrap">${escape(message)}</p>`
    + (findings.length ? `<p><strong>Worth a look:</strong></p><ul>${findings.map(f => `<li>${escape(f)}</li>`).join("")}</ul>` : "<p>Nothing stands out in the diagnostics.</p>")
    + (stored.length && link ? `<p><a href="${escape(link)}">Open the ${escape(stored.join(" and "))}</a> (30 days)</p>` : `<p>${escape(kept)}</p>`)
    + `</body></html>`;
  return { subject: `Aurin: problem report #${id} from ${env.USER_EMAIL || "user " + (env.USER_ID ?? "")}${screen ? ` (${screen})` : ""}`, text, html };
}

const VIEW_SECONDS = 30 * 86400;
const VIEW_PATH = /^\/support\/report\/(\d{1,12})\/(\d{1,12})\/(\d{10})\/([A-Za-z0-9_-]{20,})$/;
const viewSignature = (env, uid, id, exp) => signText(`support-report:${uid}:${id}:${exp}`, sessionSecret(env));

// The signed address of one report's screenshot and diagnostics, valid 30 days.
export async function reportViewLink(env, uid, id, now = Date.now()) {
  if (!sessionSecret(env)) return null;
  const exp = Math.floor(now / 1000) + VIEW_SECONDS;
  return `${appOrigin(env)}/support/report/${uid}/${id}/${exp}/${await viewSignature(env, uid, id, exp)}`;
}

// GET /support/report/<user>/<id>/<expires>/<signature>: the report with its
// screenshot and diagnostics. reportDb(userId) gives that user's database.
export async function handleReportView(request, env, url, { reportDb }) {
  const match = VIEW_PATH.exec(url.pathname);
  const headers = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };
  const missing = () => new Response("Not found.", { status: 404, headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
  // Without the secret anyone could sign a link: nothing opens then.
  if (!match || request.method !== "GET" || !sessionSecret(env)) return missing();
  const [, uid, id, exp, signature] = match;
  if (Number(exp) * 1000 < Date.now() || !timingSafeEqualString(signature, await viewSignature(env, uid, id, exp))) return missing();
  const db = await reportDb(Number(uid)).catch(() => null);
  const row = db ? await db.prepare("SELECT message, screenshot_base64, diagnostics_json, created_at FROM support_reports WHERE user_id=? AND id=?").bind(Number(uid), Number(id)).first().catch(() => null) : null;
  if (!row) return missing();
  let pretty = row.diagnostics_json || "";
  try { pretty = pretty ? JSON.stringify(JSON.parse(pretty), null, 2) : ""; } catch {}
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Aurin problem report #${escape(id)}</title></head><body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:720px;margin:16px auto;padding:0 16px">`
    + `<h1 style="font-size:20px">Problem report #${escape(id)}</h1><p>${escape(row.created_at || "")}</p><p style="white-space:pre-wrap">${escape(row.message || "")}</p>`
    + (row.screenshot_base64 && /^[A-Za-z0-9+/=]+$/.test(row.screenshot_base64) ? `<p><img alt="Screenshot" style="max-width:100%;border:1px solid #ddd" src="data:image/jpeg;base64,${row.screenshot_base64}"></p>` : "")
    + `<pre style="font-size:12px;background:#f4f4f5;padding:12px;white-space:pre-wrap;overflow-wrap:anywhere">${escape(pretty || "No diagnostics.")}</pre></body></html>`;
  return new Response(html, { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } });
}

export function supportAddress(env) {
  const value = String(env?.CONTACT_EMAIL || env?.OWNER_EMAIL || "").trim();
  return /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(value) ? value : "";
}

// What the request itself says about the app that sent it, also when the
// user left the diagnostics out: the API level and the User-Agent
// ("Aurin/312 CFNetwork/… Darwin/25.0.0"). Null when neither came.
export function requestClient(request) {
  const api = cut(request?.headers?.get("X-Aurin-Api")?.trim() || null, 10);
  const userAgent = cut(request?.headers?.get("User-Agent")?.trim() || null, 160);
  return api || userAgent ? { ...(api ? { api } : {}), ...(userAgent ? { userAgent } : {}) } : null;
}

// Stores the report and e-mails it when possible; {id, emailed}.
export async function saveSupportReport(env, body, client = null) {
  const report = validateReport(body);
  await ensure(env.DB);
  if (!report.firstDays) await assertAllowed(env.DB, report.idea);
  // The server's side goes with the app's, so the stored report is whole.
  const server = report.idea ? null : await serverSnapshot(env.DB).catch(() => null);
  if (server) report.diagnostics = JSON.stringify({ ...(report.diagnostics ? JSON.parse(report.diagnostics) : {}), server, ...(client ? { client } : {}) });
  const insert = "INSERT INTO support_reports(user_id,message,screenshot_base64,diagnostics_json) ", values = [env.DB.userId, report.message, report.screenshot, report.diagnostics];
  // The first days limit is checked by the insert itself, so taps sent side by side leave one row and one e-mail.
  const result = await (report.firstDays
    ? env.DB.prepare(insert + "SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM support_reports WHERE user_id=? AND NOT (" + NOT_FIRST_DAYS + ") AND COALESCE(json_extract(diagnostics_json,'$.text'),0)=?) < ?").bind(...values, env.DB.userId, report.text ? 1 : 0, report.text ? FIRST_DAYS_TEXTS : 1)
    : env.DB.prepare(insert + "VALUES(?,?,?,?)").bind(...values)).run();
  if (report.firstDays && !result?.meta?.changes) {
    if (report.text) throw fail(L("Tvoje odpovědi už máme. Víc nám napiš v Nastavení → Pomoc.", "We already have your answers. Tell us more in Settings → Help."), 429);
    // Tapped again (another phone, a lost answer): the first answer stands.
    return { id: null, emailed: false };
  }
  const id = Number(result?.meta?.last_row_id) || null;
  let emailed = false;
  const to = supportAddress(env);
  if (to && emailConfigured(env)) {
    try {
      const link = report.idea || !(report.screenshot || report.diagnostics) ? null : await reportViewLink(env, env.DB.userId, id).catch(() => null);
      await sendEmail(env, { to, ...reportEmail(env, { id, ...report }, link) });
      emailed = true;
      await env.DB.prepare("UPDATE support_reports SET emailed=1 WHERE user_id=? AND id=?").bind(env.DB.userId, id).run();
    } catch (error) { console.error("Support report e-mail failed", error?.code || error?.message); }
  }
  return { id, emailed };
}

export async function handleSupportReport(request, env, { signedIn, origin }) {
  if (request.method !== "POST") return Response.json({ message: L("Nepodporovaná metoda.", "Unsupported method.") }, { status: 405 });
  if (!signedIn) return Response.json({ message: L("Přihlas se do dashboardu.", "Sign in to the app.") }, { status: 401 });
  if (request.headers.get("Origin") !== origin) return Response.json({ message: L("Neplatný původ požadavku.", "Invalid request origin.") }, { status: 403 });
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > MAX_SCREENSHOT_BASE64 + MAX_DIAGNOSTICS + MAX_MESSAGE * 4 + 4096) return Response.json({ message: L("Hlášení je příliš velké.", "The report is too large.") }, { status: 413 });
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return Response.json({ message: L("Neplatné hlášení.", "Invalid report.") }, { status: 400 });
    const saved = await saveSupportReport(env, body, requestClient(request));
    const idea = body.kind === "idea";
    return Response.json({ status: "ok", ...saved, message: body.kind === "first_days" ? L("Díky, odpověď odešla.", "Thanks, your answer has been sent.") : idea ? L("Díky, návrh odešel.", "Thanks, your idea has been sent.") : L("Díky, hlášení odešlo.", "Thanks, the report has been sent.") }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error.status) return Response.json({ status: "error", message: error.message }, { status: error.status });
    console.error("Support report failed", error.message);
    return Response.json({ status: "error", message: L("Hlášení se nepodařilo uložit.", "The report couldn't be saved.") }, { status: 500 });
  }
}
