import { L } from './lang.js';

const fields=['grams','kcal','protein','fat','carbs','fiber','salt','sugar'];
export function riceSide(data) {
  if(!data || !fields.every(k=>Number.isFinite(data[k]) && data[k]>=0 && data[k]<=5000) ||
     data.grams<1 || data.grams>2000 || !data.kcal || data.kcal>5*data.grams) return null;
  return Object.fromEntries(fields.map(k=>[k,data[k]]));
}

export function riceRequest(message,foods,today) {
  const t=String(message).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
  if(!/\b(ryz[ei]|rice)\b/.test(t))return null;
  const reply=(answer,actions=[])=>({status:'ok',answer,actions,visuals:[],memory:[],followUps:[],incomplete:false});
  if(/\b(uvaril[ai]?|i cooked|we cooked|i made)\b/.test(t) && !/\b(snedl[a]?|ate|had)\b/.test(t))
    return reply(L('Kolik uvařené rýže jsi snědl ty? Množství v hrnci deník nemění.','How much cooked rice did you eat? Cooking extra doesn’t change your diary.'));
  if(!/\b(misto|instead of)\b/.test(t) || !/\d\s*g\b/.test(t))return null;
  const cs=t.match(/^misto (\d+)\s*g (?:uvarene |varene )ryze jsem (?:mel|mela|snedl|snedla) (\d+)\s*g[.!]?$/);
  const en=t.match(/^i (?:ate|had) (\d+)\s*g (?:of )?cooked rice instead of (\d+)\s*g[.!]?$/);
  const from=Number(cs?.[1]??en?.[2]),to=Number(cs?.[2]??en?.[1]);
  const matches=(foods||[]).filter(f=>!f.otherApp && f.date===today && f.riceSide?.grams===from);
  if(matches.length!==1 || !(to>0 && to<=2000 && from!==to))
    return reply(L('Ke kterému dnešnímu jídlu rýže patří a kolik gramů po uvaření bylo na talíři původně a kolik nakonec?','Which meal today was this, and how many grams of cooked rice were planned and eaten?'));
  const reason=L('Změní se jen množství uvařené rýže.', 'Only the cooked rice will change.');
  return reply(reason,[{type:'food_portion',foodId:matches[0].id,fromRice:from,toRice:to,reason}]);
}

export function riceChange(side,from,to) {
  if(!riceSide(side) || side.grams!==from || !Number.isFinite(to) || to<1 || to>2000 || to===from)return null;
  const scale=to/from;
  const next=riceSide(Object.fromEntries(fields.map(k=>[k,k==='grams'?to:side[k]*scale])));
  if(!next)return null;
  return {next,change:(v,k)=>v==null?null:Math.max(0,Number(v)+next[k]-side[k])};
}

export async function applyRice(db,before,note,a) {
  const patch=riceChange(note.riceSide,a.fromRice,a.toRice);
  const stale=()=>new Error(L('Zkontroluj aktuální porci.', 'Check the current serving.'));
  if(!patch || !note.product || Number(note.enteredQuantity)!==1 || note.enteredUnit!=='portion')throw stale();
  const {next,change}=patch;
  const kcal=change(before.kcal,'kcal');
  if(Math.round(kcal)!==a.kcal)throw stale();
  note.riceSide=next;
  delete note.micros;
  delete note.product.micros_100g;
  for(const key of fields.slice(1)){
    const col=(key==='kcal'?'calories':key==='sugar'?'sugars':key)+'_100g';
    note.product[col]=change(note.product[col],key);
  }
  for(const k of ['salt','sugar'])note[k+'_g']=change(note[k+'_g'],k);
  const row=await db.prepare('UPDATE food_logs SET kcal=?,protein_g=?,carbs_g=?,fat_g=?,fiber_g=?,note=? WHERE id=? AND user_id=? AND note=? AND kcal=?')
    .bind(kcal,change(before.protein_g,'protein'),change(before.carbs_g,'carbs'),change(before.fat_g,'fat'),change(before.fiber_g,'fiber'),JSON.stringify(note),before.id,db.userId,before.note,before.kcal).run();
  if(!row.meta.changes)throw stale();
}
