// The owner's statistics v5 (Petr 2026-11-28, mockup after Gemini's review and
// the team's check): MRR and what moves it, churn, refunds, trials, cohorts,
// realized LTV and countries, all from Apple's notifications (store_events).
// Rules agreed in the review:
// - money: the paid price minus the country's VAT minus Apple's 15 % (revenue.js), an estimate;
// - a subscriber churns once, when Apple says the subscription has finally
//   ended (EXPIRED, GRACE_PERIOD_EXPIRED); a failed payment is not churn, a
//   rescued one (DID_RENEW BILLING_RECOVERY) is counted apart;
// - a refund takes the subscription away at once (lowers MRR); its later end
//   is not counted again;
// - Family Sharing pays nobody: left out;
// - cohort and LTV cells only once the whole time has passed since the end of
//   the cohort's month;
// - countries only summed up, from MIN_COUNTRY_PAYERS paying subscriptions.
// Lists hold no account number: the day, what happened, the plan, USD.
import { monthlyUsd, yearlyProduct } from "./revenue.js";

const DAY = 864e5, MONTH = 30.44 * DAY;
export const MIN_COUNTRY_PAYERS = 30;
const day = t => new Date(t).toISOString().slice(0, 10);
const month = t => new Date(t).toISOString().slice(0, 7);
const addMonths = (ym, k) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); return d.toISOString().slice(0, 7); };
const plan = productId => yearlyProduct(productId) ? "y" : "m";
const round = n => Math.round(n * 100) / 100;

// rows: the Production events of the counted accounts, oldest first.
// paidNow: original transaction ids of the subscriptions paying now (with
// their newest event). rates: USD per currency unit.
export function ownerStats(rows, { paidNow = [], rates = {}, now = Date.now() } = {}) {
  const subs = new Map();
  for (const r of rows) {
    if (!r.original_transaction_id || r.ownership === "FAMILY_SHARED") continue;
    if (!subs.has(r.original_transaction_id)) subs.set(r.original_transaction_id, []);
    subs.get(r.original_transaction_id).push(r);
  }
  const movements = [], churn = [], rescued = [], refunds = [], trials = [], payers = [];
  let noRate = 0;
  const value = (r, last) => { const v = monthlyUsd(r.price != null ? r : last || r, rates); if (v == null) noRate++; return v || 0; };
  for (const events of subs.values()) {
    let paying = false, paidOnce = false, refunded = false, last = null, product = null, worth = 0, trial = null, payer = null;
    for (const r of events) {
      const t = Number(r.signed_at), p = plan(r.product_id || product);
      if (r.price != null) last = r;
      const paidEvent = (r.type === "SUBSCRIBED" && Number(r.free_trial) !== 1) || r.type === "DID_RENEW" || (r.type === "DID_CHANGE_RENEWAL_PREF" && r.subtype === "UPGRADE" && paying);
      if (r.type === "SUBSCRIBED" && Number(r.free_trial) === 1 && !paidOnce && !trial) {
        trial = { start: day(t), ends: Number(r.expires_at) > 0 ? day(Number(r.expires_at)) : day(t + 7 * DAY), plan: p, outcome: "running", cancelDay: null };
        trials.push(trial);
      }
      if (r.type === "DID_CHANGE_RENEWAL_STATUS" && r.subtype === "AUTO_RENEW_DISABLED" && trial && trial.outcome === "running" && Number(r.free_trial) === 1)
        trial.cancelDay = Math.min(7, Math.floor((t - Date.parse(trial.start + "T00:00:00Z")) / DAY) + 1);
      if (r.type === "DID_CHANGE_RENEWAL_STATUS" && r.subtype === "AUTO_RENEW_ENABLED" && trial && trial.outcome === "running") trial.cancelDay = null;
      if (paidEvent) {
        const v = value(r, last);
        if (!paying) {
          const kind = !paidOnce ? "new" : "return";
          movements.push([day(t), kind, p, round(v)]);
          if (trial && trial.outcome === "running") trial.outcome = "paid";
          if (!paidOnce) payer = { month: month(t), plan: p, start: t, end: Infinity, paid: [] };
          paying = true; paidOnce = true; refunded = false;
        } else if (r.product_id && product && r.product_id !== product) movements.push([day(t), "change", p, round(v - worth)]);
        if (r.type === "DID_RENEW" && r.subtype === "BILLING_RECOVERY") rescued.push([day(t), p]);
        if (payer) payer.paid.push([t, v * (p === "y" ? 12 : 1)]);
        worth = v; product = r.product_id || product;
      }
      if (r.type === "REFUND") {
        refunds.push([day(t), "refund", p]);
        if (payer) payer.paid.push([t, -worth * (p === "y" ? 12 : 1)]);
        if (paying) { movements.push([day(t), "refund", p, round(-worth)]); paying = false; refunded = true; if (payer && payer.end === Infinity) payer.end = t; }
      }
      if (r.type === "REFUND_DECLINED") refunds.push([day(t), "declined", p]);
      if (r.type === "CONSUMPTION_REQUEST") refunds.push([day(t), "request", p]);
      if (r.type === "EXPIRED" || r.type === "GRACE_PERIOD_EXPIRED") {
        if (trial && trial.outcome === "running") trial.outcome = "cancelled";
        if (paying && !refunded) {
          const reason = r.type === "GRACE_PERIOD_EXPIRED" || r.subtype === "BILLING_RETRY" ? "billing" : r.subtype === "VOLUNTARY" ? "voluntary" : "other";
          churn.push([day(t), reason, p]);
          movements.push([day(t), "churn", p, round(-worth)]);
          if (payer && payer.end === Infinity) payer.end = t;
        }
        paying = false;
      }
    }
    if (payer) payers.push(payer);
  }

  // MRR now: what each paying subscription brings in a month, by its newest price.
  let mrr = 0, mrrMonthly = 0, mrrYearly = 0;
  const countries = new Map();
  for (const id of paidNow) {
    const events = subs.get(id) || [];
    const priced = [...events].reverse().find(r => r.price != null) || [...events].reverse().find(r => r.product_id) || null;
    const v = priced ? monthlyUsd(priced, rates) : null;
    if (v == null) { if (priced) noRate++; continue; }
    mrr += v; if (yearlyProduct(priced.product_id)) mrrYearly += v; else mrrMonthly += v;
    const where = [...events].reverse().find(r => r.storefront)?.storefront || "?";
    countries.set(where, (countries.get(where) || 0) + 1);
  }

  // Cohorts of the monthly plan by the month of the first payment: who still pays after k months.
  const nowMonth = month(now), cohortMonths = [...new Set(payers.map(p => p.month))].sort();
  // k whole months after the end of the cohort's month.
  const elapsed = (ym, k) => Date.parse(addMonths(ym, k + 1) + "-01T00:00:00Z") <= now;
  const cohorts = cohortMonths.filter(ym => ym <= nowMonth).map(ym => {
    const group = payers.filter(p => p.month === ym && p.plan === "m");
    const cells = [];
    for (let k = 0; k <= 11; k++) {
      if (k > 0 && !elapsed(ym, k)) break;
      cells.push(group.filter(p => p.end > p.start + k * MONTH).length);
    }
    return { month: ym, n: group.length, alive: cells };
  }).filter(c => c.n > 0);
  // Realized revenue per payer after 1, 3 and 6 months (all plans), net of VAT and Apple.
  const ltv = cohortMonths.map(ym => {
    const group = payers.filter(p => p.month === ym);
    const at = k => elapsed(ym, k) ? round(group.reduce((sum, p) => sum + p.paid.filter(([t]) => t < p.start + k * MONTH).reduce((a, [, v]) => a + v, 0), 0) / group.length) : null;
    return { month: ym, n: group.length, m1: at(1), m3: at(3), m6: at(6) };
  });

  const counted = paidNow.length;
  return {
    mrr: round(mrr), mrrMonthly: round(mrrMonthly), mrrYearly: round(mrrYearly), noRate,
    movements, churn, rescued, refunds,
    trials: trials.map(t => [t.start, t.ends, t.outcome, t.plan, t.cancelDay]),
    cohorts, ltv,
    countries: counted >= MIN_COUNTRY_PAYERS ? [...countries.entries()].sort((a, b) => b[1] - a[1]) : null,
    countriesFrom: MIN_COUNTRY_PAYERS
  };
}
