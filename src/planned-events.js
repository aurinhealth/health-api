import { L } from './lang.js';
import {editLocalWorkout} from './local-workouts.js';
// App-owned plans change locally, then export through the outbox. Legacy
// imported plans still change at their provider before updating the cache.

import { cancelGymPlan, moveGymPlan, restoreGymPlan } from './gym-plan-store.js';
import { shiftDate } from './dashboard-shared.js';
import { intervalsAuthorization } from "./intervals-auth.js";
import { intervalsReads } from "./intervals-reads.js";
import { followMove, unlinkPartners } from './planned-links.js';

const BASE = "https://intervals.icu/api/v1/athlete/0/events/";
export const isStrengthEvent = event => /^(WeightTraining|Strength|Gym)$/i.test(String(event?.type || ''));
const eventDate = event => String(event?.start_date_local || event?.start_date || event?.date || '').slice(0, 10);
const validDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));

// "planned:123" (dashboard id) or "123" → "123".
export function eventIdOf(value) {
  const id = String(value || "").replace(/^planned:/, "").trim();
  return /^[A-Za-z0-9_-]{1,64}$/.test(id) ? id : null;
}

// The same time of day on another date ("2026-10-02T17:30:00" → "2026-10-04T17:30:00").
export function shiftEventStart(start, date) {
  const time = String(start || "").match(/T(\d{2}:\d{2}(?::\d{2})?)/)?.[1] || "00:00:00";
  return date + "T" + (time.length === 5 ? time + ":00" : time);
}

function auth(env) {
  if (!env.INTERVALS_API_KEY) throw new Error(L("Nejprve připoj Intervals.icu.", "Connect Intervals.icu first."));
  return { Authorization: intervalsAuthorization(env.INTERVALS_API_KEY), Accept: "application/json", "Content-Type": "application/json" };
}

async function plannedRow(db, eventId) {
  return db.prepare("SELECT id,payload_json,start_time,end_time FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND external_id=?").bind(db.userId, "planned:" + eventId).first();
}

// A move keeps the time of day, unless the app sends one: "HH:MM", or null
// for the day without a time (midnight, as Intervals.icu shows it). A joined
// pair (planned-links.js) moves together; links: false is that second move.
// gymPlan: false when the caller already moved the plans (a gym swap): moved
// again, a lone plan went back to its old day (Astra check of 677).
export async function movePlannedEvent(env, { eventId, date, time, overwrite = false }, fetchImpl = intervalsReads(env), { links = true, gymPlan = true } = {}) {
  const id = eventIdOf(eventId);
  if (!id) throw new Error(L("Neplatný plánovaný trénink.", "Invalid planned workout."));
  if (!validDate(date)) throw new Error(L("Neplatné datum.", "Invalid date."));
  if (time != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(time))) throw new Error(L("Neplatný čas.", "Invalid time."));
  const row = await plannedRow(env.DB, id);
  let payload = {}; try { payload = JSON.parse(row?.payload_json || "{}"); } catch {}
  const start = time === undefined ? shiftEventStart(payload.start_date_local || row?.start_time, date) : date + "T" + (time ? time + ":00" : "00:00:00");
  const deleteTargetStrengthEvents = async (targetDate, keepExternalId) => {
    const targetRows = (await env.DB.prepare("SELECT external_id,payload_json FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND external_id!=? AND start_time>=? AND start_time<?")
      .bind(env.DB.userId, keepExternalId, targetDate, shiftDate(targetDate, 1)).all().catch(() => ({}))).results || [];
    for (const r of targetRows) {
      let ev; try { ev = JSON.parse(r.payload_json); } catch { continue; }
      if (isStrengthEvent(ev)) await deletePlannedEvent(env, { eventId: r.external_id }, fetchImpl).catch(() => {});
    }
  };
  if(id.startsWith('local-')){
    let gym = { moved: false };
    if (isStrengthEvent(payload) && overwrite === true) {
      gym = await moveGymPlan(env.DB, eventDate(payload), date, { overwrite: true });
      if (!gym.moved && (gym.reason === 'logged' || gym.reason === 'target' || gym.reason === 'target_logged')) {
        throw new Error(gym.reason === 'logged' ? L('Gym se nepodařilo přesunout: v tréninku už jsou zapsané série.', "The gym session couldn't be moved: the workout already has logged sets.") : L('Gym se nepodařilo přesunout: ten den už má zapsaný trénink.', "The gym session couldn't be moved: that day already has logged sets."));
      }
      await deleteTargetStrengthEvents(date, 'planned:' + id);
      if (gym.moved) await restoreGymPlan(env.DB, date);
    }
    const result=await editLocalWorkout(env,id,{start_date_local:start,end_date_local:null},fetchImpl);
    if (isStrengthEvent(payload) && overwrite !== true && gymPlan) gym = await moveGymPlan(env.DB,eventDate(payload),date);
    const linked=links&&(payload.after||payload.next)?await followMove(env,id,payload,{...payload,start_date_local:start},(other,d,t)=>movePlannedEvent(env,{eventId:other,date:d,time:t},fetchImpl,{links:false})):null;
    return {...result,date,gymPlanMoved:gym.moved,...(linked||{})};
  }
  const from = eventDate(payload) || String(row?.start_time || "").slice(0, 10);
  let gym = { moved: false };
  if (isStrengthEvent(payload) && overwrite === true) {
    gym = await moveGymPlan(env.DB, from, date, { overwrite: true });
    if (!gym.moved && (gym.reason === 'logged' || gym.reason === 'target' || gym.reason === 'target_logged')) {
      throw new Error(gym.reason === 'logged' ? L('Gym se nepodařilo přesunout: v tréninku už jsou zapsané série.', "The gym session couldn't be moved: the workout already has logged sets.") : L('Gym se nepodařilo přesunout: ten den už má zapsaný trénink.', "The gym session couldn't be moved: that day already has logged sets."));
    }
    await deleteTargetStrengthEvents(date, 'planned:' + id);
  }
  const response = await fetchImpl(BASE + encodeURIComponent(id), { method: "PUT", headers: auth(env), body: JSON.stringify({ start_date_local: start }) });
  if (!response.ok) throw new Error(L("Intervals.icu přesun odmítlo (HTTP ", "Intervals.icu rejected the move (HTTP ") + response.status + ").");
  const updated = await response.json().catch(() => ({}));
  const event = { ...payload, ...updated, start_date_local: updated.start_date_local || start };
  const end = event.end_date_local || null;
  if (row) await env.DB.prepare("UPDATE health_datapoints SET sample_time=?,start_time=?,end_time=?,payload_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=?").bind(event.start_date_local, event.start_date_local, end, JSON.stringify(event), env.DB.userId, row.id).run();
  await env.DB.prepare("UPDATE workout_schedule_links SET scheduled_date=? WHERE user_id=? AND intervals_event_id=?").bind(date, env.DB.userId, id).run().catch(() => {});
  // A moved gym session keeps its exercises.
  if (isStrengthEvent(payload)) {
    if (overwrite === true) { if (gym.moved) await restoreGymPlan(env.DB, date); }
    else if (gymPlan) gym = await moveGymPlan(env.DB, from, date).catch(() => ({ moved: false }));
  }
  return { status: "ok", eventId: id, date, name: event.name || null, gymPlanMoved: gym.moved };
}

// Outdoors or on the trainer: Intervals.icu tells them apart by the event type
// (Ride / VirtualRide, Run / VirtualRun, OpenWaterSwim / Swim). A workout scheduled from the library
// keeps the environment on its link, so its steps are drawn for that place.
export async function setPlannedEnvironment(env, { eventId, environment }, fetchImpl = intervalsReads(env)) {
  const id = eventIdOf(eventId);
  if (!id) throw new Error(L("Neplatný plánovaný trénink.", "Invalid planned workout."));
  if (!["indoor", "outdoor"].includes(environment)) throw new Error(L("Vyber venku, nebo uvnitř.", "Choose outdoor or indoor."));
  const row = await plannedRow(env.DB, id);
  let payload = {}; try { payload = JSON.parse(row?.payload_json || "{}"); } catch {}
  if (isStrengthEvent(payload)) throw new Error(L("Prostředí jde změnit jen u kola, běhu a plavání.", "The environment can only be changed for rides, runs and swims."));
  // A swim stays a swim: the pool (Swim) or open water (OpenWaterSwim).
  const kind = /swim/i.test(String(payload.type || "")) ? "swim" : /run/i.test(String(payload.type || "")) ? "run" : "ride";
  const type = { swim: ["Swim", "OpenWaterSwim"], run: ["VirtualRun", "Run"], ride: ["VirtualRide", "Ride"] }[kind][environment === "indoor" ? 0 : 1];
  if(id.startsWith('local-'))return {...await editLocalWorkout(env,id,{type,indoor:environment==='indoor'},fetchImpl),environment,type};
  const response = await fetchImpl(BASE + encodeURIComponent(id), { method: "PUT", headers: auth(env), body: JSON.stringify({ type }) });
  if (!response.ok) throw new Error(L("Intervals.icu změnu odmítlo (HTTP ", "Intervals.icu rejected the change (HTTP ") + response.status + ").");
  const updated = await response.json().catch(() => ({}));
  const event = { ...payload, ...updated, type: updated.type || type, indoor: environment === "indoor" };
  if (row) await env.DB.prepare("UPDATE health_datapoints SET payload_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=?").bind(JSON.stringify(event), env.DB.userId, row.id).run();
  await env.DB.prepare("UPDATE workout_schedule_links SET environment=? WHERE user_id=? AND intervals_event_id=?").bind(environment, env.DB.userId, id).run().catch(() => {});
  return { status: "ok", eventId: id, environment, type: event.type, name: event.name || null };
}

export async function deletePlannedEvent(env, { eventId }, fetchImpl = intervalsReads(env)) {
  const id = eventIdOf(eventId);
  if (!id) throw new Error(L("Neplatný plánovaný trénink.", "Invalid planned workout."));
  const row = await plannedRow(env.DB, id);
  let event = {}; try { event = JSON.parse(row?.payload_json || '{}'); } catch {}
  // What went, so the coach can put it back after an illness (athlete-state.js cancelled).
  const gone = { date: eventDate(event) || String(row?.start_time || "").slice(0, 10) || null, name: event.name || null, type: event.type || null, minutes: Number(event.moving_time) > 0 ? Math.round(Number(event.moving_time) / 60) : null };
  if(id.startsWith('local-')){
    if(isStrengthEvent(event))await cancelGymPlan(env.DB,eventDate(event),event);
    // The other half of a joined pair stays, on its own.
    if(event.after||event.next)await unlinkPartners(env.DB,{id,event});
    return {...await editLocalWorkout(env,id,{deleted:true},fetchImpl),cancelled:gone};
  }
  const response = await fetchImpl(BASE + encodeURIComponent(id), { method: "DELETE", headers: auth(env) });
  // Already gone in Intervals.icu: still remove the local copy.
  if (!response.ok && response.status !== 404) throw new Error(L("Intervals.icu smazání odmítlo (HTTP ", "Intervals.icu rejected the deletion (HTTP ") + response.status + ").");
  if (isStrengthEvent(event)) {
    const date=eventDate(event)||String(row.start_time).slice(0,10);
    const remaining=(await env.DB.prepare("SELECT payload_json FROM health_datapoints WHERE user_id=? AND source_family='intervals' AND data_type='planned-workout' AND external_id!=? AND start_time>=? AND start_time<?").bind(env.DB.userId,'planned:'+id,date,date+'T23:59:59.999').all()).results||[];
    const another=remaining.some(r=>{try{return isStrengthEvent(JSON.parse(r.payload_json))}catch{return false}});
    if(!another)await cancelGymPlan(env.DB,date,event);
  }
  await env.DB.prepare("DELETE FROM health_datapoints WHERE user_id=? AND source_family IN ('intervals','local') AND data_type='planned-workout' AND external_id=?").bind(env.DB.userId, "planned:" + id).run();
  await env.DB.prepare("DELETE FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=?").bind(env.DB.userId, id).run().catch(() => {});
  return { status: "ok", eventId: id, cancelled: gone };
}

// Also honor cancellations made directly in Intervals. Only disappearance of
// a previously imported strength event cancels its local plan; an unscheduled
// local plan remains valid. Moving an event keeps its date handled separately.
export async function reconcileCancelledGymPlans(db, previous, events, today) {
  if (!Array.isArray(events)) throw new Error('Invalid Intervals event response');
  const ids = new Set(events.map(e => String(e.id ?? e.event_id ?? '')));
  const strengthDates = new Set(events.filter(isStrengthEvent).map(eventDate));
  for (const row of previous) {
    let event; try { event = JSON.parse(row.payload_json); } catch { continue; }
    const date = eventDate(event) || String(row.start_time || '').slice(0, 10);
    if (date >= today && isStrengthEvent(event) && !ids.has(String(event.id ?? event.event_id ?? String(row.external_id || '').replace(/^planned:/, ''))) && !strengthDates.has(date)) await cancelGymPlan(db, date, event);
  }
}
