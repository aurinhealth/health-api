// Swimming workout catalog for the pool: sets in metres with rests at the
// wall, intensity as % of CSS speed (critical swim speed, 100 % = threshold
// pace per 100 m; Swim Smooth's zones: easy ≈ CSS + 8–10 s, steady + 6 s,
// threshold at CSS, speed faster). Beginners start with short lengths and
// drills: swimming is learnt by swimming often, not far (USA Triathlon, Swim
// Smooth). Minutes are at 2:00/100 m until the athlete's CSS is known.
// Written in both languages here, not through workout-i18n.js.
import { buildWorkout, swimMinutes, rep, sec } from "./workout-model.js";

// The drills, each with what it is for and how to swim it in three short steps
// and what to feel (b24 mockup, swim coach). The app shows them under the drill set.
export const SWIM_DRILLS = [
  { id: "616", cs: { name: "6-1-6", focus: "Rotace těla", line: "Jedno cvičení na rotaci, pak hlavní série, kde ji použiješ.",
      steps: ["Lehni si na bok: spodní ruka natažená dopředu, horní na boku.", "Kopej 6 kopů na boku, obličejem dolů. Kdykoli potřebuješ, nadechni se: otoč hlavu, nezvedej ji.", "Udělej 1 záběr, přetoč se na druhý bok a zase 6 kopů."],
      feel: "boky a ramena se otáčejí spolu.", tip: "Když ti klesají nohy, pomůžou krátké ploutve, pokud je v bazénu smíš použít." },
    en: { name: "6-1-6", focus: "Body rotation", line: "One drill for rotation, then the main set to use it.",
      steps: ["Lie on your side: lower arm forward, upper arm on your hip.", "Kick 6 times on your side, face down. Breathe whenever you need: roll your head, don't lift it.", "Take 1 stroke to roll to the other side and kick 6 again."],
      feel: "hips and shoulders roll together as one.", tip: "Short fins help if your legs sink, if your pool allows them." } },
  { id: "catch-up", cs: { name: "Catch-up", focus: "Dlouhý záběr", line: "Jedno cvičení na dlouhý záběr, pak hlavní série, kde ho použiješ.",
      steps: ["Plav kraul, jedna ruka zůstává natažená dopředu.", "Druhá ruka udělá celý záběr a dotkne se přední ruky.", "Teprve pak začne záběr přední ruka. Nohy kopou celou dobu."],
      feel: "každý záběr začíná z dlouhé natažené ruky.", tip: "Nespěchej: pomalé a dlouhé je tady správně." },
    en: { name: "Catch-up", focus: "Long stroke", line: "One drill for a long stroke, then the main set to use it.",
      steps: ["Swim freestyle, one arm stays stretched forward.", "The other arm does a full stroke and touches the front hand.", "Only then does the front arm start its stroke. Keep kicking the whole time."],
      feel: "each pull starts from a long arm.", tip: "Don't rush: slow and long is right here." } },
  { id: "fingertip", cs: { name: "Prsty po hladině", focus: "Uvolněný návrat ruky", line: "Jedno cvičení na uvolněný návrat ruky, pak hlavní série, kde ho použiješ.",
      steps: ["Plav kraul a nech při návratu vést loket, ruka se jen volně vleče.", "Konečky prstů táhni po hladině až dopředu.", "Ruka visí z lokte volně, rameno zůstává uvolněné."],
      feel: "vede loket, ruka visí volně.", tip: "Bolí-li tě rameno, cvičení vynech a plav volně. Při bolesti, která zůstává, přestaň." },
    en: { name: "Fingertip drag", focus: "Relaxed recovery", line: "One drill for a relaxed arm recovery, then the main set to use it.",
      steps: ["Swim freestyle and let the elbow lead on the recovery, the hand just trails.", "Trail your fingertips along the surface all the way forward.", "Let the hand hang loose from the elbow, shoulder relaxed."],
      feel: "the elbow leads, the hand hangs loose.", tip: "If your shoulder hurts, skip this drill and swim easy. If the pain stays, stop." } },
  { id: "side-kick", cs: { name: "Kopy na boku", focus: "Poloha těla", line: "Jedno cvičení na polohu těla, pak hlavní série, kde ji použiješ.",
      steps: ["Lehni si na bok: spodní ruka natažená dopředu, horní na boku, obličej dolů.", "Kopej rovnoměrně z kyčlí, ne z kolen.", "Po 25 m se přetoč na druhý bok."],
      feel: "boky u hladiny, tělo v jedné rovné čáře.", tip: "Dýchej, kdy potřebuješ: otoč obličej k boku, hlavu nezvedej." },
    en: { name: "Kick on the side", focus: "Body position", line: "One drill for body position, then the main set to use it.",
      steps: ["Lie on your side: lower arm forward, upper arm on your hip, face down.", "Kick evenly from the hips, not the knees.", "After 25 m, roll to the other side."],
      feel: "hips at the surface, one straight line.", tip: "Breathe whenever you need: turn your face to the side, don't lift your head." } },
  { id: "single-arm", cs: { name: "Jednou rukou", focus: "Záběr", line: "Jedno cvičení na záběr, pak hlavní série, kde ho použiješ.",
      steps: ["Plav jen jednou rukou, druhá zůstává natažená vpředu. Nohy kopou dál.", "Po zanoření ruky ohni loket a tlač vodu dozadu dlaní i předloktím.", "Po 25 m ruce vyměň."],
      feel: "dlaň a předloktí tlačí rovně dozadu.", tip: "Nadechuj se na stranu ruky, která táhne." },
    en: { name: "Single arm", focus: "The catch", line: "One drill for the catch, then the main set to use it.",
      steps: ["Swim with one arm only, the other stays forward. Keep kicking.", "After the hand enters, bend the elbow and push the water back with palm and forearm.", "Switch arms after 25 m."],
      feel: "hand and forearm press straight back.", tip: "Breathe to the side of the arm that pulls." } }
];

function catalog(t) {
  const swim = (meters, pace, note = null) => ({ durationMinutes: swimMinutes(meters, pace), power: pace, meters, note });
  const rest = seconds => ({ durationMinutes: sec(seconds), power: 0, rest: true, note: null });
  const set = (repeats, meters, pace, restSeconds, note = null) => rep(repeats, [swim(meters, pace, note), rest(restSeconds)]);
  const WU = [swim(200, 86, t("rozplavání, volně", "warm-up, easy"))];
  const CD = [swim(100, 84, t("vyplavání", "cool-down"))];
  const DRILLS = SWIM_DRILLS.map(d => ({ id: d.id, name: t(d.cs.name, d.en.name) }));
  // One drill a swim (b24, swim coach 2026-11-26): its reps are all the same
  // drill, 50 m of it each, so a beginner learns one thing at a time. A drill
  // is technique at an easy effort: no pace target (`drill`, not `free`, which
  // marks an all-out effort); its 75 % of CSS (about 2:40 at a 2:00 CSS) only
  // for the minutes and the load. Each workout takes the next drill, so it
  // changes from workout to workout (audit pestrosti 2026-11-30, chyba 7).
  const drills = (count, from = 0) => {
    const drill = DRILLS[from % DRILLS.length];
    return rep(count, [{ ...swim(50, 75, drill.name), drill: true, drillId: drill.id }, rest(20)]);
  };
  const sw = props => buildWorkout({ sport: "swim", sourceName: "Aurin", ...props });
  const out = [];
  const add = (key, system, levels, name, structureOf, desc, tags = []) => levels.forEach((level, index) => {
    const structure = structureOf(level, out.length);
    out.push(sw({ id: `${key}-${level.join("x")}`, name: name(level), system, structure, family: key, level: index + 1, tags: ["aurin-original", key, ...tags], description: desc }));
  });

  // First lengths: for someone who cannot swim 400 m without stopping yet.
  add("swim-first", "endurance", [[8, 25], [10, 25], [12, 25], [8, 50], [10, 50], [6, 100]],
    ([r, m]) => t(`První délky ${r}×${m} m`, `First lengths ${r}×${m} m`),
    ([r, m]) => [swim(50, 84, t("rozplavání, klidně s pauzou", "warm-up, stop when you need")), set(r, m, 86, m >= 100 ? 40 : 30, t("klidně, dýchej do vody", "easy, breathe out into the water")), swim(50, 82, t("vyplavání", "cool-down"))],
    t("Krátké délky s dlouhou pauzou: zvykneš si na dýchání a souvislé plavání bez únavy.", "Short lengths with long rests: you get used to breathing and swimming without stopping."), ["beginner"]);
  // Technique: drills, then easy swimming that uses them.
  add("swim-technique", "endurance", [[4, 4], [6, 4], [8, 6]],
    ([d, r]) => t(`Technika ${d}×50 drily`, `Technique ${d}×50 drills`),
    ([d, r], at) => [...WU, drills(d, at), set(r, 100, 91, 20, t("plynule, mysli na drily", "smooth, think of the drills")), ...CD],
    t("Drily na polohu těla, záběr a dýchání, pak plavání, kde je zkusíš použít.", "Drills for body position, the catch and breathing, then swimming where you use them."), ["technique"]);
  // Endurance: long repeats a little slower than CSS.
  add("swim-endurance", "endurance", [[3, 300], [4, 300], [3, 400], [4, 400], [2, 800], [3, 600], [4, 600], [5, 600]],
    ([r, m]) => t(`Vytrvalost ${r}×${m} m`, `Endurance ${r}×${m} m`),
    ([r, m], at) => [...WU, drills(2, at), set(r, m, 93, 30, t("plynule, stejné tempo", "steady, even pace")), ...CD],
    t("Delší úseky o kus pomaleji než prahové tempo: vytrvalost a stejnoměrné tempo.", "Longer repeats a little slower than threshold pace: endurance and even pacing."));
  // CSS: threshold repeats with short rests.
  add("swim-css", "threshold", [[6, 100], [8, 100], [10, 100], [4, 200], [5, 200], [6, 200], [3, 400], [12, 100], [8, 200], [5, 400]],
    ([r, m]) => t(`Práh ${r}×${m} m`, `Threshold ${r}×${m} m`),
    ([r, m], at) => [...WU, drills(2, at), set(r, m, 100, m >= 400 ? 30 : m >= 200 ? 20 : 15, t("prahové tempo (CSS)", "threshold pace (CSS)")), swim(200, 86, t("volně, piškot (ne při bolesti ramene)", "easy, pull buoy (not with a sore shoulder)")), ...CD],
    t("Úseky v prahovém tempu s krátkou pauzou: naučí tě držet rychlost i unavený.", "Repeats at threshold pace with short rests teach you to hold speed when tired."), ["css"]);
  // Speed: short fast repeats with full rests.
  add("swim-speed", "vo2max", [[8, 50], [10, 50], [12, 50], [6, 100], [8, 100], [16, 50], [12, 100]],
    ([r, m]) => t(`Rychlost ${r}×${m} m`, `Speed ${r}×${m} m`),
    ([r, m], at) => [...WU, drills(2, at), set(r, m, 106, m >= 100 ? 40 : 25, t("rychle, technika drží", "fast, keep your technique")), swim(200, 86, t("volně", "easy")), ...CD],
    t("Krátké rychlé úseky s delší pauzou: rychlost bez rozpadlé techniky.", "Short fast repeats with longer rests: speed without losing technique."));
  add("swim-sprint", "sprint", [[6, 25], [8, 25], [10, 25]],
    ([r, m]) => t(`Sprinty ${r}×${m} m`, `Sprints ${r}×${m} m`),
    ([r, m], at) => [...WU, drills(2, at), set(r, m, 115, 45, t("naplno", "all out")), swim(200, 86, t("volně", "easy")), ...CD],
    t("Krátké sprinty s plnou pauzou: síla záběru a rychlost.", "Short sprints with full rests: a stronger catch and speed."));
  // Recovery: easy swimming, partly with a pull buoy.
  add("swim-recovery", "recovery", [[600], [800], [1000], [1200], [1500], [1800]],
    ([m]) => t(`Volné plavání ${m} m`, `Easy swim ${m} m`),
    ([m]) => [swim(m / 2, 84, t("volně", "easy")), swim(m / 2, 84, t("volně, piškot (ne při bolesti ramene)", "easy, pull buoy (not with a sore shoulder)"))],
    t("Lehké plavání: uvolní ramena a záda po náročnějších dnech.", "Easy swimming loosens shoulders and back after harder days."), ["recovery"]);
  // Continuous swims: the goal of the swim plans ("400 m without stopping", "1,500 m").
  // 2–4 km: the long swim of the open-water race plan (about 80 % of the race).
  add("swim-continuous", "endurance", [[300], [400], [600], [800], [1000], [1200], [1500], [2000], [2500], [3000], [4000]],
    ([m]) => t(`Souvisle ${m} m`, `Continuous ${m} m`),
    ([m]) => [swim(100, 84, t("rozplavání, volně", "warm-up, easy")), swim(m, 90, t("souvisle, klidné tempo, pravidelný dech", "without stopping, an easy pace, steady breathing")), swim(100, 82, t("vyplavání", "cool-down"))],
    t("Souvislé plavání bez zastavení: klidné tempo, které vydržíš celou vzdálenost.", "Swimming without stopping: an easy pace you can hold for the whole distance."), ["continuous"]);
  // Open water practice: goes by time outside (workout-model.js adaptStructure).
  add("swim-open-water", "endurance", [[1000], [1500], [2000], [3000]],
    ([m]) => t(`Volná voda ≈ ${m} m`, `Open water ≈ ${m} m`),
    ([m]) => { const sight = m <= 1000 ? 3 : 6; return [swim(200, 86, t("rozplavání, zvykni si na vodu", "warm-up, get used to the water")), rep(sight, [swim(50, 96, t("podívej se dopředu každých 6 záběrů", "look ahead every 6 strokes")), swim(50, 88, t("volně", "easy"))]), swim(m - 300 - sight * 100, 95, t("plynule v závodním úsilí", "steady at race effort")), swim(100, 84, t("vyplavání", "cool-down"))]; },
    t("Orientace ve vodě a plynulé tempo jako v závodě. Nikdy neplav sám.", "Sighting and a steady race effort. Never swim alone."), ["open-water"]);
  // Sighting in the pool: a look ahead every 25 m and turns without pushing
  // off the wall, as in open water, where poor sighting adds 3–12 % to the
  // distance (open-water race plan).
  add("swim-sighting", "endurance", [[4, 200], [4, 300], [4, 400], [3, 600]],
    ([r, m]) => t(`Orientace ${r}×${m} m`, `Sighting ${r}×${m} m`),
    ([r, m], at) => [...WU, drills(2, at), set(r, m, 95, 20, t("každých 25 m se podívej dopředu, obrátka bez odrazu", "look ahead every 25 m, turn without pushing off")), swim(200, 86, t("volně", "easy")), ...CD],
    t("Orientace jako ve volné vodě: pohled dopředu bez ztráty rytmu a obrátky bez odrazu od stěny.", "Sighting as in open water: a look ahead without losing your rhythm and turns without pushing off the wall."), ["open-water"]);
  return out;
}

export const SWIMMING_WORKOUTS = catalog(cs => cs);
export const SWIMMING_WORKOUTS_EN = catalog((cs, en) => en);
