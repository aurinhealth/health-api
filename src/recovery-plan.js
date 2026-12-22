// Recovery sessions the athlete adds to a day's plan from the coach's note:
// a short stretching routine picked for the sport just done (and a sore or
// cramped muscle first, gently), or a sauna. Stored per user and day; the names follow
// the app language of the request.
import { movementGuide } from "./stretching.js";
import { L } from "./lang.js";
import { EXERCISES } from "./strength-generator.js";
import { normalizeExerciseName } from "./strength-normalization.js";

// hold: seconds per side (or per hold); reps: for moving drills instead of a hold.
const STRETCHES = {
  hip_flexor: { cs: "Výpad s protažením kyčle", en: "Kneeling hip flexor stretch", hold: 45, sides: true, area: "hips", cueCs: "Koleno na podložce, podsaď pánev a posuň boky vpřed.", cueEn: "Back knee down, tuck the pelvis and shift the hips forward." },
  quad: { cs: "Protažení přední strany stehna", en: "Standing quad stretch", hold: 40, sides: true, area: "quads", cueCs: "Pata k hýždi, kolena u sebe, pánev podsazená.", cueEn: "Heel to glute, knees together, pelvis tucked." },
  hamstring: { cs: "Protažení zadní strany stehna", en: "Hamstring stretch", hold: 45, sides: true, area: "hamstrings", cueCs: "Natažená noha na vyvýšení, předklon s rovnými zády.", cueEn: "Straight leg on a low step, hinge forward with a long back." },
  glute: { cs: "Hýždě vleže (čtyřka)", en: "Lying figure-4 glute stretch", hold: 45, sides: true, area: "glutes", cueCs: "Kotník přes koleno, přitáhni stehno k hrudníku.", cueEn: "Ankle over the knee, pull the thigh towards the chest." },
  calf: { cs: "Lýtko o zeď", en: "Wall calf stretch", hold: 40, sides: true, area: "calves", cueCs: "Zadní noha natažená, pata na zemi.", cueEn: "Back leg straight, heel down." },
  soleus: { cs: "Lýtko s pokrčeným kolenem", en: "Bent-knee calf stretch", hold: 30, sides: true, area: "calves", cueCs: "Jako u zdi, jen zadní koleno lehce pokrč.", cueEn: "As at the wall, with the back knee slightly bent." },
  open_book: { cs: "Rotace hrudníku vleže na boku", en: "Side-lying open book", reps: 8, sides: true, area: "back", cueCs: "Kolena pokrčená, otevírej horní ruku za pohledem.", cueEn: "Knees bent, open the top arm and follow it with your eyes." },
  cat_cow: { cs: "Kočka a kráva", en: "Cat-cow", reps: 10, sides: false, area: "back", cueCs: "Na všech čtyřech střídej kulatá a prohnutá záda s dechem.", cueEn: "On all fours, round and arch the back with your breath." },
  child: { cs: "Dětská pozice", en: "Child's pose", hold: 60, sides: false, area: "back", cueCs: "Hýždě k patám, paže vpřed, klidně dýchej do zad.", cueEn: "Hips to heels, arms forward, breathe into the back." },
  chest: { cs: "Hrudník ve dveřích", en: "Doorway chest stretch", hold: 40, sides: true, area: "chest", cueCs: "Předloktí na zárubni, pomalu se předkloň vpřed.", cueEn: "Forearm on the door frame, lean slowly forward." },
  lats: { cs: "Široký sval zádový u opory", en: "Lat stretch at a support", hold: 20, sides: true, area: "lats", cueCs: "Ruce na opěradle, boky dozadu, hrudník k zemi.", cueEn: "Hands on a chair back, hips back, chest towards the floor." },
  shoulder: { cs: "Rameno přes hrudník", en: "Cross-body shoulder stretch", hold: 30, sides: true, area: "shoulders", cueCs: "Paži přitáhni k hrudníku druhou rukou nad loktem.", cueEn: "Pull the arm across the chest above the elbow." }
};
const ROUTINES = {
  ride: ["hip_flexor", "quad", "hamstring", "glute", "calf", "open_book", "child"],
  run: ["calf", "soleus", "hamstring", "hip_flexor", "quad", "glute", "child"],
  swim: ["lats", "shoulder", "chest", "open_book", "cat_cow", "child"],
  gym_upper: ["chest", "lats", "shoulder", "open_book", "cat_cow", "child"],
  gym_lower: ["hip_flexor", "quad", "hamstring", "glute", "calf", "child"],
  general: ["cat_cow", "hip_flexor", "hamstring", "glute", "chest", "child"]
};

// A gym day is a leg day when the catalogue's muscles of its exercises are
// more often legs than upper body (core left out); a name outside the
// catalogue falls back to the words of the name.
const LEG_MUSCLES = new Set(["quads", "hamstrings", "glutes", "abductors", "adductors", "calves", "lower_back"]);
const LOWER_WORDS = /nohy|beine|unterkörper|jambes|bas du corps|piernas|tren inferior|dřep|squat|lower|spodn|výpad|lunge|deadlift|mrtv|leg press|leg curl|leg extension/i;
function legDay(focus) {
  let legs = 0, upper = 0;
  for (const name of String(focus).split(",").map(n => n.trim()).filter(Boolean)) {
    const muscle = (EXERCISES[normalizeExerciseName(name)] || EXERCISES[name])?.muscle;
    if (muscle === "core") continue;
    if (muscle ? LEG_MUSCLES.has(muscle) : LOWER_WORDS.test(name)) legs++;
    else upper++;
  }
  return legs > 0 && legs >= upper;
}

export function recoveryRoutine({ sport = null, focus = "", note = "" } = {}) {
  const key = sport === "ride" || sport === "run" || sport === "swim" ? sport : sport === "gym" ? (legDay(focus) ? "gym_lower" : "gym_upper") : "general";
  let keys = [...ROUTINES[key]];
  // A sore or cramped muscle the athlete wrote about goes first, held gently
  // (the note only: exercise and workout names like calf raise or backstroke say nothing about soreness).
  const text = String(note);
  const sore = /lýtk|calf|achil/i.test(text) ? "calves" : /hamstr|zadní stehn/i.test(text) ? "hamstrings" : /záda|back/i.test(text) ? "back" : null;
  if (sore) keys = [...keys.filter(k => STRETCHES[k].area === sore), ...keys.filter(k => STRETCHES[k].area !== sore)];
  if (sore === "calves" && !keys.includes("soleus")) keys.splice(1, 0, "soleus");
  return { kind: "stretch", items: keys.map(k => ({ key: k, gentle: STRETCHES[k].area === sore })) };
}

const seconds = item => { const s = STRETCHES[item.key]; return s ? (s.hold ? s.hold : s.reps * 4) * (s.sides ? 2 : 1) + 10 : 0; };
// The time the move itself takes (both sides), for the app's timer.
const holdSeconds = s => (s.hold ? s.hold : s.reps * 4) * (s.sides ? 2 : 1);
export const SAUNA_MINUTES = 30;
// Swimming and a walk join the plan from Aktivita dne (coach-pick.js), without moves.
const PLAIN = { sauna: () => ["Sauna", SAUNA_MINUTES], swim: () => [L("Plavání", "Swim"), 45], walk: () => [L("Procházka", "Walk"), 30] };
export const RECOVERY_KINDS = ["stretch", ...Object.keys(PLAIN)];
const variants = { quad: "quad_side", glute: "figure_four", chest: "doorway_chest", lats: "lat", shoulder: "cross_body" };

export function describeRecovery(row) {
  if (row.kind === "mobility") {
    const items = row.items.map(({id, duration}, index) => {
      const guide = movementGuide(id);
      if (!guide) return null;
      return { ...guide, key: id + "-" + index, seconds: duration,
        dose: guide.sides ? duration / 2 + L(" s na stranu", " s per side") : duration + " s", cue: guide.steps[0] };
    }).filter(Boolean);
    return { id: row.id, date: row.date, kind: row.kind, title: L("Mobilita", "Mobility"), items,
      minutes: items.reduce((sum, i) => sum + i.seconds, 0) / 60, done: Boolean(row.done_at), doneAt: row.done_at || null };
  }
  const plain = PLAIN[row.kind]?.();
  const items = plain ? [] : (row.items || []).filter(i => STRETCHES[i.key]).map(i => {
    const s = STRETCHES[i.key];
    const guide = movementGuide(variants[i.key] || i.key);
    const changed = ["quad", "hamstring", "lats"].includes(i.key);
    return { ...guide, key: i.key, name: changed ? guide.name : L(s.cs, s.en), dose: s.hold ? s.hold + " s" + (s.sides ? L(" na stranu", " per side") : "") : s.reps + "×" + (s.sides ? L(" na stranu", " per side") : ""), cue: (changed ? guide.steps[1] : L(s.cueCs, s.cueEn)) + (i.gentle ? L(" Jemně a bez bolesti.", " Gently, without pain.") : ""), gentle: Boolean(i.gentle), seconds: holdSeconds(s), sides: Boolean(s.sides) };
  });
  const minutes = plain ? plain[1] : Math.max(5, Math.round((row.items || []).reduce((a, i) => a + seconds(i), 0) / 60));
  return { id: row.id, date: row.date, kind: row.kind, title: plain ? plain[0] : L("Protažení", "Stretching"), minutes, items, done: Boolean(row.done_at), doneAt: row.done_at || null };
}

// The body parts a routine stretches, in its order: "hrudník, záda, ramena".
const AREA_NAMES = { hips: ["kyčle", "hips"], quads: ["stehna", "thighs"], hamstrings: ["stehna", "thighs"], glutes: ["hýždě", "glutes"], calves: ["lýtka", "calves"], back: ["záda", "back"], lats: ["záda", "back"], chest: ["hrudník", "chest"], shoulders: ["ramena", "shoulders"] };
export function routineAreas(items, limit = 3) {
  const names = (items || []).map(i => STRETCHES[i.key]?.area).filter(Boolean).map(a => L(...AREA_NAMES[a]));
  return [...new Set(names)].slice(0, limit);
}

export async function ensureRecoveryTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS recovery_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    date TEXT NOT NULL,
    kind TEXT NOT NULL,
    items_json TEXT NOT NULL,
    done_at TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_recovery_sessions_user_date ON recovery_sessions(user_id, date)").run();
}
const parse = r => { let items = []; try { items = JSON.parse(r.items_json) || []; } catch { items = []; } return describeRecovery({ ...r, items: Array.isArray(items) ? items : items.items || [] }); };

export async function listRecovery(db, { from, to }) {
  await ensureRecoveryTable(db);
  const rows = await db.prepare("SELECT * FROM recovery_sessions WHERE user_id=? AND date>=? AND date<=? ORDER BY date, id").bind(db.userId, from, to).all();
  return (rows.results || []).map(parse);
}

// Keep legacy arrays readable. Only rows explicitly owned by the coach
// can be withdrawn when the user changes their choice.
export async function addRecovery(db, { date, sport = null, focus = "", note = "", kind = "stretch", done = false, source = "manual", mobility = null, token = "" }) {
  await ensureRecoveryTable(db);
  const routine = mobility || (PLAIN[kind] ? { kind, items: [] } : recoveryRoutine({ sport, focus, note }));
  const key = [db.userId, date, routine.kind];
  const payload = JSON.stringify({ source, token, items: routine.items });
  const timestamp = done ? new Date().toISOString() : null;
  if (source === "manual" && !done) {
    await db.prepare("DELETE FROM recovery_sessions WHERE user_id=? AND date=? AND kind=? AND done_at IS NULL").bind(...key).run();
  }
  // Atomic even if a phone retries after losing the response: a finished session
  // with a client token is saved once per token. Without a token (older apps, a
  // second stretch the same day) every finished session is its own row, and one planned
  // by hand is added next to a finished one; the pending one was just deleted above.
  if (source === "manual" && !token) {
    await db.prepare("INSERT INTO recovery_sessions(user_id,date,kind,items_json,done_at) VALUES(?,?,?,?,?)").bind(...key, payload, timestamp).run();
  } else {
    const guard = done ? " AND done_at IS NOT NULL AND json_extract(items_json,'$.token')=?" : "";
    await db.prepare("INSERT INTO recovery_sessions(user_id,date,kind,items_json,done_at) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM recovery_sessions WHERE user_id=? AND date=? AND kind=?" + guard + ")")
      .bind(...key, payload, timestamp, ...key, ...(done ? [token] : [])).run();
  }
  if (done && !token) {
    await db.prepare("DELETE FROM recovery_sessions WHERE user_id=? AND date=? AND kind=? AND done_at IS NULL AND (json_extract(items_json,'$.source')='coach' OR json_extract(items_json,'$.items')=?)").bind(...key, JSON.stringify(routine.items)).run();
  }
  return (await listRecovery(db, { from: date, to: date })).filter(r => r.kind === routine.kind).at(-1);
}

export async function updateRecovery(db, id, { done = null, remove = false } = {}) {
  await ensureRecoveryTable(db);
  if (remove) await db.prepare("DELETE FROM recovery_sessions WHERE user_id=? AND id=?").bind(db.userId, id).run();
  else await db.prepare("UPDATE recovery_sessions SET done_at=? WHERE user_id=? AND id=?").bind(done ? new Date().toISOString() : null, db.userId, id).run();
}
