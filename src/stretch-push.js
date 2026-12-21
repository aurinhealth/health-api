// The push after a workout (Petr 2026-12-10, point G): "10.2 km in 52 min.
// Ready for a 6 min stretch?" for a ride, run or swim of 30 minutes or more
// that synced within two hours of its end, at most once a day. The stretch is
// the one Today offers (recovery-today.js); a tap opens it, Skip hides it for
// the day. A gym session has its stretch at the end of the live workout.
import { sessionOf } from "./activity-match.js";
import { activityFromRow } from "./coach-reflection.js";
import { shiftDate } from "./dashboard-shared.js";
import { L, isImperial, num, M_PER_MILE } from "./lang.js";

export const STRETCH_PUSH = "stretch";
export const STRETCH_CATEGORY = "STRETCH_AFTER";
const MIN_MINUTES = 30, FRESH_MS = 2 * 3600000;
const SPORTS = ["ride", "run", "swim"];

// Intervals.icu, Wahoo and the app write metres in `distance`, a watch in its metricsSummary.
function metersOf(row) {
  let p = {};
  try { p = JSON.parse(row.payload_json || "{}"); } catch { return null; }
  const metrics = p.exercise?.metricsSummary;
  const meters = metrics ? Number(metrics.distanceMeters ?? metrics.distanceMillimeters / 1000) : Number(p.distance ?? p.icu_distance);
  return meters > 0 ? meters : null;
}

// The last ride, run or swim in `rows` (health_datapoints) that asks for a
// stretch now: {key, sport, minutes, meters}, or null.
export function freshActivity(rows, now) {
  const found = [];
  for (const row of rows || []) {
    const s = sessionOf(row);
    if (!s || s.stub || !SPORTS.includes(s.kind) || !(s.minutes >= MIN_MINUTES)) continue;
    const end = s.at + s.minutes * 60000;
    if (end > now || now - end > FRESH_MS) continue;
    // A plan ticked off in the app keeps its planned time (local-workouts.js): written
    // before that time was over, when it really ended is not known.
    if (row.source_family === "local" && Date.parse(String(row.created_at).replace(" ", "T") + "Z") < end - 5 * 60000) continue;
    found.push({ end, key: row.source_family + ":" + row.external_id, sport: s.kind, minutes: Math.round(activityFromRow(row)?.minutes || s.minutes), meters: metersOf(row) });
  }
  const last = found.sort((a, b) => b.end - a.end)[0];
  if (!last) return null;
  const { end, ...activity } = last;
  return activity;
}

function distanceText(sport, meters) {
  if (sport === "swim") return isImperial() ? Math.round(meters / 0.9144) + " yd" : Math.round(meters) + " m";
  return isImperial() ? num(meters / M_PER_MILE, 1) + " mi" : num(meters / 1000, 1) + " km";
}
const lengthText = minutes => minutes < 60 ? minutes + " min" : Math.floor(minutes / 60) + " h" + (minutes % 60 ? " " + (minutes % 60) + " min" : "");

// The push for `activity` from Today's answer (GET /app/api/today); null when
// Today offers no stretch after it (done, skipped, recommended less, mobility
// by hand) or another workout is still ahead today. After two workouts Today's
// stretch is for the harder one; sport says whose it is, for the app to open.
export function stretchNudge(activity, today) {
  if ((today?.plan || []).some(i => i.kind === "workout" && i.status === "planned")) return null;
  const item = (today?.recovery?.items || []).find(i => i.kind === "stretch" && !i.done && SPORTS.includes(i.sport));
  if (today?.recovery?.basedOn !== "today" || !(item?.routine?.minutes > 0)) return null;
  const time = lengthText(activity.minutes), stretch = item.routine.minutes;
  const what = activity.meters ? L(`${distanceText(activity.sport, activity.meters)} za ${time}.`, `${distanceText(activity.sport, activity.meters)} in ${time}.`) : L(`Hotovo za ${time}.`, `Done in ${time}.`);
  return { sport: item.sport, title: item.sport === activity.sport ? item.title : L("Protažení", "Stretching"), body: what + " " + L(`Dáš si ${stretch} min protažení?`, `Ready for a ${stretch} min stretch?`) };
}

// One user's check, every five minutes. Most runs end after one or two small
// reads; Today is read once per activity, after its claim in push_log.
// allowed: the coach's messages are part of the account's plan; today: reads
// GET /app/api/today; send: sends the push to the phones, how many got it.
export async function stretchPush(db, { state, date, now, allowed, today, send }) {
  // Only an app that can open the stretch sends this switch (1.1.5 on); coach is
  // also checked, as an older app of the account turns off only that one.
  if (state?.notify?.stretch !== true || state.notify.coach === false || (state.status && state.status !== "active")) return { sent: 0, reason: "off" };
  const claim = kind => db.prepare("INSERT INTO push_log(user_id,kind,local_date) VALUES(?,?,?) ON CONFLICT(user_id,kind,local_date) DO NOTHING").bind(db.userId, kind, date).run().then(r => Boolean(Number(r?.meta?.changes)));
  const release = kind => db.prepare("DELETE FROM push_log WHERE user_id=? AND kind=? AND local_date=?").bind(db.userId, kind, date).run();
  if (await db.prepare("SELECT 1 FROM push_log WHERE user_id=? AND kind=? AND local_date=?").bind(db.userId, STRETCH_PUSH, date).first()) return { sent: 0, reason: "already-sent" };
  const rows = (await db.prepare(`SELECT source_family,external_id,start_time,end_time,payload_json,created_at FROM health_datapoints
    WHERE user_id=? AND source_family IN ('intervals','local','wahoo','google-wearables','apple-health') AND data_type IN ('activity','exercise')
      AND COALESCE(sample_time,end_time,start_time)>=? AND (record_role IS NULL OR record_role!='duplicate')`).bind(db.userId, shiftDate(date, -1)).all()).results || [];
  const activity = freshActivity(rows, now);
  if (!activity) return { sent: 0, reason: "no-activity" };
  const seen = STRETCH_PUSH + ":" + activity.key;
  if (!(await claim(seen))) return { sent: 0, reason: "seen" };
  if (!(await allowed())) return { sent: 0, reason: "no-pro" };
  const answer = await today().catch(() => null);
  // Today, or its training, not read: a later run tries again.
  if (!answer || (answer.unavailable || []).some(part => part === "training" || part === "recovery")) { await release(seen); return { sent: 0, reason: "no-today" }; }
  const nudge = stretchNudge(activity, answer);
  if (!nudge) return { sent: 0, reason: "nothing-to-offer" };
  if (!(await claim(STRETCH_PUSH))) return { sent: 0, reason: "already-sent" };
  const sent = await send(nudge);
  if (!sent) { await release(STRETCH_PUSH); await release(seen); }
  return { sent };
}
