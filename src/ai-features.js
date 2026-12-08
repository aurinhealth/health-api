// Every AI feature, the `feature` a caller gives callOpenAI (coach-assistant.js),
// in one place: its Czech name in the owner's daily report (ops-report.js),
// whether it is food (the nutrition safety line, no language note) and whether
// it runs without Aurin Pro once the paywall is on (subscription.js). The coach
// chat is the one feature the daily guard leaves out (ai-usage.js).
// Settings → Aurin Pro in the app lists technique as free (Petr, 7 Nov 2026).
// trial: runs without Pro while the month's free photos last (food-photo-trial.js).
export const COACH_CHAT_FEATURE = "assistant";
// The check of a coach answer before the athlete sees it (coach-checker.js):
// part of the chat, so the daily guard leaves it out too.
export const COACH_CHECK_FEATURE = "coach-check";
export const AI_FEATURES = {
  [COACH_CHAT_FEATURE]: { name: "chat s koučem" },
  "screen-text": { name: "věty kouče na obrazovkách" },
  [COACH_CHECK_FEATURE]: { name: "kontrola odpovědi kouče" },
  reflection: { name: "poznámka po tréninku" },
  "coach-notes": { name: "poznámky kouče" },
  "memory-translate": { name: "překlad toho, co si kouč pamatuje" },
  "week-revision": { name: "revize týdne" },
  "week-plan": { name: "plán týdne" },
  "day-review": { name: "revize dne" },
  "workout-pick": { name: "výběr tréninku dne" },
  "workout-compose": { name: "sestavení tréninku dne" },
  "workout-describe": { name: "popis vlastního tréninku" },
  "workout-edit": { name: "úprava tréninku z knihovny koučem" },
  "session-change": { name: "úprava tréninku slovy" },
  "gym-adjust": { name: "úprava posilovny slovy" },
  "gym-compose": { name: "trénink do posilovny od kouče" },
  "gym-equipment": { name: "vybavení posilovny" },
  "form-review": { name: "kontrola techniky" },
  technique: { name: "technika cviku", free: true },
  "food-photo": { name: "jídlo z fotky", food: true, trial: true },
  "food-lookup": { name: "dohledání potraviny", food: true },
  "food-sentence": { name: "jídlo větou", food: true },
  barcode: { name: "čárový kód", food: true }
};
export const isFoodFeature = feature => AI_FEATURES[feature]?.food === true;
export const isTrialFeature = feature => AI_FEATURES[feature]?.trial === true;
export const isFreeFeature = feature => AI_FEATURES[feature]?.free === true;
export const featureName = feature => AI_FEATURES[feature]?.name || feature;
