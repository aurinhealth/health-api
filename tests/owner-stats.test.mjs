import test from "node:test";
import assert from "node:assert/strict";
import { ownerStats } from "../src/owner-stats.js";
import { monthlyUsd, parseEcb, FALLBACK_USD_PER_MONTH } from "../src/revenue.js";

const DAY = 864e5;
const t0 = Date.UTC(2027, 0, 10);
const ev = (id, type, at, extra = {}) => ({ original_transaction_id: id, type, signed_at: t0 + at * DAY, product_id: "eu.petrfitnessdata.pro.monthly", free_trial: 0, ...extra });
const czk = { price: 249000, currency: "CZK", storefront: "CZE" };
const rates = { CZK: 0.045 };

test("money: the price minus the country's VAT minus Apple's 15 %; no rate means left out", () => {
  // 249 Kč × 0.045 = 11.205 USD, / 1.21 = 9.26, × 0.85 = 7.87
  assert.equal(monthlyUsd({ product_id: "x.monthly", ...czk }, rates), 7.87);
  assert.equal(monthlyUsd({ product_id: "x.yearly", price: 1990000, currency: "CZK", storefront: "CZE" }, rates), 5.24);
  assert.equal(monthlyUsd({ product_id: "x.monthly", price: 9990, currency: "USD", storefront: "USA" }, {}), 8.49, "US prices are without tax");
  assert.equal(monthlyUsd({ product_id: "x.monthly", price: 300000, currency: "TWD", storefront: "TWN" }, rates), null);
  assert.equal(monthlyUsd({ product_id: "x.monthly" }, rates), FALLBACK_USD_PER_MONTH.monthly, "before prices were kept");
});

test("ECB's daily file gives USD per unit", () => {
  const xml = `<Cube time='2026-11-27'><Cube currency='USD' rate='1.0500'/><Cube currency='CZK' rate='25.000'/></Cube>`;
  assert.deepEqual(parseEcb(xml), { day: "2026-11-27", usd: { EUR: 1.05, USD: 1, CZK: 0.042 } });
});

test("a trial that pays, renews, changes plan and ends counts once in each place", () => {
  const rows = [
    ev("A", "SUBSCRIBED", 0, { free_trial: 1, subtype: "INITIAL_BUY", expires_at: t0 + 7 * DAY, ...czk }),
    ev("A", "DID_RENEW", 7, czk),
    ev("A", "DID_FAIL_TO_RENEW", 37),
    ev("A", "DID_RENEW", 39, { subtype: "BILLING_RECOVERY", ...czk }),
    ev("A", "DID_RENEW", 69, { product_id: "eu.petrfitnessdata.pro.yearly", price: 1990000, currency: "CZK", storefront: "CZE" }),
    ev("A", "EXPIRED", 435, { subtype: "VOLUNTARY", product_id: "eu.petrfitnessdata.pro.yearly" }),
    // A trial that is cancelled on day 2 and ends: no churn, it never paid.
    ev("B", "SUBSCRIBED", 1, { free_trial: 1, ...czk }),
    ev("B", "DID_CHANGE_RENEWAL_STATUS", 2, { subtype: "AUTO_RENEW_DISABLED", free_trial: 1 }),
    ev("B", "EXPIRED", 8, { subtype: "VOLUNTARY" }),
    // Bought, refunded, and Apple's later end is not churn again.
    ev("C", "SUBSCRIBED", 3, czk),
    ev("C", "CONSUMPTION_REQUEST", 5),
    ev("C", "REFUND", 6),
    ev("C", "EXPIRED", 33, { subtype: "VOLUNTARY" }),
    // Family Sharing pays nobody.
    ev("D", "SUBSCRIBED", 3, { ownership: "FAMILY_SHARED", ...czk })
  ];
  const s = ownerStats(rows, { paidNow: [], rates, now: t0 + 500 * DAY });
  assert.deepEqual(s.movements.map(m => [m[1], m[3]]), [["new", 7.87], ["change", -2.63], ["churn", -5.24], ["new", 7.87], ["refund", -7.87]]);
  assert.deepEqual(s.churn.map(c => c[1]), ["voluntary"]);
  assert.equal(s.rescued.length, 1);
  assert.deepEqual(s.refunds.map(r => r[1]), ["request", "refund"]);
  assert.deepEqual(s.trials.map(t => [t[2], t[4]]), [["paid", null], ["cancelled", 2]]);
});

test("MRR from the paying subscriptions' newest price; countries only from 30 payers", () => {
  const rows = [ev("A", "SUBSCRIBED", 0, czk), ev("B", "SUBSCRIBED", 0, { price: 300000, currency: "TWD", storefront: "TWN" })];
  const s = ownerStats(rows, { paidNow: ["A", "B"], rates, now: t0 + DAY });
  assert.equal(s.mrr, 7.87);
  assert.equal(s.noRate, 2, "the TWD purchase and its MRR");
  assert.equal(s.countries, null);
  const many = Array.from({ length: 30 }, (_, i) => ev("S" + i, "SUBSCRIBED", 0, czk));
  assert.deepEqual(ownerStats(many, { paidNow: many.map(r => r.original_transaction_id), rates, now: t0 + DAY }).countries, [["CZE", 30]]);
});

test("cohort and LTV cells appear only once the whole time has passed after the cohort's month", () => {
  const rows = [ev("A", "SUBSCRIBED", 0, czk), ev("A", "DID_RENEW", 31, czk), ev("B", "SUBSCRIBED", 1, czk), ev("B", "EXPIRED", 31, { subtype: "VOLUNTARY" })];
  // 2027-01 cohort, now 2027-03-15: M1 needs the end of February, M2 the end of March.
  const s = ownerStats(rows, { rates, now: Date.UTC(2027, 2, 15) });
  assert.deepEqual(s.cohorts, [{ month: "2027-01", n: 2, alive: [2, 1] }]);
  assert.deepEqual(s.ltv, [{ month: "2027-01", n: 2, m1: 7.87, m3: null, m6: null }]);
});
