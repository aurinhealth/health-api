import { localDate, localDateTime } from "./user-time.js";
import { dashboardRowsFromSummary } from "./hour-summary.js";
const finite=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))?Number(v):null;
const day=t=>{if(!t)return null;if(/^\d{4}-\d{2}-\d{2}$/.test(t))return t;const d=new Date(t);return Number.isFinite(+d)?localDate(d):null;};
// Another device's value of the night, set aside by source-priority.js: only for
// "<key>BySource" of a day that has its own value, never the day's value itself.
const COMPARED=['daily-resting-heart-rate','daily-heart-rate-variability','daily-respiratory-rate'];
export const COUNTED_OR_COMPARED=`(record_role='primary' OR (record_role='duplicate' AND data_type IN (${COMPARED.map(t=>`'${t}'`).join(',')})))`;
export function googleHealthSummary(rows,today,zoneRows=[]){
  const days=new Map(),coverage={},setAside=[];
  // Steps per local hour for the last 15 days: today's climb through the day
  // and the usual one to compare (the app's Pohyb widget).
  const stepsByHour={},hourFrom=new Date(Date.parse(today+'T12:00:00Z')-14*86400000).toISOString().slice(0,10);
  for(const row of rows){const aside=row.record_role==='duplicate';if(aside&&!COMPARED.includes(row.data_type))continue;let p;try{p=JSON.parse(row.payload_json||'{}');}catch{continue;}
    // A daily value keeps its payload date. An interval (hourly steps and energy
    // buckets) belongs to the day it starts: the 23:00–24:00 bucket ends exactly
    // at midnight, which would put it on the next day while stepsByHour and the
    // Intervals.icu sync (wellness-sync.js) count it on the day it started.
    const camel=row.data_type.replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),obj=p[camel]||p,date=obj.date?`${obj.date.year}-${String(obj.date.month).padStart(2,'0')}-${String(obj.date.day).padStart(2,'0')}`:day(row.start_time||obj.interval?.startTime||row.sample_time||row.end_time||obj.interval?.endTime);
    if(!date)continue;if(!aside)coverage[row.data_type]=[coverage[row.data_type],date].filter(Boolean).sort().at(-1);
    const item=days.get(date)||{id:date,source:'google-health'};let key,value;
    if(row.data_type==='daily-resting-heart-rate'){key='restingHR';value=finite(row.value_numeric)??finite(obj.beatsPerMinute);}
    if(row.data_type==='daily-heart-rate-variability'){key='hrv';value=finite(obj.averageHeartRateVariabilityMilliseconds)??finite(row.value_numeric)??finite(obj.rmssd);}
    if(row.data_type==='daily-respiratory-rate'){key='respiration';value=finite(row.value_numeric)??finite(obj.breathsPerMinute);}
    // Skin temperature in sleep as the deviation from Google's own 30-day baseline.
    if(row.data_type==='daily-sleep-temperature-derivations'){const t=finite(obj.nightlyTemperatureCelsius)??finite(row.value_numeric),b=finite(obj.baselineTemperatureCelsius);if(t!=null&&b!=null){key='skinTempDeviation';value=Math.round((t-b)*100)/100;const sd=finite(obj.relativeNightlyStddev30dCelsius);if(sd!=null)item.skinTempSd=sd;}}
    // Ultrahuman sends the deviation itself (from the ring's own baseline).
    if(row.data_type==='daily-skin-temperature-deviation'){key='skinTempDeviation';value=finite(row.value_numeric)??finite(obj.celsius);}
    if(row.data_type==='daily-vo2-max'){key='vo2max';value=finite(row.value_numeric)??finite(obj.vo2Max);}
    // Blood oxygen in sleep (percent): Apple Health sends it daily, as Google does.
    if(row.data_type==='daily-oxygen-saturation'){key='spO2';value=finite(row.value_numeric)??finite(obj.percentage);}
    // Apple Health only: the day's average heart rate while walking and the
    // drop in the first minute after a workout.
    if(row.data_type==='daily-walking-heart-rate'){key='walkingHR';value=finite(row.value_numeric)??finite(obj.beatsPerMinute);}
    if(row.data_type==='daily-heart-rate-recovery'){key='hrRecovery';value=finite(row.value_numeric)??finite(obj.beatsPerMinute);}
    // Apple Watch's wrist temperature in sleep (°C); recovery-model.js
    // wristTempDeviation compares it with the athlete's own nights.
    if(row.data_type==='daily-wrist-temperature'){key='wristTemp';value=finite(row.value_numeric)??finite(obj.temperatureCelsius);}
    if(row.data_type==='steps'){key='steps';value=finite(row.value_numeric)??finite(obj.count);}
    if(row.data_type==='active-energy-burned'){key='activeCalories';value=finite(row.value_numeric)??finite(obj.kcal);}
    // Every source's HRV, resting HR and breathing of the day: the days two
    // sources share carry a new source's baseline over (recovery-model.js sourceBaseline).
    const source=row.source_family+(key==='hrv'&&['rmssd','sdnn'].includes(obj.metric)?':'+obj.metric:'');
    if(aside){if(value!=null&&row.source_family)setAside.push({date,key,source,value});continue;}
    if(['hrv','restingHR','respiration'].includes(key)&&value!=null&&row.source_family)(item[key+'BySource']||(item[key+'BySource']={}))[source]=value;
    // A day's Apple Health HRV wins over a Google copy of it (Google Health on the
    // iPhone imports Apple Health), so the day keeps the baseline of its source.
    if(key==='hrv'&&String(item.hrvSource||'').startsWith('apple-health')&&row.source_family!=='apple-health')continue;
    if(key&&value!=null)item[key]=['steps','activeCalories'].includes(key)?(item[key]||0)+value:value;
    // Apple Watch measures HRV as SDNN, Google Health watches (Fitbit) as RMSSD, and
    // the iPhone app says which it sent (apple-health.js metric), so an Apple day
    // is "apple-health:sdnn" or "apple-health:rmssd": the recovery model compares
    // each day only with days of the same source and measure. Resting heart rate
    // differs by source too (each watch's own night algorithm), and so does the
    // breathing rate in sleep (two watches can sit 1 /min apart), so both are
    // tagged the same way; Intervals.icu values get "intervals" in mergeWellnessRows.
    const metric=key==='hrv'&&['rmssd','sdnn'].includes(obj.metric)?':'+obj.metric:'';
    if(['hrv','restingHR','respiration'].includes(key)&&value!=null&&row.source_family)item[key+'Source']=row.source_family+metric;
    if(key==='steps'&&value!=null){const local=localDateTime(row.start_time||row.sample_time||obj.interval?.startTime||''),d=local.slice(0,10),h=Number(local.slice(11,13));
      if(local.length>=13&&d>=hourFrom&&d<=today&&h>=0&&h<24)(stepsByHour[d]||(stepsByHour[d]=Array(24).fill(0)))[h]+=value;}
    days.set(date,item);
  }
  // Minutes in Google's heart-rate zones per local day (for all-day strain).
  // Google's LIGHT zone is every minute below moderate, sleep and sitting
  // included (about 1,400 minutes a day), so it is not light movement and
  // would put a quiet day near the top of the strain scale: only Apple Health's
  // light zone (40–59 % of heart-rate reserve, AppleHealth.swift) counts.
  for(const z of zoneRows){const date=day(z.start_time),key=String(z.zone||'').toLowerCase(),minutes=(Date.parse(z.end_time)-Date.parse(z.start_time))/60000;
    if(!date||!['light','moderate','vigorous','peak'].includes(key)||!(minutes>0&&minutes<=1440))continue;
    if(key==='light'&&z.source_family==='google-wearables')continue;
    const item=days.get(date)||{id:date,source:'google-health'},zones=item.hrZoneMinutes||(item.hrZoneMinutes={light:0,moderate:0,vigorous:0,peak:0});zones[key]=Math.round((zones[key]+minutes)*10)/10;days.set(date,item);coverage['time-in-heart-rate-zone']=[coverage['time-in-heart-rate-zone'],date].filter(Boolean).sort().at(-1);}
  for(const a of setAside){const map=days.get(a.date)?.[a.key+'BySource'];if(map&&map[a.source]==null)map[a.source]=a.value;}
  // One source on a day has nothing to compare: only the days of two stay.
  for(const item of days.values())for(const k of ['hrvBySource','restingHRBySource','respirationBySource'])if(item[k]&&Object.keys(item[k]).length<2)delete item[k];
  return{status:'ok',source:'google-health',coverage,stepsByHour,wellness:[...days.values()].sort((a,b)=>a.id.localeCompare(b.id)),today:days.get(today)||{id:today,source:'google-health'}};
}
export async function googleDashboard(db,today){
  const shift=d=>new Date(Date.parse(today+'T12:00:00Z')+d*86400000).toISOString().slice(0,10),end=shift(1);
  // Daily values (one row a day) go back 91 days: recovery compares them with
  // the athlete's own 60-day baseline and the chart details show up to 90 days. Steps and energy are many rows a day and
  // only needed for the last month: their own query narrows start_time through
  // the (user, source, type, start_time) index, so it reads only that month
  // instead of every steps and energy row ever saved (~60k rows per load).
  // An interval starts at most a day before it ends, hence the extra day.
  // Exactly the (user, source, type, day) index's expression: with a fourth
  // argument ('') SQLite could not use it for the window and read every day of
  // every type the user ever had. Rows without any time fail the >= either way.
  const recent='COALESCE(sample_time,end_time,start_time)';
  // The daily values and the sync state are read alongside the summary (two database trips instead of four in a row).
  const syncing=db.prepare("SELECT status,updated_at,details_json FROM sync_status WHERE user_id=? AND sync_name IN ('google','google_recent') ORDER BY updated_at DESC LIMIT 1").bind(db.userId).first();
  const dailyLoading=db.prepare(`SELECT data_type,source_family,sample_time,start_time,end_time,value_numeric,payload_json,record_role FROM health_datapoints WHERE user_id = ? AND source_family IN ('google-wearables','apple-health','ultrahuman','whoop') AND data_type IN ('daily-resting-heart-rate','daily-heart-rate-variability','daily-respiratory-rate','daily-sleep-temperature-derivations','daily-skin-temperature-deviation','daily-vo2-max','daily-oxygen-saturation','daily-walking-heart-rate','daily-heart-rate-recovery','daily-wrist-temperature') AND ${COUNTED_OR_COMPARED} AND ${recent}>=? AND ${recent}<? ORDER BY id LIMIT 40000`).bind(db.userId,shift(-91),end).all();
  syncing.catch(()=>{});dailyLoading.catch(()=>{});
  // Steps, energy and zone minutes from the hourly summary once it reaches back a
  // month (hour-summary.js): ~700 rows instead of ~45,000 minutes and buckets.
  const hours=await dashboardRowsFromSummary(db,db.userId,shift(-31),end).catch(()=>null);
  const [daily,intervals,zones]=await Promise.all([dailyLoading,
    hours?{results:hours.intervals}:db.prepare(`SELECT data_type,sample_time,start_time,end_time,value_numeric,payload_json FROM health_datapoints WHERE user_id = ? AND source_family IN ('google-wearables','apple-health') AND data_type IN ('steps','active-energy-burned') AND start_time>=? AND start_time<? AND record_role='primary' AND ${recent}>=? AND ${recent}<? ORDER BY id LIMIT 40000`).bind(db.userId,shift(-32),end,shift(-31),end).all(),
    hours?{results:hours.zones}:db.prepare(`SELECT source_family,start_time,end_time,json_extract(payload_json,'$.timeInHeartRateZone.heartRateZoneType') AS zone FROM health_datapoints WHERE user_id = ? AND source_family IN ('google-wearables','apple-health') AND record_role='primary' AND data_type='time-in-heart-rate-zone' AND start_time>=? AND start_time<? AND NOT (source_family='google-wearables' AND json_extract(payload_json,'$.timeInHeartRateZone.heartRateZoneType')='LIGHT') LIMIT 20000`).bind(db.userId,shift(-31),end).all().catch(()=>({results:[]}))
  ]);
  const data={results:[...(daily.results||[]),...(intervals.results||[])]};
  const summary=googleHealthSummary(data.results||[],today,zones.results||[]);
  const sync=await syncing;
  let detail={};try{detail=JSON.parse(sync?.details_json||'{}');}catch{}
  return {...summary,sync:{status:sync?.status||'unknown',updatedAt:sync?.updated_at,error:detail.last_error?.message||null}};
}
