import { L } from './lang.js';
import {analyzeRide} from './ride-analysis.js';
import { intervalsAuthorization } from "./intervals-auth.js";
import { intervalsOrigin } from './activity-origin.js';
import { activityRecoveryHours } from "./recovery-hours.js";
import { intervalsReads } from './intervals-reads.js';
const present=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v));
export function sampleActivityStreams(streams,limit=1200){
  const rows=Array.isArray(streams)?streams:[],time=rows.find(s=>s.type==='time')?.data||[];
  return rows.filter(s=>['time','watts','heartrate','altitude','cadence','latlng'].includes(s.type)).map(s=>{const data=Array.isArray(s.data)?s.data:[],step=Math.max(1,Math.ceil(data.length/limit));return{type:s.type,points:data.flatMap((v,i)=>{if(i%step&&i!==data.length-1)return[];if(s.type==='latlng')return Array.isArray(v)&&present(v[0])&&present(v[1])&&Math.abs(Number(v[0]))<=90&&Math.abs(Number(v[1]))<=180?[{t:present(time[i])?Number(time[i]):i,v:[Number(v[0]),Number(v[1])]}]:[];return present(v)?[{t:present(time[i])?Number(time[i]):i,v:Number(v)}]:[];})};});
}
// Heart Rate Recovery: the drop from the peak of the last effort in zone 4+
// to the lowest heart rate within the following two minutes of the recording.
export function heartRateRecovery(time=[],hr=[],zone4=null){
  const t=i=>present(time[i])?Number(time[i]):i,valid=hr.map(Number).filter(v=>v>0);
  if(valid.length<30)return null;
  const threshold=present(zone4)?Number(zone4):Math.max(...valid)*.9;
  let last=-1;for(let i=hr.length-1;i>=0;i--){if(Number(hr[i])>=threshold&&t(hr.length-1)-t(i)>=60){last=i;break;}}
  if(last<0)return null;
  let peak=0;for(let i=last;i>=0&&t(last)-t(i)<=60;i--)peak=Math.max(peak,Number(hr[i])||0);
  let low=Infinity,seconds=0;for(let i=last+1;i<hr.length&&t(i)-t(last)<=120;i++){const v=Number(hr[i]);if(v>0&&v<low){low=v;seconds=t(i)-t(last);}}
  if(!Number.isFinite(low)||seconds<30)return null;
  return {peak:Math.round(peak),after:Math.round(low),drop:Math.round(peak-low),seconds:Math.round(seconds),threshold:Math.round(threshold)};
}
// Work intervals detected by Intervals.icu, with the numbers worth comparing: the first 60 of them.
const timedIntervals=detail=>(Array.isArray(detail.icu_intervals)?detail.icu_intervals:[]).filter(r=>present(r.elapsed_time)||present(r.moving_time));
export function activityIntervals(detail={}){
  return timedIntervals(detail).slice(0,60).map(r=>({label:r.label||null,type:r.type||null,start:present(r.start_time)?Number(r.start_time):null,seconds:Number(r.moving_time??r.elapsed_time),watts:present(r.average_watts)?Math.round(r.average_watts):null,np:present(r.weighted_average_watts)?Math.round(r.weighted_average_watts):null,hr:present(r.average_heartrate)?Math.round(r.average_heartrate):null,maxHr:present(r.max_heartrate)?Math.round(r.max_heartrate):null,cadence:present(r.average_cadence)?Math.round(r.average_cadence):null,maxWatts:present(r.max_watts)?Math.round(r.max_watts):null,speed:present(r.average_speed)?Number(r.average_speed):null,elevation:present(r.total_elevation_gain)?Math.round(r.total_elevation_gain):null,distance:present(r.distance)?Number(r.distance):null,zone:present(r.zone)?Number(r.zone):null}));
}
// Time in each heart-rate zone with its bpm range: Intervals.icu's own zone
// times when it sent them, otherwise counted from the heart-rate stream.
export function heartRateZones(detail={},time=[],hr=[]){
  const bounds=(Array.isArray(detail.icu_hr_zones)?detail.icu_hr_zones:[]).map(Number).filter(v=>v>0);
  if(bounds.length<3)return [];
  let seconds=Array.isArray(detail.icu_hr_zone_times)?detail.icu_hr_zone_times.map(v=>Math.max(0,Number(v)||0)):[];
  if(seconds.length!==bounds.length){
    seconds=bounds.map(()=>0);
    const t=i=>present(time[i])?Number(time[i]):i;
    for(let i=1;i<hr.length;i++){const v=Number(hr[i]),dt=t(i)-t(i-1);if(!(v>0)||!(dt>0)||dt>30)continue;let z=bounds.findIndex(b=>v<=b);if(z<0)z=bounds.length-1;seconds[z]+=dt;}
  }
  const total=seconds.reduce((a,b)=>a+b,0);
  if(!total)return [];
  return bounds.map((b,i)=>({zone:i+1,min:i?Math.round(bounds[i-1])+1:null,max:i===bounds.length-1?null:Math.round(b),seconds:Math.round(seconds[i]),percent:seconds[i]/total*100}));
}
export async function boundedJson(response,maxBytes=8*1024*1024){
  if(!response.ok)throw new Error(L('Zdroj aktivity není dostupný.', 'The activity source isn\'t available.'));
  const reader=response.body.getReader(),chunks=[];let bytes=0;
  try{while(true){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes){await reader.cancel();throw new Error(L('Záznam aktivity je příliš velký.', 'The activity file is too large.'));}chunks.push(value);}}finally{reader.releaseLock();}
  const joined=new Uint8Array(bytes);let offset=0;for(const part of chunks){joined.set(part,offset);offset+=part.length;}return JSON.parse(new TextDecoder().decode(joined));
}
// The ride's own intervals and the summary fields a review needs, without the
// streams: one small request, cached by the caller. Throws when Intervals.icu
// does not answer, so a failure is not cached.
export async function rideIntervals(env,id){
  if(!env.INTERVALS_API_KEY||!/^[a-zA-Z0-9_-]{1,80}$/.test(id||''))return null;
  const detail=await intervalsReads(env)('https://intervals.icu/api/v1/activity/'+encodeURIComponent(id)+'?intervals=true',{headers:{Authorization:intervalsAuthorization(env.INTERVALS_API_KEY),Accept:'application/json'},signal:AbortSignal.timeout(8000)}).then(r=>boundedJson(r,4*1024*1024));
  return {activity:compactActivity(detail),intervals:activityIntervals(detail)};
}
const ACTIVITY_KEYS=['id','name','type','distance','moving_time','elapsed_time','total_elevation_gain','average_watts','icu_average_watts','icu_weighted_avg_watts','icu_normalized_watts','icu_weighted_average_watts','icu_ftp','average_heartrate','max_heartrate','average_cadence','icu_training_load','icu_intensity','average_speed','calories','hr_load','power_load','carbs_used','icu_rpe','feel'];
function compactActivity(detail){
  const activity=Object.fromEntries(ACTIVITY_KEYS.filter(k=>detail[k]!=null).map(k=>[k,detail[k]]));
  activity.average_watts=detail.icu_average_watts??detail.average_watts;
  activity.icu_normalized_watts=detail.icu_weighted_avg_watts??detail.icu_normalized_watts??detail.icu_weighted_average_watts;
  return activity;
}
export async function activityDetail(request,env,id,authorized){
  if(!authorized)return Response.json({message:L('Pro soukromou trasu a detail aktivity se přihlas v Nastavení.', 'Sign in under Settings to see the private route and activity details.')},{status:401,headers:{'Cache-Control':'no-store'}});
  if(!/^[a-zA-Z0-9_-]{1,80}$/.test(id||''))return Response.json({message:L('Neplatná aktivita.', 'Invalid activity.')},{status:400});
  if(!env.INTERVALS_API_KEY)return Response.json({message:L('Nejprve připoj Intervals.icu.', 'Connect Intervals.icu first.')},{status:409});
  const headers={Authorization:intervalsAuthorization(env.INTERVALS_API_KEY),Accept:'application/json'},base='https://intervals.icu/api/v1/activity/'+encodeURIComponent(id);
  try{
    const get=intervalsReads(env);
    const [detail,streams]=await Promise.all([get(base+'?intervals=true',{headers,signal:AbortSignal.timeout(10000)}).then(boundedJson),get(base+'/streams?types=time,watts,heartrate,altitude,cadence,latlng',{headers,signal:AbortSignal.timeout(10000)}).then(boundedJson).catch(()=>[])]);
    const activity=compactActivity(detail);
    const stream=type=>(Array.isArray(streams)?streams:[]).find(x=>x.type===type)?.data||[],zones=Array.isArray(detail.icu_hr_zones)?detail.icu_hr_zones:null;
    const hrr=heartRateRecovery(stream('time'),stream('heartrate'),zones&&zones.length>=4?Number(zones[2])+1:null);
    return Response.json({status:'ok',activity,recoveryHours:activityRecoveryHours(activity),analysis:analyzeRide(activity,streams),hrZones:heartRateZones(detail,stream('time'),stream('heartrate')),streams:sampleActivityStreams(streams),intervals:activityIntervals(detail),intervalCount:timedIntervals(detail).length,hrr,source:'intervals.icu',origin:intervalsOrigin(detail)},{headers:{'Cache-Control':'private, no-store'}});
  }catch{return Response.json({message:L('Detail není dostupný. Některé aktivity nemají přístupný GPS nebo výkonový stream.', 'Details aren\'t available. Some activities have no accessible GPS or power stream.')},{status:502,headers:{'Cache-Control':'no-store'}});}
}
