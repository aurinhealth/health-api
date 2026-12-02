// The owner's overview of accounts and subscriptions (Petr 2026-11-25/26,
// mockup v4 after the team review): aurin.health/app/owner, only for the owner,
// behind Cloudflare Access and the owner's sign-in. Accounts by number only:
// no e-mail, no name, no transaction id, no health value, no export. Purchases
// count only from the App Store (Production); the owner and the App Review
// account are left out. Activity per account (last use, active days) waits for
// the usage counts after the release (#1077); until then nothing here
// pretends to know it (users.last_login_at is a sign-in, not use).
import { ensureStoreColumns, ensureStoreEvents } from "./app-store.js";
import { ownerStats } from "./owner-stats.js";
import { fxRates, refreshFxRates } from "./revenue.js";
import { ensureAiUsage, aiMonthlyLimitUsd } from "./ai-usage.js";
import { groupOfSubscription, unpaidLimitShare, paidLimitAccount } from "./ai-limit-share.js";
import { NET_USD_PER_MONTH } from "./ops-report.js";
import { dailyStats } from "./store-report.js";
import { scriptPolicy } from "./web-security.js";

const DAY = 864e5;
const day = t => new Date(t).toISOString().slice(0, 10);
const time = text => Date.parse(String(text || "").replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(text || "")) ? "" : "Z"));
const yearly = productId => String(productId || "").endsWith(".yearly");
const missingTable = error => /no such table/i.test(String(error?.message || error));

// What Apple's notification says, for the account's history.
function eventName(row, firstPaid) {
  switch (row.type) {
    case "SUBSCRIBED": return Number(row.free_trial) === 1 ? "Začal zkušební období" : yearly(row.product_id) ? "Koupil roční předplatné" : "Koupil měsíční předplatné";
    case "DID_RENEW": return row === firstPaid ? "Zaplatil po zkušebním období" : "Obnoveno";
    case "DID_CHANGE_RENEWAL_STATUS": return row.subtype === "AUTO_RENEW_DISABLED" ? (Number(row.free_trial) === 1 ? "Vypnul obnovení ve zkušebním období" : "Vypnul obnovení (platí do konce období)") : "Zapnul obnovení";
    case "DID_CHANGE_RENEWAL_PREF": return row.subtype === "UPGRADE" ? "Přechází na roční" : row.subtype === "DOWNGRADE" ? "Přechází na měsíční" : null;
    case "DID_FAIL_TO_RENEW": return "Platba se nepovedla, Apple zkouší znovu";
    case "EXPIRED": case "GRACE_PERIOD_EXPIRED": return "Předplatné skončilo";
    case "OFFER_REDEEMED": return "Uplatnil nabídku";
    case "CONSUMPTION_REQUEST": return "Žádost o vrácení peněz";
    case "REFUND": return "Peníze vráceny";
    case "REFUND_DECLINED": return "Vrácení zamítnuto";
    case "REVOKE": return "Rodinné sdílení skončilo";
    default: return null;
  }
}

// One account: the trial, the subscription and the refund as the table shows
// them, and its history from Apple's notifications (store_events, kept since
// 2026-11-25).
function account(user, sub, events, spent, env, now) {
  const group = sub ? groupOfSubscription(sub, now) : "free";
  const start = events.find(e => e.type === "SUBSCRIBED" && Number(e.free_trial) === 1);
  const firstPaid = start && events.find(e => e.type === "DID_RENEW" && e.original_transaction_id === start.original_transaction_id && Number(e.signed_at) > Number(start.signed_at));
  const off = start && events.find(e => e.type === "DID_CHANGE_RENEWAL_STATUS" && e.subtype === "AUTO_RENEW_DISABLED" && Number(e.free_trial) === 1 && Number(e.signed_at) >= Number(start.signed_at));
  let trial = null;
  if (group === "trial") trial = Number(sub.auto_renew) === 0 ? { state: "off", day: off ? Math.floor((Number(off.signed_at) - Number(start.signed_at)) / DAY) + 1 : null } : { state: "running", days: Math.max(0, Math.ceil((time(sub.valid_until) - now) / DAY)) };
  else if (firstPaid) trial = { state: "paid", at: day(Number(firstPaid.signed_at)) };
  else if (start) trial = { state: "ended", at: Number(start.expires_at) > 0 ? day(Number(start.expires_at)) : null };
  const renewal = [...events].reverse().find(e => ["DID_FAIL_TO_RENEW", "DID_RENEW", "EXPIRED", "GRACE_PERIOD_EXPIRED", "SUBSCRIBED"].includes(e.type));
  const failing = renewal?.type === "DID_FAIL_TO_RENEW";
  let plan = null;
  if (group === "paid" || group === "gift" || (failing && sub?.store_environment === "Production")) {
    const since = events.find(e => (e.type === "SUBSCRIBED" && Number(e.free_trial) !== 1) || e.type === "DID_RENEW");
    const family = [...events].reverse().find(e => e.ownership)?.ownership === "FAMILY_SHARED";
    plan = { yearly: yearly(sub.product_id), since: since ? day(Number(since.signed_at)) : null,
      state: group === "gift" ? "gift" : failing ? "fail" : family ? "family" : Number(sub.auto_renew) === 0 ? "off" : "ok" };
  }
  const refund = [...events].reverse().find(e => ["CONSUMPTION_REQUEST", "REFUND", "REFUND_DECLINED"].includes(e.type));
  const paidLimits = group === "paid" || group === "gift" || paidLimitAccount(env, user.id);
  const limit = paidLimits ? aiMonthlyLimitUsd(env, 1, "paid") : aiMonthlyLimitUsd(env, unpaidLimitShare(env), "unpaid");
  const history = [];
  if (sub?.first_download_at) history.push([sub.first_download_at, "Stáhl aplikaci (App Store)"]);
  history.push([day(time(user.created_at)), "Registrace"]);
  for (const e of events) { const name = eventName(e, firstPaid); if (name) history.push([day(Number(e.signed_at)), name]); }
  return {
    id: Number(user.id), downloaded: sub?.first_download_at || null, created: day(time(user.created_at)), group,
    trial, plan, refund: refund ? { type: refund.type, at: day(Number(refund.signed_at)) } : null,
    ai: Math.round((spent || 0) * 100) / 100, limit, history: history.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)
  };
}

// The newest 20 of Apple's events for the feed: when, the account number, what
// happened and the plan. Never the country (account + time + country could
// point to a person).
function feed(events, ids) {
  const list = [];
  for (const [id, rows] of events) {
    if (!ids.has(id)) continue;
    const start = rows.find(e => e.type === "SUBSCRIBED" && Number(e.free_trial) === 1);
    const firstPaid = start && rows.find(e => e.type === "DID_RENEW" && e.original_transaction_id === start.original_transaction_id && Number(e.signed_at) > Number(start.signed_at));
    for (const e of rows) { const name = eventName(e, firstPaid); if (name && e.ownership !== "FAMILY_SHARED") list.push([Number(e.signed_at), id, name, e.product_id ? (yearly(e.product_id) ? "roční" : "měsíční") : ""]); }
  }
  return list.sort((a, b) => b[0] - a[0]).slice(0, 20);
}

// Everything the page shows, from the central database. now: for tests.
export async function ownerOverview(env, { now = Date.now() } = {}) {
  const db = env.DB;
  await ensureStoreColumns(db);
  await ensureAiUsage(db);
  // Left out: the owner, App Review, and the server's own accounts (the deploy check is disabled, the load test's are @test.aurin.health).
  const left = new Set([env.OWNER_EMAIL, env.APP_REVIEW_EMAIL, env.SMOKE_USER_EMAIL].map(e => String(e || "").trim().toLowerCase()).filter(Boolean));
  const users = ((await db.prepare("SELECT id, email, created_at FROM users WHERE disabled = 0").all()).results || []).filter(u => { const email = String(u.email || "").trim().toLowerCase(); return !left.has(email) && !/^sample\+load.*@test\.aurin\.health$/.test(email); });
  const subs = new Map(((await db.prepare("SELECT user_id, plan, valid_until, product_id, original_transaction_id, store_environment, free_trial, offer_type, testflight, auto_renew, first_download_at FROM subscriptions").all()).results || []).map(s => [Number(s.user_id), s]));
  const read = () => db.prepare("SELECT user_id, original_transaction_id, type, subtype, product_id, free_trial, ownership, expires_at, signed_at, price, currency, storefront FROM store_events WHERE environment = 'Production' AND user_id > 0 ORDER BY signed_at").all().then(r => r.results || []);
  const rows = await read().catch(async error => {
    if (missingTable(error)) return [];
    if (!/no such column/i.test(String(error?.message || error))) throw error;
    await ensureStoreEvents(db);
    return read();
  });
  const events = new Map();
  for (const row of rows) { const id = Number(row.user_id); if (!events.has(id)) events.set(id, []); events.get(id).push(row); }
  const today = day(now), monthFrom = today.slice(0, 8) + "01", weekFrom = day(now - 6 * DAY);
  const month = new Map(((await db.prepare("SELECT user_id, SUM(cost_usd) AS cost FROM ai_usage WHERE day >= ? AND model != 'pending' GROUP BY user_id").bind(monthFrom).all()).results || []).map(r => [Number(r.user_id), Number(r.cost) || 0]));
  const week = new Set(((await db.prepare("SELECT user_id FROM ai_usage WHERE day >= ? AND model NOT IN ('pending', 'carried-over') GROUP BY user_id HAVING SUM(cost_usd) > 0").bind(weekFrom).all()).results || []).map(r => Number(r.user_id)));
  const accounts = users.map(u => account(u, subs.get(Number(u.id)), events.get(Number(u.id)) || [], month.get(Number(u.id)), env, now));
  const ids = new Set(accounts.map(a => a.id));
  const active = accounts.map(a => [a, subs.get(a.id)]);
  const within = (s, days) => { const until = time(s?.valid_until); return until > now && until - now <= days * DAY; };
  const paid = active.filter(([a]) => a.group === "paid");
  // Trials whose week is over: started 8 to 90 days ago.
  const starts = rows.filter(r => ids.has(Number(r.user_id)) && r.type === "SUBSCRIBED" && Number(r.free_trial) === 1 && Number(r.signed_at) >= now - 90 * DAY && Number(r.signed_at) <= now - 8 * DAY);
  const converted = starts.filter(s => rows.some(r => r.type === "DID_RENEW" && r.original_transaction_id === s.original_transaction_id && Number(r.signed_at) > Number(s.signed_at))).length;
  const cancelDays = [0, 0, 0, 0, 0, 0, 0];
  for (const a of accounts) { const e = events.get(a.id) || [], start = e.find(r => r.type === "SUBSCRIBED" && Number(r.free_trial) === 1);
    const off = start && Number(start.signed_at) >= now - 90 * DAY && e.find(r => r.type === "DID_CHANGE_RENEWAL_STATUS" && r.subtype === "AUTO_RENEW_DISABLED" && Number(r.free_trial) === 1 && Number(r.signed_at) >= Number(start.signed_at));
    if (off) cancelDays[Math.min(6, Math.floor((Number(off.signed_at) - Number(start.signed_at)) / DAY))]++; }
  const recent = accounts.filter(a => time(a.created) >= now - 30 * DAY);
  const monthEvents = rows.filter(r => ids.has(Number(r.user_id)) && day(Number(r.signed_at)) >= monthFrom);
  const buckets = [0, 0, 0, 0, 0];
  // The ECB's rates come with the morning report; the first time, now.
  let rates = await fxRates(db);
  if (!Object.keys(rates).length) rates = await refreshFxRates(db).then(() => fxRates(db), () => ({}));
  for (const a of accounts) buckets[!a.ai ? 0 : a.limit ? Math.min(4, 1 + Math.floor(a.ai / a.limit * 4)) : 1]++;
  return {
    today,
    numbers: {
      accounts: accounts.length, newWeek: accounts.filter(a => a.created >= weekFrom).length,
      trials: accounts.filter(a => a.group === "trial").length, trialsEnding: active.filter(([a, s]) => a.group === "trial" && within(s, 3)).length,
      monthly: paid.filter(([a]) => !a.plan?.yearly).length, yearly: paid.filter(([a]) => a.plan?.yearly).length, gifts: accounts.filter(a => a.group === "gift").length,
      earnsUsd: Math.round(paid.reduce((sum, [a]) => sum + (a.plan?.yearly ? NET_USD_PER_MONTH.yearly : NET_USD_PER_MONTH.monthly), 0)),
      renew30: paid.filter(([, s]) => Number(s.auto_renew) !== 0 && within(s, 30)).length, end30: active.filter(([a, s]) => (a.group === "paid" || a.group === "gift") && Number(s.auto_renew) === 0 && within(s, 30)).length,
      trialsPaid: converted, trialsDone: starts.length, aiWeek: accounts.filter(a => week.has(a.id)).length,
      refundRequests: monthEvents.filter(r => r.type === "CONSUMPTION_REQUEST").length, refunds: monthEvents.filter(r => r.type === "REFUND").length
    },
    funnel: [recent.length, recent.filter(a => a.trial).length, recent.filter(a => a.plan && a.plan.state !== "gift").length],
    cancelDays, aiBuckets: buckets, days: await dailyStats(db), accounts,
    feed: feed(events, ids),
    stats: ownerStats(rows.filter(r => ids.has(Number(r.user_id))), { paidNow: paid.map(([, s]) => s?.original_transaction_id).filter(Boolean), rates, now })
  };
}

// ---- The page ----
// GET /app/owner: the page shell holds no data; its script reads
// /app/owner/data with the owner's session, and offers the passkey sign-in
// when there is none. Nobody but the owner sees a number.
export function ownerPageResponse() {
  return new Response(PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Content-Security-Policy": scriptPolicy(SCRIPT_TAG) } });
}

// Cloudflare Access in front of /app/owner* (security review 2026-11-26, SEC-1): once
// ACCESS_TEAM_DOMAIN (e.g. aurin.cloudflareaccess.com) and ACCESS_AUD (the
// application's audience tag) are set, the data also needs Access's signed
// token for the owner's e-mail, so a stolen session alone reads nothing.
// Unset (before Access is set up, and locally) the owner's session decides.
const accessKeys = new Map();
export function _resetAccessKeysForTest() { accessKeys.clear(); }
const bytes = text => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4)), c => c.charCodeAt(0));
export async function accessAllowed(request, env, fetchImpl = fetch) {
  if (!String(env.ACCESS_TEAM_DOMAIN || "").trim() && !String(env.ACCESS_AUD || "").trim()) return true;
  return ownerAccess(request, env, fetchImpl);
}

// True only with Access set up and its valid token for the owner. Access adds the token as a
// header inside /app/owner*; the passkey sign-in the page calls (/auth/passkey/*) lies outside, where
// the browser still sends Access's CF_Authorization cookie (web-app-closed.js lets the owner through).
export async function ownerAccess(request, env, fetchImpl = fetch) {
  const team = String(env.ACCESS_TEAM_DOMAIN || "").trim(), aud = String(env.ACCESS_AUD || "").trim();
  if (!team || !aud) return false;
  try {
    const token = request.headers.get("Cf-Access-Jwt-Assertion") || (/(?:^|;\s*)CF_Authorization=([^;]+)/.exec(request.headers.get("Cookie") || "") || [])[1] || "";
    const [head, body, signature] = String(token).split(".");
    const header = JSON.parse(new TextDecoder().decode(bytes(head))), claims = JSON.parse(new TextDecoder().decode(bytes(body)));
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (header.alg !== "RS256" || claims.iss !== "https://" + team || !audiences.includes(aud) || !(claims.exp > Date.now() / 1000)) return false;
    if (String(claims.email || "").toLowerCase() !== String(env.OWNER_EMAIL || "").trim().toLowerCase()) return false;
    const known = accessKeys.get(team);
    // An unknown key id refetches Access's keys at most once a minute, so forged tokens cannot make
    // every request fetch; a failed fetch keeps the keys we had.
    if (!known?.keys.some(k => k.kid === header.kid) && !(Date.now() - (known?.at || 0) < 60_000)) {
      const keys = (await (await fetchImpl(`https://${team}/cdn-cgi/access/certs`)).json().catch(() => null))?.keys;
      accessKeys.set(team, { keys: Array.isArray(keys) && keys.length ? keys : known?.keys || [], at: Date.now() });
    }
    const jwk = accessKeys.get(team)?.keys.find(k => k.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, bytes(signature), new TextEncoder().encode(head + "." + body));
  } catch { return false; }
}

export async function ownerDataResponse(env) {
  return Response.json(await ownerOverview(env), { headers: { "cache-control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
}

const CSS = `:root{--bg:#f6f7f5;--panel:#fff;--fg:#1b211d;--muted:#66706a;--line:#e2e6e3;--green:#2f7d55;--amber:#c8600a;--rose:#b4415c;--indigo:#4b55b8;--soft:#eef3ef;--sky:#2b7fc0;--onaccent:#fff;--font:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",Roboto,Helvetica,Arial,sans-serif;--serif:"New York","Iowan Old Style","Palatino Linotype",Palatino,serif;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#121513;--panel:#1b1f1c;--fg:#e9ece9;--muted:#9aa49d;--line:#2c322e;--green:#5fc28d;--amber:#ff9238;--rose:#e57a93;--indigo:#8f98f0;--soft:#203027;--sky:#7cc8ff;--onaccent:#121513}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font-family:var(--font);font-size:14px;line-height:1.45;padding:20px 16px 48px}
[hidden]{display:none!important}.wrap{max-width:1800px;margin:0 auto;display:grid;gap:18px}
h1{font-family:var(--serif);font-weight:600;margin:0;font-size:26px}.note{color:var(--muted);margin:4px 0 0;max-width:75ch}
.tabs{display:flex;gap:4px;border-bottom:1px solid var(--line)}.tabs a{padding:10px 14px;color:var(--muted);text-decoration:none;font-weight:600;border-bottom:2px solid transparent}.tabs a[aria-current="page"]{color:var(--fg);border-color:var(--amber)}
.screen{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:18px;display:grid;gap:16px;min-width:0}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.kpi{background:var(--soft);border-radius:10px;padding:12px 14px}.kpi{display:grid;gap:2px;min-width:0}.kpi b{display:block;font-size:22px;font-variant-numeric:tabular-nums}.kpi b.long{font-size:16px}.kpi span{color:var(--muted);font-size:12px}.kr{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:end;gap:6px}.spark{width:96px;height:30px}.delta.up{color:var(--green);font-weight:600}.delta.down{color:var(--rose);font-weight:600}td.c{text-align:center}
.grid2{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(480px,100%),1fr));gap:16px}.chart{border:1px solid var(--line);border-radius:10px;padding:14px;min-width:0}.chart h3{margin:0 0 2px;font-size:15px}.chart p{margin:0 0 10px;color:var(--muted);font-size:12.5px;max-width:80ch}.chart svg{display:block}
svg text{fill:var(--muted);font-size:10px;font-family:var(--font)}.legend{display:flex;gap:12px;flex-wrap:wrap;font-size:12px;color:var(--muted)}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px}
.tools{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.chip{border:1px solid var(--line);background:var(--panel);color:var(--fg);border-radius:999px;padding:5px 11px;font:inherit;font-size:13px;cursor:pointer;min-height:32px}.chip b{color:var(--muted);font-weight:500;margin-left:4px}.chip[aria-pressed="true"]{background:var(--fg);color:var(--bg)}.chip[aria-pressed="true"] b{color:var(--bg)}
input{border:1px solid var(--line);background:var(--panel);color:var(--fg);border-radius:8px;padding:6px 10px;font:inherit;width:150px}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:13px}th{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}th button{all:unset;cursor:pointer}
td{padding:8px 10px;border-bottom:1px solid var(--line);white-space:nowrap}tr.row{cursor:pointer}tr.row:hover td{background:var(--soft)}tr.detail td{background:var(--soft);white-space:normal}
.pill{display:inline-block;border-radius:999px;padding:1px 8px;font-size:12px;font-weight:600}.p-trial{background:color-mix(in srgb,var(--amber) 16%,transparent);color:var(--amber)}.p-paid{background:color-mix(in srgb,var(--green) 16%,transparent);color:var(--green)}.p-off{background:color-mix(in srgb,var(--rose) 14%,transparent);color:var(--rose)}.p-none{color:var(--muted)}
.bar{display:inline-block;width:56px;height:6px;border-radius:3px;background:var(--line);vertical-align:middle;margin-right:6px;position:relative;overflow:hidden}.bar i{position:absolute;inset:0 auto 0 0;background:var(--indigo)}.bar i.hot{background:var(--rose)}
.timeline{list-style:none;margin:0;padding:2px 0 2px 16px;border-left:2px solid var(--line);display:grid;gap:4px}.timeline span{color:var(--muted);margin-right:8px}
.pager{display:flex;gap:8px;align-items:center;justify-content:space-between;flex-wrap:wrap;color:var(--muted)}.pager button,.signin button{border:1px solid var(--line);background:var(--panel);color:var(--fg);border-radius:8px;padding:8px 14px;font:inherit;cursor:pointer;min-height:44px}.pager button:disabled{opacity:.4}`;

const SCRIPT = `(function(){
const $=id=>document.getElementById(id),DAY=864e5;
const fmt=s=>{if(!s)return"–";const d=new Date(s+"T00:00:00Z");return d.getUTCDate()+". "+(d.getUTCMonth()+1)+".";};
const num=n=>String(n).replace(/\\B(?=(\\d{3})+(?!\\d))/g," ");
const esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g,"-").replace(/\\//g,"_").replace(/=+$/,"");
const unb64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0));
async function signIn(){$("signin-error").textContent="";try{
 const o=await (await fetch("/auth/passkey/options",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"})).json();
 const c=await navigator.credentials.get({publicKey:{challenge:unb64(o.challenge),rpId:o.rpId,timeout:o.timeout,userVerification:"required",allowCredentials:[]}});
 const credential={id:c.id,rawId:b64(c.rawId),type:c.type,response:{clientDataJSON:b64(c.response.clientDataJSON),authenticatorData:b64(c.response.authenticatorData),signature:b64(c.response.signature),userHandle:c.response.userHandle?b64(c.response.userHandle):null}};
 const r=await fetch("/auth/passkey/verify",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({credential})});
 if(!r.ok)throw new Error((await r.json().catch(()=>({}))).message||"Přihlášení se nepovedlo.");load();
}catch(e){$("signin-error").textContent=e.name==="NotAllowedError"?"Přihlášení se zrušilo nebo vypršelo. Na počítači zvol v okně přístupového klíče telefon (iPhone) a naskenuj QR kód fotoaparátem, klíč je v iPhonu.":e.message||"Přihlášení se nepovedlo.";}}
$("signin-button").onclick=signIn;
async function load(){const r=await fetch("/app/owner/data",{headers:{Accept:"application/json"}});
 if(r.status===401||r.status===403){$("signin").hidden=false;$("main").hidden=true;$("loading").hidden=true;return;}
 if(!r.ok){$("loading").textContent=r.status===404?"Stránka nenalezena.":"Nepovedlo se načíst. Zkus to za chvíli.";$("signin").hidden=true;return;}
 const d=await r.json();$("signin").hidden=true;$("main").hidden=false;$("loading").hidden=true;render(d);}
const NS="http://www.w3.org/2000/svg";
const el=(svg,tag,a,text)=>{const e=document.createElementNS(NS,tag);for(const x in a)e.setAttribute(x,a[x]);if(text!=null)e.textContent=text;svg.appendChild(e);return e;};
const nice=m=>{const s=[2,4,6,10,20,40,60,100,200,400,600,1000,2000,4000,10000];return s.find(v=>v>=m)||Math.ceil(m);};
// Each small chart fills its card: the viewBox is as wide as the card (1 unit ≈ 1.3 px, so text stays ~13 px).
const fit=svg=>{const W=Math.max(340,Math.round((svg.clientWidth||svg.parentNode.clientWidth||442)/1.3));svg.setAttribute("viewBox","0 0 "+W+" 160");return W;};
function axes(svg,max){const W=fit(svg);for(const t of[0,max/2,max]){const y=134-t/max*110;el(svg,"line",{x1:34,y1:y,x2:W-10,y2:y,stroke:"var(--line)"});el(svg,"text",{x:2,y:y+3},t);}}
function bars(id,cols,labels,side,line){const svg=$(id);svg.textContent="";const tot=c=>c.reduce((a,[v])=>a+v,0);
 const max=nice(Math.max(1,...cols.map(tot),...(side||[]).map(x=>x[0]),...(line||[])));axes(svg,max);const w=Math.min(90,(fit(svg)-50)/Math.max(1,cols.length)),bw=side?w*.5:w*.7;
 cols.forEach((c,i)=>{let y=134;for(const[v,color]of c){const h=v/max*110;y-=h;el(svg,"rect",{x:40+i*w,y,width:bw,height:h,fill:color,rx:1.5});}
  if(side){const h=side[i][0]/max*110;el(svg,"rect",{x:40+i*w+bw+w*.05,y:134-h,width:w*.25,height:h,fill:side[i][1],rx:1.5});}
  if(labels&&labels[i])el(svg,"text",{x:40+i*w+w*.35,y:150,"text-anchor":"middle"},labels[i]);});
 if(line)el(svg,"path",{d:"M"+line.map((v,i)=>(40+i*w+w*.35)+","+(134-v/max*110)).join("L"),fill:"none",stroke:"var(--amber)","stroke-width":2,"stroke-dasharray":"4 3"});
 if(!cols.length)el(svg,"text",{x:120,y:80},"Zatím žádná data");}
let D=null,P=30,PLAN="all",CMP=true;
const T=s=>Date.parse(s+"T00:00:00Z");
const usd=n=>num(Math.round(n))+" USD";
const okPlan=p=>PLAN==="all"||p===PLAN;
const COUNTRY={CZE:"Česko",SVK:"Slovensko",DEU:"Německo",AUT:"Rakousko",POL:"Polsko",GBR:"Velká Británie",USA:"USA",FRA:"Francie",ITA:"Itálie",ESP:"Španělsko",NLD:"Nizozemsko",BEL:"Belgie",CHE:"Švýcarsko",HUN:"Maďarsko",SWE:"Švédsko",DNK:"Dánsko",NOR:"Norsko",FIN:"Finsko",IRL:"Irsko",CAN:"Kanada",AUS:"Austrálie","?":"neznámá"};
function render(d){D=d;
 document.querySelectorAll("#period button").forEach(b=>b.onclick=()=>{P=Number(b.dataset.p);document.querySelectorAll("#period button").forEach(x=>x.setAttribute("aria-pressed",x===b));draw2();});
 document.querySelectorAll("#plan button").forEach(b=>b.onclick=()=>{PLAN=b.dataset.plan;document.querySelectorAll("#plan button").forEach(x=>x.setAttribute("aria-pressed",x===b));draw2();});
 $("cmp").onchange=e=>{CMP=e.target.checked;draw2();};
 draw2();table(d.accounts);}
// The period: from (inclusive) to now; "Vše" = since the first snapshot or event.
function period(){const now=T(D.today)+DAY;let first=now-400*DAY;const s=D.stats;
 for(const l of[s.movements,s.trials,s.churn])if(l.length)first=Math.min(first,T(l[0][0]));if(D.days.length)first=Math.min(first,T(D.days[0].day));
 const from=P?now-P*DAY:first;return{from,to:now,len:now-from};}
const inP=(day,a,b)=>{const t=T(day);return t>=a&&t<b;};
// Buckets: days up to 14 days, weeks up to 180 days, months after.
function buckets(from,to){const out=[],span=to-from;
 if(span<=14*DAY){for(let t=from;t<to;t+=DAY)out.push([t,t+DAY,new Date(t).getUTCDate()+"."]);return out;}
 if(span<=180*DAY){for(let t=to-7*DAY;t>=from-6*DAY;t-=7*DAY)out.unshift([t,t+7*DAY,fmt(new Date(t).toISOString().slice(0,10))]);return out;}
 let d=new Date(from);d=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1));
 while(d.getTime()<to){const n=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1));out.push([d.getTime(),n.getTime(),(d.getUTCMonth()+1)+"/"+String(d.getUTCFullYear()).slice(2)]);d=n;}return out;}
const snap=t=>{let r=null;for(const x of D.days){if(T(x.day)<t)r=x;else break;}return r;};
const paidIn=r=>!r?null:PLAN==="m"?Number(r.paid_monthly)||0:PLAN==="y"?Number(r.paid_yearly)||0:(Number(r.paid_monthly)||0)+(Number(r.paid_yearly)||0);
function mrrNow(){const s=D.stats;return PLAN==="m"?s.mrrMonthly:PLAN==="y"?s.mrrYearly:s.mrr;}
function mrrAt(t){let v=mrrNow();for(const m of D.stats.movements)if(okPlan(m[2])&&T(m[0])>=t)v-=m[3];return v;}
function draw2(){const {from,to,len}=period(),pf=from-len,s=D.stats,n=D.numbers;
 const name=P?(P===365?"12 měsíců":P+" dní"):"celé období";
 const cmpOk=CMP&&P&&D.days.length&&T(D.days[0].day)<=pf;
 const delta=(a,b,unit,good)=>{if(!CMP||!P)return"";if(!cmpOk||b==null)return'<span class="delta">– (historie ještě nepokrývá předchozí období)</span>';const dv=a-b;const pct=unit==="%"?(b?Math.round(dv/b*100):null):null;
  const txt=unit==="pb"?(dv>=0?"+":"−")+Math.abs(dv).toFixed(1).replace(".",",")+" p. b.":pct==null?(dv>=0?"+":"−")+num(Math.abs(Math.round(dv))):(pct>=0?"+":"−")+Math.abs(pct)+" %";
  return'<span class="delta '+(dv===0?"":(dv>0)===good?"up":"down")+'">'+txt+" proti předchozím "+name+"</span>";};
 const sp=(vals,c)=>{if(vals.length<2)return"";const w=96,h=30,mx=Math.max(...vals,0)*1.1||1;const p=vals.map((v,i)=>[(i/(vals.length-1)*(w-4)+2).toFixed(1),(h-3-v/mx*(h-8)).toFixed(1)]);
  return'<svg class="spark" viewBox="0 0 96 30" aria-hidden="true"><path d="M'+p.map(q=>q.join(",")).join("L")+'" fill="none" stroke="var(--'+c+')" stroke-width="1.6"/></svg>';};
 const B=buckets(from,to),snaps=B.map(b=>snap(b[1]));
 const paidStart=paidIn(snap(from)),churned=s.churn.filter(c=>okPlan(c[2])&&inP(c[0],from,to)).length,churnedPrev=s.churn.filter(c=>okPlan(c[2])&&inP(c[0],pf,from)).length,paidPrev=paidIn(snap(pf));
 const done=(a,b)=>s.trials.filter(t=>okPlan(t[3])&&t[2]!=="running"&&inP(t[1],a,b));
 const tr=done(from,to),trPaid=tr.filter(t=>t[2]==="paid").length;
 const refunds=s.refunds.filter(r=>r[1]==="refund"&&okPlan(r[2])&&inP(r[0],from,to)).length;
 const ai=(a,b)=>D.days.filter(x=>inP(x.day,a,b)).reduce((t,x)=>t+(Number(x.ai_usd)||0),0);
 const rev=(a,b)=>mrrAt(b)*(b-a)/(30.44*DAY),aiShare=rev(from,to)>0?ai(from,to)/rev(from,to)*100:null,aiPrev=rev(pf,from)>0?ai(pf,from)/rev(pf,from)*100:null;
 const paidNow=PLAN==="m"?n.monthly:PLAN==="y"?n.yearly:n.monthly+n.yearly;
 const created=D.accounts.filter(a=>inP(a.created,from,to)).length,createdPrev=D.accounts.filter(a=>inP(a.created,pf,from)).length;
 const K=[
  ["MRR bez DPH a provize (odhad)",usd(mrrNow()),delta(mrrNow(),mrrAt(from),"%",true),sp(B.map(b=>mrrAt(b[1])),"green"),s.noRate?s.noRate+" bez kurzu, mimo součet":""],
  ["Aktivní předplatná",num(paidNow),delta(paidNow,paidIn(snap(from)),"%",true),sp(snaps.map(x=>paidIn(x)||0),"green"),""],
  ["Aktivní trialy",n.trials,PLAN==="all"?delta(n.trials,snap(from)?.trials,"%",true):"",sp(snaps.map(x=>Number(x?.trials)||0),"amber"),PLAN==="all"?"":"všechny plány"],
  ["Nové účty ("+name+")",num(created),delta(created,createdPrev,"%",true),sp(B.map(b=>D.accounts.filter(a=>inP(a.created,b[0],b[1])).length),"indigo"),"všechny plány"],
  ["Příštích 30 dní",n.renew30+" obnoví / "+n.end30+" skončí","","","z data obnovy u Applu"],
  ["Trial → placení",tr.length>=200?Math.round(trPaid/tr.length*100)+" % ("+trPaid+" z "+tr.length+")":trPaid+" z "+tr.length+" doběhlých",tr.length>=200?delta(trPaid/tr.length*100,done(pf,from).length?done(pf,from).filter(t=>t[2]==="paid").length/done(pf,from).length*100:null,"pb",true):"","","jen trialy, které v období skončily"+(tr.length<200?"; procenta a rozdíl od 200 trialů":"")],
  ["Odchody platících ("+name+")",paidStart?(churned/paidStart*100).toFixed(1).replace(".",",")+" % ("+churned+" z "+paidStart+")":churned+" odchodů",paidStart&&paidPrev?delta(churned/paidStart*100,churnedPrev/paidPrev*100,"pb",false):"",sp(B.map(b=>s.churn.filter(c=>okPlan(c[2])&&inP(c[0],b[0],b[1])).length),"rose"),"z platících na začátku období"],
  ["Vrácení peněz ("+name+")",refunds+" vráceno",delta(refunds,s.refunds.filter(r=>r[1]==="refund"&&okPlan(r[2])&&inP(r[0],pf,from)).length,"n",false),sp(B.map(b=>s.refunds.filter(r=>r[1]==="refund"&&okPlan(r[2])&&inP(r[0],b[0],b[1])).length),"amber"),""],
  ["AI náklady / tržby (všichni)",aiShare==null?"–":Math.round(aiShare)+" %",aiShare!=null&&aiPrev!=null?delta(aiShare,aiPrev,"pb",false):"","","AI všech účtů ÷ MRR za období"+(PLAN==="all"?"":", bez filtru plánu")]];
 $("kpis").innerHTML=K.map(([l,v,dl,spk,note])=>'<div class="kpi"><span>'+l+'</span><div class="kr"><b'+(String(v).length>9?' class="long"':"")+'>'+v+"</b>"+spk+"</div>"+dl+(note?'<span>'+note+"</span>":"")+"</div>").join("");
 mrrChart(B);
 const lbl=B.map((b,i)=>B.length>12&&i%Math.ceil(B.length/8)?"":b[2]);
 // Active subscriptions and trials, from the daily snapshots.
 {const rows=D.days.filter(x=>inP(x.day,from,to)),svg=$("c3");svg.textContent="";
  if(rows.length<2){fit(svg);el(svg,"text",{x:100,y:80},"Zatím málo dat (snímky od prvního dne)");}else{
  const m=rows.map(x=>PLAN==="y"?0:Number(x.paid_monthly)||0),y=rows.map(x=>PLAN==="m"?0:Number(x.paid_yearly)||0),t=rows.map(x=>Number(x.trials)||0),max=nice(Math.max(1,...rows.map((x,i)=>Math.max(m[i]+y[i],t[i]))));axes(svg,max);
  const X=i=>40+i*((fit(svg)-50)/(rows.length-1)),Y=v=>134-v/max*110;
  const area=(lo,hi,c)=>{el(svg,"path",{d:"M"+lo.map((v,i)=>X(i)+","+Y(v)).join("L")+"L"+hi.map((v,i)=>i).reverse().map(i=>X(i)+","+Y(hi[i])).join("L")+"Z",fill:c,opacity:.85});};
  area(m.map(()=>0),m,"var(--green)");area(m,m.map((v,i)=>v+y[i]),"var(--indigo)");
  el(svg,"path",{d:"M"+t.map((v,i)=>X(i)+","+Y(v)).join("L"),fill:"none",stroke:"var(--amber)","stroke-width":2});
  [0,rows.length-1].forEach(i=>el(svg,"text",{x:X(i),y:150,"text-anchor":i?"end":"start"},fmt(rows[i].day)));}}
 // Trials by the week (or month) they started.
 bars("c7",B.map(b=>{const l=s.trials.filter(t=>okPlan(t[3])&&inP(t[0],b[0],b[1]));return[[l.filter(t=>t[2]==="paid").length,"var(--green)"],[l.filter(t=>t[2]==="cancelled").length,"var(--rose)"],[l.filter(t=>t[2]==="running").length,"var(--amber)"]];}),lbl);
 // Churn by reason; rescued payments as a bar of their own beside it.
 bars("c8",B.map(b=>{const l=s.churn.filter(c=>okPlan(c[2])&&inP(c[0],b[0],b[1]));return[[l.filter(c=>c[1]==="voluntary").length,"var(--rose)"],[l.filter(c=>c[1]==="billing").length,"var(--sky)"],[l.filter(c=>c[1]==="other").length,"var(--muted)"]];}),lbl,B.map(b=>[s.rescued.filter(r=>okPlan(r[1])&&inP(r[0],b[0],b[1])).length,"var(--green)"]));
 // Refunds: refunded, declined beside it, requests as a dashed line.
 bars("c9",B.map(b=>[[s.refunds.filter(r=>r[1]==="refund"&&okPlan(r[2])&&inP(r[0],b[0],b[1])).length,"var(--rose)"]]),lbl,B.map(b=>[s.refunds.filter(r=>r[1]==="declined"&&okPlan(r[2])&&inP(r[0],b[0],b[1])).length,"var(--green)"]),B.map(b=>s.refunds.filter(r=>r[1]==="request"&&okPlan(r[2])&&inP(r[0],b[0],b[1])).length));
 // The day of the trial someone last turned the renewal off.
 {const c=[0,0,0,0,0,0,0];for(const t of s.trials)if(okPlan(t[3])&&t[4]&&inP(t[0],from,to))c[Math.min(7,t[4])-1]++;bars("c5",c.map((v,i)=>[[v,"var(--amber)"]]),c.map((v,i)=>(i+1)+"."));
  $("c5-note").textContent="Den trialu, kdy ho člověk naposledy zrušil, za "+name+".";}
 // Countries, summed up only.
 {const svg=$("c10");svg.textContent="";if(!s.countries){fit(svg);el(svg,"text",{x:40,y:80},"Zatím málo dat (zobrazí se od "+s.countriesFrom+" platících)");}else{const top=s.countries.slice(0,7),rest=s.countries.slice(7).reduce((a,c)=>a+c[1],0);if(rest)top.push(["ostatní",rest]);const max=Math.max(...top.map(c=>c[1])),bw=fit(svg)-160;
  top.forEach(([c,v],i)=>{const w=v/max*bw;el(svg,"text",{x:100,y:18+i*18,"text-anchor":"end"},COUNTRY[c]||c);el(svg,"rect",{x:106,y:8+i*18,width:Math.max(2,w),height:13,rx:3,fill:"var(--indigo)"});el(svg,"text",{x:112+w,y:18+i*18},v);});}}
 // AI cost against MRR per payer, by month.
 {const months=buckets(T(D.today)-200*DAY,T(D.today)+DAY).slice(-6);const vals=months.map(b=>{const p=paidIn(snap(b[1]))||0;return[p?mrrAt(b[1])/p:0,p?ai(b[0],b[1])/p:0];});
  bars("c11",vals.map(v=>[[Math.round(v[0]*10)/10,"var(--green)"]]),months.map(b=>b[2]),vals.map(v=>[Math.round(v[1]*10)/10,"var(--indigo)"]));}
 cohortTable();ltvChart();
 $("feed").innerHTML=D.feed.map(e=>"<tr><td>"+new Date(e[0]).toLocaleString("cs-CZ",{timeZone:"Europe/Prague",day:"numeric",month:"numeric",hour:"2-digit",minute:"2-digit"})+"</td><td>#"+e[1]+"</td><td>"+esc(e[2])+"</td><td>"+e[3]+"</td></tr>").join("")||'<tr><td colspan="4">Zatím žádné události</td></tr>';
 // Registrations, the way to paying and AI against the limits stay from v4.
 bars("c1",B.map(b=>[[D.accounts.filter(a=>inP(a.created,b[0],b[1])).length,"var(--green)"]]),lbl);
 {const svg=$("c4");svg.textContent="";const f=D.funnel,top=Math.max(1,f[0]),fw=fit(svg)-170;[["Registrace",f[0]],["Zkušební období",f[1]],["Zaplatili",f[2]]].forEach(([name,v],i)=>{const w=Math.max(2,v/top*fw);el(svg,"rect",{x:120,y:14+i*36,width:w,height:24,rx:4,fill:["var(--green)","var(--amber)","var(--indigo)"][i]});el(svg,"text",{x:4,y:30+i*36,"font-size":11},name);el(svg,"text",{x:126+w,y:30+i*36,"font-size":11},v);});}
 bars("c6",D.aiBuckets.map((v,i)=>[[v,i===4?"var(--rose)":i===0?"var(--line)":"var(--indigo)"]]),["nic","do 25 %","do 50 %","do 75 %","75 % +"]);}
// MRR: the line on its own labelled axis above, what moved it below on one scale around zero.
function mrrChart(B){const svg=$("mrr");svg.textContent="";const W=Math.max(700,Math.round(svg.clientWidth/1.3));svg.setAttribute("viewBox","0 0 "+W+" 270");const left=50,bw=(W-left-10)/B.length;
 const pos=[["new","var(--green)"],["return","var(--indigo)"],["change","var(--amber)"]],neg=[["churn","var(--rose)"],["refund","var(--muted)"],["change","var(--amber)"]];
 const sum=(b,k,sign)=>D.stats.movements.filter(m=>okPlan(m[2])&&m[1]===k&&inP(m[0],b[0],b[1])&&Math.sign(m[3])===sign).reduce((a,m)=>a+m[3],0);
 const up=B.map(b=>pos.map(([k])=>sum(b,k,1))),dn=B.map(b=>neg.map(([k])=>-sum(b,k,-1)));
 const line=B.map(b=>mrrAt(b[1])),lo=Math.floor(Math.min(...line)*0.9/10)*10,hi=Math.ceil(Math.max(...line,1)*1.05/10)*10,ly=v=>10+(1-(v-lo)/((hi-lo)||1))*60;
 for(const v of[lo,hi]){el(svg,"line",{x1:left,y1:ly(v),x2:W-6,y2:ly(v),stroke:"var(--line)"});el(svg,"text",{x:left-6,y:ly(v)+3,"text-anchor":"end"},num(v));}
 el(svg,"path",{d:"M"+line.map((v,i)=>(left+i*bw+bw/2)+","+ly(v)).join("L"),fill:"none",stroke:"var(--fg)","stroke-width":2});
 const lx=left+(B.length-1)*bw+bw/2;el(svg,"circle",{cx:lx,cy:ly(line[line.length-1]),r:3.5,fill:"var(--fg)"});el(svg,"text",{x:lx-8,y:ly(line[line.length-1])+16,"text-anchor":"end",style:"font-weight:700;fill:var(--fg)"},"MRR "+usd(line[line.length-1]));
 const mx=nice(Math.max(1,...up.map(c=>c.reduce((a,v)=>a+v,0)),...dn.map(c=>c.reduce((a,v)=>a+v,0)))),bh=70,base=100+bh,cw=Math.min(bw*.6,48),Y=v=>base-v/mx*bh;
 for(const v of[-mx,0,mx]){el(svg,"line",{x1:left,y1:Y(v),x2:W-6,y2:Y(v),stroke:"var(--line)"});el(svg,"text",{x:left-6,y:Y(v)+3,"text-anchor":"end"},(v>0?"+":v<0?"−":"")+num(Math.abs(v)));}
 B.forEach((b,i)=>{let y=base;up[i].forEach((v,j)=>{const h=v/mx*bh;y-=h;el(svg,"rect",{x:left+i*bw+(bw-cw)/2,y,width:cw,height:h,fill:pos[j][1]});});
  let y2=base;dn[i].forEach((v,j)=>{const h=v/mx*bh;el(svg,"rect",{x:left+i*bw+(bw-cw)/2,y:y2,width:cw,height:h,fill:neg[j][1]});y2+=h;});
  if(B.length<=12||i%Math.ceil(B.length/10)===0)el(svg,"text",{x:left+i*bw+bw/2,y:262,"text-anchor":"middle"},b[2]);});}
let COH="pct";
function cohortTable(){const c=D.stats.cohorts,total=D.stats.ltv.reduce((a,x)=>a+x.n,0);
 document.querySelectorAll("#coh-view button").forEach(b=>b.onclick=()=>{COH=b.dataset.v;document.querySelectorAll("#coh-view button").forEach(x=>x.setAttribute("aria-pressed",x===b));cohortTable();});
 if(total<100){$("cohort").innerHTML='<tbody><tr><td>Zatím málo dat: tabulka se zobrazí od 100 platících (teď '+total+").</td></tr></tbody>";return;}
 const cols=Math.max(...c.map(r=>r.alive.length));let h="<thead><tr><th>Měsíc</th><th>Platících</th>";for(let k=0;k<cols;k++)h+="<th>M"+k+"</th>";h+="</tr></thead><tbody>";
 for(const r of c){h+="<tr><td>"+r.month+"</td><td>"+r.n+"</td>";for(let k=0;k<cols;k++){const v=r.alive[k];if(v==null){h+="<td></td>";continue;}const p=Math.round(v/r.n*100);
  h+='<td class="c" style="background:color-mix(in srgb,var(--green) '+Math.round(p*.45)+'%,transparent)">'+(COH==="pct"&&r.n>=30?p+" %":v+" z "+r.n)+"</td>";}h+="</tr>";}
 $("cohort").innerHTML=h+"</tbody>";}
function ltvChart(){const l=D.stats.ltv,total=l.reduce((a,x)=>a+x.n,0),svg=$("ltv");svg.textContent="";
 if(total<100){fit(svg);el(svg,"text",{x:40,y:80},"Zatím málo dat: od 100 platících (teď "+total+")");return;}
 const rows=l.slice(-6);bars("ltv",rows.map(r=>[[r.m1||0,"var(--green)"],[r.m3!=null&&r.m1!=null?Math.max(0,r.m3-r.m1):0,"color-mix(in srgb,var(--green) 50%,transparent)"]]),rows.map(r=>r.month.slice(5)+"/"+r.month.slice(2,4)));}

const REFUND={CONSUMPTION_REQUEST:"žádost",REFUND:"vráceno",REFUND_DECLINED:"zamítnuto"};
const filters=[["vse","Vše",()=>true],["trial","Zkušební období",u=>u.trial&&u.trial.state==="running"],["plati","Platí",u=>u.plan&&u.plan.state!=="fail"],["off","Obnovení vypnuto",u=>u.plan&&u.plan.state==="off"],["fail","Problém s platbou",u=>u.plan&&u.plan.state==="fail"],["zruseno","Zrušené trialy",u=>u.trial&&u.trial.state==="off"],["refund","Vrácení peněz",u=>u.refund],["limit","U limitu AI",u=>u.limit&&u.ai>=u.limit*.8]];
let users=[],filter="vse",page=0,sort=["created",-1],q="",open=null;
function table(list){users=list;$("filters").innerHTML=filters.map(([k,name,f])=>'<button class="chip" data-f="'+k+'" aria-pressed="'+(k===filter)+'">'+name+'<b>'+users.filter(f).length+'</b></button>').join("");draw();}
$("filters").onclick=e=>{const b=e.target.closest("button");if(!b)return;filter=b.dataset.f;page=0;$("filters").querySelectorAll("button").forEach(x=>x.setAttribute("aria-pressed",x===b));draw();};
$("q").oninput=e=>{q=e.target.value.replace(/\\D/g,"");page=0;draw();};
document.querySelectorAll("th button").forEach(b=>b.onclick=()=>{const k=b.dataset.sort;sort=[k,sort[0]===k?-sort[1]:-1];draw();});
$("prev").onclick=()=>{page--;draw();};$("next").onclick=()=>{page++;draw();};
const val=(u,k)=>k==="ai"?(u.limit?u.ai/u.limit:0):k==="id"?u.id:(u[k]||"");
const trialCell=t=>!t?'<span class="pill p-none">–</span>':t.state==="running"?'<span class="pill p-trial">běží, '+t.days+' dny</span>':t.state==="off"?'<span class="pill p-off">zrušeno'+(t.day?" "+t.day+". den":"")+'</span>':t.state==="paid"?"zaplaceno "+fmt(t.at):"skončilo "+fmt(t.at);
const planCell=p=>{if(!p)return'<span class="pill p-none">nemá</span>';const word=p.yearly?"ročně":"měsíčně",cls=p.state==="fail"?"p-off":p.state==="off"?"p-trial":"p-paid";return'<span class="pill '+cls+'">'+word+'</span> '+({off:"obnovení vypnuto",fail:"problém s platbou",family:"rodinné sdílení",gift:"dárek"}[p.state]||(p.since?"od "+fmt(p.since):""));};
function draw(){const f=filters.find(x=>x[0]===filter)[2];const list=users.filter(f).filter(u=>!q||String(u.id).startsWith(q)).sort((a,b)=>{const x=val(a,sort[0]),y=val(b,sort[0]);return(x<y?-1:x>y?1:0)*sort[1];});
 const per=25,pages=Math.max(1,Math.ceil(list.length/per));page=Math.max(0,Math.min(page,pages-1));const shown=list.slice(page*per,page*per+per);
 $("rows").innerHTML=shown.map(u=>'<tr class="row" data-id="'+u.id+'" tabindex="0"><td>#'+u.id+'</td><td>'+fmt(u.downloaded)+'</td><td>'+fmt(u.created)+'</td><td>'+trialCell(u.trial)+'</td><td>'+planCell(u.plan)+'</td><td>'+(u.refund?'<span class="pill p-off">'+REFUND[u.refund.type]+" "+fmt(u.refund.at)+'</span>':"–")+'</td><td><span class="bar"><i class="'+(u.limit&&u.ai>=u.limit*.8?"hot":"")+'" style="width:'+(u.limit?Math.min(100,u.ai/u.limit*100):0)+'%"></i></span>'+u.ai.toFixed(2).replace(".",",")+(u.limit!=null?" / "+String(u.limit).replace(".",","):"")+' USD</td></tr>'+(open===u.id?'<tr class="detail"><td colspan="7"><ul class="timeline">'+u.history.map(([t,x])=>'<li><span>'+fmt(t)+'</span>'+esc(x)+'</li>').join("")+'</ul></td></tr>':"")).join("");
 $("count").textContent=list.length?(page*per+1)+"–"+(page*per+shown.length)+" z "+num(list.length):"Nic neodpovídá filtru";$("prev").disabled=page===0;$("next").disabled=page>=pages-1;}
$("rows").onclick=e=>{const tr=e.target.closest("tr.row");if(!tr)return;const id=Number(tr.dataset.id);open=open===id?null:id;draw();};
$("rows").onkeydown=e=>{if(e.key==="Enter")e.target.click();};
const tabs=["prehled","prijmy","kohorty","uzivatele"];const show=()=>{const t=tabs.includes(location.hash.slice(1))?location.hash.slice(1):"prehled";for(const x of tabs)$("tab-"+x).hidden=x!==t;if(D)draw2();document.querySelectorAll(".tabs a").forEach(a=>a.dataset.tab===t?a.setAttribute("aria-current","page"):a.removeAttribute("aria-current"));};
addEventListener("hashchange",show);let rz;addEventListener("resize",()=>{clearTimeout(rz);rz=setTimeout(()=>D&&draw2(),150);});show();load();
})();`;
const SCRIPT_TAG = `<script>${SCRIPT}</script>`;

const chart = (id, title, note, legend = "") => `<div class="chart"><h3>${title}</h3><p>${note}</p><svg id="${id}" viewBox="0 0 340 160" width="100%" role="img" aria-label="${title}"></svg>${legend}</div>`;
const legend = items => `<div class="legend">${items.map(([color, name]) => `<span><i style="background:var(--${color})"></i>${name}</span>`).join("")}</div>`;

const PAGE = `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>Aurin</title><style>${CSS}</style></head><body><div class="wrap">
<section class="screen signin" id="signin" hidden><p><button id="signin-button">Přihlásit</button></p><p class="note" id="signin-error" role="alert"></p></section>
<p class="note" id="loading">Načítám…</p>
<div id="main" hidden>
<header><h1>Přehled uživatelů Aurin</h1><p class="note">Jen pro tebe. Účty jsou jen čísla, žádné e-maily ani zdravotní hodnoty, žádný export. Bez tebe a účtu pro App Review, nákupy z TestFlightu se jako placení nepočítají. Historie předplatných se ukládá od 25. 11. 2026.</p></header>
<nav class="tabs" aria-label="Záložky"><a href="#prehled" data-tab="prehled">Přehled</a><a href="#prijmy" data-tab="prijmy">Příjmy a předplatná</a><a href="#kohorty" data-tab="kohorty">Kohorty</a><a href="#uzivatele" data-tab="uzivatele">Uživatelé</a></nav>
<section class="screen" id="tab-prehled"><div class="tools"><div class="tools" id="period" role="group" aria-label="Období"><button class="chip" data-p="7" aria-pressed="false">7 dní</button><button class="chip" data-p="30" aria-pressed="true">30 dní</button><button class="chip" data-p="90" aria-pressed="false">90 dní</button><button class="chip" data-p="365" aria-pressed="false">12 měsíců</button><button class="chip" data-p="0" aria-pressed="false">Vše</button></div>
<label class="note" style="margin:0"><input type="checkbox" id="cmp" checked style="width:auto"> Porovnat s předchozím obdobím</label>
<div class="tools" id="plan" role="group" aria-label="Plán"><button class="chip" data-plan="all" aria-pressed="true">Všechny plány</button><button class="chip" data-plan="m" aria-pressed="false">Měsíční</button><button class="chip" data-plan="y" aria-pressed="false">Roční</button></div></div>
<p class="note">Období a plán platí pro všechny záložky kromě kohort. Nové účty a AI náklady plán nemají, ukazují vždy vše. Peníze: zaplacená cena bez DPH dané země a po provizi Applu, odhad; přesné výplaty jsou ve finančních výkazech App Store Connect.</p>
<div class="kpis" id="kpis"></div>
<div class="chart"><h3>MRR a jeho pohyb</h3><p>Nahoře MRR s vlastní osou, dole co ho měnilo, v USD na měsíc, jedno měřítko nad i pod nulou. Odchod = předplatné definitivně skončilo. Vrácení peněz odebere přístup, proto MRR snižuje. Změna plánu jde oběma směry.</p><div class="scroll"><svg id="mrr" viewBox="0 0 700 270" width="100%" style="min-width:600px" role="img" aria-label="MRR a jeho pohyb"></svg></div>
${legend([["green", "noví platící"], ["indigo", "návraty"], ["amber", "změna plánu (+ i −)"], ["rose", "odchody"], ["muted", "vráceno"], ["fg", "MRR"]])}</div>
<div class="grid2">
${chart("c1", "Registrace", "Za vybrané období")}
${chart("c4", "Od registrace k placení", "Registrace za posledních 30 dní. Stažení ukazuje App Store Connect.")}
</div>
<div class="chart"><h3>Poslední události</h3><p>Posledních 20 od Applu. Jen číslo účtu, žádné e-maily ani země.</p><div class="scroll"><table><thead><tr><th>Kdy</th><th>Účet</th><th>Událost</th><th>Plán</th></tr></thead><tbody id="feed"></tbody></table></div></div></section>
<section class="screen" id="tab-prijmy" hidden><p class="note">Období a plán se vybírají v Přehledu.</p><div class="grid2">
${chart("c3", "Aktivní předplatná a trialy", "Denně, stav na konci dne. Trialy jsou čára zvlášť, nejsou to platící.", legend([["green", "měsíční"], ["indigo", "roční"], ["amber", "trialy (čára)"]]))}
${chart("c7", "Trialy podle začátku", "Co se stalo s trialy začatými v daném týdnu nebo měsíci.", legend([["green", "zaplatili"], ["rose", "zrušili"], ["amber", "ještě běží"]]))}
${chart("c8", "Odchody: sám zrušil vs neprošla platba", "Kdy předplatné definitivně skončilo. Neprošlá platba skončí až po marném opakování, i týdny po selhání. Zachráněné platby jsou zelený sloupec vedle, nejsou to odchody. Jen platící.", legend([["rose", "sám zrušil"], ["sky", "neprošla platba"], ["muted", "ostatní (zdražení, stažený produkt)"], ["green", "zachráněná platba"]]))}
${chart("c10", "Země nákupu", "Aktivní předplatná podle země App Store, jen souhrn. Starší předplatná bez země jsou „neznámá“.")}
${chart("c9", "Refundy", "Vráceno jako sloupec, vedle zamítnuto (Apple ho hlásí jen u žádostí z aplikace). Čára = žádosti podle oznámení Applu, nemusí být úplné.", legend([["rose", "vráceno"], ["green", "zamítnuto"], ["amber", "žádosti (čára)"]]))}
<div class="chart"><h3>Kdy lidé ruší trial</h3><p id="c5-note"></p><svg id="c5" viewBox="0 0 340 160" width="100%" role="img" aria-label="Kdy lidé ruší trial"></svg></div>
${chart("c11", "AI náklad vs MRR na platícího", "Za měsíc, USD: MRR ÷ platící vedle AI nákladu všech účtů ÷ platící. Odhad.", legend([["green", "MRR na platícího"], ["indigo", "AI na platícího"]]))}
${chart("c6", "AI útrata vůči limitu", "Tento měsíc, každý vůči svému limitu")}
</div></section>
<section class="screen" id="tab-kohorty" hidden><div class="tools" id="coh-view" role="group" aria-label="Zobrazení"><button class="chip" data-v="pct" aria-pressed="true">Procenta</button><button class="chip" data-v="cnt" aria-pressed="false">Počty</button><span class="note">Plán: měsíční</span></div>
<div class="scroll"><table id="cohort"></table></div>
<p class="note">Řádek = měsíc prvního zaplacení, buňka = kolik z nich ještě platí po k měsících. Buňka se vyplní, až od konce měsíce kohorty uplyne k celých měsíců. Pod 30 lidí v řádku počty místo procent.</p>
<div class="grid2">${chart("ltv", "Realizovaná tržba na platícího (LTV)", "USD bez DPH a po provizi, podle měsíce prvního zaplacení. Tmavá část = po 1 měsíci, světlá = přírůstek do 3 měsíců. Jen uplynulé doby, od 100 platících.", legend([["green", "po 1 měsíci"]]))}</div>
</section>
<section class="screen" id="tab-uzivatele" hidden><div class="tools" id="filters" role="group" aria-label="Filtr"></div>
<div class="tools"><label for="q" class="note" style="margin:0">Účet</label><input id="q" type="search" placeholder="#123" inputmode="numeric"></div>
<div class="scroll"><table><thead><tr><th><button data-sort="id">Účet</button></th><th><button data-sort="downloaded">Stažení</button></th><th><button data-sort="created">Registrace</button></th><th>Zkušební období</th><th>Předplatné</th><th>Vrácení peněz</th><th><button data-sort="ai">AI tento měsíc</button></th></tr></thead><tbody id="rows"></tbody></table></div>
<div class="pager"><span id="count"></span><span><button id="prev">Předchozí</button> <button id="next">Další</button></span></div>
<p class="note">Klepni na řádek pro historii účtu od Applu. Stažení = první stažení tímto Apple účtem, „–“ když ho Apple neposlal (TestFlight, starší instalace).</p></section>
</div></div>${SCRIPT_TAG}</body></html>`;
