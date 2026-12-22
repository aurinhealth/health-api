import { L } from './lang.js';
import { intervalsTypeOf } from './activity-type.js';
import { intervalsAuthorization } from './intervals-auth.js';
import { readSyncPrefs, EXTERNAL_PREFIX } from './sync-destinations.js';
import { syncWahooWorkout, readWahooTokens } from './wahoo.js';
import { athleteThresholds } from './intervals-athlete.js';
import { exportDue, failedExport } from './export-retry.js';
import { intervalsFetch } from "./intervals-backoff.js";
// App-owned events and an outbox; providers are destinations, not storage.
export async function ensureLocalWorkouts(db){
  await db.prepare("CREATE TABLE IF NOT EXISTS local_workouts (user_id INTEGER NOT NULL,id TEXT NOT NULL,event_key TEXT NOT NULL,event_json TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'scheduled',revision INTEGER NOT NULL DEFAULT 1,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(user_id,id),UNIQUE(user_id,event_key))").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS workout_exports (user_id INTEGER NOT NULL,local_id TEXT NOT NULL,provider TEXT NOT NULL,remote_id TEXT,status TEXT NOT NULL DEFAULT 'pending',revision INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,attempts INTEGER NOT NULL DEFAULT 0,PRIMARY KEY(user_id,local_id,provider))").run();
}
async function projection(db,id,event,remove=false){
  if(remove)return db.prepare("DELETE FROM health_datapoints WHERE user_id=? AND source_family='local' AND data_type='planned-workout' AND external_id=?").bind(db.userId,'planned:'+id);
  const start=event.start_date_local;
  return db.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,sample_time,start_time,end_time,payload_json) VALUES(?,'local','planned-workout',?,?,?,?,?) ON CONFLICT(user_id,source_family,data_type,external_id) DO UPDATE SET sample_time=excluded.sample_time,start_time=excluded.start_time,end_time=excluded.end_time,payload_json=excluded.payload_json,updated_at=CURRENT_TIMESTAMP").bind(db.userId,'planned:'+id,start,start,event.end_date_local||null,JSON.stringify({...event,id}));
}
const dayOf=event=>String(event?.start_date_local||'').slice(0,10);
async function idOfKey(db,key){
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(db.userId+':'+key));
  return 'local-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('').slice(0,40);
}
// The gym event of a day's plan: the one under the day's key (null once deleted), or,
// when nothing of this day has the key, one moved here from another day.
export const GYM_KEY='health-strength-';
export async function gymEventOn(db,date){
  await ensureLocalWorkouts(db);
  const own=await db.prepare('SELECT * FROM local_workouts WHERE user_id=? AND event_key=?').bind(db.userId,GYM_KEY+date).first();
  if(own?.status==='deleted')return null;
  if(own&&dayOf(JSON.parse(own.event_json))===date)return own;
  return db.prepare("SELECT * FROM local_workouts WHERE user_id=? AND event_key LIKE 'health-strength-%' AND status='scheduled' AND substr(json_extract(event_json,'$.start_date_local'),1,10)=? LIMIT 1").bind(db.userId,date).first();
}
export async function storeLocalEvent(db,event,options={}){
  try{return await writeLocalEvent(db,event,options);}
  // The same workout stored by a parallel request meanwhile: this one updates it.
  catch(error){if(options.id||!/UNIQUE constraint/i.test(String(error?.message)))throw error;return writeLocalEvent(db,event,options);}
}
export async function freeId(db,key){
  for(let n=1;;n++){const id=await idOfKey(db,n===1?key:key+':'+n);if(!await localWorkout(db,id))return id;}
}
// The writes that save an event under a key (the caller's batch); `holder` is the key's row so far.
export async function insertion(db,{id,key,event,holder=null,wasDeleted=false}){
  return [
    // Another workout under this key (moved to another day, or deleted) makes room for this one.
    ...(holder&&holder.id!==id?[db.prepare("UPDATE local_workouts SET event_key=event_key||':moved:'||id WHERE user_id=? AND id=? AND event_key=?").bind(db.userId,holder.id,key)]:[]),
    db.prepare("INSERT INTO local_workouts(user_id,id,event_key,event_json) VALUES(?,?,?,?) ON CONFLICT(user_id,id) DO UPDATE SET event_key=excluded.event_key,event_json=excluded.event_json,status='scheduled',revision=local_workouts.revision+1,updated_at=CURRENT_TIMESTAMP").bind(db.userId,id,key,JSON.stringify(event)),
    await projection(db,id,event),
    // Deleted there before (synced): its event is gone, so it goes out as a new one.
    db.prepare("INSERT INTO workout_exports(user_id,local_id,provider) VALUES(?,?,'intervals') ON CONFLICT(user_id,local_id,provider) DO UPDATE SET remote_id=CASE WHEN ? AND workout_exports.status='synced' THEN NULL ELSE workout_exports.remote_id END,status='pending',attempts=0,updated_at=CURRENT_TIMESTAMP WHERE workout_exports.status!='running'").bind(db.userId,id,wasDeleted?1:0)
  ];
}
async function writeLocalEvent(db,event,{key=event.external_id,id=null}={}){
  await ensureLocalWorkouts(db);
  let holder=await db.prepare('SELECT * FROM local_workouts WHERE user_id=? AND event_key=?').bind(db.userId,key).first();
  let existing=id?await localWorkout(db,id):holder;
  if(id&&!existing)throw new Error(L('Trénink nebyl nalezen.', 'The workout wasn\'t found.'));
  if(!id&&String(key)===GYM_KEY+dayOf(event)&&holder?.status!=='deleted')existing=await gymEventOn(db,dayOf(event));
  // A gym moved to a day that has its own: the day's key stays with that one, whose plan the day keeps.
  if(id&&key===GYM_KEY+dayOf(event)&&holder&&holder.id!==existing.id&&holder.status!=='deleted'&&dayOf(JSON.parse(holder.event_json))===dayOf(event)){key+=':moved:'+existing.id;holder=null;}
  // The key's own id, or the next free one: a workout moved to another day keeps the id of its first key.
  id=existing?.id;
  id??=await freeId(db,key);
  // A workout sent before 2026-11 keeps its old id (LEGACY_EXTERNAL_PREFIX), which Intervals.icu knows it by.
  const payload={...event,id,external_id:(existing&&JSON.parse(existing.event_json||'{}').external_id)||EXTERNAL_PREFIX+db.userId+':'+id};
  await db.batch(await insertion(db,{id,key,event:payload,holder,wasDeleted:existing?.status==='deleted'}));
  return {id,event:payload,existing:Boolean(existing)};
}
export async function localWorkout(db,id){
  await ensureLocalWorkouts(db);return db.prepare('SELECT * FROM local_workouts WHERE user_id=? AND id=?').bind(db.userId,String(id).replace(/^planned:/,'' )).first();
}
// The plan goes to Intervals.icu and to Wahoo (wahoo.js), each as connected
// and chosen in Synchronizace. The answer is Intervals.icu's, or Wahoo's when
// only Wahoo took it.
export async function syncLocalWorkout(env,id,fetchImpl=intervalsFetch(env)){
  const intervals=await syncIntervalsWorkout(env,id,fetchImpl);
  if(!readWahooTokens(env))return intervals;
  const thresholds=await athleteThresholds(env,fetchImpl).catch(()=>null);
  const wahoo=await syncWahooWorkout(env,id,{fetchImpl,thresholds}).catch(()=>({status:'error'}));
  if(['not_connected','off'].includes(intervals.status)&&['synced','error'].includes(wahoo.status))return {...wahoo,destination:'wahoo'};
  return {...intervals,wahoo:wahoo.status};
}
// `force` is the user's own "Send again" (planned-send.js): it goes out even
// when Intervals.icu already has it or Plánované tréninky is off, and an event
// deleted there is made again.
export async function syncIntervalsWorkout(env,id,fetchImpl=intervalsFetch(env),{force=false}={}){
  const db=env.DB,row=await localWorkout(db,id);
  if(!row)return {status:'not_found'};
  if(!env.INTERVALS_API_KEY)return {status:'not_connected',message:L('Trénink je uložený v aplikaci. Intervals.icu není připojeno.', 'The workout is saved in the app. Intervals.icu isn\'t connected.')};
  const exported=await db.prepare("SELECT * FROM workout_exports WHERE user_id=? AND local_id=? AND provider='intervals'").bind(db.userId,row.id).first();
  if(!force&&exported?.revision===row.revision&&exported.status==='synced')return {status:'synced',eventId:exported.remote_id};
  // Settings → Synchronizace → Intervals.icu → Plánované tréninky off: new plans
  // stay in the app; one already there is still updated or removed.
  if(!force&&!exported?.remote_id&&!(await readSyncPrefs(db,db.userId??env.USER_ID,'intervals')).pushPlanned){
    await db.prepare("UPDATE workout_exports SET status='off',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND local_id=? AND provider='intervals' AND status!='running'").bind(db.userId,row.id).run();
    return {status:'off',message:L('Trénink je uložený v aplikaci. Posílání plánu do Intervals.icu je vypnuté.', 'The workout is saved in the app. Sending the plan to Intervals.icu is off.')};
  }
  const claimed=await db.prepare("UPDATE workout_exports SET status='running',updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND local_id=? AND provider='intervals' AND (status!='running' OR updated_at<datetime('now','-5 minutes'))").bind(db.userId,row.id).run();
  if(!claimed.meta?.changes)return {status:'pending'};
  const event=JSON.parse(row.event_json),headers={Authorization:intervalsAuthorization(env.INTERVALS_API_KEY),Accept:'application/json','Content-Type':'application/json'};
  try{
    let remoteId=exported?.remote_id;
    // A delete whose first export response was lost still removes the upserted event.
    if(row.status==='deleted'&&!remoteId){
      const r=await fetchImpl('https://intervals.icu/api/v1/athlete/0/events?oldest='+event.start_date_local.slice(0,10)+'&newest='+event.start_date_local.slice(0,10),{headers});
      if(!r.ok)throw new Error('Intervals.icu HTTP '+r.status);
      const events=await r.json();if(!Array.isArray(events))throw new Error(L('Neplatná odpověď Intervals.icu.', 'Invalid response from Intervals.icu.'));remoteId=events.find(e=>e.external_id===event.external_id)?.id;
    }
    if(row.status==='deleted'){
      if(remoteId){const r=await fetchImpl('https://intervals.icu/api/v1/athlete/0/events/'+encodeURIComponent(remoteId),{method:'DELETE',headers});if(!r.ok&&r.status!==404)throw new Error('Intervals.icu HTTP '+r.status);}
      // Gone there: added again meanwhile, it goes out as a new event.
      remoteId=null;
    }else{
      // Keep a provider event id through date/environment edits.
      // Joined pairs (planned-links.js) and the race mark stay in the app.
      const {id:ignoredId,after:ignoredAfter,next:ignoredNext,race:ignoredRace,...providerEvent}=event;void ignoredId;void ignoredAfter;void ignoredNext;void ignoredRace;
      // A type only Aurin knows (Basketball from Log workout → More) goes as a Workout with its name.
      if(providerEvent.type)providerEvent.type=intervalsTypeOf(providerEvent.type);
      const put=remoteId=>fetchImpl(remoteId?'https://intervals.icu/api/v1/athlete/0/events/'+encodeURIComponent(remoteId):'https://intervals.icu/api/v1/athlete/0/events/bulk?upsert=true',{method:remoteId?'PUT':'POST',headers,body:JSON.stringify(remoteId?providerEvent:[providerEvent])});
      let r=await put(remoteId);
      // Deleted in Intervals.icu (404): sent again by hand, it is made anew.
      if(force&&remoteId&&r.status===404)r=await put(null);
      if(!r.ok)throw new Error('Intervals.icu HTTP '+r.status);
      const data=await r.json(),saved=Array.isArray(data)?data[0]:data;
      if(saved?.id==null)throw new Error(L('Intervals.icu nepotvrdilo uložení.', 'Intervals.icu didn\'t confirm the save.'));remoteId=String(saved.id);
    }
    await db.prepare("UPDATE workout_exports SET remote_id=?,revision=?,status=CASE WHEN ?=(SELECT revision FROM local_workouts WHERE user_id=? AND id=?) THEN 'synced' ELSE 'pending' END,attempts=0,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND local_id=? AND provider='intervals'").bind(remoteId==null?null:String(remoteId),row.revision,row.revision,db.userId,row.id,db.userId,row.id).run();
    // An old imported projection must not double-count an app-owned event.
    if(remoteId!=null)await db.prepare("DELETE FROM health_datapoints WHERE user_id=? AND source_family='intervals' AND data_type='planned-workout' AND external_id=?").bind(db.userId,'planned:'+remoteId).run();
    return {status:'synced',eventId:remoteId};
  }catch{
    await db.prepare(`UPDATE workout_exports SET ${failedExport},updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND local_id=? AND provider='intervals'`).bind(db.userId,row.id).run();
    return {status:'error',message:L('Trénink je uložený v aplikaci. Export se nepodařil; lze ho zkusit znovu.', 'The workout is saved in the app. The export failed; you can try again.')};
  }
}
export async function retryWorkoutExports(env){
  await ensureLocalWorkouts(env.DB);
  if(!env.INTERVALS_API_KEY)return [];
  const rows=(await env.DB.prepare(`SELECT local_id FROM workout_exports WHERE user_id=? AND provider='intervals' AND ${exportDue()} ORDER BY updated_at LIMIT 20`).bind(env.DB.userId).all()).results;
  const results=[];for(const row of rows)results.push(await syncIntervalsWorkout(env,row.local_id));return results;
}
export async function localExportIndex(db,userId=db.userId){
  await ensureLocalWorkouts(db);
  const rows=(await db.prepare("SELECT e.remote_id,l.event_json FROM local_workouts l LEFT JOIN workout_exports e ON e.user_id=l.user_id AND e.local_id=l.id AND e.provider='intervals' WHERE l.user_id=?").bind(userId).all()).results;
  return {remote:new Set(rows.map(r=>r.remote_id).filter(v=>v!=null).map(String)),external:new Set(rows.map(r=>JSON.parse(r.event_json).external_id))};
}
export async function importedEventIsLocal(db,event,userId=db.userId){
  const index=await localExportIndex(db,userId);return index.remote.has(String(event.id??event.event_id??''))||index.external.has(event.external_id);
}
// The writes that take a workout off the plan (the caller's batch).
export async function removal(db,row,event=JSON.parse(row.event_json)){
  return [db.prepare("UPDATE local_workouts SET status='deleted',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=?").bind(db.userId,row.id),await projection(db,row.id,event,true),db.prepare("DELETE FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=?").bind(db.userId,row.id),db.prepare("UPDATE workout_exports SET status='pending',attempts=0 WHERE user_id=? AND local_id=? AND status!='running'").bind(db.userId,row.id)];
}
export async function editLocalWorkout(env,id,change,fetchImpl=intervalsFetch(env)){
  const db=env.DB,row=await localWorkout(db,id);if(!row||row.status==='deleted')throw new Error(L('Trénink nebyl nalezen.', 'The workout wasn\'t found.'));
  const event=JSON.parse(row.event_json);
  if(change.deleted){
    await db.batch(await removal(db,row,event));
  }else{
    const next={...event,...change};
    const link=await db.prepare('SELECT workout_id FROM workout_schedule_links WHERE user_id=? AND intervals_event_id=?').bind(db.userId,row.id).first();
    // Indoors: the place picked in the app, else the type (VirtualRide, VirtualRun, a pool Swim).
    const indoor=typeof next.indoor==='boolean'?next.indoor:/Virtual/.test(next.type)||next.type==='Swim';
    const key=link?'pfd-library:'+link.workout_id+':'+next.start_date_local.slice(0,10)+(indoor?'':':outdoor')
      // A gym leaves its old day's key behind, so the next one there is another workout.
      :row.event_key.startsWith(GYM_KEY)&&dayOf(next)!==dayOf(event)?GYM_KEY+dayOf(next):row.event_key;
    if(link&&await db.prepare("SELECT 1 AS x FROM local_workouts WHERE user_id=? AND event_key=? AND id!=? AND status!='deleted'").bind(db.userId,key,row.id).first())
      throw new Error(L('Tenhle trénink už na ten den v plánu je.', 'This workout is already planned for that day.'));
    await storeLocalEvent(db,next,{key,id:row.id});
    if(link)await db.prepare('UPDATE workout_schedule_links SET intervals_external_id=? WHERE user_id=? AND intervals_event_id=?').bind(key,db.userId,row.id).run();
    await db.prepare('UPDATE workout_schedule_links SET scheduled_date=?,environment=? WHERE user_id=? AND intervals_event_id=?').bind(next.start_date_local.slice(0,10),indoor?'indoor':'outdoor',db.userId,row.id).run();
  }
  const sync=await syncLocalWorkout(env,row.id,fetchImpl);return {status:'ok',eventId:row.id,sync};
}
// "Vrátit" of a workout the coach took off the plan (activity-chat-edits.js
// planned): back as it was, with its library link, and sent out again (the
// provider's copy was deleted, so it is made anew).
export async function restoreLocalWorkout(env,id,link=null,fetchImpl=intervalsFetch(env)){
  const db=env.DB,row=await localWorkout(db,id);if(!row||row.status!=='deleted')throw new Error(L('Trénink nebyl nalezen.', 'The workout wasn\'t found.'));
  // Intervals.icu keeps the deleted id: it is sent anew and matched by
  // external_id. Wahoo drops its ids once the delete is through, and keeps
  // them (and its copy) when the delete failed, so its copy is updated.
  // One transaction: its first statement fails (malformed JSON) and so rolls
  // back the rest unless the workout is still the deleted one read above and
  // no export of it is running, which would write its old id back over this.
  await db.batch([db.prepare("SELECT json(CASE WHEN EXISTS(SELECT 1 FROM local_workouts WHERE user_id=? AND id=? AND status='deleted' AND revision=?) AND NOT EXISTS(SELECT 1 FROM workout_exports WHERE user_id=? AND local_id=? AND status='running' AND updated_at>=datetime('now','-5 minutes')) THEN '1' ELSE 'restore refused' END) AS ok").bind(db.userId,row.id,row.revision,db.userId,row.id),
    db.prepare("UPDATE local_workouts SET status='scheduled',revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND id=? AND status='deleted'").bind(db.userId,row.id),
    await projection(db,row.id,JSON.parse(row.event_json)),
    db.prepare("UPDATE workout_exports SET remote_id=CASE WHEN provider='intervals' THEN NULL ELSE remote_id END,status='pending',attempts=0,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND local_id=?").bind(db.userId,row.id),
    ...(link?[db.prepare('INSERT OR IGNORE INTO workout_schedule_links(user_id,sport,workout_id,family,scheduled_date,environment,intervals_external_id,intervals_event_id,status) VALUES(?,?,?,?,?,?,?,?,?)').bind(db.userId,link.sport,link.workout_id,link.family??null,link.scheduled_date,link.environment,link.intervals_external_id,row.id,'scheduled')]:[])
  ]).catch(()=>{throw new Error(L('Trénink se mezitím změnil nebo se právě posílá, zkus to za chvíli.', 'The workout has changed or is being sent right now, try again in a moment.'));});
  return {status:'ok',eventId:row.id,sync:await syncLocalWorkout(env,row.id,fetchImpl)};
}
export async function completeLocalWorkout(db,id,{minutes,rpe,notes,avgHr,maxHr,kcal,pairedWith}={}){
  const row=await localWorkout(db,id);if(!row||row.status==='deleted')throw new Error(L('Trénink nebyl nalezen.', 'The workout wasn\'t found.'));
  const event=JSON.parse(row.event_json),duration=Number(minutes??event.moving_time/60);
  if(!Number.isFinite(duration)||duration<=0||duration>1440)throw new Error(L('Zadej skutečnou délku tréninku.', 'Enter the actual duration of the workout.'));
  const payload={...event,moving_time:duration*60,rpe:Number(rpe)||null,description:String(notes||'').slice(0,1000)};
  // The watch's heart rate and calories of that window, when there were any.
  const positive=v=>Number.isFinite(Number(v))&&Number(v)>0?Math.round(Number(v)):null;
  if(positive(avgHr))payload.average_heartrate=positive(avgHr);
  if(positive(maxHr))payload.max_heartrate=positive(maxHr);
  if(positive(kcal))payload.calories=positive(kcal);
  // Paired with the watch's record (Zapsat trénink): one workout, the watch's
  // copy stays as its detail and the activity matching keeps the pair.
  const watch=/^(google-wearables|apple-health):.{1,200}$/.test(String(pairedWith||''))?String(pairedWith):null;
  if(watch)payload.pairedWith=watch;
  await db.batch([
    db.prepare("UPDATE local_workouts SET status='completed' WHERE user_id=? AND id=?").bind(db.userId,row.id),
    db.prepare("UPDATE workout_exports SET status='not_exported',revision=? WHERE user_id=? AND local_id=? AND remote_id IS NULL").bind(row.revision,db.userId,row.id),
    db.prepare("UPDATE workout_schedule_links SET status='completed' WHERE user_id=? AND intervals_event_id=?").bind(db.userId,row.id),
    db.prepare("INSERT INTO health_datapoints(user_id,source_family,data_type,external_id,sample_time,start_time,payload_json) VALUES(?,'local','activity',?,?,?,?) ON CONFLICT(user_id,source_family,data_type,external_id) DO UPDATE SET payload_json=excluded.payload_json,updated_at=CURRENT_TIMESTAMP").bind(db.userId,'activity:'+row.id,event.start_date_local,event.start_date_local,JSON.stringify(payload)),await projection(db,row.id,event,true),
    ...(watch?[
      db.prepare("UPDATE health_datapoints SET record_role='duplicate',matched_activity_id=?,match_confidence=1,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND source_family=? AND data_type='exercise' AND external_id=?").bind('local:activity:'+row.id,db.userId,watch.slice(0,watch.indexOf(':')),watch.slice(watch.indexOf(':')+1)),
      db.prepare("UPDATE health_datapoints SET record_role='primary',matched_activity_id=?,match_confidence=1,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND source_family='local' AND data_type='activity' AND external_id=?").bind(watch,db.userId,'activity:'+row.id)
    ]:[])
  ]);
}
