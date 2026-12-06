// What a subscription brings in a month, in USD, for the owner's statistics
// (owner-stats.js, Petr 2026-11-28, mockup v5 after Gemini's review): the price
// Apple's notification names, minus the VAT of its App Store country, minus
// Apple's 15 % (Small Business Program). An estimate: Apple says the price is
// not for reconciling revenue, the payouts are in App Store Connect's reports.

// VAT in the App Store's prices by storefront (ISO 3166 alpha-3), 2026. Prices
// in the US and Canada are without tax (it is added at the till); a country
// missing here counts as 0 %, which overstates it a little.
export const VAT = {
  AUT: 20, BEL: 21, BGR: 20, HRV: 25, CYP: 19, CZE: 21, DNK: 25, EST: 24, FIN: 25.5, FRA: 20, DEU: 19, GRC: 24, HUN: 27,
  IRL: 23, ITA: 22, LVA: 21, LTU: 21, LUX: 17, MLT: 18, NLD: 21, POL: 23, PRT: 23, ROU: 21, SVK: 23, SVN: 22, ESP: 21, SWE: 25,
  GBR: 20, NOR: 25, CHE: 8.1, ISL: 24, AUS: 10, NZL: 15, JPN: 10, KOR: 10, IND: 18, ZAF: 15, TUR: 20, SGP: 9, MEX: 16, BRA: 0, USA: 0, CAN: 0
};
export const APPLE_SHARE = 0.15;
// Before Apple's notifications carried the price (2026-11-28): 249 Kč monthly,
// 1 990 Kč yearly after VAT and Apple (ops-report.js NET_USD_PER_MONTH).
export const FALLBACK_USD_PER_MONTH = { monthly: 7.8, yearly: 5.2 };

export const yearlyProduct = productId => String(productId || "").endsWith(".yearly");

// rates: { CZK: 0.043, ... } USD for one unit. Returns USD per month, or null
// when the currency has no rate (left out of the sums, the page says how many).
export function monthlyUsd(event, rates) {
  const yearly = yearlyProduct(event?.product_id);
  const price = Number(event?.price);
  if (!event || event.price == null || !Number.isFinite(price) || !event.currency) return FALLBACK_USD_PER_MONTH[yearly ? "yearly" : "monthly"];
  const rate = String(event.currency).toUpperCase() === "USD" ? 1 : rates?.[String(event.currency).toUpperCase()];
  if (!(rate > 0)) return null;
  const vat = VAT[String(event.storefront || "").toUpperCase()] || 0;
  const net = price / 1000 * rate / (1 + vat / 100) * (1 - APPLE_SHARE);
  return Math.round((yearly ? net / 12 : net) * 100) / 100;
}

// ---- Exchange rates ----
// The ECB's reference rates, once a day with the morning report. The ECB has
// about 30 currencies (no TWD, AED, SAR, CLP, COP, VND...): a price in another
// one stays out of the USD sums and the page counts it.
const ECB = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
const FX_TABLE = "CREATE TABLE IF NOT EXISTS fx_rates (currency TEXT PRIMARY KEY, usd REAL NOT NULL, day TEXT NOT NULL)";

export function parseEcb(xml) {
  const day = (/time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml) || [])[1];
  const eur = {};
  for (const m of String(xml).matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"]([\d.]+)['"]/g)) eur[m[1]] = Number(m[2]);
  if (!day || !(eur.USD > 0)) return null;
  const usd = { EUR: eur.USD };
  for (const [currency, rate] of Object.entries(eur)) if (rate > 0) usd[currency] = Math.round(eur.USD / rate * 1e6) / 1e6;
  usd.USD = 1;
  return { day, usd };
}

export async function refreshFxRates(db, fetchImpl = fetch) {
  const response = await fetchImpl(ECB, { headers: { Accept: "application/xml" } });
  if (!response.ok) throw new Error("ECB " + response.status);
  const parsed = parseEcb(await response.text());
  if (!parsed) throw new Error("ECB rates not understood");
  await db.prepare(FX_TABLE).run();
  await db.batch(Object.entries(parsed.usd).map(([currency, usd]) => db.prepare("INSERT INTO fx_rates (currency, usd, day) VALUES (?, ?, ?) ON CONFLICT(currency) DO UPDATE SET usd = excluded.usd, day = excluded.day").bind(currency, usd, parsed.day)));
  return Object.keys(parsed.usd).length;
}

export async function fxRates(db) {
  try { return Object.fromEntries(((await db.prepare("SELECT currency, usd FROM fx_rates").all()).results || []).map(r => [r.currency, Number(r.usd)])); }
  catch (error) { if (/no such table/i.test(String(error?.message))) return {}; throw error; }
}
