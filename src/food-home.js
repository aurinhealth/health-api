// Only shopping quantities and stock are shared. Never accept a household ID
// from a client. Joining leaves one's personal stock dormant until leaving.
import { PACK_MARKETS } from './world-foods.js';
import { lang } from './lang.js';

const schema = `CREATE TABLE IF NOT EXISTS food_home (
  account INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  host INTEGER REFERENCES food_home(account) ON DELETE SET NULL,
  revision TEXT NOT NULL, stock TEXT NOT NULL DEFAULT '[]', needs TEXT NOT NULL DEFAULT '{}',
  invite TEXT UNIQUE, until_ms INTEGER)`;
const owner = 'COALESCE((SELECT host FROM food_home WHERE account=?),?)';
const missing = e => /no such table.*food_home/i.test(e.message);
const read = (db, uid) => db.prepare(`SELECT account, revision, stock, needs,
  (SELECT COUNT(*) FROM food_home WHERE host=h.account) AS guests
  FROM food_home h WHERE account=${owner}`).bind(uid,uid).first();
const keyOf = async code => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(code))), x=>x.toString(16).padStart(2,'0')).join('');

// Older N.2 rows held only the lots. History survives using the last pack.
function inventory(raw) {
  const value = JSON.parse(raw || '[]');
  return Array.isArray(value) ? {lots:value,history:[]} : value;
}
function remember(history, changes) {
  const added=changes.filter(c=>c.pack).map(({k,market,pack})=>({k,market,pack}));
  return [...added,...history].slice(0,300);
}
function favourites(history) {
  const ranks=new Map();
  for (const {k,market,pack} of history) {
    const key=market+':'+k;
    if (!ranks.has(key)) ranks.set(key,new Map());
    const sizes=ranks.get(key);
    sizes.set(pack,(sizes.get(pack)||0)+1);
  }
  return Object.fromEntries([...ranks].map(([key,sizes])=>[key,[...sizes].sort((a,b)=>b[1]-a[1])[0][0]]));
}

// Confidence in the amount on hand, never an estimate of food safety.
export function needsCheck(lot, day) {
  if (lot.date) return false;
  const since=lot.checked || lot.openedOn || lot.bought;
  return Date.parse(day)-Date.parse(since) > (lot.opened ? 2 : 7)*86400000;
}

export async function planStock(db, uid) {
  try {
    const row = await db.prepare(`SELECT stock FROM food_home WHERE account=${owner}`).bind(uid,uid).first();
    return inventory(row?.stock).lots;
  } catch(e) { if (missing(e)) return []; throw e; }
}

const validDay = date => typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
export function changeStock(stock, action, changes, today) {
  const lots = stock.map(x=>({...x})).sort((a,b)=>(a.date || '9999').localeCompare(b.date || '9999') || Number(b.opened)-Number(a.opened));
  for (const {k, grams, date, id, pack} of changes) {
    if (action === 'buy') {
      const size=pack || grams;
      for (let n=0; n<grams/size; n++) lots.push({k, grams:size, date:date || null, id:crypto.randomUUID(), bought:today, opened:false});
    } else if (action === 'edit') {
      const lot = lots.find(x=>x.id===id && x.k===k);
      if (!lot) return null;
      Object.assign(lot,{grams,checked:today});
    } else {
      let left = grams;
      for (const lot of lots) {
        if (lot.k !== k || needsCheck(lot,today) || (lot.date && lot.date < today) || left <= 0) continue;
        const used = Math.min(left,lot.grams);
        left -= used;
        lot.grams -= used;
        if (used) { lot.opened = true; lot.openedOn ??= today; lot.checked=today; }
      }
    }
  }
  return lots.filter(x=>x.grams > 0.001);
}

export async function foodHome(db, uid, index, input, today) {
  const error = status=>({status,body:{error:status===409?'refresh_home':'invalid_home'}});
  if (!Number.isSafeInteger(uid) || uid < 1) return error(403);
  const ingredients = new Map(index.ingredients.map(i=>[i.k,i]));
  const name = k => ingredients.get(k)?.[lang()==='en'?'en':'cs'] || k;
  let home;
  try { home = await read(db,uid); }
  catch(e) {
    if (!missing(e)) throw e;
    await db.prepare(schema).run();
  }
  if (!home) {
    await db.prepare('CREATE INDEX IF NOT EXISTS food_guests ON food_home(host)').run();
    await db.prepare('INSERT OR IGNORE INTO food_home(account,revision) VALUES(?,?)').bind(uid,crypto.randomUUID()).run();
    home = await read(db,uid);
  }
  let code;
  if (input) {
    const {action,revision,changes} = input;
    if (revision !== home.revision) return error(409);
    const next = crypto.randomUUID();
    let stmt;
    if (action==='invite' && home.account===uid && home.guests<7) {
      code = crypto.randomUUID().replaceAll('-','');
      stmt = db.prepare('UPDATE food_home SET invite=?,until_ms=?,revision=? WHERE account=? AND host IS NULL AND revision=?')
        .bind(await keyOf(code),Date.now()+900000,next,uid,revision);
    } else if (action==='join' && home.account===uid && !home.guests && typeof input.code==='string' && /^[a-f0-9]{32}$/.test(input.code)) {
      // The trigger spends the invitation in the same statement as the join.
      await db.prepare(`CREATE TRIGGER IF NOT EXISTS food_join AFTER UPDATE OF host ON food_home
        WHEN NEW.host IS NOT NULL BEGIN UPDATE food_home SET invite=NULL,until_ms=NULL,
        revision=lower(hex(randomblob(16))) WHERE account=NEW.host; END`).run();
      const token = await keyOf(input.code), now = Date.now();
      const host = 'SELECT account FROM food_home WHERE invite=? AND until_ms>? AND host IS NULL AND account<>?';
      stmt = db.prepare(`UPDATE food_home SET host=(${host}),invite=NULL,revision=?
        WHERE account=? AND revision=? AND host IS NULL
        AND NOT EXISTS(SELECT 1 FROM food_home WHERE host=?) AND EXISTS(${host})`)
        .bind(token,now,uid,next,uid,revision,uid,token,now,uid);
    } else if (action==='leave' && home.account!==uid) {
      stmt = db.prepare('UPDATE food_home SET host=NULL,revision=? WHERE account=? AND host=?').bind(next,uid,home.account);
    } else if (action==='disconnect' && home.account===uid) {
      await db.prepare(`CREATE TRIGGER IF NOT EXISTS food_disconnect AFTER UPDATE OF until_ms ON food_home
        WHEN NEW.until_ms=-1 BEGIN UPDATE food_home SET host=NULL,revision=lower(hex(randomblob(16))) WHERE host=NEW.account; END`).run();
      stmt = db.prepare('UPDATE food_home SET invite=NULL,until_ms=-1,revision=? WHERE account=? AND host IS NULL AND revision=?').bind(next,uid,revision);
    } else {
      if (!['buy','cook','edit','list'].includes(action) || !Array.isArray(changes) || changes.length>500 ||
        changes.some(c=>!c || !ingredients.has(c.k) || !Number.isFinite(c.grams) || c.grams<0 || c.grams>1000000 ||
          (c.pack!=null && (action!=='buy' || !PACK_MARKETS.includes(c.market) || !Number.isInteger(c.pack) ||
            c.pack<1 || c.pack>25000 || c.grams%c.pack!==0 || c.grams/c.pack>24)) ||
          (!c.grams && action!=='edit') || (c.date!=null && !validDay(c.date)))) return error(400);
      const previous=inventory(home.stock);
      const stock = action==='list' ? previous.lots : changeStock(previous.lots,action,changes,today);
      const history=action==='buy' ? remember(previous.history,changes) : previous.history;
      if (!stock || stock.length>500) return error(400);
      const needs = action==='list' ? Object.fromEntries(changes.map(c=>[c.k,c.grams])) : JSON.parse(home.needs);
      if (action==='cook') for (const {k,grams} of changes) if (needs[k]) needs[k]=Math.max(0,needs[k]-grams);
      stmt = db.prepare(`UPDATE food_home SET stock=?,needs=?,revision=? WHERE account=${owner} AND revision=?`)
        .bind(JSON.stringify({lots:stock,history}),JSON.stringify(needs),next,uid,uid,revision);
    }
    if (!(await stmt.run()).meta.changes) return error(409);
    home = await read(db,uid);
  }
  const {lots,history}=inventory(home.stock);
  const stock = lots.map(x=>({...x,name:name(x.k),review:needsCheck(x,today),expired:Boolean(x.date && x.date<today)}));
  const needs = Object.entries(JSON.parse(home.needs)).map(([k,grams])=>({k,name:name(k),
    grams:Math.max(0,grams-stock.filter(x=>x.k===k&&!x.expired&&!x.review).reduce((sum,x)=>sum+x.grams,0))})).filter(x=>x.grams>0);
  return {status:200,body:{revision:home.revision,guest:home.account!==uid,people:1+home.guests,stock,needs,preferred:favourites(history),code}};
}
