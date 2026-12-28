// Keeps the coach's shared instructions in OpenAI's cache, so the first message of
// a chat reads them (0.10 USD per 1M tokens) instead of writing them (2.50): about
// 0.04 USD a chat. The instructions are the same for everyone of one sport and
// language, so each pair is kept on its own.
//
// Reading them every 20 minutes from 6:00 to 22:00 Prague costs about 0.14 USD a
// day, so it pays only for a pair that starts many chats (22 a week at best, more
// as some would hit the cache anyway). It turns itself on at WARM_STARTS chats in
// the last 7 days and off below that. COACH_WARM "false"
// turns it off for good. The OpenAI cache lives 30 minutes from the last read.
// OpenAI does not promise a hit: a pair that had to be written WARM_WRITES times
// in a day waits for the next one, so a cache that does not hold costs cents.
import { complexModel, warmCoachCache } from "./coach-assistant.js";
import { cacheWriteTokens, cachedTokens, usageCost } from "./ai-usage.js";
import { addAiSpend } from "./ai-total.js";
import { isImperial, lang, previewLang, withLang } from "./lang.js";
import { recordOpsEvent } from "./ops-report.js";

export const WARM_STARTS = 40, WARM_MINUTES = 20, WARM_MOST = 4, WARM_WRITES = 3;
const KIND = "coach-start", KEPT = "coach-warm", WRITTEN = "coach-warm-write", central = env => env.RAW_DB || env.DB;

// A chat that started with the full model, counted without the user. Imperial
// units and the languages in preview add their own words to the instructions.
export async function countCoachStart(env, focus) {
  if (env.COACH_EVAL || previewLang() || isImperial()) return;
  await recordOpsEvent(central(env), KIND, `${/^[a-z]+$/.test(focus?.sport || "") ? focus.sport : "-"}|${lang()}`);
}

const pragueHour = now => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Prague", hour: "2-digit", hourCycle: "h23" }).format(now));
export const warmDue = now => now.getUTCMinutes() % WARM_MINUTES === 0 && pragueHour(now) >= 6 && pragueHour(now) < 22;

export async function warmPopularCoaches(env, { now = new Date(), warm = warmCoachCache } = {}) {
  if (String(env.COACH_WARM) === "false" || !env.OPENAI_API_KEY || !warmDue(now)) return [];
  const db = central(env), today = now.toISOString().slice(0, 10), since = new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10);
  const { results = [] } = await db.prepare("SELECT service, SUM(count) AS starts FROM ops_events WHERE kind = ? AND day >= ? GROUP BY service HAVING SUM(count) >= ? ORDER BY starts DESC LIMIT ?").bind(KIND, since, WARM_STARTS, WARM_MOST).all();
  if (!results.length) return [];
  const written = new Map(((await db.prepare("SELECT service, count FROM ops_events WHERE day = ? AND kind = ?").bind(today, WRITTEN).all()).results || []).map(row => [row.service, Number(row.count)]));
  const done = [];
  for (const row of results) {
    if (written.get(row.service) >= WARM_WRITES) continue;
    const [sport, language] = String(row.service).split("|");
    try {
      const { model, usage } = await withLang(language, () => warm(env, { sport: sport === "-" ? null : sport }));
      const usd = usageCost(model || complexModel(env), usage) || 0;
      // The day's total and the group of the server's own jobs; no account pays for it.
      await addAiSpend({ ...env, RAW_DB: db, USER_ID: null }, usd, null, now);
      // What it cost and whether it read or wrote: one row a day and pair, the last run in words.
      const wrote = cacheWriteTokens(usage);
      await recordOpsEvent(db, KEPT, row.service, `read ${cachedTokens(usage)}, written ${wrote}, ${usd} USD`);
      if (wrote) await recordOpsEvent(db, WRITTEN, row.service);
      done.push({ service: row.service, usd, wrote });
    } catch (error) { console.error("Coach cache not kept", row.service, error.message); }
  }
  return done;
}
