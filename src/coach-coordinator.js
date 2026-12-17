const n = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

const evidence = [
  { id: "acsm-resistance-2026", label: "ACSM resistance-training evidence review", url: "https://acsm.org/resistance-training-guidelines-update-2026/" },
  { id: "issn-protein-2017", label: "ISSN protein and exercise position stand", url: "https://pubmed.ncbi.nlm.nih.gov/28642676/" },
  { id: "issn-timing-2017", label: "ISSN nutrient-timing position stand", url: "https://pubmed.ncbi.nlm.nih.gov/28919842/" },
  { id: "acsm-nutrition-2016", label: "ACSM nutrition and athletic performance position", url: "https://pubmed.ncbi.nlm.nih.gov/26891166/" }
];

// The coordinator is deliberately deterministic: specialist advice stays
// inspectable, and the common plan can never hide a safety or scheduling trade-off.
export function buildCoachTeam({ context = {}, nutrition = {}, food = {}, adaptive = null } = {}) {
  const recovery = adaptive?.recovery?.score ?? null;
  const legs = adaptive?.legReadiness ?? null;
  const ride = context?.cycling?.nextRide || null;
  const strength = context?.strength?.plannedWorkout || null;
  const keyRide = Boolean(ride && (ride.intensity || n(ride.durationHours) >= 2.5));
  const lowRecovery = recovery != null && recovery < 55;
  const protectLegs = Boolean(adaptive?.protectLegs || lowRecovery || (legs != null && legs < 70));
  const strengthVolume = n(adaptive?.strengthVolumeModifier, 1);
  const protein = n(nutrition?.macros?.proteinGrams ?? nutrition?.macros?.protein_g);
  const carbs = n(nutrition?.macros?.carbsGrams ?? nutrition?.macros?.carbs_g);
  const remaining = adaptive?.nutrition?.remaining || food?.remaining || {};
  const conflicts = [];

  if (lowRecovery) conflicts.push({
    rule: "recovery_guardrail",
    winner: "coordinator",
    resolution: "Nezařazovat další vysokou intenzitu; cyklistiku i gym změnit na recovery variantu."
  });
  if (keyRide && strength) conflicts.push({
    rule: "key_endurance_session_protects_legs",
    winner: "cycling",
    resolution: "Klíčová jízda má přednost; gym ponechat jen jako upper body / techniku, bez těžkého lower-body objemu."
  });
  if (keyRide && protein > 0 && carbs > 0) conflicts.push({
    rule: "fuel_before_deficit",
    winner: "nutrition",
    resolution: "Palivo pro klíčovou jízdu je součást denního cíle; deficit se neprohlubuje vynecháním sacharidů pro výkon."
  });

  const cyclingRecommendation = !ride
    ? "Dnes není plánovaná jízda; nepřidávej náhradní intenzitu jen kvůli objemu."
    : lowRecovery
      ? "Zvol recovery jízdu nebo volno; intervaly a dlouhou jízdu odlož."
      : keyRide
        ? `Chraň klíčovou jízdu „${ride.name || "cyklistický trénink"}“: ${ride.intensity ? "kvalita" : "vytrvalost"} je dnešní hlavní stimul.`
        : "Jízdu drž podle plánu v aerobní intenzitě; kvalitu nepřidávej bez důvodu.";
  const strengthRecommendation = !strength
    ? "Dnes není silový plán; místo náhodného objemu preferuj mobilitu a připravenost na další jednotku."
    : lowRecovery
      ? "Silový trénink zkrať nebo vynech; žádné série do selhání."
      : protectLegs
        ? `Gym je podpůrný: upper body, core nebo technika; lower-body objem stáhni na ${Math.round(strengthVolume * 100)} %.`
        : `Standardní silový stimul je povolen; progres jen při čisté technice a kontrolovaném RPE.`;
  const nutritionRecommendation = keyRide
    ? `Priorita je dostupnost energie pro jízdu: cíl ${nutrition?.calorieTarget ?? "—"} kcal, protein ${protein || "—"} g, sacharidy ${carbs || "—"} g; fueling neodečítej jako „selhání diety“.`
    : `Drž denní cíl ${nutrition?.calorieTarget ?? "—"} kcal a protein ${protein || "—"} g; příjem rozlož do jídel kolem tréninku.`;

  const priorities = [];
  if (lowRecovery) priorities.push("Regenerace a bezpečnost mají dnes přednost před výkonem i deficitem.");
  else if (keyRide) priorities.push("Klíčová cyklistická jednotka je hlavní stimul dne.");
  else if (strength) priorities.push("Silový trénink je hlavní stimul dne.");
  else priorities.push("Udržuj regeneraci, pravidelný příjem bílkovin a připravenost na další plán.");
  if (n(remaining.protein_g) >= 30) priorities.push(`Doplň alespoň ${Math.round(n(remaining.protein_g))} g zbývajícího proteinu.`);
  if (keyRide && nutrition?.fueling?.plannedRide?.carbsDuringRideGrams) priorities.push(`Na jízdu připrav ${nutrition.fueling.plannedRide.carbsDuringRideGrams} g sacharidů během výkonu.`);

  return {
    model: "coordinated-specialist-team-v1",
    coordinator: {
      role: "Výkonnostní koordinátor",
      decisionOrder: ["bezpečnost a regenerace", "klíčový vytrvalostní stimul", "silový stimul", "palivo a regenerace", "dlouhodobý deficit"],
      summary: priorities[0],
      priorities,
      constraints: { lowRecovery, protectLegs, keyRide, strengthVolumeModifier: strengthVolume },
      conflicts
    },
    advisors: [
      { id: "cycling", role: "Cyklistický trenér", specialty: "vytrvalostní výkon a periodizace", recommendation: cyclingRecommendation, confidence: ride ? "high" : "medium", evidence: ["acsm-nutrition-2016", "issn-timing-2017"] },
      { id: "strength", role: "Silový trenér", specialty: "síla, hypertrofie a řízení únavy", recommendation: strengthRecommendation, confidence: strength ? "high" : "medium", evidence: ["acsm-resistance-2026", "issn-protein-2017"] },
      { id: "nutrition", role: "Sportovní nutriční expert", specialty: "výkonové palivo, regenerace a tělesná kompozice", recommendation: nutritionRecommendation, confidence: nutrition?.calorieTarget ? "high" : "medium", evidence: ["acsm-nutrition-2016", "issn-protein-2017", "issn-timing-2017"] }
    ],
    evidence
  };
}
