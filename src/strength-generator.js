// The athlete's equipment (onboarding.js trainingSetup): the whole gym, own
// stations chosen in the app (equipment "custom" with the station ids), only
// dumbbells or the body weight.
// The whole gym ("gym", also the default) is METAGYM Kutná Hora; exercises for
// the equipment of other gyms need the athlete's own stations.
export function fitsEquipment(name,setup){const equipment=typeof setup==='string'?setup:setup?.equipment;if(!equipment||equipment==='gym')return availableInGym(name);const allowed=(equipment==='custom'||equipment==='home')&&Array.isArray(setup?.stations)&&setup.stations.length?[...setup.stations,'floor_mats']:equipment==='dumbbells'?['dumbbells','adjustable_bench','floor_mats']:['floor_mats'];return stationsFit(name,id=>allowed.includes(id));}
import { assignIntensities } from './gym-intensity.js';
import { L, isImperial, kgToLb } from './lang.js';
import { DELOAD, HELD_NAME } from './gym-words.js';
import { estimateStartingLoad, resolveLoad, progressionDecision, priorMuscleSets, EXERCISE_INTELLIGENCE } from "./strength-intelligence.js";
import { HARD_LEG_SETS } from "./week-planner.js";
import { normalizeExerciseName, exerciseAliases } from "./strength-normalization.js";
import { painAreas } from './pain-words.js';
import { withoutDisliked } from './exercise-feedback.js';
import { isIntensity } from "./strength-context.js";
import { availableAt as availableInGym, stationsFit, hasKnownStations, EXERCISE_STATIONS, stationExercises, stationName } from "./gym-equipment.js";
// A catalog exercise of any gym the app knows (Kutná Hora or the usual
// equipment of others); fitsEquipment then keeps what the athlete's gym has.
const availableAt = hasKnownStations;
import { sportMuscleLoad, strengthCoverage } from './strength-balance.js';
import { trainingStatus } from './training-status.js';
import { primaryNights, shortNight } from './readiness.js';
import { configureStrengthCoaching, estimateStrengthTiming } from './strength-timing.js';
import { cardioFor, fitCardio, planRoutines, routinesFor, routineSize } from './stretching.js';

const DEFAULT_EXECUTION = "BILATERAL";

const EXERCISES = {
  "Wall Push-Up": {"pattern": "push", "muscle": "chest", "unilateral": false, "sets": 2, "reps": "8–15", "baseKg": 0, "warmup": false, "note": "Klik o zeď. Nevystrkuj bradu.", "fatigue": 0.25},
  "Prone W Raise": {"pattern": "pull", "muscle": "back", "unilateral": false, "sets": 2, "reps": "8–12", "baseKg": 0, "warmup": false, "note": "Zvedání paží do W vleže na břiše. Nezakláněj hlavu.", "fatigue": 0.25},
  "Prone Lat Pull": {"pattern": "pull_vertical", "muscle": "back", "unilateral": false, "sets": 2, "reps": "8–12", "baseKg": 0, "warmup": false, "note": "Stahování loktů vleže na břiše. Neprohýbej se v bedrech.", "fatigue": 0.3},
  "Reverse Snow Angel": {"pattern": "pull", "muscle": "back", "unilateral": false, "sets": 2, "reps": "6–10", "baseKg": 0, "warmup": false, "note": "Obrácený anděl vleže na břiše. Nezvedej hrudník švihem.", "fatigue": 0.3},
  "Bent-Knee Pike Push-Up": {"pattern": "push_vertical", "muscle": "shoulders", "unilateral": false, "sets": 2, "reps": "4–8", "baseKg": 0, "warmup": false, "note": "Klik s boky nahoře a pokrčenými koleny. Nepřenášej váhu na hlavu.", "fatigue": 0.65},
  "Self-Resisted Biceps Curl": {"pattern": "biceps", "muscle": "biceps", "unilateral": true, "sets": 2, "reps": "8–12", "baseKg": 0, "warmup": false, "note": "Bicepsový zdvih proti odporu druhé ruky. Neohýbej zápěstí.", "fatigue": 0.3},
  "Close-Grip Wall Push-Up": {"pattern": "triceps", "muscle": "triceps", "unilateral": false, "sets": 2, "reps": "8–15", "baseKg": 0, "warmup": false, "note": "Úzký klik o zeď. Neroztahuj lokty do stran.", "fatigue": 0.25},
  "Hamstring Bridge": {"pattern": "hamstring", "muscle": "hamstrings", "unilateral": false, "sets": 2, "reps": "8–12", "baseKg": 0, "warmup": false, "note": "Most s oporou o paty. Nezvedej pánev prohnutím zad.", "fatigue": 0.4},
  "Hamstring Bridge Walkout": {"pattern": "hamstring", "muscle": "hamstrings", "unilateral": false, "sets": 2, "reps": "4–8", "baseKg": 0, "warmup": false, "note": "Kroky patami v mostu. Nenech pánev klesat na jednu stranu.", "fatigue": 0.55},
  "Bodyweight Hip Hinge": {"pattern": "hinge", "muscle": "hamstrings", "unilateral": false, "sets": 2, "reps": "10–15", "baseKg": 0, "warmup": false, "note": "Předklon z kyčlí bez zátěže. Nezakulacuj záda.", "fatigue": 0.25},
  "Bodyweight Reverse Lunge": {"pattern": "lunge", "muscle": "glutes", "unilateral": true, "sets": 2, "reps": "6–10", "baseKg": 0, "warmup": false, "note": "Výpad vzad bez zátěže. Přední koleno nenech padat dovnitř.", "fatigue": 0.5},
  "Squat to Calf Raise": {"pattern": "quad", "muscle": "quads", "unilateral": false, "sets": 2, "reps": "8–12", "baseKg": 0, "warmup": false, "note": "Dřep s výponem. Neodrážej se do výskoku.", "fatigue": 0.45},
  "Dead Bug Heel Tap": {"pattern": "core", "muscle": "core", "unilateral": false, "sets": 2, "reps": "6–10", "baseKg": 0, "warmup": false, "note": "Střídavé doteky patou vleže. Nenech bedra odlepit od podložky.", "fatigue": 0.25},
  "Quadruped Shoulder Tap": {"pattern": "anti_rotation", "muscle": "core", "unilateral": false, "sets": 2, "reps": "6–10", "baseKg": 0, "warmup": false, "note": "Doteky ramen na všech čtyřech. Neotáčej pánev.", "fatigue": 0.3},
  "Bodyweight Split Squat": {"pattern": "unilateral_quad", "muscle": "quads", "unilateral": true, "sets": 2, "reps": "6–10", "baseKg": 0, "warmup": false, "note": "Dřep ve výpadu bez zátěže. Přední koleno směřuj za špičkou.", "fatigue": 0.45},
  "Prone Y Raise": {"pattern": "rear_delt", "muscle": "traps", "unilateral": false, "sets": 2, "reps": "8–12", "baseKg": 0, "warmup": false, "note": "Zvedání paží do Y vleže na břiše. Nezakláněj hlavu.", "fatigue": 0.25},
  "Side-Lying Shoulder Abduction": {"pattern": "lateral_raise", "muscle": "side_delts", "unilateral": true, "sets": 2, "reps": "10–15", "baseKg": 0, "warmup": false, "note": "Upažování vleže na boku bez zátěže. Nepřetáčej trup dozadu.", "fatigue": 0.25},
  "Quadruped Palm Lift": {"pattern": "wrist_flexion", "muscle": "forearms", "unilateral": false, "sets": 2, "reps": "6–10", "baseKg": 0, "warmup": false, "note": "Zvedání dlaní na všech čtyřech. Nepřenášej celou váhu na konečky prstů.", "fatigue": 0.25},
  'Dead Bug': {pattern:'core',muscle:'core',sets:2,reps:'8–12',baseKg:0,warmup:false,note:'Počet opakování na stranu; kontrolovaný pohyb',fatigue:.3},
  'Push-Up': {pattern:'push',muscle:'chest',sets:2,reps:'6–12',baseKg:0,warmup:false,note:'Vlastní váha; podle potřeby opři ruce o vyšší plochu',fatigue:.6},
  'Bodyweight Squat': {pattern:'quad',muscle:'quads',sets:2,reps:'10–15',baseKg:0,warmup:false,note:'Vlastní váha; pohyb bez bolesti',fatigue:.6},
  'Glute Bridge': {pattern:'hinge',muscle:'glutes',sets:2,reps:'10–15',baseKg:0,warmup:false,note:'Vlastní váha',fatigue:.5},
  "Dumbbell Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "6–10", baseKg: 16, warmup: true, note: "Hlavní tlak; kg = 1 jednoručka", fatigue: 1.0 },
  "Seated Cable Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "6–10", baseKg: 20, warmup: true, note: "Hlavní tah; kg = celková zátěž stroje", fatigue: 1.0 },
  "Seated Dumbbell Shoulder Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "6–10", baseKg: 10, warmup: true, note: "Volné váhy; kg = 1 jednoručka", fatigue: 0.9 },
  "Leg Press": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "6–10", baseKg: 145, warmup: true, note: "Hlavní cvik; kg = celková zátěž stroje", fatigue: 1.35 },
  "Lying Leg Curl": { pattern: "hamstring", muscle: "hamstrings", unilateral: true, sets: 3, reps: "8–15", baseKg: 40, warmup: false, note: "Hamstringy; kg = zátěž na jednu stranu", fatigue: 0.85 },
  "Cable Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "8–15", baseKg: 15, warmup: false, note: "Biceps; kg = váha na kladce", fatigue: 0.45 },
  "Dumbbell Curl": { pattern: "biceps", muscle: "biceps", unilateral: true, sets: 3, reps: "8–15", baseKg: 10, warmup: false, note: "Biceps; kg = 1 jednoručka", fatigue: 0.45 },
  "Hammer Curl": { pattern: "biceps", muscle: "biceps", unilateral: true, sets: 3, reps: "8–15", baseKg: 10, warmup: false, note: "Biceps; kg = 1 jednoručka", fatigue: 0.45 },
  "Rope Triceps Pushdown": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "8–15", baseKg: 15, warmup: false, note: "Triceps; kg = váha na kladce", fatigue: 0.45 },
  "Machine Crunch": { pattern: "trunk_flexion", muscle: "core", unilateral: false, sets: 3, reps: "10–15", baseKg: 30, warmup: false, note: "Břicho; sklapovačky vsedě na stroji, kg = celková zátěž stroje", fatigue: 0.35 },
  "Machine Chest Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 42.5, warmup: true, note: "Hrudník; stroj", fatigue: 0.95 },
  "Machine Shoulder Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "8–12", baseKg: 10, warmup: true, note: "Ramena; stroj", fatigue: 0.9 },
  "Lat Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 45, warmup: true, note: "Laty; kladka shora", fatigue: 0.9 },
  "Standing Machine Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 40, warmup: true, note: "Záda; standing rowing machine", fatigue: 0.95 },
  "Pendulum Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "6–10", baseKg: 35, warmup: true, note: "Kvadricepsy; pendulum squat", fatigue: 1.3 },
  "Leg Extension": { pattern: "quad", muscle: "quads", unilateral: true, sets: 2, reps: "10–15", baseKg: 45, warmup: false, note: "Kvadricepsy; ideálně jednostranně", fatigue: 0.65 },
  "Hip Thrust Machine": { pattern: "hip_extension", muscle: "glutes", unilateral: false, sets: 3, reps: "6–12", baseKg: 40, warmup: true, note: "Hýždě; hip thrust", fatigue: 1.0 },
  "Dumbbell Romanian Deadlift": { pattern: "hinge", muscle: "hamstrings", unilateral: false, sets: 3, reps: "8–12", baseKg: 27.5, warmup: true, note: "Hamstringy/hýždě; kg = 1 jednoručka", fatigue: 1.0 },
  "Barbell Romanian Deadlift": { pattern: "hinge", muscle: "hamstrings", unilateral: false, sets: 3, reps: "6–10", baseKg: 70, warmup: true, note: "Hamstringy/hýždě; osa", fatigue: 1.1 },
  "Dumbbell Bulgarian Split Squat": { pattern: "unilateral_quad", muscle: "quads", unilateral: true, sets: 3, reps: "8–12", baseKg: 20, warmup: false, note: "Jednostranná síla; kg = 1 jednoručka", fatigue: 1.0 },
  "Hip Adduction Machine": { pattern: "adduction", muscle: "adductors", unilateral: false, sets: 2, reps: "15–20", baseKg: 40, warmup: false, note: "Adduktory; stroj", fatigue: 0.35 },
  "Hip Abduction Machine": { pattern: "abduction", muscle: "abductors", unilateral: false, sets: 2, reps: "15–20", baseKg: 40, warmup: false, note: "Abduktory; stroj", fatigue: 0.35 },
  "Pec Deck": { pattern: "horizontal_push", muscle: "chest", unilateral: false, sets: 3, reps: "10–15", baseKg: 40, warmup: false, note: "Hrudník; pec deck", fatigue: 0.55 },
  "Reverse Pec Deck": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 3, reps: "10–15", baseKg: 31, warmup: false, note: "Zadní delty; reverse pec deck", fatigue: 0.45 },
  "Cable Lateral Raise": { pattern: "lateral_raise", muscle: "side_delts", unilateral: true, sets: 3, reps: "10–15", baseKg: 10, warmup: false, note: "Boční delty; jednostranně na kladce", fatigue: 0.35 },
  "Cable Pullover": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 2, reps: "10–15", baseKg: 35, warmup: false, note: "Laty; kladka", fatigue: 0.45 },
  "Cable Rear Delt Fly": { pattern: "rear_delt", muscle: "rear_delts", unilateral: true, sets: 2, reps: "10–15", baseKg: 15, warmup: false, note: "Zadní delty; jednostranně na kladce", fatigue: 0.35 },
  "Pallof Press": { pattern: "anti_rotation", muscle: "core", unilateral: true, sets: 3, reps: "10–15", baseKg: 30, warmup: false, note: "Anti-rotace; jednostranně", fatigue: 0.3 },
  "Cable Woodchop": { pattern: "rotation", muscle: "core", unilateral: true, sets: 2, reps: "8–12", baseKg: 25, warmup: false, note: "Rotace; jednostranně", fatigue: 0.3 },
  "Back Extension": { pattern: "trunk_extension", muscle: "lower_back", unilateral: false, sets: 3, reps: "10–15", baseKg: 0, warmup: false, note: "Spodní záda a hýždě; záklon na římské lavici s rovnými zády, kg = přidaná zátěž", fatigue: 0.4 },
  "Standing Calf Raise": { pattern: "plantar_flexion", muscle: "calves", unilateral: false, sets: 3, reps: "10–20", baseKg: 50, warmup: false, note: "Lýtka; stroj", fatigue: 0.45 },
  "Cable Crunch": { pattern: "trunk_flexion", muscle: "core", unilateral: false, sets: 3, reps: "10–20", baseKg: 30, warmup: false, note: "Core; kladka", fatigue: 0.35 },
  "Barbell Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "5–8", baseKg: 50, warmup: true, note: "Hlavní tlak; benchpress s osou, kg = celá osa", fatigue: 1.05 },
  "Incline Dumbbell Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 14, warmup: true, note: "Horní hrudník; polohovací lavice 30°, kg = 1 jednoručka", fatigue: 0.95 },
  "Single-Arm Dumbbell Row": { pattern: "pull", muscle: "back", unilateral: true, sets: 3, reps: "8–12", baseKg: 22, warmup: false, note: "Záda; opora o lavici, kg = 1 jednoručka", fatigue: 0.8 },
  "Standing Machine Lateral Raise": { pattern: "lateral_raise", muscle: "side_delts", unilateral: false, sets: 3, reps: "10–15", baseKg: 20, warmup: false, note: "Boční ramena; stroj na roztahování ve stoje", fatigue: 0.4 },
  "Face Pull": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 3, reps: "12–15", baseKg: 20, warmup: false, note: "Zadní ramena a lopatky; lano na kladce", fatigue: 0.35 },
  "Overhead Cable Triceps Extension": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "10–15", baseKg: 15, warmup: false, note: "Triceps (dlouhá hlava); lano na kladce za hlavou", fatigue: 0.45 },
  "Goblet Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 20, warmup: false, note: "Dřep s jednoručkou na hrudi", fatigue: 0.9 },
  // Variations on the same METAGYM stations (added 2026-10-03).
  "Cable Glute Kickback": { pattern: "glute_kickback", muscle: "glutes", unilateral: true, sets: 3, reps: "10–15", baseKg: 10, warmup: false, note: "Hýždě; manžeta na kotníku, kladka dole, kg = váha na kladce", fatigue: 0.35 },
  "Cable Pull-Through": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "10–15", baseKg: 20, warmup: false, note: "Hýždě a hamstringy; lano mezi nohama, pohyb z kyčlí", fatigue: 0.5 },
  "Cable Hip Abduction": { pattern: "abduction", muscle: "abductors", unilateral: true, sets: 2, reps: "12–20", baseKg: 5, warmup: false, note: "Střední hýžďový sval; unožování ve stoje na kladce", fatigue: 0.3 },
  "Barbell Hip Thrust": { pattern: "hip_extension", muscle: "glutes", unilateral: false, sets: 3, reps: "8–12", baseKg: 60, warmup: true, note: "Hýždě; záda o polohovací lavici, osa přes pánev s podložkou, kg = celá osa", fatigue: 1.0 },
  "Dumbbell Reverse Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Hýždě a stehna; výpad vzad, kg = 1 jednoručka", fatigue: 0.9 },
  "Dumbbell Step-Up": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Hýždě a stehna; výstupy na polohovací lavici, kg = 1 jednoručka", fatigue: 0.85 },
  "Single-Leg Dumbbell Romanian Deadlift": { pattern: "hinge", muscle: "hamstrings", unilateral: true, sets: 3, reps: "8–12", baseKg: 12.5, warmup: false, note: "Hamstringy a hýždě, stabilita; kg = 1 jednoručka", fatigue: 0.8 },
  "Dumbbell Sumo Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "10–12", baseKg: 20, warmup: false, note: "Široký dřep s jednoručkou; vnitřní stehna a hýždě", fatigue: 0.85 },
  "High-Foot Leg Press": { pattern: "glute_press", muscle: "glutes", unilateral: false, sets: 3, reps: "8–12", baseKg: 120, warmup: true, note: "Hýždě; chodidla vysoko a šířeji na plošině, kg = celková zátěž stroje", fatigue: 1.2 },
  "Forward-Leaning Hip Abduction Machine": { pattern: "abduction", muscle: "glutes", unilateral: false, sets: 2, reps: "12–20", baseKg: 50, warmup: false, note: "Hýždě; v předklonu na kraji sedáku", fatigue: 0.35 },
  "Glute-Focused Back Extension": { pattern: "hip_extension", muscle: "glutes", unilateral: false, sets: 3, reps: "12–15", baseKg: 10, warmup: false, note: "Hýždě; Roman chair s kulatými zády, tlak pánví do opěrky", fatigue: 0.45 },
  "Cable Fly": { pattern: "horizontal_push", muscle: "chest", unilateral: false, sets: 3, reps: "10–15", baseKg: 10, warmup: false, note: "Hrudník; rozpažování na kladkách, kg = jedna strana", fatigue: 0.5 },
  "Low-to-High Cable Fly": { pattern: "horizontal_push", muscle: "chest", unilateral: false, sets: 3, reps: "12–15", baseKg: 7.5, warmup: false, note: "Horní hrudník; kladky dole, tah šikmo nahoru, kg = jedna strana", fatigue: 0.45 },
  "Single-Arm Cable Row": { pattern: "pull", muscle: "back", unilateral: true, sets: 3, reps: "10–12", baseKg: 20, warmup: false, note: "Záda; přítah jednoruč na kladce", fatigue: 0.6 },
  "Close-Grip Lat Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 45, warmup: true, note: "Laty; úzký neutrální úchop", fatigue: 0.85, variantOf: "Lat Pulldown", grip: true },
  "Wide-Grip Seated Cable Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "10–12", baseKg: 35, warmup: true, note: "Horní záda a zadní ramena; široký úchop, lokty do stran", fatigue: 0.8, variantOf: "Seated Cable Row", grip: true },
  "Barbell Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "6–10", baseKg: 50, warmup: true, note: "Záda; přítah osy v předklonu, kg = celá osa", fatigue: 1.05 },
  "Dumbbell Lateral Raise": { pattern: "lateral_raise", muscle: "side_delts", unilateral: false, sets: 3, reps: "12–15", baseKg: 6, warmup: false, note: "Boční ramena; kg = 1 jednoručka", fatigue: 0.35 },
  "Arnold Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Ramena; rotace dlaní, sed na polohovací lavici, kg = 1 jednoručka", fatigue: 0.85 },
  "Dumbbell Rear Delt Fly": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 3, reps: "12–15", baseKg: 5, warmup: false, note: "Zadní ramena; hrudník opřený o šikmou lavici, kg = 1 jednoručka", fatigue: 0.35 },
  "Incline Dumbbell Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "10–12", baseKg: 8, warmup: false, note: "Biceps (dlouhá hlava); šikmá lavice, kg = 1 jednoručka", fatigue: 0.45 },
  "Cable Rope Hammer Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "10–15", baseKg: 15, warmup: false, note: "Biceps a brachialis; lano na kladce", fatigue: 0.45 },
  "Cable Triceps Kickback": { pattern: "triceps", muscle: "triceps", unilateral: true, sets: 3, reps: "12–15", baseKg: 5, warmup: false, note: "Triceps; jednoruč v předklonu na kladce", fatigue: 0.35 },
  "Overhead Dumbbell Triceps Extension": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "10–12", baseKg: 15, warmup: false, note: "Triceps (dlouhá hlava); jedna jednoručka oběma rukama za hlavou", fatigue: 0.45 },
  "Single-Leg Calf Raise": { pattern: "plantar_flexion", muscle: "calves", unilateral: true, sets: 3, reps: "10–15", baseKg: 10, warmup: false, note: "Lýtka; jednonož s jednoručkou, opora rukou", fatigue: 0.35 },
  "Barbell Back Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "5–8", baseKg: 60, warmup: true, note: "Dřep s osou v kleci; kg = celá osa", fatigue: 1.4 },
  "Barbell Front Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "6–8", baseKg: 45, warmup: true, note: "Čelní dřep s osou v kleci; kg = celá osa", fatigue: 1.3 },
  "Smith Machine Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 50, warmup: true, note: "Dřep na Smith stroji; kg = kotouče + osa Smithu", fatigue: 1.2 },
  "Smith Machine Split Squat": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 30, warmup: false, note: "Hýždě a stehna; bulharský dřep na Smithu, zadní noha na lavici, kg = kotouče + osa", fatigue: 0.95 },
  "Smith Machine Hip Thrust": { pattern: "hip_extension", muscle: "glutes", unilateral: false, sets: 3, reps: "8–12", baseKg: 60, warmup: true, note: "Hýždě; hip thrust pod osou Smithu, záda o lavici, kg = kotouče + osa", fatigue: 1.0 },
  "Incline Smith Machine Press": { pattern: "horizontal_push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 40, warmup: true, note: "Horní hrudník; šikmá lavice pod Smithem, kg = kotouče + osa", fatigue: 0.95 },
  "Barbell Overhead Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "5–8", baseKg: 35, warmup: true, note: "Ramena; tlak osy nad hlavu ve stoje z klece, kg = celá osa", fatigue: 1.0 },
  // Forearms, traps and lower back (added 2026-10-05).
  "Dumbbell Wrist Curl": { pattern: "wrist_flexion", muscle: "forearms", unilateral: true, sets: 3, reps: "12–20", baseKg: 8, warmup: false, note: "Předloktí (flexory); předloktí na lavici, dlaně nahoru, kg = 1 jednoručka", fatigue: 0.25 },
  "Dumbbell Reverse Wrist Curl": { pattern: "wrist_extension", muscle: "forearms", unilateral: true, sets: 3, reps: "12–20", baseKg: 4, warmup: false, note: "Předloktí (extenzory); předloktí na lavici, dlaně dolů, kg = 1 jednoručka", fatigue: 0.25 },
  "Cable Reverse Curl": { pattern: "reverse_curl", muscle: "forearms", unilateral: false, sets: 3, reps: "10–15", baseKg: 12.5, warmup: false, note: "Předloktí a brachioradialis; nadhmat na rovné tyči, spodní kladka", fatigue: 0.3 },
  "Dumbbell Shrug": { pattern: "shrug", muscle: "traps", unilateral: false, sets: 3, reps: "10–15", baseKg: 24, warmup: false, note: "Trapézy; ramena nahoru k uším a výdrž, kg = 1 jednoručka", fatigue: 0.35 },
  "Barbell Shrug": { pattern: "shrug", muscle: "traps", unilateral: false, sets: 3, reps: "8–12", baseKg: 60, warmup: false, note: "Trapézy; osa z klece ve výšce stehen, kg = celá osa", fatigue: 0.45 },
  "Smith Machine Shrug": { pattern: "shrug", muscle: "traps", unilateral: false, sets: 3, reps: "10–15", baseKg: 50, warmup: false, note: "Trapézy; osa Smithu ve výšce stehen, kg = kotouče + osa", fatigue: 0.4 },
  "Cable Upright Row": { pattern: "upright_row", muscle: "traps", unilateral: false, sets: 3, reps: "10–15", baseKg: 20, warmup: false, note: "Trapézy a boční ramena; tyč na spodní kladce, lokty nejvýš do výšky ramen", fatigue: 0.4 },
  "Barbell Good Morning": { pattern: "hinge", muscle: "lower_back", unilateral: false, sets: 3, reps: "8–12", baseKg: 30, warmup: true, note: "Spodní záda a hamstringy; osa na zádech z klece, rovná záda, kg = celá osa", fatigue: 0.9 },
  // Equipment of other gyms and home gyms (gym-equipment.js OTHER_STATIONS,
  // added 2026-10-11): chosen only when the athlete marked the station.
  // Bodyweight work: kg = added weight. Assisted machines: kg = counterweight,
  // with no starting guess (it depends on the athlete's body weight).
  "Pull-Up": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "5–10", baseKg: 0, warmup: false, note: "Laty; shyby nadhmatem, kg = přidaná zátěž. Když nedáš 5 čistých opakování, zvol asistovaný stroj nebo gumu", fatigue: 0.9 },
  "Chin-Up": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "5–10", baseKg: 0, warmup: false, note: "Laty a biceps; shyby podhmatem na šířku ramen, kg = přidaná zátěž", fatigue: 0.9 },
  "Assisted Pull-Up": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "6–10", baseKg: null, warmup: false, note: "Laty; kg = protizávaží stroje, čím méně, tím těžší. Nastav ho tak, aby ti zbyla 2–3 opakování v rezervě", fatigue: 0.8 },
  "Hanging Leg Raise": { pattern: "trunk_flexion", muscle: "core", unilateral: false, sets: 3, reps: "8–12", baseKg: 0, warmup: false, note: "Břicho; ve visu na hrazdě bez švihu, s pokrčenými koleny je to lehčí", fatigue: 0.4 },
  "Dip": { pattern: "push", muscle: "triceps", unilateral: false, sets: 3, reps: "6–10", baseKg: 0, warmup: false, note: "Triceps a prsa; na bradlech, dolů jen tak hluboko, aby ramena nebolela, kg = přidaná zátěž", fatigue: 0.8 },
  "Assisted Dip": { pattern: "push", muscle: "triceps", unilateral: false, sets: 3, reps: "8–12", baseKg: null, warmup: false, note: "Triceps a prsa; kg = protizávaží stroje, čím méně, tím těžší", fatigue: 0.7 },
  "Kettlebell Swing": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "10–15", baseKg: 16, warmup: false, note: "Hýždě a zadní stehna; švih z kyčlí, ne z ramen, kg = kettlebell", fatigue: 0.7 },
  "EZ Bar Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "8–12", baseKg: 20, warmup: false, note: "Biceps; EZ osa ve stoje, kg = osa s kotouči", fatigue: 0.5 },
  // 21s: one set = 7 in the bottom half, 7 in the top half, 7 full, no rest;
  // the 21 is the set itself, so no gym goal changes it (ownReps).
  "EZ Bar 21s": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 2, reps: "21", ownReps: true, baseKg: 15, warmup: false, note: "Biceps; EZ osa ve stoje, 7× spodní polovina, 7× horní polovina, 7× celý pohyb bez pauzy, kg = osa s kotouči", fatigue: 0.55 },
  "EZ Bar Skull Crusher": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "8–12", baseKg: 20, warmup: false, note: "Triceps; vleže na lavici spouštíš EZ osu za čelo, kg = osa s kotouči", fatigue: 0.5 },
  "Preacher Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "8–12", baseKg: 15, warmup: false, note: "Biceps; Scottova lavice s EZ osou, dole lokty nepropínej švihem, kg = osa s kotouči", fatigue: 0.45 },
  "Band Pull-Apart": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 3, reps: "15–20", baseKg: null, warmup: false, note: "Zadní ramena a lopatky; roztahování gumy před hrudníkem, tuhost gumy podle síly", fatigue: 0.25 },
  "Hack Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 40, warmup: true, note: "Kvadricepsy; hack dřep na stroji, kg = kotouče na stroji", fatigue: 1.3 },
  "Seated Leg Curl": { pattern: "hamstring", muscle: "hamstrings", unilateral: false, sets: 3, reps: "10–15", baseKg: 35, warmup: false, note: "Hamstringy; zakopávání vsedě, kg = celková zátěž stroje", fatigue: 0.7 },
  "Glute Kickback Machine": { pattern: "glute_kickback", muscle: "glutes", unilateral: true, sets: 3, reps: "10–15", baseKg: 20, warmup: false, note: "Hýždě; zanožování na stroji, kg = zátěž na jednu stranu", fatigue: 0.4 },
  "Seated Calf Raise": { pattern: "plantar_flexion", muscle: "calves", unilateral: false, sets: 3, reps: "12–20", baseKg: 30, warmup: false, note: "Lýtka (hlavně šikmý sval lýtkový); vsedě s opěrkou na kolenou, kg = celková zátěž stroje", fatigue: 0.35 },
  "T-Bar Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 30, warmup: true, note: "Záda; přítah T-osy v předklonu s rovnými zády, kg = kotouče", fatigue: 1.0 },
  "Chest-Supported Machine Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 40, warmup: false, note: "Záda bez zátěže beder; hrudník opřený o opěrku, kg = celková zátěž stroje", fatigue: 0.8 },
  "TRX Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "8–15", baseKg: null, warmup: false, note: "Záda; přítahy v závěsném systému, čím víc vodorovně, tím těžší", fatigue: 0.6 },
  "Incline Barbell Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "6–10", baseKg: 40, warmup: true, note: "Horní hrudník; šikmá lavice s osou ve stojanu, kg = celá osa", fatigue: 1.0 },
  "Trap Bar Deadlift": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "5–8", baseKg: 60, warmup: true, note: "Hýždě, stehna a záda; mrtvý tah s trap barem, rovná záda, kg = osa s kotouči", fatigue: 1.35 },
  "Landmine Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: true, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Ramena a horní hrudník; jednoruč šikmo vzhůru, k ramenům šetrnější, kg = kotouče na konci osy", fatigue: 0.7 },
  "Medicine Ball Slam": { pattern: "slam", muscle: "core", unilateral: false, sets: 3, reps: "8–12", baseKg: 6, warmup: false, note: "Střed těla a výbušnost; medicinbal, který neskáče, kg = medicinbal", fatigue: 0.45 },
  "Box Step-Up": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 0, warmup: false, note: "Hýždě a stehna; výstupy na bednu do výšky kolena, kg = jednoručka v každé ruce (0 = vlastní váha)", fatigue: 0.7 },
  // Machines and cables (MoveKit names, own texts; added 2026-10-18). variantOf:
  // the same movement on another tool, one weight history with the main exercise.
  "Smith Machine Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "6–10", baseKg: 40, warmup: true, note: "Hrudník; rovná lavice pod osou Smithu, kg = kotouče + osa", fatigue: 1 },
  "Decline Smith Machine Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "6–10", baseKg: 40, warmup: true, note: "Spodní hrudník; lavice hlavou dolů pod Smithem, kg = kotouče + osa", fatigue: 1, variantOf: "Smith Machine Bench Press" },
  "Inverted Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "6–12", baseKg: 0, warmup: false, note: "Záda; přítahy vlastní vahy k ose Smithu, čím níž osa, tím těžší, kg = přidaná zátěž", fatigue: 0.6 },
  "Smith Machine Bent-Over Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 40, warmup: false, note: "Záda; přítah osy Smithu v předklonu, kg = kotouče + osa", fatigue: 0.95 },
  "Smith Machine Overhead Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "6–10", baseKg: 30, warmup: true, note: "Ramena; tlak osy Smithu nad hlavu ve stoje, kg = kotouče + osa", fatigue: 0.95 },
  "Seated Smith Machine Overhead Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "8–12", baseKg: 30, warmup: true, note: "Ramena; vsedě na lavici pod Smithem, kg = kotouče + osa", fatigue: 0.9, variantOf: "Smith Machine Overhead Press" },
  "Close-Grip Smith Machine Bench Press": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "6–10", baseKg: 35, warmup: false, note: "Triceps; úzký úchop pod Smithem, kg = kotouče + osa", fatigue: 0.8 },
  "Smith Machine Front Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "6–10", baseKg: 40, warmup: true, note: "Kvadricepsy; osa Smithu vpředu na ramenou, kg = kotouče + osa", fatigue: 1.2 },
  "Smith Machine Sumo Romanian Deadlift": { pattern: "hinge", muscle: "hamstrings", unilateral: false, sets: 3, reps: "8–12", baseKg: 40, warmup: true, note: "Zadní stehna, hýždě a vnitřní stehna; široký postoj u osy Smithu, kg = kotouče + osa", fatigue: 1 },
  "Smith Machine Calf Raise": { pattern: "plantar_flexion", muscle: "calves", unilateral: false, sets: 3, reps: "10–15", baseKg: 40, warmup: false, note: "Lýtka; výpony s osou Smithu na zádech, špičky na kotouči, kg = kotouče + osa", fatigue: 0.45, variantOf: "Standing Calf Raise" },
  "Smith Machine Reverse Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 20, warmup: false, note: "Hýždě a stehna; výpad vzad s osou Smithu na zádech, kg = kotouče + osa", fatigue: 0.9, variantOf: "Dumbbell Reverse Lunge" },
  "Smith Machine Romanian Deadlift": { pattern: "hinge", muscle: "hamstrings", unilateral: false, sets: 3, reps: "8–12", baseKg: 40, warmup: true, note: "Zadní stehna a hýždě; rumunský mrtvý tah u osy Smithu, kg = kotouče + osa", fatigue: 1, variantOf: "Barbell Romanian Deadlift" },
  "Barbell Reverse Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "6–10", baseKg: 30, warmup: false, note: "Hýždě a stehna; výpad vzad s osou na zádech, kg = kotouče + osa", fatigue: 1, variantOf: "Dumbbell Reverse Lunge" },
  "Landmine Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Přední stehna a hýždě; dřep s koncem osy landmine u hrudi, kg = kotouče na konci osy", fatigue: 0.9, variantOf: "Goblet Squat" },
  "Landmine Reverse Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Hýždě a stehna; výpad vzad s koncem osy landmine u hrudi, kg = kotouče na konci osy", fatigue: 0.8, variantOf: "Dumbbell Reverse Lunge" },
  "Landmine Rotation": { pattern: "rotation", muscle: "core", unilateral: true, sets: 2, reps: "8–12", baseKg: 5, warmup: false, note: "Rotace; konec osy landmine natažené ruce z boku na bok, kg = kotouče na konci osy", fatigue: 0.3, variantOf: "Cable Woodchop" },
  "Trap Bar Shrug": { pattern: "shrug", muscle: "traps", unilateral: false, sets: 3, reps: "8–12", baseKg: 60, warmup: false, note: "Trapézy; trap bar v rukou podél těla, kg = osa s kotouči", fatigue: 0.45, variantOf: "Barbell Shrug" },
  "Trap Bar Romanian Deadlift": { pattern: "hinge", muscle: "hamstrings", unilateral: false, sets: 3, reps: "6–10", baseKg: 50, warmup: true, note: "Zadní stehna a hýždě; rumunský mrtvý tah s trap barem, kolena jen lehce pokrčená, kg = osa s kotouči", fatigue: 1.05, variantOf: "Barbell Romanian Deadlift" },
  "Kettlebell Goblet Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 16, warmup: false, note: "Přední stehna a hýždě; dřep s kettlebellem u hrudi, kg = 1 kettlebell", fatigue: 0.9, variantOf: "Goblet Squat" },
  "Flat-Bench Cable Fly": { pattern: "horizontal_push", muscle: "chest", unilateral: false, sets: 3, reps: "10–15", baseKg: 7.5, warmup: false, note: "Hrudník; rozpažování vleže na lavici mezi kladkami, kg = jedna strana", fatigue: 0.5 },
  "Cable Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 15, warmup: false, note: "Hrudník; tlak vleže na lavici s madly ze spodních kladek, kg = jedna strana", fatigue: 0.8 },
  "Standing Cable Chest Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "10–15", baseKg: 15, warmup: false, note: "Hrudník; tlak ve stoje od kladek ve výšce hrudníku, kg = jedna strana", fatigue: 0.7 },
  "Decline Cable Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 15, warmup: false, note: "Spodní hrudník; tlak na lavici hlavou dolů s madly z kladek, kg = jedna strana", fatigue: 0.8 },
  "High-to-Low Cable Fly": { pattern: "horizontal_push", muscle: "chest", unilateral: false, sets: 3, reps: "12–15", baseKg: 7.5, warmup: false, note: "Spodní hrudník; kladky nahoře, tah šikmo dolů před boky, kg = jedna strana", fatigue: 0.45 },
  "Incline Cable Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 12.5, warmup: false, note: "Horní hrudník; šikmá lavice mezi spodními kladkami, kg = jedna strana", fatigue: 0.8 },
  "Standing Single-Arm Cable Chest Press": { pattern: "push", muscle: "chest", unilateral: true, sets: 3, reps: "10–12", baseKg: 10, warmup: false, note: "Hrudník a střed těla; tlak jednou rukou ve stoje, kg = váha na kladce", fatigue: 0.6 },
  "Single-Arm Cable Fly": { pattern: "horizontal_push", muscle: "chest", unilateral: true, sets: 3, reps: "12–15", baseKg: 7.5, warmup: false, note: "Hrudník; rozpažování jednou rukou na kladce, kg = váha na kladce", fatigue: 0.4 },
  "Standing Straight-Bar Cable Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "10–12", baseKg: 25, warmup: false, note: "Záda; přítah rovné tyče ve stoje od kladky ve výšce pasu, kg = váha na kladce", fatigue: 0.6 },
  "Supinating Cable Row": { pattern: "pull", muscle: "back", unilateral: true, sets: 3, reps: "10–12", baseKg: 15, warmup: false, note: "Záda a biceps; přítah jednoruč s vytočením dlaně nahoru, kg = váha na kladce", fatigue: 0.55 },
  "Straight-Arm Lat Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "12–15", baseKg: 20, warmup: false, note: "Široký sval zádový; tyč z horní kladky dolů k boků s napnutými pažemi, kg = váha na kladce", fatigue: 0.45 },
  "Straight-Arm Rope Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 2, reps: "12–15", baseKg: 15, warmup: false, note: "Široký sval zádový; lehké stahování lana napnutými pažemi, kg = váha na kladce", fatigue: 0.4, variantOf: "Straight-Arm Lat Pulldown" },
  "Cable External Rotation": { pattern: "rear_delt", muscle: "rear_delts", unilateral: true, sets: 2, reps: "12–15", baseKg: 2.5, warmup: false, note: "Rotátorová manžeta a zadní rameno; vytáčení předloktí ven, loket u boku, kg = váha na kladce", fatigue: 0.2 },
  "Cable Front Raise": { pattern: "lateral_raise", muscle: "shoulders", unilateral: false, sets: 2, reps: "12–15", baseKg: 7.5, warmup: false, note: "Přední ramena; předpažování od spodní kladky, kg = váha na kladce", fatigue: 0.35 },
  "Cable Overhead Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "10–12", baseKg: 10, warmup: false, note: "Ramena; tlak nad hlavu s madly ze spodních kladek, kg = jedna strana", fatigue: 0.7 },
  "Single-Arm Cable Rear Delt Row": { pattern: "rear_delt", muscle: "rear_delts", unilateral: true, sets: 3, reps: "12–15", baseKg: 7.5, warmup: false, note: "Zadní ramena; přítah jednoruč s loktem vysoko do strany, kg = váha na kladce", fatigue: 0.35 },
  "Leaning Cable Lateral Raise": { pattern: "lateral_raise", muscle: "side_delts", unilateral: true, sets: 3, reps: "12–15", baseKg: 5, warmup: false, note: "Boční ramena; v náklonu od stroje, delší rozsah, kg = váha na kladce", fatigue: 0.35 },
  "Straight-Bar Triceps Pushdown": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "10–15", baseKg: 20, warmup: false, note: "Triceps; stahování rovné tyče z horní kladky, kg = váha na kladce", fatigue: 0.45 },
  "Overhead Straight-Bar Cable Triceps Extension": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "10–15", baseKg: 15, warmup: false, note: "Triceps (dlouhá hlava); tyč za hlavou, zády ke kladce, kg = váha na kladce", fatigue: 0.45 },
  "Cross-Body Cable Triceps Extension": { pattern: "triceps", muscle: "triceps", unilateral: true, sets: 3, reps: "12–15", baseKg: 5, warmup: false, note: "Triceps; jednoruč přes tělo od kladky ve výšce ramen, kg = váha na kladce", fatigue: 0.35 },
  "Reverse-Grip Triceps Pushdown": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "12–15", baseKg: 12.5, warmup: false, note: "Triceps; stahování tyče podhmatem, kg = váha na kladce", fatigue: 0.4 },
  "Single-Arm Overhead Cable Triceps Extension": { pattern: "triceps", muscle: "triceps", unilateral: true, sets: 3, reps: "12–15", baseKg: 5, warmup: false, note: "Triceps (dlouhá hlava); jednoruč za hlavou od spodní kladky, kg = váha na kladce", fatigue: 0.35 },
  "Cable Side Bend": { pattern: "core", muscle: "core", unilateral: true, sets: 2, reps: "10–15", baseKg: 15, warmup: false, note: "Šikmé břišní svaly; úklon trupu od spodní kladky, kg = váha na kladce", fatigue: 0.3 },
  "Single-Arm Rope Triceps Pushdown": { pattern: "triceps", muscle: "triceps", unilateral: true, sets: 3, reps: "12–15", baseKg: 7.5, warmup: false, note: "Triceps; stahování jednou rukou za konec lana, kg = váha na kladce", fatigue: 0.35, variantOf: "Rope Triceps Pushdown" },
  "V-Bar Triceps Pushdown": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "10–15", baseKg: 20, warmup: false, note: "Triceps; stahování V-tyče z horní kladky, kg = váha na kladce", fatigue: 0.45, variantOf: "Rope Triceps Pushdown" },
  "Low-to-High Cable Woodchop": { pattern: "rotation", muscle: "core", unilateral: true, sets: 2, reps: "8–12", baseKg: 15, warmup: false, note: "Rotace; tah od spodní kladky šikmo nahoru přes tělo, kg = váha na kladce", fatigue: 0.3, variantOf: "Cable Woodchop" },
  "Bench-Supported Straight-Leg Cable Kickback": { pattern: "glute_kickback", muscle: "glutes", unilateral: true, sets: 3, reps: "12–15", baseKg: 7.5, warmup: false, note: "Hýždě; zanožování napnuté nohy s oporou o lavici, kg = váha na kladce", fatigue: 0.35, variantOf: "Cable Glute Kickback" },
  "30-Degree Cable Shrug": { pattern: "shrug", muscle: "traps", unilateral: false, sets: 3, reps: "12–15", baseKg: 20, warmup: false, note: "Trapézy; krčení ramen šikmo nahoru od spodních kladek, kg = jedna strana", fatigue: 0.3, variantOf: "Dumbbell Shrug" },
  "Cable Wrist Curl": { pattern: "wrist_flexion", muscle: "forearms", unilateral: false, sets: 3, reps: "15–20", baseKg: 10, warmup: false, note: "Předloktí (flexory); předloktí na lavici, tyč ze spodní kladky, dlaně nahoru, kg = váha na kladce", fatigue: 0.2, variantOf: "Dumbbell Wrist Curl" },
  "Straight-Bar Cable Face Pull": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 3, reps: "12–15", baseKg: 20, warmup: false, note: "Zadní ramena; face pull s rovnou tyčí místo lana, kg = váha na kladce", fatigue: 0.35, variantOf: "Face Pull" },
  "Kneeling Rope Face Pull": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 3, reps: "12–15", baseKg: 15, warmup: false, note: "Zadní ramena; face pull v kleku, bez pomoci nohou, kg = váha na kladce", fatigue: 0.3, variantOf: "Face Pull" },
  "Seated Rope Face Pull": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 3, reps: "12–15", baseKg: 15, warmup: false, note: "Zadní ramena; face pull vsedě na lavici, kg = váha na kladce", fatigue: 0.3, variantOf: "Face Pull" },
  "Single-Leg Lying Cable Leg Curl": { pattern: "hamstring", muscle: "hamstrings", unilateral: true, sets: 3, reps: "10–15", baseKg: 12.5, warmup: false, note: "Zadní stehna; zakopávání vleže na lavici s manžetou na kotníku, kg = váha na kladce", fatigue: 0.5, variantOf: "Lying Leg Curl" },
  "Single-Arm Underhand Cable Row": { pattern: "pull", muscle: "back", unilateral: true, sets: 3, reps: "10–12", baseKg: 20, warmup: false, note: "Záda; přítah jednoruč podhmatem, loket těsně u těla, kg = váha na kladce", fatigue: 0.6, variantOf: "Single-Arm Cable Row" },
  "Seated Straight-Bar Cable Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "10–12", baseKg: 30, warmup: false, note: "Střed zad; přítah rovné tyče vsedě na lavici před spodní kladkou, kg = váha na kladce", fatigue: 0.65, variantOf: "Single-Arm Cable Row" },
  "Decline Machine Chest Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 40, warmup: true, note: "Spodní hrudník; madla stroje níž u hrudníku, kg = celková zátěž stroje", fatigue: 0.9 },
  "Incline Machine Chest Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 35, warmup: true, note: "Horní hrudník; tlak šikmo vzhůru na stroji, kg = celková zátěž stroje", fatigue: 0.9 },
  "Neutral-Grip Lat Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 45, warmup: true, note: "Laty; stahování s neutrálním úchopem (dlaně proti sobě) na šíři ramen", fatigue: 0.85, variantOf: "Lat Pulldown", grip: true },
  "Single-Arm Lat Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: true, sets: 3, reps: "10–12", baseKg: 20, warmup: false, note: "Laty; stahování jednou rukou s madlem, kg = celková zátěž stroje", fatigue: 0.6 },
  "Wide-Grip Lat Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 40, warmup: true, note: "Laty a horní záda; široký nadhmat na dlouhé tyči", fatigue: 0.85, variantOf: "Lat Pulldown", grip: true },
  "Underhand Lat Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 45, warmup: true, note: "Laty a biceps; stahování podhmatem na šíři ramen", fatigue: 0.85, variantOf: "Lat Pulldown", grip: true },
  "Leg Press Calf Raise": { pattern: "plantar_flexion", muscle: "calves", unilateral: false, sets: 3, reps: "12–20", baseKg: 100, warmup: false, note: "Lýtka; výpony špičkami na spodním okraji plošiny leg pressu, kg = celková zátěž stroje", fatigue: 0.45 },
  "Single-Leg Press": { pattern: "quad", muscle: "quads", unilateral: true, sets: 3, reps: "8–12", baseKg: 60, warmup: false, note: "Kvadricepsy a hýždě; leg press jednou nohou, kg = celková zátěž stroje", fatigue: 1, variantOf: "Leg Press" },
  "Reverse Hack Squat": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "8–12", baseKg: 30, warmup: false, note: "Hýždě a zadní stehna; čelem k opěrce hack stroje, boky jdou dozadu, kg = kotouče na stroji", fatigue: 1.1 },
  "Underhand Machine Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 35, warmup: false, note: "Záda a biceps; přítahy podhmatem s oporou hrudníku, kg = celková zátěž stroje", fatigue: 0.8 },
  "Machine High Row": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 20, warmup: false, note: "Laty a horní záda; tah shora šikmo dolů na stroji na kotouče, kg = kotouče na jednu stranu", fatigue: 0.8 },
  "Iso-Lateral Machine Row": { pattern: "pull", muscle: "back", unilateral: true, sets: 3, reps: "8–12", baseKg: 20, warmup: false, note: "Záda; přítah každou rukou zvlášť na stroji na kotouče, kg = kotouče na jednu stranu", fatigue: 0.85 },
  "Machine Lat Pullover": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "10–15", baseKg: 30, warmup: false, note: "Široký sval zádový; stroj na pullover vsedě, kg = celková zátěž stroje", fatigue: 0.5 },
  "Machine Back Extension": { pattern: "trunk_extension", muscle: "lower_back", unilateral: false, sets: 3, reps: "10–15", baseKg: 30, warmup: false, note: "Spodní záda; záklon vsedě proti opěrce, kg = celková zátěž stroje", fatigue: 0.4 },
  "Reverse Hyperextension": { pattern: "hip_extension", muscle: "glutes", unilateral: false, sets: 3, reps: "10–15", baseKg: 10, warmup: false, note: "Hýždě a spodní záda; zanožování obou nohou vleže na břiše, kg = zátěž kyvadla", fatigue: 0.5 },
  "Machine Preacher Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "10–12", baseKg: 20, warmup: false, note: "Biceps; bicepsový stroj s oporou paží, kg = celková zátěž stroje", fatigue: 0.4 },
  "Machine Triceps Extension": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "10–15", baseKg: 25, warmup: false, note: "Triceps; tricepsový stroj vsedě, kg = celková zátěž stroje", fatigue: 0.45 },
  "Belt Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 40, warmup: true, note: "Stehna a hýždě; dřep se závažím na opasku, páteř bez zátěže, kg = zátěž stroje", fatigue: 1.1 },
  "Captain's Chair Knee Raise": { pattern: "trunk_flexion", muscle: "core", unilateral: false, sets: 3, reps: "10–15", baseKg: 0, warmup: false, note: "Břicho; zvedání kolen s oporou předloktí, kg = přidaná zátěž", fatigue: 0.35 },
  "Torso Rotation Machine": { pattern: "rotation", muscle: "core", unilateral: true, sets: 2, reps: "10–15", baseKg: 25, warmup: false, note: "Šikmé břišní svaly; otáčení trupu vsedě na stroji, kg = celková zátěž stroje", fatigue: 0.3 },
  // Library part 2: free weights, bands and bodyweight (MoveKit names, own texts; added 2026-10-18).
  "Dumbbell Chest Fly": { pattern: "horizontal_push", muscle: "chest", unilateral: false, sets: 3, reps: "10–15", baseKg: 8, warmup: false, note: "Hrudník; rozpažování s jednoručkami vleže na rovné lavici, kg = 1 jednoručka", fatigue: 0.5 },
  "Incline Dumbbell Chest Fly": { pattern: "horizontal_push", muscle: "chest", unilateral: false, sets: 3, reps: "10–15", baseKg: 7, warmup: false, note: "Horní hrudník; rozpažování na šikmé lavici, kg = 1 jednoručka", fatigue: 0.5, variantOf: "Dumbbell Chest Fly" },
  "Neutral-Grip High-Incline Dumbbell Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 14, warmup: true, note: "Horní hrudník a ramena; vysoký sklon lavice, dlaně proti sobě, kg = 1 jednoručka", fatigue: 0.95, variantOf: "Incline Dumbbell Press" },
  "Neutral-Grip Dumbbell Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 16, warmup: true, note: "Hrudník a tricepsy; rovná lavice, dlaně proti sobě, šetrné k ramenům, kg = 1 jednoručka", fatigue: 1, variantOf: "Dumbbell Bench Press" },
  "Single-Arm Dumbbell Bench Press": { pattern: "push", muscle: "chest", unilateral: true, sets: 3, reps: "8–12", baseKg: 16, warmup: false, note: "Hrudník a střed těla; tlak jednou rukou vleže, druhá strana drží trup, kg = jednoručka", fatigue: 0.85, variantOf: "Dumbbell Bench Press" },
  "Chest-Supported Dumbbell Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 14, warmup: false, note: "Střed zad; přítahy jednoruček vleže na břiše na šikmé lavici, kg = 1 jednoručka", fatigue: 0.75, variantOf: "Chest-Supported Machine Row" },
  "Dumbbell Back Extension": { pattern: "trunk_extension", muscle: "lower_back", unilateral: false, sets: 3, reps: "10–15", baseKg: 5, warmup: false, note: "Spodní záda a hýždě; záklony na římské lavici s jednoručkou u hrudníku, kg = jednoručka", fatigue: 0.45, variantOf: "Back Extension" },
  "Dumbbell Pullover": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "10–12", baseKg: 12, warmup: false, note: "Široký sval zádový a hrudník; jednoručka obloukem za hlavu vleže na lavici, kg = jednoručka", fatigue: 0.55 },
  "Cuban Press": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 2, reps: "10–12", baseKg: 4, warmup: false, note: "Rotátorová manžeta a ramena; přítah, vytočení předloktí nahoru a tlak nad hlavu, lehké jednoručky", fatigue: 0.35 },
  "Dumbbell Front Raise": { pattern: "lateral_raise", muscle: "shoulders", unilateral: false, sets: 3, reps: "10–15", baseKg: 6, warmup: false, note: "Přední ramena; předpažování s jednoručkami do výšky ramen, kg = 1 jednoručka", fatigue: 0.35 },
  "Incline Dumbbell Front Raise": { pattern: "lateral_raise", muscle: "shoulders", unilateral: false, sets: 3, reps: "10–15", baseKg: 5, warmup: false, note: "Přední ramena; předpažování vleže na zádech na šikmé lavici, delší rozsah, kg = 1 jednoručka", fatigue: 0.3, variantOf: "Dumbbell Front Raise" },
  "Dumbbell Push Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "6–10", baseKg: 14, warmup: true, note: "Ramena a nohy; tlak jednoruček nad hlavu s podřepem a odrazem nohou, kg = 1 jednoručka", fatigue: 0.85 },
  "Seated Dumbbell Lateral Raise": { pattern: "lateral_raise", muscle: "side_delts", unilateral: false, sets: 3, reps: "12–15", baseKg: 5, warmup: false, note: "Boční ramena; upažování vsedě bez švihu, kg = 1 jednoručka", fatigue: 0.3, variantOf: "Dumbbell Lateral Raise" },
  "Seated Dumbbell Rear Delt Fly": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 3, reps: "12–15", baseKg: 5, warmup: false, note: "Zadní ramena; rozpažování v předklonu vsedě na kraji lavice, kg = 1 jednoručka", fatigue: 0.3, variantOf: "Dumbbell Rear Delt Fly" },
  "Dumbbell Upright Row": { pattern: "upright_row", muscle: "traps", unilateral: false, sets: 3, reps: "10–12", baseKg: 8, warmup: false, note: "Trapézy a boční ramena; přítah jednoruček podél těla do výšky prsou, kg = 1 jednoručka", fatigue: 0.4 },
  "Side Plank Lateral Raise": { pattern: "lateral_raise", muscle: "side_delts", unilateral: true, sets: 2, reps: "10–12", baseKg: 3, warmup: false, note: "Boční ramena a šikmé břišní svaly; upažování v bočním vzporu na předloktí, kg = jednoručka", fatigue: 0.35, variantOf: "Dumbbell Lateral Raise" },
  "Single-Arm Dumbbell Overhead Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: true, sets: 3, reps: "8–12", baseKg: 12, warmup: false, note: "Ramena a střed těla; tlak jedné jednoručky nad hlavu ve stoje, kg = jednoručka", fatigue: 0.7, variantOf: "Seated Dumbbell Shoulder Press" },
  "Standing Dumbbell Shoulder Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "8–12", baseKg: 12, warmup: true, note: "Ramena a tricepsy; tlak jednoruček nad hlavu ve stoje, kg = 1 jednoručka", fatigue: 0.85, variantOf: "Seated Dumbbell Shoulder Press" },
  "Bayesian Cable Curl": { pattern: "biceps", muscle: "biceps", unilateral: true, sets: 3, reps: "10–15", baseKg: 7.5, warmup: false, note: "Biceps; jednoruč od spodní kladky zády ke kladce, paže za tělem, biceps v protažení, kg = váha na kladce", fatigue: 0.35 },
  "Close-Grip Push-Up on a Dumbbell": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "8–15", baseKg: 0, warmup: false, note: "Triceps a hrudník; kliky s dlaněmi na jedné ležící jednoručce, kg = přidaná zátěž", fatigue: 0.5 },
  "Cross-Body Hammer Curl": { pattern: "biceps", muscle: "biceps", unilateral: true, sets: 3, reps: "10–12", baseKg: 10, warmup: false, note: "Brachialis a předloktí; kladivový zdvih šikmo přes tělo k opačnému rameni, kg = 1 jednoručka", fatigue: 0.35, variantOf: "Hammer Curl" },
  "Dumbbell Concentration Curl": { pattern: "biceps", muscle: "biceps", unilateral: true, sets: 3, reps: "10–12", baseKg: 8, warmup: false, note: "Biceps; vsedě, loket opřený o vnitřní stranu stehna, kg = jednoručka", fatigue: 0.3 },
  "Dumbbell Preacher Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "10–12", baseKg: 8, warmup: false, note: "Biceps; zdvih s jednoručkami na Scottově lavici, kg = 1 jednoručka", fatigue: 0.4, variantOf: "Preacher Curl" },
  "Dumbbell Skull Crusher": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "10–12", baseKg: 8, warmup: false, note: "Triceps; vleže spouštíš jednoručky k hlavě ohnutím loktů, kg = 1 jednoručka", fatigue: 0.45, variantOf: "EZ Bar Skull Crusher" },
  "Dumbbell Triceps Kickback": { pattern: "triceps", muscle: "triceps", unilateral: true, sets: 3, reps: "12–15", baseKg: 5, warmup: false, note: "Triceps; v předklonu s oporou o lavici propínáš loket dozadu, kg = jednoručka", fatigue: 0.3, variantOf: "Cable Triceps Kickback" },
  "Zottman Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "10–12", baseKg: 8, warmup: false, note: "Biceps a předloktí; nahoru podhmatem, nahoře otočit a dolů pomalu nadhmatem, kg = 1 jednoručka", fatigue: 0.4 },
  "Dumbbell Cossack Squat": { pattern: "lunge", muscle: "adductors", unilateral: true, sets: 3, reps: "8–10", baseKg: 8, warmup: false, note: "Přitahovače a hýždě; hluboký boční výpad s jednoručkou u hrudníku, opakování na stranu, kg = jednoručka", fatigue: 0.6 },
  "Cross-Body Dumbbell Romanian Deadlift": { pattern: "hinge", muscle: "hamstrings", unilateral: true, sets: 3, reps: "8–12", baseKg: 12, warmup: false, note: "Zadní stehna a hýždě; rumunský tah na jedné noze s jednoručkou v opačné ruce, kg = jednoručka", fatigue: 0.6, variantOf: "Single-Leg Dumbbell Romanian Deadlift" },
  "Dumbbell Deadlift": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "8–12", baseKg: 20, warmup: true, note: "Hýždě, zadní stehna a záda; mrtvý tah se dvěma jednoručkami ze země, kg = 1 jednoručka", fatigue: 0.85 },
  "Feet-Elevated Dumbbell Glute Bridge": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "10–15", baseKg: 12, warmup: false, note: "Hýždě a zadní stehna; most vleže s chodidly na lavici a jednoručkou na pánvi, kg = jednoručka", fatigue: 0.5, variantOf: "Glute Bridge" },
  "Dumbbell Front Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 14, warmup: true, note: "Kvadricepsy a hýždě; dřep s jednoručkami opřenými o ramena, kg = 1 jednoručka", fatigue: 0.85 },
  "Alternating Goblet Curtsy Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Hýždě a přitahovače; výpad šikmo dozadu za stojnou nohu s jednoručkou u hrudníku, kg = jednoručka", fatigue: 0.6 },
  "Goblet Bulgarian Split Squat": { pattern: "unilateral_quad", muscle: "quads", unilateral: true, sets: 3, reps: "8–12", baseKg: 12, warmup: false, note: "Kvadricepsy a hýždě; bulharský dřep se zadní nohou na lavici a jednoručkou u hrudníku, kg = jednoručka", fatigue: 0.8, variantOf: "Dumbbell Bulgarian Split Squat" },
  "Goblet Split Squat": { pattern: "unilateral_quad", muscle: "quads", unilateral: true, sets: 3, reps: "8–12", baseKg: 12, warmup: false, note: "Kvadricepsy a hýždě; dřep ve výpadu na místě s jednoručkou u hrudníku, kg = jednoručka", fatigue: 0.7 },
  "Dumbbell Lateral Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Hýždě a přitahovače; výpad do strany s jednoručkou u hrudníku, kg = jednoručka", fatigue: 0.6 },
  "Dumbbell Overhead Squat": { pattern: "quad", muscle: "quads", unilateral: true, sets: 2, reps: "6–10", baseKg: 6, warmup: true, note: "Kvadricepsy, ramena a střed těla; dřep s jednoručkou drženou nad hlavou, lehká váha, kg = jednoručka", fatigue: 0.6 },
  "Single-Leg Dumbbell Hip Thrust": { pattern: "hip_extension", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Hýždě; hip thrust na jedné noze se zády o lavici a jednoručkou na pánvi, kg = jednoručka", fatigue: 0.55, variantOf: "Barbell Hip Thrust" },
  "Dumbbell Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 14, warmup: true, note: "Kvadricepsy a hýždě; dřep s jednoručkami v rukou podél těla, kg = 1 jednoručka", fatigue: 0.85 },
  "Dumbbell Thruster": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 10, warmup: true, note: "Nohy a ramena; přední dřep plynule do tlaku nad hlavu, kg = 1 jednoručka", fatigue: 1 },
  "Dumbbell Tibialis Raise": { pattern: "dorsiflexion", muscle: "calves", unilateral: false, sets: 2, reps: "12–20", baseKg: 5, warmup: false, note: "Holenní sval; vsedě na lavici zvedáš špičky s jednoručkou na nártech, kg = jednoručka", fatigue: 0.2 },
  "Dumbbell Walking Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Hýždě a stehna; výpady v chůzi s jednoručkami podél těla, opakování na nohu, kg = 1 jednoručka", fatigue: 0.8 },
  "Heels-Elevated Dumbbell Front Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 12, warmup: true, note: "Kvadricepsy; přední dřep s jednoručkami a patami na kotouči, víc práce stehen, kg = 1 jednoručka", fatigue: 0.8, variantOf: "Dumbbell Front Squat" },
  "Dumbbell Russian Twist": { pattern: "rotation", muscle: "core", unilateral: false, sets: 2, reps: "10–16", baseKg: 5, warmup: false, note: "Šikmé břišní svaly; vsedě v záklonu otáčíš trup s jednoručkou ze strany na stranu, kg = jednoručka", fatigue: 0.3 },
  "Dumbbell Side Bend": { pattern: "core", muscle: "core", unilateral: true, sets: 2, reps: "12–15", baseKg: 16, warmup: false, note: "Šikmé břišní svaly; úklon do strany s jednoručkou v jedné ruce, kg = jednoručka", fatigue: 0.3, variantOf: "Cable Side Bend" },
  "Single-Arm Dumbbell Clean and Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: true, sets: 3, reps: "6–10", baseKg: 10, warmup: true, note: "Celé tělo a ramena; jednoručku nahodíš ze země na rameno a vytlačíš nad hlavu, kg = jednoručka", fatigue: 0.8 },
  "Dumbbell Superman": { pattern: "trunk_extension", muscle: "lower_back", unilateral: false, sets: 2, reps: "10–12", baseKg: 2, warmup: false, note: "Spodní záda a hýždě; vleže na břiše zvedáš paže s lehkými jednoručkami a nohy, kg = 1 jednoručka", fatigue: 0.3, variantOf: "Superman" },
  "Dumbbell Windmill": { pattern: "rotation", muscle: "core", unilateral: true, sets: 2, reps: "6–10", baseKg: 8, warmup: true, note: "Šikmé břišní svaly, hýždě a rameno; s jednoručkou nad hlavou se předkloníš do strany k chodidlu, kg = jednoručka", fatigue: 0.4 },
  "Bench Dip": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "8–15", baseKg: 0, warmup: false, note: "Triceps; kliky za zády s rukama na lavici, kg = přidaná zátěž", fatigue: 0.5 },
  "Barbell Floor Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "6–10", baseKg: 40, warmup: true, note: "Hrudník a tricepsy; tlak osy vleže na zemi, kratší rozsah šetří ramena, kg = kotouče + osa", fatigue: 0.9, variantOf: "Barbell Bench Press" },
  "Barbell Deadlift": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "5–8", baseKg: 60, warmup: true, note: "Hýždě, zadní stehna a záda; klasický mrtvý tah osy ze země, kg = kotouče + osa", fatigue: 1.3 },
  "Barbell Pullover": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "10–12", baseKg: 20, warmup: false, note: "Široký sval zádový a hrudník; osa obloukem za hlavu vleže na lavici, kg = kotouče + osa", fatigue: 0.55 },
  "Rack Pull": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "5–8", baseKg: 70, warmup: true, note: "Horní záda, hýždě a úchop; mrtvý tah z pojistek nad koleny, kratší rozsah, kg = kotouče + osa", fatigue: 1.1, variantOf: "Barbell Deadlift" },
  "Pendlay Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "6–10", baseKg: 40, warmup: true, note: "Záda; přítah osy ze země v předklonu s trupem skoro vodorovně, každé opakování ze země, kg = kotouče + osa", fatigue: 1, variantOf: "Barbell Row" },
  "Seal Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 30, warmup: false, note: "Střed zad; přítah osy vleže na břiše na vysoké lavici, bez zátěže beder, kg = kotouče + osa", fatigue: 0.75 },
  "Barbell Rear Delt Row": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 3, reps: "10–12", baseKg: 25, warmup: false, note: "Zadní ramena a horní záda; přítah osy v předklonu širokým úchopem k hrudníku, lokty do stran, kg = kotouče + osa", fatigue: 0.6 },
  "Barbell Upright Row": { pattern: "upright_row", muscle: "traps", unilateral: false, sets: 3, reps: "10–12", baseKg: 25, warmup: false, note: "Trapézy a boční ramena; přítah osy podél těla do výšky prsou, kg = kotouče + osa", fatigue: 0.5 },
  "Seated Barbell Overhead Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "6–10", baseKg: 30, warmup: true, note: "Ramena a tricepsy; tlak osy nad hlavu vsedě s oporou zad, kg = kotouče + osa", fatigue: 0.9, variantOf: "Barbell Overhead Press" },
  "Barbell Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "8–12", baseKg: 20, warmup: false, note: "Biceps; zdvih rovné osy podhmatem ve stoje, kg = kotouče + osa", fatigue: 0.45 },
  "Barbell Drag Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "8–12", baseKg: 20, warmup: false, note: "Biceps; osa jede po těle nahoru, lokty jdou dozadu, kg = kotouče + osa", fatigue: 0.45, variantOf: "Barbell Curl" },
  "Barbell Skull Crusher": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "8–12", baseKg: 20, warmup: false, note: "Triceps; vleže spouštíš rovnou osu k čelu ohnutím loktů, kg = kotouče + osa", fatigue: 0.5, variantOf: "EZ Bar Skull Crusher" },
  "Reverse-Grip Barbell Curl": { pattern: "reverse_curl", muscle: "forearms", unilateral: false, sets: 3, reps: "10–12", baseKg: 15, warmup: false, note: "Předloktí a brachialis; zdvih osy nadhmatem, kg = kotouče + osa", fatigue: 0.35 },
  "Spider Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "10–12", baseKg: 15, warmup: false, note: "Biceps; zdvih vleže na břiše na šikmé lavici s pažemi svisle dolů, kg = kotouče + osa", fatigue: 0.35 },
  "Banded Barbell Back Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "5–8", baseKg: 50, warmup: true, note: "Kvadricepsy a hýždě; dřep s osou a gumami ukotvenými dole, odpor roste nahoru, kg = kotouče + osa", fatigue: 1.2, variantOf: "Barbell Back Squat" },
  "Barbell Glute Bridge": { pattern: "hip_extension", muscle: "glutes", unilateral: false, sets: 3, reps: "8–12", baseKg: 50, warmup: true, note: "Hýždě; most vleže na zemi s osou na pánvi, kg = kotouče + osa", fatigue: 0.75, variantOf: "Barbell Hip Thrust" },
  "Barbell Split Squat": { pattern: "unilateral_quad", muscle: "quads", unilateral: true, sets: 3, reps: "6–10", baseKg: 30, warmup: true, note: "Kvadricepsy a hýždě; dřep ve výpadu s osou na zádech, kg = kotouče + osa", fatigue: 0.9 },
  "Barbell Thruster": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "6–10", baseKg: 30, warmup: true, note: "Nohy a ramena; přední dřep s osou plynule do tlaku nad hlavu, kg = kotouče + osa", fatigue: 1.1 },
  "Deficit Deadlift": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "5–8", baseKg: 50, warmup: true, note: "Hýždě, zadní stehna a záda; mrtvý tah ze stoje na kotouči, delší rozsah, kg = kotouče + osa", fatigue: 1.3, variantOf: "Barbell Deadlift" },
  "Pause Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "4–6", baseKg: 50, warmup: true, note: "Kvadricepsy a hýždě; dřep s osou a 2 s zastavením dole, kg = kotouče + osa", fatigue: 1.2, variantOf: "Barbell Back Squat" },
  "Sumo Deadlift": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "5–8", baseKg: 60, warmup: true, note: "Hýždě, přitahovače a záda; mrtvý tah v širokém postoji s rukama mezi koleny, kg = kotouče + osa", fatigue: 1.2 },
  "Kettlebell Gorilla Row": { pattern: "pull", muscle: "back", unilateral: true, sets: 3, reps: "8–12", baseKg: 16, warmup: false, note: "Záda; v hlubokém předklonu střídavě přitahuješ dva kettlebelly ze země, kg = 1 kettlebell", fatigue: 0.75 },
  "Kettlebell Renegade Row": { pattern: "pull", muscle: "back", unilateral: true, sets: 3, reps: "6–10", baseKg: 12, warmup: false, note: "Záda a střed těla; ve vzporu na kettlebellech střídavě přitahuješ jeden k boku, kg = 1 kettlebell", fatigue: 0.75 },
  "Single-Arm Kettlebell Row": { pattern: "pull", muscle: "back", unilateral: true, sets: 3, reps: "8–12", baseKg: 16, warmup: false, note: "Záda; jednoruč přítah kettlebellu s oporou o lavici, kg = kettlebell", fatigue: 0.65, variantOf: "Single-Arm Dumbbell Row" },
  "Double Kettlebell Clean and Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "5–8", baseKg: 12, warmup: true, note: "Celé tělo a ramena; dva kettlebelly nahodíš ze země na ramena a vytlačíš nad hlavu, kg = 1 kettlebell", fatigue: 0.95 },
  "Kettlebell Push Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "6–10", baseKg: 12, warmup: true, note: "Ramena a nohy; tlak dvou kettlebellů nad hlavu s krátkým podřepem, kg = 1 kettlebell", fatigue: 0.85, variantOf: "Dumbbell Push Press" },
  "Single-Arm Kettlebell Overhead Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: true, sets: 3, reps: "6–10", baseKg: 12, warmup: false, note: "Ramena a šikmé břišní svaly; tlak jednoho kettlebellu nad hlavu s lehkým úklonem trupu, kg = kettlebell", fatigue: 0.7, variantOf: "Double Kettlebell Overhead Press" },
  "Double Kettlebell Overhead Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "6–10", baseKg: 12, warmup: true, note: "Ramena a tricepsy; tlak dvou kettlebellů nad hlavu ve stoje, kg = 1 kettlebell", fatigue: 0.85 },
  "Kettlebell Goblet Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "10–12", baseKg: 12, warmup: false, note: "Biceps; zdvih jednoho kettlebellu drženého oběma rukama za rohy, kg = kettlebell", fatigue: 0.4, variantOf: "Dumbbell Curl" },
  "Kettlebell Romanian Deadlift": { pattern: "hinge", muscle: "hamstrings", unilateral: false, sets: 3, reps: "8–12", baseKg: 20, warmup: true, note: "Zadní stehna a hýždě; rumunský tah s kettlebelly, kg = 1 kettlebell", fatigue: 0.8, variantOf: "Dumbbell Romanian Deadlift" },
  "Kettlebell Sumo Deadlift": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "8–12", baseKg: 24, warmup: true, note: "Hýždě a přitahovače; mrtvý tah s kettlebellem mezi nohama v širokém postoji, kg = kettlebell", fatigue: 0.8, variantOf: "Sumo Deadlift" },
  "Kettlebell Thruster": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "8–12", baseKg: 12, warmup: true, note: "Nohy a ramena; přední dřep s kettlebelly plynule do tlaku nad hlavu, kg = 1 kettlebell", fatigue: 1, variantOf: "Dumbbell Thruster" },
  "Kettlebell Windmill": { pattern: "rotation", muscle: "core", unilateral: true, sets: 2, reps: "6–10", baseKg: 8, warmup: true, note: "Šikmé břišní svaly, hýždě a rameno; s kettlebellem nad hlavou se předkloníš do strany, kg = kettlebell", fatigue: 0.4, variantOf: "Dumbbell Windmill" },
  "Turkish Get-Up": { pattern: "core", muscle: "core", unilateral: true, sets: 2, reps: "3–5", baseKg: 8, warmup: true, note: "Celé tělo a stabilita ramene; z lehu do stoje a zpět s kettlebellem nad hlavou, opakování na stranu, kg = kettlebell", fatigue: 0.6 },
  "Kneeling Band Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Široký sval zádový; v kleku stahuješ gumu ukotvenou nad hlavou k hrudníku, kg = bez kg, odpor podle síly gumy", fatigue: 0.4 },
  "Band Pullover": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Široký sval zádový; natažené paže stahuješ s gumou obloukem dolů k bokům, kg = bez kg, odpor podle síly gumy", fatigue: 0.35, variantOf: "Cable Pullover" },
  "Band Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Střed zad; přítah gumy ukotvené ve výšce pasu k břichu, kg = bez kg, odpor podle síly gumy", fatigue: 0.4 },
  "Seated Band Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Široký sval zádový; vsedě stahuješ gumu ukotvenou nad hlavou, kg = bez kg, odpor podle síly gumy", fatigue: 0.4, variantOf: "Kneeling Band Pulldown" },
  "Straight-Arm Band Pulldown": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Široký sval zádový; vestoje stahuješ gumu nataženými pažemi ke stehnům, kg = bez kg, odpor podle síly gumy", fatigue: 0.35, variantOf: "Straight-Arm Lat Pulldown" },
  "Band External Rotation": { pattern: "rear_delt", muscle: "rear_delts", unilateral: true, sets: 2, reps: "12–15", baseKg: null, warmup: false, note: "Rotátorová manžeta; s loktem u boku vytáčíš předloktí ven proti gumě, kg = bez kg, odpor podle síly gumy", fatigue: 0.2, variantOf: "Cable External Rotation" },
  "Band High Face Pull": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Zadní ramena a horní záda; přítah gumy ukotvené vysoko k obličeji, kg = bez kg, odpor podle síly gumy", fatigue: 0.3, variantOf: "Face Pull" },
  "Band Lateral Raise": { pattern: "lateral_raise", muscle: "side_delts", unilateral: false, sets: 3, reps: "12–20", baseKg: null, warmup: false, note: "Boční ramena; upažování s gumou pod chodidly, kg = bez kg, odpor podle síly gumy", fatigue: 0.25 },
  "Band Overhead Press": { pattern: "push_vertical", muscle: "shoulders", unilateral: false, sets: 3, reps: "10–15", baseKg: null, warmup: false, note: "Ramena a tricepsy; tlak gumy nad hlavu s gumou pod chodidly, kg = bez kg, odpor podle síly gumy", fatigue: 0.4 },
  "Single-Arm Band Lateral Raise": { pattern: "lateral_raise", muscle: "side_delts", unilateral: true, sets: 3, reps: "12–20", baseKg: null, warmup: false, note: "Boční rameno; upažování jednou rukou s gumou pod chodidlem, kg = bez kg, odpor podle síly gumy", fatigue: 0.2, variantOf: "Band Lateral Raise" },
  "Band Curl": { pattern: "biceps", muscle: "biceps", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Biceps; zdvih s gumou pod chodidly, kg = bez kg, odpor podle síly gumy", fatigue: 0.3 },
  "Band Triceps Kickback": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Triceps; v předklonu propínáš lokty dozadu proti gumě, kg = bez kg, odpor podle síly gumy", fatigue: 0.25, variantOf: "Cable Triceps Kickback" },
  "Band Glute Bridge": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "12–20", baseKg: null, warmup: false, note: "Hýždě; most vleže s minigumou nad koleny, kolena tlačíš ven, kg = bez kg, odpor podle síly gumy", fatigue: 0.4 },
  "Band Good Morning": { pattern: "hinge", muscle: "lower_back", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Zadní stehna a spodní záda; předklon s gumou pod chodidly a za krkem, kg = bez kg, odpor podle síly gumy", fatigue: 0.4, variantOf: "Barbell Good Morning" },
  "Band Leg Curl": { pattern: "hamstring", muscle: "hamstrings", unilateral: true, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Zadní stehna; přitahování paty k hýždi proti gumě ukotvené vpředu, kg = bez kg, odpor podle síly gumy", fatigue: 0.3 },
  "Band Pull-Through": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Hýždě; zády ke gumě ukotvené nízko, předklon a propnutí kyčlí, kg = bez kg, odpor podle síly gumy", fatigue: 0.4, variantOf: "Cable Pull-Through" },
  "Band Romanian Deadlift": { pattern: "hinge", muscle: "hamstrings", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Zadní stehna a hýždě; rumunský tah s gumou pod chodidly, kg = bez kg, odpor podle síly gumy", fatigue: 0.4, variantOf: "Dumbbell Romanian Deadlift" },
  "Band Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "12–15", baseKg: null, warmup: false, note: "Kvadricepsy a hýždě; dřep s gumou pod chodidly a konci na ramenou, kg = bez kg, odpor podle síly gumy", fatigue: 0.5 },
  "Banded Eccentric Tibialis Raise": { pattern: "dorsiflexion", muscle: "calves", unilateral: true, sets: 2, reps: "12–15", baseKg: null, warmup: false, note: "Holenní sval; vsedě přitáhneš špičku proti gumě a pomalu ji povolíš, kg = bez kg, odpor podle síly gumy", fatigue: 0.15, variantOf: "Tibialis Raise" },
  "Band Hip Abduction": { pattern: "abduction", muscle: "abductors", unilateral: false, sets: 3, reps: "12–20", baseKg: null, warmup: false, note: "Boční hýždě; s minigumou nad koleny nebo u kotníků odtahuješ nohy od sebe, kg = bez kg, odpor podle síly gumy", fatigue: 0.25 },
  "Banded Clamshell": { pattern: "abduction", muscle: "abductors", unilateral: true, sets: 2, reps: "12–20", baseKg: null, warmup: false, note: "Boční hýždě; vleže na boku s minigumou nad koleny otevíráš horní koleno, kg = bez kg, odpor podle síly gumy", fatigue: 0.2, variantOf: "Band Hip Abduction" },
  "Plate Front Raise": { pattern: "lateral_raise", muscle: "shoulders", unilateral: false, sets: 3, reps: "10–15", baseKg: 10, warmup: false, note: "Přední ramena; předpažování s kotoučem drženým oběma rukama, kg = kotouč", fatigue: 0.35, variantOf: "Dumbbell Front Raise" },
  "Wrist Roller": { pattern: "wrist_flexion", muscle: "forearms", unilateral: false, sets: 2, reps: "3–5", ownReps: true, baseKg: 5, warmup: false, note: "Předloktí; navíjíš kotouč na provázku na tyčku a zase ho odvíjíš, opakování = navinutí, kg = kotouč", fatigue: 0.25 },
  "Plate Forward Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 10, warmup: false, note: "Hýždě a stehna; výpad vpřed s kotoučem drženým u hrudníku, kg = kotouč", fatigue: 0.6, variantOf: "Forward Lunge" },
  "EZ Bar Reverse Preacher Curl": { pattern: "reverse_curl", muscle: "forearms", unilateral: false, sets: 3, reps: "10–12", baseKg: 15, warmup: false, note: "Předloktí a brachialis; zdvih EZ osy nadhmatem na Scottově lavici, kg = kotouče + osa", fatigue: 0.3 },
  "Barbell Landmine Row": { pattern: "pull", muscle: "back", unilateral: false, sets: 3, reps: "8–12", baseKg: 20, warmup: true, note: "Záda; přítah konce osy v landminu oběma rukama v předklonu, kg = kotouče na konci osy", fatigue: 0.85 },
  "Meadows Row": { pattern: "pull", muscle: "back", unilateral: true, sets: 3, reps: "8–12", baseKg: 15, warmup: false, note: "Široký sval zádový a horní záda; jednoruč přítah konce osy v landminu bokem k ní, kg = kotouče na konci osy", fatigue: 0.7 },
  "TRX Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "10–15", baseKg: 0, warmup: false, note: "Kvadricepsy a hýždě; hluboký dřep s oporou o úchyty TRX, kg = přidaná zátěž", fatigue: 0.5 },
  "Kneeling Push-Up": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–15", baseKg: 0, warmup: false, note: "Hrudník a tricepsy; kliky s koleny na zemi, lehčí varianta, kg = přidaná zátěž", fatigue: 0.4, variantOf: "Push-Up" },
  "Decline Push-Up": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "6–12", baseKg: 0, warmup: false, note: "Horní hrudník a ramena; kliky s chodidly na lavici, těžší varianta, kg = přidaná zátěž", fatigue: 0.65, variantOf: "Push-Up" },
  "Incline Push-Up": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–15", baseKg: 0, warmup: false, note: "Hrudník a tricepsy; kliky s rukama na lavici, lehčí varianta, kg = přidaná zátěž", fatigue: 0.45, variantOf: "Push-Up" },
  "B-Stance Back Extension": { pattern: "hip_extension", muscle: "glutes", unilateral: true, sets: 3, reps: "10–12", baseKg: 0, warmup: false, note: "Hýždě a zadní stehna; záklon na římské lavici s váhou hlavně na jedné noze, kg = přidaná zátěž", fatigue: 0.4, variantOf: "Glute-Focused Back Extension" },
  "Prone Y-T Raise": { pattern: "rear_delt", muscle: "rear_delts", unilateral: false, sets: 2, reps: "8–12", baseKg: 0, warmup: false, note: "Spodní trapézy a zadní ramena; vleže na břiše zvedáš paže do písmene Y a T, kg = přidaná zátěž", fatigue: 0.25 },
  "Diamond Push-Up": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "6–12", baseKg: 0, warmup: false, note: "Triceps a hrudník; kliky s dlaněmi u sebe pod hrudníkem, kg = přidaná zátěž", fatigue: 0.55 },
  "Bent-Knee Calf Raise": { pattern: "plantar_flexion", muscle: "calves", unilateral: true, sets: 3, reps: "12–20", baseKg: 0, warmup: false, note: "Lýtka, hlavně šikmý sval lýtkový; výpony s pokrčeným kolenem, kg = přidaná zátěž", fatigue: 0.25 },
  "Alternating Lateral Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 0, warmup: false, note: "Hýždě a přitahovače; střídavé výpady do strany s vlastní vahou, kg = přidaná zátěž", fatigue: 0.45, variantOf: "Dumbbell Lateral Lunge" },
  "Bodyweight Box Squat": { pattern: "quad", muscle: "quads", unilateral: false, sets: 3, reps: "10–15", baseKg: 0, warmup: false, note: "Kvadricepsy a hýždě; dřep na lavici nebo bednu a zpět, kg = přidaná zátěž", fatigue: 0.45, variantOf: "Bodyweight Squat" },
  "Side-Lying Hip Abduction": { pattern: "abduction", muscle: "abductors", unilateral: true, sets: 2, reps: "12–20", baseKg: 0, warmup: false, note: "Boční hýždě; vleže na boku zvedáš nataženou horní nohu, kg = přidaná zátěž", fatigue: 0.2 },
  "Bulgarian Split Squat": { pattern: "unilateral_quad", muscle: "quads", unilateral: true, sets: 3, reps: "8–12", baseKg: 0, warmup: false, note: "Kvadricepsy a hýždě; bulharský dřep se zadní nohou na lavici a vlastní vahou, kg = přidaná zátěž", fatigue: 0.6, variantOf: "Dumbbell Bulgarian Split Squat" },
  "Cossack Squat": { pattern: "lunge", muscle: "adductors", unilateral: true, sets: 2, reps: "6–10", baseKg: 0, warmup: false, note: "Přitahovače a hýždě; hluboký boční dřep s vlastní vahou, kg = přidaná zátěž", fatigue: 0.4, variantOf: "Dumbbell Cossack Squat" },
  "Eccentric Heel Drop": { pattern: "plantar_flexion", muscle: "calves", unilateral: true, sets: 2, reps: "8–12", baseKg: 0, warmup: false, note: "Lýtka a Achillova šlacha; nahoru na obou nohou, dolů pomalu na jedné, kg = přidaná zátěž", fatigue: 0.3, variantOf: "Single-Leg Calf Raise" },
  "Fire Hydrant": { pattern: "abduction", muscle: "abductors", unilateral: true, sets: 2, reps: "12–15", baseKg: 0, warmup: false, note: "Boční hýždě; ve vzporu klečmo zvedáš pokrčenou nohu do strany, kg = přidaná zátěž", fatigue: 0.2 },
  "Forward Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 0, warmup: false, note: "Hýždě a stehna; výpad vpřed s vlastní vahou, kg = přidaná zátěž", fatigue: 0.45 },
  "Frog Pump": { pattern: "hinge", muscle: "glutes", unilateral: false, sets: 2, reps: "15–25", baseKg: 0, warmup: false, note: "Hýždě; most s chodidly u sebe a koleny do stran, krátký rozsah, kg = přidaná zátěž", fatigue: 0.3, variantOf: "Glute Bridge" },
  "Front-Foot-Elevated Split Squat": { pattern: "unilateral_quad", muscle: "quads", unilateral: true, sets: 3, reps: "8–12", baseKg: 0, warmup: false, note: "Kvadricepsy a hýždě; dřep ve výpadu s přední nohou na kotouči, delší rozsah, kg = přidaná zátěž", fatigue: 0.55, variantOf: "Goblet Split Squat" },
  "Nordic Hamstring Curl": { pattern: "hamstring", muscle: "hamstrings", unilateral: false, sets: 2, reps: "3–6", baseKg: 0, warmup: false, note: "Zadní stehna; v kleku se zaklesnutými patami pomalu padáš dopředu, kg = přidaná zátěž", fatigue: 0.6 },
  "Single-Leg Glute Bridge": { pattern: "hinge", muscle: "glutes", unilateral: true, sets: 3, reps: "10–15", baseKg: 0, warmup: false, note: "Hýždě; most na jedné noze, druhá zvednutá, kg = přidaná zátěž", fatigue: 0.35, variantOf: "Glute Bridge" },
  "Single-Leg Step-Down": { pattern: "unilateral_quad", muscle: "quads", unilateral: true, sets: 2, reps: "8–12", baseKg: 0, warmup: false, note: "Kvadricepsy a stabilita kolena; ze schodu pomalu spouštíš druhou nohu k zemi, kg = přidaná zátěž", fatigue: 0.4 },
  "Tibialis Raise": { pattern: "dorsiflexion", muscle: "calves", unilateral: false, sets: 2, reps: "15–25", baseKg: 0, warmup: false, note: "Holenní sval; zády u zdi zvedáš špičky nahoru, kg = přidaná zátěž", fatigue: 0.15 },
  "Walking Lunge": { pattern: "lunge", muscle: "glutes", unilateral: true, sets: 3, reps: "8–12", baseKg: 0, warmup: false, note: "Hýždě a stehna; výpady v chůzi s vlastní vahou, kg = přidaná zátěž", fatigue: 0.5, variantOf: "Dumbbell Walking Lunge" },
  "Bicycle Crunch": { pattern: "rotation", muscle: "core", unilateral: false, sets: 2, reps: "10–20", baseKg: 0, warmup: false, note: "Šikmé a přímé břišní svaly; vleže střídavě přitahuješ loket k opačnému koleni, kg = přidaná zátěž", fatigue: 0.3 },
  "Bird Dog": { pattern: "anti_rotation", muscle: "core", unilateral: true, sets: 2, reps: "8–12", baseKg: 0, warmup: false, note: "Střed těla a spodní záda; ve vzporu klečmo natahuješ opačnou ruku a nohu, kg = přidaná zátěž", fatigue: 0.2 },
  "Crunch": { pattern: "trunk_flexion", muscle: "core", unilateral: false, sets: 3, reps: "12–20", baseKg: 0, warmup: false, note: "Přímý sval břišní; zkracovačky vleže, kg = přidaná zátěž", fatigue: 0.25 },
  "Decline Sit-Up": { pattern: "core", muscle: "core", unilateral: false, sets: 3, reps: "10–15", baseKg: 0, warmup: false, note: "Břišní svaly a flexory kyčle; sed-lehy na šikmé lavici hlavou dolů, kg = přidaná zátěž", fatigue: 0.4, variantOf: "Machine Crunch" },
  "Reverse Crunch": { pattern: "trunk_flexion", muscle: "core", unilateral: false, sets: 3, reps: "10–15", baseKg: 0, warmup: false, note: "Spodní část břicha; vleže přitahuješ kolena a podsazuješ pánev, kg = přidaná zátěž", fatigue: 0.3 },
  "Box Jump": { pattern: "jump", muscle: "quads", unilateral: false, sets: 3, reps: "4–6", baseKg: null, warmup: false, note: "Výbušnost nohou; výskok snožmo na bednu, měkký dopad, dolů sestup, kg = bez zátěže", fatigue: 0.35 },
  "Squat Jump": { pattern: "jump", muscle: "quads", unilateral: false, sets: 3, reps: "5–6", baseKg: null, warmup: false, note: "Výbušnost nohou; z podřepu výskok co nejvýš, měkký dopad a krátká pauza, kg = bez zátěže", fatigue: 0.35 },
  "Pogo Hop": { pattern: "jump", muscle: "calves", unilateral: false, sets: 3, reps: "15–20", baseKg: null, warmup: false, note: "Pružnost kotníků a lýtek; rychlé nízké poskoky po špičkách s téměř propnutými koleny, kg = bez zátěže", fatigue: 0.25 },
  "Superman": { pattern: "trunk_extension", muscle: "lower_back", unilateral: false, sets: 2, reps: "10–15", baseKg: 0, warmup: false, note: "Spodní záda a hýždě; vleže na břiše zvedáš paže a nohy, kg = přidaná zátěž", fatigue: 0.25 },
  "V-Up": { pattern: "trunk_flexion", muscle: "core", unilateral: false, sets: 2, reps: "8–12", baseKg: 0, warmup: false, note: "Břišní svaly; z lehu současně zvedáš natažené nohy a trup do V, kg = přidaná zátěž", fatigue: 0.4 },
  "Stability Ball Leg Curl": { pattern: "hamstring", muscle: "hamstrings", unilateral: false, sets: 3, reps: "8–12", baseKg: 0, warmup: false, note: "Zadní stehna a hýždě; vleže s patami na gymballu přitahuješ míč k hýždím, kg = přidaná zátěž", fatigue: 0.4 },
  "Slider Leg Curl": { pattern: "hamstring", muscle: "hamstrings", unilateral: false, sets: 3, reps: "8–12", baseKg: 0, warmup: false, note: "Zadní stehna a hýždě; vleže v mostu klouzáš patami na klouzačkách k hýždím a zpět, kg = přidaná zátěž", fatigue: 0.4, variantOf: "Stability Ball Leg Curl" },
  "Close-Grip Barbell Bench Press": { pattern: "triceps", muscle: "triceps", unilateral: false, sets: 3, reps: "6–10", baseKg: 40, warmup: true, note: "Tricepsy a hrudník; bench s osou úchopem na šíři ramen, lokty u těla, kg = kotouče + osa", fatigue: 0.9 },
  "Reverse-Grip Barbell Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "6–10", baseKg: 40, warmup: true, note: "Horní hrudník a tricepsy; bench s osou podhmatem, kg = kotouče + osa", fatigue: 0.95, variantOf: "Barbell Bench Press" },
  "Wide-Grip Barbell Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "6–10", baseKg: 45, warmup: true, note: "Hrudník; bench s osou širším úchopem, kratší dráha a víc prsních svalů, kg = kotouče + osa", fatigue: 1, variantOf: "Barbell Bench Press" },
  "High-Incline Barbell Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "6–10", baseKg: 30, warmup: true, note: "Horní hrudník a ramena; tlak osy na lavici se strmým sklonem 45–60°, kg = kotouče + osa", fatigue: 0.95, variantOf: "Incline Barbell Bench Press" },
  "Decline Barbell Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "6–10", baseKg: 45, warmup: true, note: "Spodní hrudník; bench s osou na lavici hlavou dolů, kg = kotouče + osa", fatigue: 1, variantOf: "Barbell Bench Press" },
  "Decline Dumbbell Bench Press": { pattern: "push", muscle: "chest", unilateral: false, sets: 3, reps: "8–12", baseKg: 16, warmup: true, note: "Spodní hrudník; tlak jednoruček na lavici hlavou dolů, kg = 1 jednoručka", fatigue: 0.9, variantOf: "Dumbbell Bench Press" },
  "Band Assisted Pull-Up": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "5–10", baseKg: 0, warmup: false, note: "Široký sval zádový; shyby s gumou pod koleny nebo chodidly, která pomáhá, kg = bez kg, pomoc podle síly gumy", fatigue: 0.75, variantOf: "Assisted Pull-Up" },
  "Neutral-Grip Pull-Up": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "5–10", baseKg: 0, warmup: true, note: "Široký sval zádový a biceps; shyby s dlaněmi proti sobě, šetrné k ramenům, kg = přidaná zátěž", fatigue: 0.9, variantOf: "Pull-Up" },
  "Weighted Pull-Up": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "4–8", baseKg: 5, warmup: true, note: "Široký sval zádový; shyby se zátěží na opasku nebo jednoručkou mezi chodidly, kg = přidaná zátěž", fatigue: 1, variantOf: "Pull-Up" },
  "Wide-Grip Pull-Up": { pattern: "pull_vertical", muscle: "back", unilateral: false, sets: 3, reps: "5–10", baseKg: 0, warmup: true, note: "Široký sval zádový; shyby širokým nadhmatem, kg = přidaná zátěž", fatigue: 0.9, variantOf: "Pull-Up" }
};

// The groups' names in English, and the leg groups a key ride keeps fresh.
const FOCUS_GROUP_EN = { chest: 'chest', upper_back: 'upper back', lats: 'lats', front_delts: 'front delts', side_delts: 'side delts', rear_delts: 'rear delts', biceps: 'biceps', triceps: 'triceps', abs: 'abs', obliques: 'obliques', quads: 'quads', hamstrings: 'hamstrings', hips: 'glutes and hips', calves: 'calves', forearms: 'forearms', traps: 'traps', lower_back: 'lower back' };
const LEG_GROUPS = ['quads', 'hamstrings', 'hips', 'calves'];
// One chosen group in a targeted session: at most this many exercises and work
// sets. A small muscle gets indirect work from the big lifts and grip, so less.
const FOCUS_BIG = { exercises: 3, sets: 10 }, FOCUS_SMALL = { exercises: 2, sets: 6 };
const SMALL_FOCUS_GROUPS = new Set(['forearms', 'calves', 'biceps', 'triceps', 'side_delts', 'rear_delts', 'traps', 'abs', 'obliques']);
const focusCap = group => SMALL_FOCUS_GROUPS.has(group) ? FOCUS_SMALL : FOCUS_BIG;
// Overhand forearm work (reverse wrist curl, reverse curls) counts as one
// movement, so a forearm session takes one of them, not three.
const focusPattern = name => ({ wrist_extension: 'overhand', reverse_curl: 'overhand' })[EXERCISES[name].pattern] || EXERCISES[name].pattern;
export const FOCUS_GROUPS = {
  chest: {label:'Hrudník', exercises:['Dumbbell Bench Press','Machine Chest Press','Barbell Bench Press','Incline Dumbbell Press','Pec Deck','Cable Fly','Low-to-High Cable Fly','Incline Smith Machine Press','Incline Barbell Bench Press','Smith Machine Bench Press','Flat-Bench Cable Fly','Cable Bench Press','Standing Cable Chest Press','Decline Cable Bench Press','High-to-Low Cable Fly','Incline Cable Bench Press','Standing Single-Arm Cable Chest Press','Single-Arm Cable Fly','Decline Machine Chest Press','Incline Machine Chest Press','Dumbbell Chest Fly', "Wall Push-Up", 'Push-Up']},
  upper_back: {label:'Horní záda', exercises:['Seated Cable Row','Standing Machine Row','Single-Arm Dumbbell Row','Single-Arm Cable Row','Wide-Grip Seated Cable Row','Barbell Row','T-Bar Row','Chest-Supported Machine Row','TRX Row','Inverted Row','Smith Machine Bent-Over Row','Standing Straight-Bar Cable Row','Supinating Cable Row','Underhand Machine Row','Iso-Lateral Machine Row','Seal Row','Kettlebell Gorilla Row','Kettlebell Renegade Row','Band Row','Barbell Landmine Row','Meadows Row', "Reverse Snow Angel", "Prone W Raise"]},
  lats: {label:'Široký sval zádový', exercises:['Lat Pulldown','Cable Pullover','Close-Grip Lat Pulldown','Pull-Up','Assisted Pull-Up','Chin-Up','Straight-Arm Lat Pulldown','Neutral-Grip Lat Pulldown','Single-Arm Lat Pulldown','Wide-Grip Lat Pulldown','Machine High Row','Machine Lat Pullover','Dumbbell Pullover','Barbell Pullover','Kneeling Band Pulldown', "Prone Lat Pull"]},
  front_delts: {label:'Přední ramena', exercises:['Seated Dumbbell Shoulder Press','Machine Shoulder Press','Arnold Press','Barbell Overhead Press','Landmine Press','Smith Machine Overhead Press','Cable Front Raise','Cable Overhead Press','Dumbbell Front Raise','Dumbbell Push Press','Single-Arm Dumbbell Clean and Press','Double Kettlebell Clean and Press','Double Kettlebell Overhead Press','Band Overhead Press', "Bent-Knee Pike Push-Up"]},
  side_delts: {label:'Boční ramena', exercises:['Standing Machine Lateral Raise','Cable Lateral Raise','Dumbbell Lateral Raise','Leaning Cable Lateral Raise','Band Lateral Raise','Cable Upright Row','Dumbbell Upright Row','Barbell Upright Row', "Side-Lying Shoulder Abduction"]},
  rear_delts: {label:'Zadní ramena', exercises:['Reverse Pec Deck','Cable Rear Delt Fly','Face Pull','Dumbbell Rear Delt Fly','Band Pull-Apart','Cable External Rotation','Single-Arm Cable Rear Delt Row','Cuban Press','Barbell Rear Delt Row','Prone Y-T Raise']},
  biceps: {label:'Biceps', exercises:['Cable Curl','Dumbbell Curl','Hammer Curl','Incline Dumbbell Curl','Cable Rope Hammer Curl','EZ Bar Curl','Preacher Curl','Machine Preacher Curl','Bayesian Cable Curl','Dumbbell Concentration Curl','Zottman Curl','Barbell Curl','Spider Curl','Band Curl', "Self-Resisted Biceps Curl"]},
  triceps: {label:'Triceps', exercises:['Rope Triceps Pushdown','Overhead Cable Triceps Extension','Cable Triceps Kickback','Overhead Dumbbell Triceps Extension','EZ Bar Skull Crusher','Dip','Assisted Dip','Close-Grip Smith Machine Bench Press','Straight-Bar Triceps Pushdown','Overhead Straight-Bar Cable Triceps Extension','Cross-Body Cable Triceps Extension','Reverse-Grip Triceps Pushdown','Single-Arm Overhead Cable Triceps Extension','Machine Triceps Extension','Close-Grip Push-Up on a Dumbbell','Bench Dip','Diamond Push-Up','Close-Grip Barbell Bench Press', "Close-Grip Wall Push-Up"]},
  abs: {label:'Břišní svaly', exercises:['Machine Crunch','Cable Crunch','Hanging Leg Raise','Medicine Ball Slam',"Captain's Chair Knee Raise",'Turkish Get-Up','Bird Dog','Crunch','Reverse Crunch','V-Up', "Dead Bug Heel Tap", 'Dead Bug']},
  obliques: {label:'Šikmé břišní svaly', exercises:['Pallof Press','Cable Woodchop','Cable Side Bend','Torso Rotation Machine','Dumbbell Russian Twist','Dumbbell Windmill','Bicycle Crunch', "Quadruped Shoulder Tap"]},
  quads: {label:'Přední stehna', exercises:['Leg Press','Pendulum Squat','Leg Extension','Dumbbell Bulgarian Split Squat','Goblet Squat','Dumbbell Sumo Squat','Barbell Back Squat','Barbell Front Squat','Smith Machine Squat','Hack Squat','Smith Machine Front Squat','Belt Squat','Dumbbell Front Squat','Goblet Split Squat','Dumbbell Overhead Squat','Dumbbell Squat','Dumbbell Thruster','Barbell Split Squat','Barbell Thruster','Band Squat','TRX Squat','Single-Leg Step-Down','Box Jump','Squat Jump', "Bodyweight Split Squat", "Squat to Calf Raise", 'Bodyweight Squat']},
  hamstrings: {label:'Zadní stehna', exercises:['Lying Leg Curl','Dumbbell Romanian Deadlift','Barbell Romanian Deadlift','Single-Leg Dumbbell Romanian Deadlift','Seated Leg Curl','Trap Bar Deadlift','Smith Machine Sumo Romanian Deadlift','Band Leg Curl','Nordic Hamstring Curl','Stability Ball Leg Curl', "Bodyweight Hip Hinge", "Hamstring Bridge Walkout", "Hamstring Bridge"]},
  hips: {label:'Hýždě a kyčle', exercises:['Hip Thrust Machine','Hip Abduction Machine','Hip Adduction Machine','Barbell Hip Thrust','High-Foot Leg Press','Cable Glute Kickback','Glute-Focused Back Extension','Cable Pull-Through','Forward-Leaning Hip Abduction Machine','Cable Hip Abduction','Dumbbell Reverse Lunge','Dumbbell Step-Up','Dumbbell Sumo Squat','Smith Machine Hip Thrust','Smith Machine Split Squat','Glute Kickback Machine','Trap Bar Deadlift','Kettlebell Swing','Box Step-Up','Reverse Hack Squat','Reverse Hyperextension','Dumbbell Cossack Squat','Dumbbell Deadlift','Alternating Goblet Curtsy Lunge','Dumbbell Lateral Lunge','Dumbbell Walking Lunge','Barbell Deadlift','Sumo Deadlift','Band Glute Bridge','Band Hip Abduction','Side-Lying Hip Abduction','Fire Hydrant','Forward Lunge', "Bodyweight Reverse Lunge", 'Glute Bridge']},
  calves: {label:'Lýtka', exercises:['Standing Calf Raise','Single-Leg Calf Raise','Seated Calf Raise','Leg Press Calf Raise','Dumbbell Tibialis Raise','Bent-Knee Calf Raise','Tibialis Raise','Pogo Hop']},
  forearms: {label:'Předloktí', exercises:['Dumbbell Wrist Curl','Dumbbell Reverse Wrist Curl','Cable Reverse Curl','Reverse-Grip Barbell Curl','Wrist Roller','EZ Bar Reverse Preacher Curl', "Quadruped Palm Lift"]},
  traps: {label:'Trapézy', exercises:['Dumbbell Shrug','Barbell Shrug','Smith Machine Shrug','Cable Upright Row','Dumbbell Upright Row','Barbell Upright Row', "Prone Y Raise"]},
  lower_back: {label:'Spodní záda', exercises:['Back Extension','Barbell Good Morning','Machine Back Extension','Superman']}
};
// A grip comes through its machine's main exercise (variantFor), as other variants do.
for (const group of Object.values(FOCUS_GROUPS)) group.exercises = group.exercises.filter(name => !EXERCISES[name]?.grip);
// English exercise notes and muscle group labels: `note` and `label` follow the
// app language (lang.js).
const NOTE_EN = {
  "Wall Push-Up": "Wall push-up. Keep your chin tucked.",
  "Prone W Raise": "Prone W raise. Keep your neck long.",
  "Prone Lat Pull": "Prone lat pulldown. Avoid arching your lower back.",
  "Reverse Snow Angel": "Reverse snow angels. Keep your chest still.",
  "Bent-Knee Pike Push-Up": "Bent-knee pike push-up. Keep your weight off your head.",
  "Self-Resisted Biceps Curl": "Self-resisted biceps curl. Keep your wrist straight.",
  "Close-Grip Wall Push-Up": "Close-grip wall push-up. Avoid flaring your elbows.",
  "Hamstring Bridge": "Hamstring bridge. Avoid lifting by arching your back.",
  "Hamstring Bridge Walkout": "Hamstring bridge walkout. Keep your hips level.",
  "Bodyweight Hip Hinge": "Bodyweight hip hinge. Keep your spine neutral.",
  "Bodyweight Reverse Lunge": "Bodyweight reverse lunge. Keep your front knee in line with your toes.",
  "Squat to Calf Raise": "Squat to calf raise. Keep your toes on the floor.",
  "Dead Bug Heel Tap": "Dead bug heel taps. Keep your lower back against the floor.",
  "Quadruped Shoulder Tap": "Quadruped shoulder taps. Keep your pelvis still.",
  "Bodyweight Split Squat": "Bodyweight split squat. Keep your front knee in line with your toes.",
  "Prone Y Raise": "Prone Y raise. Keep your neck neutral.",
  "Side-Lying Shoulder Abduction": "Side-lying shoulder abduction. Avoid rolling backwards.",
  "Quadruped Palm Lift": "Quadruped palm lifts. Avoid rolling up onto your fingertips.",
 "Dead Bug": "Reps per side; controlled movement",
 "Push-Up": "Bodyweight; rest your hands on a higher surface if needed",
 "Bodyweight Squat": "Bodyweight; pain-free movement",
 "Glute Bridge": "Bodyweight",
 "Dumbbell Bench Press": "Main press; kg = one dumbbell",
 "Seated Cable Row": "Main pull; kg = total machine load",
 "Seated Dumbbell Shoulder Press": "Free weights; kg = one dumbbell",
 "Leg Press": "Main exercise; kg = total machine load",
 "Lying Leg Curl": "Hamstrings; kg = load per side",
 "Cable Curl": "Biceps; kg = cable stack weight",
 "Dumbbell Curl": "Biceps; kg = one dumbbell",
 "Hammer Curl": "Biceps; kg = one dumbbell",
 "Rope Triceps Pushdown": "Triceps; kg = cable stack weight",
 "Machine Crunch": "Abs; seated crunch machine, kg = total machine load",
 "Machine Chest Press": "Chest; machine",
 "Machine Shoulder Press": "Shoulders; machine",
 "Standing Machine Row": "Back; standing rowing machine",
 "Lat Pulldown": "Lats; high pulley",
 "Leg Extension": "Quads; ideally one leg at a time",
 "Hip Thrust Machine": "Glutes; hip thrust",
 "Dumbbell Romanian Deadlift": "Hamstrings/glutes; kg = one dumbbell",
 "Barbell Romanian Deadlift": "Hamstrings/glutes; barbell",
 "Dumbbell Bulgarian Split Squat": "Single-leg strength; kg = one dumbbell",
 "Pendulum Squat": "Quads; pendulum squat",
 "Hip Adduction Machine": "Adductors; machine",
 "Pec Deck": "Chest; pec deck",
 "Reverse Pec Deck": "Rear delts; reverse pec deck",
 "Cable Lateral Raise": "Side delts; one arm at a time on the cable",
 "Hip Abduction Machine": "Abductors; machine",
 "Cable Rear Delt Fly": "Rear delts; one arm at a time on the cable",
 "Pallof Press": "Anti-rotation; one side at a time",
 "Cable Woodchop": "Rotation; one side at a time",
 "Cable Pullover": "Lats; cable",
 "Standing Calf Raise": "Calves; machine",
 "Back Extension": "Lower back and glutes; back extension on the Roman chair with a straight back, kg = added weight",
 "Barbell Bench Press": "Main press; barbell bench press, kg = whole bar",
 "Incline Dumbbell Press": "Upper chest; adjustable bench at 30°, kg = one dumbbell",
 "Single-Arm Dumbbell Row": "Back; supported on a bench, kg = one dumbbell",
 "Standing Machine Lateral Raise": "Side delts; standing lateral raise machine",
 "Face Pull": "Rear delts and shoulder blades; rope on a cable",
 "Overhead Cable Triceps Extension": "Triceps (long head); rope on a cable, behind the head",
 "Goblet Squat": "Squat holding a dumbbell at your chest",
 "Cable Crunch": "Core; cable",
 "Cable Glute Kickback": "Glutes; ankle cuff, low pulley, kg = cable stack weight",
 "Cable Pull-Through": "Glutes and hamstrings; rope between the legs, move from the hips",
 "Cable Hip Abduction": "Glute medius; standing leg abduction on a cable",
 "Barbell Hip Thrust": "Glutes; back on an adjustable bench, padded bar across the hips, kg = whole bar",
 "Dumbbell Reverse Lunge": "Glutes and thighs; reverse lunge, kg = one dumbbell",
 "Dumbbell Step-Up": "Glutes and thighs; step-ups onto an adjustable bench, kg = one dumbbell",
 "Single-Leg Dumbbell Romanian Deadlift": "Hamstrings and glutes, stability; kg = one dumbbell",
 "Dumbbell Sumo Squat": "Wide squat with a dumbbell; inner thighs and glutes",
 "High-Foot Leg Press": "Glutes; feet high and wider on the platform, kg = total machine load",
 "Forward-Leaning Hip Abduction Machine": "Glutes; leaning forward at the edge of the seat",
 "Glute-Focused Back Extension": "Glutes; Roman chair with a rounded back, push the hips into the pad",
 "Cable Fly": "Chest; cable flyes, kg = one side",
 "Low-to-High Cable Fly": "Upper chest; low pulleys, pull diagonally up, kg = one side",
 "Single-Arm Cable Row": "Back; one-arm cable row",
 "Close-Grip Lat Pulldown": "Lats; close neutral grip",
 "Wide-Grip Seated Cable Row": "Upper back and rear delts; wide grip, elbows out",
 "Barbell Row": "Back; bent-over barbell row, kg = whole bar",
 "Dumbbell Lateral Raise": "Side delts; kg = one dumbbell",
 "Arnold Press": "Shoulders; rotate the palms, seated on an adjustable bench, kg = one dumbbell",
 "Dumbbell Rear Delt Fly": "Rear delts; chest supported on an incline bench, kg = one dumbbell",
 "Incline Dumbbell Curl": "Biceps (long head); incline bench, kg = one dumbbell",
 "Cable Rope Hammer Curl": "Biceps and brachialis; rope on a cable",
 "Cable Triceps Kickback": "Triceps; one arm, bent over at a cable",
 "Overhead Dumbbell Triceps Extension": "Triceps (long head); one dumbbell in both hands behind the head",
 "Single-Leg Calf Raise": "Calves; one leg with a dumbbell, hand support",
 "Barbell Back Squat": "Barbell squat in a rack; kg = whole bar",
 "Barbell Front Squat": "Barbell front squat in a rack; kg = whole bar",
 "Smith Machine Squat": "Squat in a Smith machine; kg = plates + Smith bar",
 "Smith Machine Split Squat": "Glutes and thighs; Bulgarian split squat in a Smith machine, rear foot on a bench, kg = plates + bar",
 "Smith Machine Hip Thrust": "Glutes; hip thrust under a Smith bar, back on a bench, kg = plates + bar",
 "Incline Smith Machine Press": "Upper chest; incline bench under a Smith machine, kg = plates + bar",
 "Barbell Overhead Press": "Shoulders; standing overhead press from a rack, kg = whole bar",
 "Dumbbell Wrist Curl": "Forearms (flexors); forearms on a bench, palms up, kg = one dumbbell",
 "Dumbbell Reverse Wrist Curl": "Forearms (extensors); forearms on a bench, palms down, kg = one dumbbell",
 "Cable Reverse Curl": "Forearms and brachioradialis; overhand grip on a straight bar, low pulley",
 "Dumbbell Shrug": "Traps; shoulders up to the ears and hold, kg = one dumbbell",
 "Barbell Shrug": "Traps; bar from a rack at thigh height, kg = whole bar",
 "Smith Machine Shrug": "Traps; Smith bar at thigh height, kg = plates + bar",
 "Cable Upright Row": "Traps and side delts; bar on a low pulley, elbows no higher than the shoulders",
 "Barbell Good Morning": "Lower back and hamstrings; bar on the back from a rack, flat back, kg = whole bar",
 "Pull-Up": "Lats; overhand pull-ups, kg = added weight. If you can't do 5 clean reps, use the assisted machine or a band",
 "Chin-Up": "Lats and biceps; underhand pull-ups, shoulder-width grip, kg = added weight",
 "Assisted Pull-Up": "Lats; kg = machine counterweight, less is harder. Set it so you have 2–3 reps in reserve",
 "Hanging Leg Raise": "Abs; hanging from a bar without swinging, bent knees make it easier",
 "Dip": "Triceps and chest; on dip bars, go only as deep as your shoulders stay pain-free, kg = added weight",
 "Assisted Dip": "Triceps and chest; kg = machine counterweight, less is harder",
 "Kettlebell Swing": "Glutes and hamstrings; swing from the hips, not the shoulders, kg = kettlebell",
 "EZ Bar Curl": "Biceps; standing with an EZ bar, kg = bar with plates",
 "EZ Bar 21s": "Biceps; standing with an EZ bar, 7 bottom half, 7 top half, 7 full reps without a break, kg = bar with plates",
 "EZ Bar Skull Crusher": "Triceps; lying on a bench, lower the EZ bar behind your forehead, kg = bar with plates",
 "Preacher Curl": "Biceps; preacher bench with an EZ bar, don't snap the elbows straight at the bottom, kg = bar with plates",
 "Band Pull-Apart": "Rear delts and shoulder blades; pull a band apart in front of your chest, pick the band by strength",
 "Hack Squat": "Quads; hack squat machine, kg = plates on the machine",
 "Seated Leg Curl": "Hamstrings; seated leg curl, kg = total machine load",
 "Glute Kickback Machine": "Glutes; kickback machine, kg = load per side",
 "Seated Calf Raise": "Calves (mainly the soleus); seated with the pad on your knees, kg = total machine load",
 "T-Bar Row": "Back; bent-over T-bar row with a flat back, kg = plates",
 "Chest-Supported Machine Row": "Back without loading the lower back; chest on the pad, kg = total machine load",
 "TRX Row": "Back; rows on a suspension trainer, the more horizontal, the harder",
 "Incline Barbell Bench Press": "Upper chest; incline bench with a racked barbell, kg = whole bar",
 "Trap Bar Deadlift": "Glutes, thighs and back; trap bar deadlift, flat back, kg = bar with plates",
 "Landmine Press": "Shoulders and upper chest; one arm, pressing up at an angle, easier on the shoulders, kg = plates on the end of the bar",
 "Medicine Ball Slam": "Core and power; a non-bouncing medicine ball, kg = ball",
 "Box Step-Up": "Glutes and thighs; step-ups onto a knee-high box, kg = one dumbbell in each hand (0 = bodyweight)",
 "Smith Machine Bench Press": "Chest; flat bench under the Smith bar, kg = plates + bar",
 "Decline Smith Machine Bench Press": "Lower chest; head-down bench under the Smith bar, kg = plates + bar",
 "Inverted Row": "Back; bodyweight rows to the Smith bar, the lower the bar, the harder, kg = added weight",
 "Smith Machine Bent-Over Row": "Back; bent-over row with the Smith bar, kg = plates + bar",
 "Smith Machine Overhead Press": "Shoulders; standing Smith bar overhead press, kg = plates + bar",
 "Seated Smith Machine Overhead Press": "Shoulders; seated on a bench under the Smith bar, kg = plates + bar",
 "Close-Grip Smith Machine Bench Press": "Triceps; close grip under the Smith bar, kg = plates + bar",
 "Smith Machine Front Squat": "Quads; Smith bar on the front of your shoulders, kg = plates + bar",
 "Smith Machine Sumo Romanian Deadlift": "Hamstrings, glutes and adductors; wide stance at the Smith bar, kg = plates + bar",
 "Smith Machine Calf Raise": "Calves; calf raises with the Smith bar on your back, toes on a plate, kg = plates + bar",
 "Smith Machine Reverse Lunge": "Glutes and thighs; reverse lunge with the Smith bar on your back, kg = plates + bar",
 "Smith Machine Romanian Deadlift": "Hamstrings and glutes; Romanian deadlift at the Smith bar, kg = plates + bar",
 "Barbell Reverse Lunge": "Glutes and thighs; reverse lunge with the barbell on your back, kg = plates + bar",
 "Landmine Squat": "Quads and glutes; squat holding the end of the landmine bar at your chest, kg = plates on the end of the bar",
 "Landmine Reverse Lunge": "Glutes and thighs; reverse lunge holding the end of the landmine bar at your chest, kg = plates on the end of the bar",
 "Landmine Rotation": "Rotation; the end of the landmine bar from side to side with straight arms, kg = plates on the end of the bar",
 "Trap Bar Shrug": "Traps; the trap bar held at your sides, kg = bar with plates",
 "Trap Bar Romanian Deadlift": "Hamstrings and glutes; Romanian deadlift with the trap bar, knees only slightly bent, kg = bar with plates",
 "Kettlebell Goblet Squat": "Quads and glutes; squat holding a kettlebell at your chest, kg = one kettlebell",
 "Flat-Bench Cable Fly": "Chest; lying flyes on a bench between the cables, kg = one side",
 "Cable Bench Press": "Chest; bench press with handles from the low pulleys, kg = one side",
 "Standing Cable Chest Press": "Chest; standing press from pulleys at chest height, kg = one side",
 "Decline Cable Bench Press": "Lower chest; head-down bench press with cable handles, kg = one side",
 "High-to-Low Cable Fly": "Lower chest; pulleys high, pull down at an angle in front of your hips, kg = one side",
 "Incline Cable Bench Press": "Upper chest; incline bench between the low pulleys, kg = one side",
 "Standing Single-Arm Cable Chest Press": "Chest and core; one-arm standing press, kg = cable stack weight",
 "Single-Arm Cable Fly": "Chest; one-arm cable fly, kg = cable stack weight",
 "Standing Straight-Bar Cable Row": "Back; standing straight-bar row from a pulley at waist height, kg = cable stack weight",
 "Supinating Cable Row": "Back and biceps; one-arm row turning the palm up, kg = cable stack weight",
 "Straight-Arm Lat Pulldown": "Lats; straight-arm pulldown of a bar from the high pulley to your hips, kg = cable stack weight",
 "Straight-Arm Rope Pulldown": "Lats; light straight-arm pulldown with a rope, kg = cable stack weight",
 "Cable External Rotation": "Rotator cuff and rear delt; rotate your forearm out, elbow at your side, kg = cable stack weight",
 "Cable Front Raise": "Front delts; front raise from the low pulley, kg = cable stack weight",
 "Cable Overhead Press": "Shoulders; overhead press with handles from the low pulleys, kg = one side",
 "Single-Arm Cable Rear Delt Row": "Rear delts; one-arm row with the elbow high and out, kg = cable stack weight",
 "Leaning Cable Lateral Raise": "Side delts; leaning away from the machine for a longer range, kg = cable stack weight",
 "Straight-Bar Triceps Pushdown": "Triceps; straight-bar pushdown from the high pulley, kg = cable stack weight",
 "Overhead Straight-Bar Cable Triceps Extension": "Triceps (long head); bar behind your head, back to the pulley, kg = cable stack weight",
 "Cross-Body Cable Triceps Extension": "Triceps; one arm across the body from a pulley at shoulder height, kg = cable stack weight",
 "Reverse-Grip Triceps Pushdown": "Triceps; underhand-grip pushdown, kg = cable stack weight",
 "Single-Arm Overhead Cable Triceps Extension": "Triceps (long head); one arm overhead from the low pulley, kg = cable stack weight",
 "Cable Side Bend": "Obliques; side bend away from the low pulley, kg = cable stack weight",
 "Single-Arm Rope Triceps Pushdown": "Triceps; one-arm pushdown holding one end of the rope, kg = cable stack weight",
 "V-Bar Triceps Pushdown": "Triceps; V-bar pushdown from the high pulley, kg = cable stack weight",
 "Low-to-High Cable Woodchop": "Rotation; pull from the low pulley diagonally up across the body, kg = cable stack weight",
 "Bench-Supported Straight-Leg Cable Kickback": "Glutes; straight-leg kickback supported on a bench, kg = cable stack weight",
 "30-Degree Cable Shrug": "Traps; shrugs angled up and out from the low pulleys, kg = one side",
 "Cable Wrist Curl": "Forearms (flexors); forearms on a bench, bar from the low pulley, palms up, kg = cable stack weight",
 "Straight-Bar Cable Face Pull": "Rear delts; face pull with a straight bar instead of a rope, kg = cable stack weight",
 "Kneeling Rope Face Pull": "Rear delts; kneeling face pull without help from the legs, kg = cable stack weight",
 "Seated Rope Face Pull": "Rear delts; seated face pull on a bench, kg = cable stack weight",
 "Single-Leg Lying Cable Leg Curl": "Hamstrings; lying leg curl on a bench with a cuff on your ankle, kg = cable stack weight",
 "Single-Arm Underhand Cable Row": "Back; one-arm underhand row, elbow close to your body, kg = cable stack weight",
 "Seated Straight-Bar Cable Row": "Mid back; seated straight-bar row on a bench at the low pulley, kg = cable stack weight",
 "Decline Machine Chest Press": "Lower chest; machine handles lower on your chest, kg = total machine load",
 "Incline Machine Chest Press": "Upper chest; inclined machine press, kg = total machine load",
 "Neutral-Grip Lat Pulldown": "Lats; pulldown with a neutral grip (palms facing) at shoulder width",
 "Single-Arm Lat Pulldown": "Lats; one-arm pulldown with a handle, kg = total machine load",
 "Wide-Grip Lat Pulldown": "Lats and upper back; wide overhand grip on the long bar",
 "Underhand Lat Pulldown": "Lats and biceps; pulldown with an underhand grip at shoulder width",
 "Leg Press Calf Raise": "Calves; calf presses with the balls of your feet on the bottom edge of the leg press platform, kg = total machine load",
 "Single-Leg Press": "Quads and glutes; one-leg leg press, kg = total machine load",
 "Reverse Hack Squat": "Glutes and hamstrings; facing the pad of the hack squat, hips go back, kg = plates on the machine",
 "Underhand Machine Row": "Back and biceps; underhand rows with chest support, kg = total machine load",
 "Machine High Row": "Lats and upper back; high row down at an angle on a plate-loaded machine, kg = plates per side",
 "Iso-Lateral Machine Row": "Back; rows with each arm separately on a plate-loaded machine, kg = plates per side",
 "Machine Lat Pullover": "Lats; seated pullover machine, kg = total machine load",
 "Machine Back Extension": "Lower back; seated extension against the pad, kg = total machine load",
 "Reverse Hyperextension": "Glutes and lower back; lying face down, lift both legs back, kg = pendulum load",
 "Machine Preacher Curl": "Biceps; biceps machine with arm support, kg = total machine load",
 "Machine Triceps Extension": "Triceps; seated triceps machine, kg = total machine load",
 "Belt Squat": "Quads and glutes; squat with the load on a belt, no load on the spine, kg = machine load",
 "Captain's Chair Knee Raise": "Abs; knee raises supported on your forearms, kg = added weight",
 "Torso Rotation Machine": "Obliques; seated torso rotation machine, kg = total machine load",
"Dumbbell Chest Fly": "Chest; dumbbell flyes lying on a flat bench, kg = one dumbbell",
"Incline Dumbbell Chest Fly": "Upper chest; flyes on an incline bench, kg = one dumbbell",
"Neutral-Grip High-Incline Dumbbell Press": "Upper chest and shoulders; steep incline, palms facing each other, kg = one dumbbell",
"Neutral-Grip Dumbbell Bench Press": "Chest and triceps; flat bench, palms facing, easy on the shoulders, kg = one dumbbell",
"Single-Arm Dumbbell Bench Press": "Chest and core; one-arm press lying down, the other side holds the torso, kg = dumbbell",
"Chest-Supported Dumbbell Row": "Mid back; dumbbell rows lying face down on an incline bench, kg = one dumbbell",
"Dumbbell Back Extension": "Lower back and glutes; Roman chair extensions with a dumbbell at your chest, kg = dumbbell",
"Dumbbell Pullover": "Lats and chest; dumbbell in an arc behind your head lying on a bench, kg = dumbbell",
"Cuban Press": "Rotator cuff and shoulders; upright row, rotate the forearms up, press overhead, light dumbbells",
"Dumbbell Front Raise": "Front delts; front raise with dumbbells to shoulder height, kg = one dumbbell",
"Incline Dumbbell Front Raise": "Front delts; front raise lying back on an incline bench, longer range, kg = one dumbbell",
"Dumbbell Push Press": "Shoulders and legs; overhead dumbbell press with a dip and leg drive, kg = one dumbbell",
"Seated Dumbbell Lateral Raise": "Side delts; seated lateral raise with no swing, kg = one dumbbell",
"Seated Dumbbell Rear Delt Fly": "Rear delts; bent-over flyes seated on the end of a bench, kg = one dumbbell",
"Dumbbell Upright Row": "Traps and side delts; dumbbells pulled up along the body to chest height, kg = one dumbbell",
"Side Plank Lateral Raise": "Side delts and obliques; lateral raise from a side plank on the forearm, kg = dumbbell",
"Single-Arm Dumbbell Overhead Press": "Shoulders and core; standing one-arm overhead press, kg = dumbbell",
"Standing Dumbbell Shoulder Press": "Shoulders and triceps; standing dumbbell overhead press, kg = one dumbbell",
"Bayesian Cable Curl": "Biceps; one arm from the low pulley facing away, arm behind your body, biceps stretched, kg = cable stack weight",
"Close-Grip Push-Up on a Dumbbell": "Triceps and chest; push-ups with both hands on one dumbbell lying on its side, kg = added weight",
"Cross-Body Hammer Curl": "Brachialis and forearms; hammer curl across the body to the opposite shoulder, kg = one dumbbell",
"Dumbbell Concentration Curl": "Biceps; seated, elbow braced on the inside of your thigh, kg = dumbbell",
"Dumbbell Preacher Curl": "Biceps; dumbbell curls on the preacher bench, kg = one dumbbell",
"Dumbbell Skull Crusher": "Triceps; lying down, lower the dumbbells towards your head by bending the elbows, kg = one dumbbell",
"Dumbbell Triceps Kickback": "Triceps; bent over with a hand on the bench, straighten the elbow back, kg = dumbbell",
"Zottman Curl": "Biceps and forearms; up underhand, turn at the top and lower slowly overhand, kg = one dumbbell",
"Dumbbell Cossack Squat": "Adductors and glutes; deep side squat with a dumbbell at your chest, reps per side, kg = dumbbell",
"Cross-Body Dumbbell Romanian Deadlift": "Hamstrings and glutes; single-leg Romanian deadlift with the dumbbell in the opposite hand, kg = dumbbell",
"Dumbbell Deadlift": "Glutes, hamstrings and back; deadlift with two dumbbells from the floor, kg = one dumbbell",
"Feet-Elevated Dumbbell Glute Bridge": "Glutes and hamstrings; bridge lying down with feet on a bench and a dumbbell on your hips, kg = dumbbell",
"Dumbbell Front Squat": "Quads and glutes; squat with the dumbbells resting on your shoulders, kg = one dumbbell",
"Alternating Goblet Curtsy Lunge": "Glutes and adductors; lunge diagonally back behind the standing leg with a dumbbell at your chest, kg = dumbbell",
"Goblet Bulgarian Split Squat": "Quads and glutes; Bulgarian split squat with the back foot on a bench and a dumbbell at your chest, kg = dumbbell",
"Goblet Split Squat": "Quads and glutes; split squat in place with a dumbbell at your chest, kg = dumbbell",
"Dumbbell Lateral Lunge": "Glutes and adductors; side lunge with a dumbbell at your chest, kg = dumbbell",
"Dumbbell Overhead Squat": "Quads, shoulders and core; squat holding a dumbbell overhead, light weight, kg = dumbbell",
"Single-Leg Dumbbell Hip Thrust": "Glutes; single-leg hip thrust with your back on a bench and a dumbbell on your hip, kg = dumbbell",
"Dumbbell Squat": "Quads and glutes; squat with dumbbells held by your sides, kg = one dumbbell",
"Dumbbell Thruster": "Legs and shoulders; front squat flowing into an overhead press, kg = one dumbbell",
"Dumbbell Tibialis Raise": "Tibialis; seated on a bench, lift your toes with a dumbbell on your feet, kg = dumbbell",
"Dumbbell Walking Lunge": "Glutes and thighs; walking lunges with dumbbells by your sides, reps per leg, kg = one dumbbell",
"Heels-Elevated Dumbbell Front Squat": "Quads; dumbbell front squat with your heels on a plate for more quad work, kg = one dumbbell",
"Dumbbell Russian Twist": "Obliques; sitting leaned back, turn your torso side to side with a dumbbell, kg = dumbbell",
"Dumbbell Side Bend": "Obliques; side bend with a dumbbell in one hand, kg = dumbbell",
"Single-Arm Dumbbell Clean and Press": "Whole body and shoulders; clean a dumbbell from the floor to your shoulder and press it overhead, kg = dumbbell",
"Dumbbell Superman": "Lower back and glutes; lying face down, lift your arms holding light dumbbells and your legs, kg = one dumbbell",
"Dumbbell Windmill": "Obliques, glutes and shoulder; with a dumbbell overhead, hinge sideways towards your foot, kg = dumbbell",
"Bench Dip": "Triceps; dips with your hands on a bench behind you, kg = added weight",
"Barbell Floor Press": "Chest and triceps; barbell press lying on the floor, the shorter range spares the shoulders, kg = plates + bar",
"Barbell Deadlift": "Glutes, hamstrings and back; conventional barbell deadlift from the floor, kg = plates + bar",
"Barbell Pullover": "Lats and chest; barbell in an arc behind your head lying on a bench, kg = plates + bar",
"Rack Pull": "Upper back, glutes and grip; deadlift from the safeties above your knees, shorter range, kg = plates + bar",
"Pendlay Row": "Back; bent-over row from the floor with the torso almost level, each rep from the floor, kg = plates + bar",
"Seal Row": "Mid back; barbell row lying face down on a high bench, no load on the lower back, kg = plates + bar",
"Barbell Rear Delt Row": "Rear delts and upper back; bent-over wide-grip row to the chest, elbows out, kg = plates + bar",
"Barbell Upright Row": "Traps and side delts; barbell pulled up along the body to chest height, kg = plates + bar",
"Seated Barbell Overhead Press": "Shoulders and triceps; seated barbell overhead press with back support, kg = plates + bar",
"Barbell Curl": "Biceps; standing straight-bar curl with an underhand grip, kg = plates + bar",
"Barbell Drag Curl": "Biceps; the bar slides up your body while the elbows go back, kg = plates + bar",
"Barbell Skull Crusher": "Triceps; lying down, lower a straight bar towards your forehead by bending the elbows, kg = plates + bar",
"Reverse-Grip Barbell Curl": "Forearms and brachialis; overhand barbell curl, kg = plates + bar",
"Spider Curl": "Biceps; curl lying face down on an incline bench with the arms hanging straight down, kg = plates + bar",
"Banded Barbell Back Squat": "Quads and glutes; barbell squat with bands anchored below, resistance grows towards the top, kg = plates + bar",
"Barbell Glute Bridge": "Glutes; bridge lying on the floor with a barbell across your hips, kg = plates + bar",
"Barbell Split Squat": "Quads and glutes; split squat with a barbell on your back, kg = plates + bar",
"Barbell Thruster": "Legs and shoulders; barbell front squat flowing into an overhead press, kg = plates + bar",
"Deficit Deadlift": "Glutes, hamstrings and back; deadlift standing on a plate, longer range, kg = plates + bar",
"Pause Squat": "Quads and glutes; barbell squat with a 2 s pause at the bottom, kg = plates + bar",
"Sumo Deadlift": "Glutes, adductors and back; wide-stance deadlift with hands inside the knees, kg = plates + bar",
"Kettlebell Gorilla Row": "Back; in a deep hinge, alternately row two kettlebells off the floor, kg = one kettlebell",
"Kettlebell Renegade Row": "Back and core; in a plank on two kettlebells, row one to your hip at a time, kg = one kettlebell",
"Single-Arm Kettlebell Row": "Back; one-arm kettlebell row with a hand on the bench, kg = kettlebell",
"Double Kettlebell Clean and Press": "Whole body and shoulders; clean two kettlebells to your shoulders and press them overhead, kg = one kettlebell",
"Kettlebell Push Press": "Shoulders and legs; overhead press of two kettlebells with a short dip, kg = one kettlebell",
"Single-Arm Kettlebell Overhead Press": "Shoulders and obliques; one-kettlebell overhead press with a slight lean of the torso, kg = kettlebell",
"Double Kettlebell Overhead Press": "Shoulders and triceps; standing overhead press with two kettlebells, kg = one kettlebell",
"Kettlebell Goblet Curl": "Biceps; curl one kettlebell held by the horns in both hands, kg = kettlebell",
"Kettlebell Romanian Deadlift": "Hamstrings and glutes; Romanian deadlift with kettlebells, kg = one kettlebell",
"Kettlebell Sumo Deadlift": "Glutes and adductors; wide-stance deadlift with a kettlebell between your feet, kg = kettlebell",
"Kettlebell Thruster": "Legs and shoulders; kettlebell front squat flowing into an overhead press, kg = one kettlebell",
"Kettlebell Windmill": "Obliques, glutes and shoulder; with a kettlebell overhead, hinge sideways, kg = kettlebell",
"Turkish Get-Up": "Whole body and shoulder stability; from lying to standing and back with a kettlebell overhead, reps per side, kg = kettlebell",
"Kneeling Band Pulldown": "Lats; kneeling, pull a band anchored overhead down to your chest, no kg, resistance set by the band",
"Band Pullover": "Lats; pull the band down to your hips in an arc with straight arms, no kg, resistance set by the band",
"Band Row": "Mid back; row a band anchored at waist height to your stomach, no kg, resistance set by the band",
"Seated Band Pulldown": "Lats; seated, pull a band anchored overhead down, no kg, resistance set by the band",
"Straight-Arm Band Pulldown": "Lats; standing, pull the band to your thighs with straight arms, no kg, resistance set by the band",
"Band External Rotation": "Rotator cuff; with your elbow at your side, rotate the forearm out against the band, no kg, resistance set by the band",
"Band High Face Pull": "Rear delts and upper back; pull a band anchored high towards your face, no kg, resistance set by the band",
"Band Lateral Raise": "Side delts; lateral raise with a band under your feet, no kg, resistance set by the band",
"Band Overhead Press": "Shoulders and triceps; overhead press with a band under your feet, no kg, resistance set by the band",
"Single-Arm Band Lateral Raise": "Side delt; one-arm lateral raise with a band under your foot, no kg, resistance set by the band",
"Band Curl": "Biceps; curl with a band under your feet, no kg, resistance set by the band",
"Band Triceps Kickback": "Triceps; bent over, straighten your elbows back against the band, no kg, resistance set by the band",
"Band Glute Bridge": "Glutes; bridge lying down with a mini band above your knees, pushing the knees out, no kg, resistance set by the band",
"Band Good Morning": "Hamstrings and lower back; hip hinge with a band under your feet and behind your neck, no kg, resistance set by the band",
"Band Leg Curl": "Hamstrings; curl your heel to your glutes against a band anchored in front, no kg, resistance set by the band",
"Band Pull-Through": "Glutes; facing away from a band anchored low, hinge and drive the hips forward, no kg, resistance set by the band",
"Band Romanian Deadlift": "Hamstrings and glutes; Romanian deadlift with a band under your feet, no kg, resistance set by the band",
"Band Squat": "Quads and glutes; squat with a band under your feet and the ends at your shoulders, no kg, resistance set by the band",
"Banded Eccentric Tibialis Raise": "Tibialis; seated, pull your toes up against a band and let them go slowly, no kg, resistance set by the band",
"Band Hip Abduction": "Side glutes; with a mini band above your knees or at your ankles, push your legs apart, no kg, resistance set by the band",
"Banded Clamshell": "Side glutes; lying on your side with a mini band above the knees, open the top knee, no kg, resistance set by the band",
"Plate Front Raise": "Front delts; front raise holding a plate with both hands, kg = plate",
"Wrist Roller": "Forearms; roll a plate on a cord up onto a stick and back down, reps = roll-ups, kg = plate",
"Plate Forward Lunge": "Glutes and thighs; forward lunge holding a plate at your chest, kg = plate",
"EZ Bar Reverse Preacher Curl": "Forearms and brachialis; overhand EZ-bar curl on the preacher bench, kg = plates + bar",
"Barbell Landmine Row": "Back; two-hand bent-over row of the bar end in the landmine, kg = plates on the bar end",
"Meadows Row": "Lats and upper back; one-arm row of the landmine bar end standing side-on, kg = plates on the bar end",
"TRX Squat": "Quads and glutes; deep squat holding the TRX handles for support, kg = added weight",
"Kneeling Push-Up": "Chest and triceps; push-ups with your knees on the floor, an easier version, kg = added weight",
"Decline Push-Up": "Upper chest and shoulders; push-ups with your feet on a bench, a harder version, kg = added weight",
"Incline Push-Up": "Chest and triceps; push-ups with your hands on a bench, an easier version, kg = added weight",
"B-Stance Back Extension": "Glutes and hamstrings; back extension on the Roman chair with the weight mostly on one leg, kg = added weight",
"Prone Y-T Raise": "Lower traps and rear delts; lying face down, lift your arms into a Y and a T, kg = added weight",
"Diamond Push-Up": "Triceps and chest; push-ups with your hands together under your chest, kg = added weight",
"Bent-Knee Calf Raise": "Calves, mainly the soleus; calf raises with a bent knee, kg = added weight",
"Alternating Lateral Lunge": "Glutes and adductors; alternating side lunges with bodyweight, kg = added weight",
"Bodyweight Box Squat": "Quads and glutes; squat down to a bench or box and back up, kg = added weight",
"Side-Lying Hip Abduction": "Side glutes; lying on your side, lift the straight top leg, kg = added weight",
"Bulgarian Split Squat": "Quads and glutes; Bulgarian split squat with the back foot on a bench, bodyweight, kg = added weight",
"Cossack Squat": "Adductors and glutes; deep side squat with bodyweight, kg = added weight",
"Eccentric Heel Drop": "Calves and Achilles; up on both legs, down slowly on one, kg = added weight",
"Fire Hydrant": "Side glutes; on all fours, lift a bent leg out to the side, kg = added weight",
"Forward Lunge": "Glutes and thighs; forward lunge with bodyweight, kg = added weight",
"Frog Pump": "Glutes; bridge with the soles together and knees out, short range, kg = added weight",
"Front-Foot-Elevated Split Squat": "Quads and glutes; split squat with the front foot on a plate, longer range, kg = added weight",
"Nordic Hamstring Curl": "Hamstrings; kneeling with your heels held, lower yourself forward slowly, kg = added weight",
"Single-Leg Glute Bridge": "Glutes; bridge on one leg with the other raised, kg = added weight",
"Single-Leg Step-Down": "Quads and knee control; from a step, lower the other foot slowly to the floor, kg = added weight",
"Tibialis Raise": "Tibialis; back against a wall, lift your toes up, kg = added weight",
"Walking Lunge": "Glutes and thighs; walking lunges with bodyweight, kg = added weight",
"Bicycle Crunch": "Obliques and abs; lying down, bring an elbow to the opposite knee in turn, kg = added weight",
"Bird Dog": "Core and lower back; on all fours, reach the opposite arm and leg, kg = added weight",
"Crunch": "Abs; lying crunches, kg = added weight",
"Decline Sit-Up": "Abs and hip flexors; sit-ups on a decline bench, kg = added weight",
"Reverse Crunch": "Lower abs; lying down, pull your knees in and curl your pelvis up, kg = added weight",
"Superman": "Lower back and glutes; lying face down, lift your arms and legs, kg = added weight",
"Box Jump": "Leg power; jump with both feet onto a box, land softly, step down, kg = no load",
"Squat Jump": "Leg power; from a half squat jump as high as you can, land softly and pause briefly, kg = no load",
"Pogo Hop": "Ankle and calf stiffness; quick low hops on the balls of your feet with nearly straight knees, kg = no load",
"V-Up": "Abs; from lying, lift straight legs and torso together into a V, kg = added weight",
"Stability Ball Leg Curl": "Hamstrings and glutes; lying with your heels on a gym ball, roll the ball to your glutes, kg = added weight",
"Slider Leg Curl": "Hamstrings and glutes; in a bridge, slide your heels on sliders to your glutes and back, kg = added weight",
"Close-Grip Barbell Bench Press": "Triceps and chest; barbell bench press with a shoulder-width grip, elbows tucked, kg = plates + bar",
"Reverse-Grip Barbell Bench Press": "Upper chest and triceps; barbell bench press with an underhand grip, kg = plates + bar",
"Wide-Grip Barbell Bench Press": "Chest; barbell bench press with a wider grip, a shorter path and more chest, kg = plates + bar",
"High-Incline Barbell Bench Press": "Upper chest and shoulders; barbell press on a steep 45–60° incline, kg = plates + bar",
"Decline Barbell Bench Press": "Lower chest; barbell bench press on a decline bench, kg = plates + bar",
"Decline Dumbbell Bench Press": "Lower chest; dumbbell press on a decline bench, kg = one dumbbell",
"Band Assisted Pull-Up": "Lats; pull-ups with a band under your knees or feet helping, no kg, help set by the band",
"Neutral-Grip Pull-Up": "Lats and biceps; pull-ups with the palms facing each other, easy on the shoulders, kg = added weight",
"Weighted Pull-Up": "Lats; pull-ups with weight on a belt or a dumbbell between your feet, kg = added weight",
"Wide-Grip Pull-Up": "Lats; pull-ups with a wide overhand grip, kg = added weight"
};
const GROUP_EN = {"chest": "Chest", "upper_back": "Upper back", "lats": "Lats", "front_delts": "Front shoulders", "side_delts": "Side shoulders", "rear_delts": "Rear shoulders", "biceps": "Biceps", "triceps": "Triceps", "abs": "Abs", "obliques": "Obliques", "quads": "Quads", "hamstrings": "Hamstrings", "hips": "Glutes and hips", "calves": "Calves", "forearms": "Forearms", "traps": "Traps", "lower_back": "Lower back"};
for (const [name, def] of Object.entries(EXERCISES)) { const cs = def.note; Object.defineProperty(def, 'note', { get: () => L(cs, NOTE_EN[name] || cs), enumerable: true }); }
for (const [id, group] of Object.entries(FOCUS_GROUPS)) { const cs = group.label; Object.defineProperty(group, 'label', { get: () => L(cs, GROUP_EN[id] || cs), enumerable: true }); }

// A sentence for the athlete (sick, too little time, no exercise left), not a fault: the gateway
// answers it with 400, so the morning report counts only real failures.
export const refusal = message => Object.assign(new Error(message), { refused: true });

// The session's focus: "legs", "lower body" or "nohy" is the lower body,
// "upper body" or "vršek" the upper, "full body" none; anything else is refused
// instead of quietly giving a full-body plan (Revize 2026-10-16, nález 28).
export function normalizeGymFocus(value){
  if(value==null||value==='')return undefined;
  const v=String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/[\s_-]+/g,' ');
  if(/^(?:lower(?: body)?|legs?|leg day|nohy|dolni cast tela)$/.test(v))return 'lower';
  if(/^(?:upper(?: body)?|horni cast tela|vrsek)$/.test(v))return 'upper';
  if(/^(?:full(?: ?body)?|cele telo)$/.test(v))return undefined;
  throw refusal(L('Neznámé zaměření tréninku: '+String(value).slice(0,40)+'. Vyber horní nebo dolní část těla, nebo celé tělo.','Unknown workout focus: '+String(value).slice(0,40)+'. Choose upper body, lower body or full body.'));
}
// The shoulder's three parts: the app picks them as one Ramena, so they count
// once in the five muscle groups and share one turn when the groups fill a session.
export const SHOULDER_PARTS=['front_delts','side_delts','rear_delts'];
const groupCount=ids=>new Set(ids.map(id=>SHOULDER_PARTS.includes(id)?'shoulders':id)).size;
export function validateFocusMuscles(value){
  if(!Array.isArray(value)||value.length<1||value.length>7)return null;
  const unique=[...new Set(value.map(String))];
  return unique.length===value.length&&unique.every(id=>Object.hasOwn(FOCUS_GROUPS,id))&&groupCount(unique)<=5?unique:null;
}

// Exercises the athlete turned down in their own words or as the coach
// remembers them: "Nechci floor press", "nahraď ten floor press", "bez
// dřepů", "I don't want bench press", "instead of the floor press". The gym
// card and the plan leave them out (Petr 2026-11-12: the card kept the floor
// press the coach had just promised to drop). "Floor press" names every
// exercise it is the core of (Barbell Floor Press); "nahraď to bench pressem"
// is the replacement, not a refusal.
const EQUIPMENT_PREFIX = /^(?:smith machine|ez bar|trap bar|barbell|dumbbell|db|kettlebell|cable|machine)\s+/;
const CZ_END = '(?:u|em|y|ů|ech|a|e|i|ou)?(?!\\p{L})';
let mentionPhrases = null;
function exercisePhrases() {
  if (mentionPhrases) return mentionPhrases;
  const byPhrase = new Map();
  const add = (phrase, name) => { const p = phrase.toLowerCase().replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim(); if (p.length < 4) return; if (!byPhrase.has(p)) byPhrase.set(p, new Set()); byPhrase.get(p).add(name); };
  for (const name of Object.keys(EXERCISES)) {
    for (const phrase of exerciseAliases(name)) {
      add(phrase, name);
      const core = phrase.toLowerCase().replace(EQUIPMENT_PREFIX, '');
      if (core !== phrase.toLowerCase() && core.split(/[\s-]+/).length >= 2) add(core, name);
    }
  }
  mentionPhrases = [...byPhrase].map(([phrase, names]) => ({ re: new RegExp('(?<!\\p{L})' + phrase.split(/[\s-]+/).map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s-]+') + CZ_END, 'giu'), names: [...names] }));
  return mentionPhrases;
}
// The refusal words, each with how many words may stand before the exercise
// and whether a list may follow ("bez floor pressu a dipů"): "nahraď mi ten
// floor press", but "místo něj bench press" is the new one. Taste words
// ("nesnáším", "hate") and loose verbs ("drop to 60 kg", "skip the warm-up")
// are no refusal; the thumbs in the exercise sheet keep the taste.
const REFUSALS = [
  [/(?<!\p{L})(?:nechci|nechce[mšs]?|nedávej|nedavej|nepřidávej|vynech\p{L}*|vyhoď|vyhod\p{L}*|odeber\p{L}*|nahra[dď]\p{L}*|vym[eě][nň]\p{L}*)(?!\p{L})/giu, 3, true],
  [/(?<!\p{L})(?:don'?t|do\s+not|doesn'?t|does\s+not)\s+want(?!\p{L})|(?<!\p{L})(?:remove|replace|swap(?:\s+out)?|exclude)(?!\p{L})/giu, 3, true],
  [/(?<!\p{L})(?:bez|místo|misto|namísto|namisto|instead\s+of|without)(?!\p{L})/giu, 1, false]
];
const REPLACING = /^(?:nahra|vym[eě]n|replace|swap)/iu;
// "Nechci vynechat bench press", "Don't remove the bench press", "Nechce, aby
// se vynechal": a refusal word after a "no" keeps the exercise.
const NEGATED = /(?<!\p{L})(?:nechci|nechce[mšs]?|ne(?:chtěj|chtej)\p{L}*|don'?t|do\s+not|doesn'?t|does\s+not|never|nikdy)(?!\p{L})[^.!?;\n]{0,20}$/iu;
// The only words that may stand between the refusal and the exercise.
const FILLER = /^(?:ten|ta|ty|té|te|tu|mi|si|mu|už|uz|dnes|dneska|v|ve|tréninku|treninku|plánu|planu|the|any|my|more|today|doing)$/iu;
export function unwantedExercises(texts) {
  const out = new Set();
  for (const text of (Array.isArray(texts) ? texts : [texts]).map(t => String(t || '').replace(/[’`]/g, "'"))) {
    for (const clause of text.split(/[.!?;\n]+|,?\s+(?:ale|but|a\s+pak|then)\s+/iu)) {
      // Only a clause with a refusal word is searched for exercises.
      if (!clause.trim() || !REFUSALS.some(([re]) => clause.search(re) >= 0)) continue;
      // Every exercise named in the clause, the longest one where two overlap.
      const found = exercisePhrases().flatMap(({ re, names }) => [...clause.matchAll(re)].map(m => ({ start: m.index, end: m.index + m[0].length, text: m[0], names })));
      const spans = found.filter(s => !found.some(o => o.start <= s.start && o.end >= s.end && o.end - o.start > s.end - s.start)).sort((a, b) => a.start - b.start);
      for (const [re, gap, list] of REFUSALS) {
        for (const m of clause.matchAll(re)) {
          if (NEGATED.test(clause.slice(0, m.index))) continue;
          const replacing = REPLACING.test(m[0]);
          let at = m.index + m[0].length, first = true;
          for (const s of spans) {
            if (s.start < at) continue;
            const between = clause.slice(at, s.start).trim();
            const words = between ? between.split(/\s+/) : [];
            const ok = first ? words.length <= gap && words.every(w => FILLER.test(w)) : list && /^(?:a|and|ani|nor|or|nebo)$/iu.test(between);
            if (!ok) break;
            // "Nahraď to bench pressem": the instrumental is the replacement.
            if (!(replacing && /(?:em|ou)$/iu.test(s.text))) for (const name of s.names) out.add(name);
            at = s.end; first = false;
          }
        }
      }
    }
  }
  return [...out];
}

// Pain or an injury the coach remembers ("koleno bolí při dřepech") leaves out
// the exercises that load that part (Revize 2026-10-16, nález 24; the parts
// and their exercises in pain-words.js PAIN_AREAS). "Nebolí" is no pain.
export function painfulExercises(memories) {
  const areas = painAreas(memories);
  return { parts: areas.map(a => L(a.label[0], a.label[1])), avoid: new Set(Object.keys(EXERCISES).filter(name => areas.some(a => a.exercises.test(name)))) };
}

function num(v) { const x = Number(v); return Number.isFinite(x) ? x : null; }
function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }
function dateKey(v) { return String(v || "").slice(0, 10); }
function daysBetween(a, b) {
  const da = new Date(`${dateKey(a)}T12:00:00Z`).getTime();
  const db = new Date(`${dateKey(b)}T12:00:00Z`).getTime();
  if (!Number.isFinite(da) || !Number.isFinite(db)) return 999;
  return Math.round(Math.abs(da - db) / 86400000);
}
function recentExerciseMap(history) {
  const map = new Map();
  for (const row of history || []) {
    const ex = normalizeExerciseName(row.exercise); if (!ex) continue;
    const arr = map.get(ex) || []; arr.push(row); map.set(ex, arr);
  }
  return map;
}
function completedWorkoutDates(history) { return [...new Set((history || []).map(x => dateKey(x.workout_date)).filter(Boolean))].sort((a, b) => b.localeCompare(a)); }
// Last night's sleep is the main night of the day from the sleep sessions
// (Google, Apple, WHOOP, Ultrahuman, Intervals.icu; naps left out), the night
// the readiness reads (readiness.js). The raw recovery rows do not carry it:
// Google's 'sleep' row has no minutes, only times.
function recoverySignals(context) {
  const recovery = context?.recovery || {}, sessions = context?.sleepSessions;
  let hrv = null, restingHr = null, sleepMin = null;
  for (const [key, value] of Object.entries(recovery)) {
    const k = key.toLowerCase(), arr = Array.isArray(value) ? value : [];
    const latest = [...arr].sort((a, b) => String(b.sampleTime || b.startTime || "").localeCompare(String(a.sampleTime || a.startTime || "")))[0];
    if (!latest) continue;
    const v = num(latest.value ?? latest.minutes ?? latest.durationMinutes); if (v == null) continue;
    if (k.includes("hrv") || k.includes("heart_rate_variability")) hrv = v;
    else if (k.includes("resting") && k.includes("heart")) restingHr = v;
    else if (k.includes("sleep") && (k.includes("duration") || k.includes("minute"))) sleepMin = v;
  }
  if (Array.isArray(sessions) && sessions.length) sleepMin = num((primaryNights(sessions).get(dateKey(context.date)) || shortNight(sessions, dateKey(context.date)))?.durationMin);
  return { hrv, restingHr, sleepMin };
}
// Days from the context date to a ride (negative: in the past). Rides without
// a date (older callers) count as imminent, as they always did.
function daysFrom(item, date) {
  const d = dateKey(item?.date || item?.start);
  if (!d || !dateKey(date)) return null;
  return Math.round((Date.parse(d + "T12:00:00Z") - Date.parse(dateKey(date) + "T12:00:00Z")) / 86400000);
}
const within = (item, date, from, to) => { const d = daysFrom(item, date); return d == null || (d >= from && d <= to); };
const longRide = x => (num(x?.durationHours) || 0) >= 2.5;
const hardRide = x => isIntensity(x) || longRide(x);
// A run loads the legs harder per hour than a ride: 90 minutes is long.
const hardRun = x => isIntensity(x) || (num(x?.durationHours) || 0) >= 1.5;
// Form (TSB = CTL − ATL, Banister's fitness–fatigue model as Intervals.icu
// reports it with each activity) says how much fatigue the endurance training
// left. It replaces an acute:chronic load ratio, which adds no predictive
// value of its own (Impellizzeri 2020, 2021).
function rideForm(context) {
  const a = context?.cycling?.lastRide || context?.cycling?.recentActivities?.[0];
  const ctl = num(a?.ctl), atl = num(a?.atl);
  return ctl != null && atl != null && ctl > 0 ? ctl - atl : null;
}
function recoveryFactor(context) {
  const recentTss = (num(context?.cycling?.recentRideTss) || 0) + (num(context?.running?.recentRunTss) || 0);
  const recentHours = (num(context?.cycling?.recentRideHours) || 0) + (num(context?.running?.recentRunHours) || 0);
  const recent = [...(context?.cycling?.recentActivities || []), ...(context?.running?.recentActivities || [])];
  const signals = recoverySignals(context), form = rideForm(context);
  let factor = 1;
  if (form != null) { if (form <= -30) factor *= 0.90; else if (form <= -20) factor *= 0.94; else if (form <= -10) factor *= 0.97; }
  else { if (recentTss >= 900) factor *= 0.90; else if (recentTss >= 750) factor *= 0.94; else if (recentTss >= 600) factor *= 0.97; if (recentHours >= 12) factor *= 0.96; else if (recentHours >= 9) factor *= 0.98; }
  const intensityCount = recent.filter(x => within(x, context.date, -4, 0)).slice(0, 4).filter(isIntensity).length;
  if (intensityCount >= 3) factor *= 0.94; else if (intensityCount >= 2) factor *= 0.97;
  // A long or hard run in the last 48 h leaves significant eccentric leg fatigue.
  const recentHardRun = (context?.running?.recentActivities || []).some(x => within(x, context.date, -1, 0) && (hardRun(x) || (num(x.tss) || 0) >= 100));
  if (recentHardRun) factor *= 0.94;
  const next = context?.cycling?.nextRide, nextSoon = next && within(next, context.date, 0, 1);
  if (nextSoon && isIntensity(next)) factor *= 0.96; if (nextSoon && longRide(next)) factor *= 0.97;
  const nextRun = context?.running?.nextRun, nextRunSoon = nextRun && within(nextRun, context.date, 0, 1);
  if (nextRunSoon && hardRun(nextRun)) factor *= 0.96;
  const upcoming = Array.isArray(context?.cycling?.plannedWorkouts) ? context.cycling.plannedWorkouts.filter(x => within(x, context.date, 0, 2)).slice(0, 3) : [];
  if (upcoming.filter(isIntensity).length >= 2) factor *= 0.96;
  if (upcoming.filter(longRide).length >= 2) factor *= 0.97;
  // The readiness already counts the night (a quarter of it), so a short
  // night and a low readiness take the bigger of the two cuts, not both.
  const sleepCut = signals.sleepMin == null ? 1 : signals.sleepMin < 330 ? 0.94 : signals.sleepMin < 390 ? 0.98 : 1;
  const readiness = context?.adaptive?.recovery?.score;
  factor *= Math.min(sleepCut, readiness != null && readiness < 70 ? 0.97 : 1);
  return clamp(factor, 0.82, 1);
}
// Legs get a reduced dose only when a key ride is close (today or tomorrow,
// or two hard ones within two days), after a very big last 48 hours, or when
// the ride load is well above the athlete's usual. Otherwise a cyclist
// trains legs normally: riding does not replace leg strength work.
// A session planned for today that is already recorded (ridden before the
// gym) is behind, not ahead: its load counts through the last 48 hours and
// the sport load instead (audit 2026-11-06, 6.2).
function aheadOnly(sport, date) {
  const today = list => (list || []).filter(x => daysFrom(x, date) === 0).length;
  const done = today(sport?.recentActivities) > 0 && today(sport?.recentActivities) >= today(sport?.plannedWorkouts);
  return done ? x => x && daysFrom(x, date) !== 0 : x => Boolean(x);
}
function legProtection(context) {
  const date = context.date, rideAhead = aheadOnly(context?.cycling, date), runAhead = aheadOnly(context?.running, date);
  // Every session of today and tomorrow, not only the first: an easy run today does not hide tomorrow's long one.
  const soon = (sport, first, ahead, hard) => [first, ...(sport?.plannedWorkouts || [])].find(x => ahead(x) && within(x, date, 0, 1) && hard(x)) || null;
  const next = soon(context?.cycling, context?.cycling?.nextRide, rideAhead, hardRide);
  const fmt = x => x?.name ? " (" + x.name + ")" : "";
  if (next) {
    const d = daysFrom(next, date);
    return { protect: true, reason: L((d === 0 ? "Dnes" : d === 1 ? "Zítra" : "Brzy") + " je v plánu " + (isIntensity(next) ? "náročná jízda" : "dlouhá jízda"), (isIntensity(next) ? "A hard ride" : "A long ride") + " is planned " + (d === 0 ? "today" : d === 1 ? "tomorrow" : "soon")) + fmt(next) + "." };
  }
  const run = soon(context?.running, context?.running?.nextRun, runAhead, hardRun);
  if (run) {
    const d = daysFrom(run, date);
    return { protect: true, reason: L((d === 0 ? "Dnes" : d === 1 ? "Zítra" : "Brzy") + " je v plánu " + (isIntensity(run) ? "náročný běh" : "dlouhý běh"), (isIntensity(run) ? "A hard run" : "A long run") + " is planned " + (d === 0 ? "today" : d === 1 ? "tomorrow" : "soon")) + fmt(run) + "." };
  }
  const nearRides = (context?.cycling?.plannedWorkouts || []).filter(x => rideAhead(x) && within(x, date, 0, 2) && hardRide(x)), nearRuns = (context?.running?.plannedWorkouts || []).filter(x => runAhead(x) && within(x, date, 0, 2) && hardRun(x));
  const near = [...nearRides, ...nearRuns];
  if (near.length >= 2 && nearRuns.length) return { protect: true, reason: nearRides.length ? L("Během dvou dnů jsou v plánu dva náročné tréninky.", "Two hard sessions are planned within two days.") : L("Během dvou dnů jsou v plánu dva náročné běhy.", "Two hard runs are planned within two days.") };
  if (near.length >= 2) return { protect: true, reason: L("Během dvou dnů jsou v plánu dvě náročné jízdy.", "Two hard rides are planned within two days.") };
  const recentBigRun = (context?.running?.recentActivities || []).find(x => within(x, date, -1, 0) && ((num(x.durationHours) || 0) >= 1.5 || (num(x.tss) || 0) >= 100));
  if (recentBigRun) return { protect: true, past: true, reason: L("Za poslední dva dny máš za sebou dlouhý nebo náročný běh", "You've had a long or hard run over the last two days") + fmt(recentBigRun) + L(", nohy dnes šetřím.", ", so I'm sparing your legs today.") };
  const ctl = num(context?.cycling?.lastRide?.ctl) || num(context?.cycling?.recentActivities?.[0]?.ctl) || null;
  const last48 = (context?.cycling?.recentActivities || []).filter(x => within(x, date, -1, 0)).slice(0, 3).reduce((sum, x) => sum + (num(x.tss) || 0), 0);
  if (last48 >= Math.max(250, (ctl || 0) * 4)) return { protect: true, past: true, reason: L("Za poslední dva dny máš za sebou velkou jízdní zátěž (", "You've had a big riding load over the last two days (") + Math.round(last48) + " TSS)." };
  const form = rideForm(context);
  if (form != null ? form <= -25 : (num(context?.cycling?.recentRideTss) || 0) >= 1000) return { protect: true, past: true, reason: L("Jízdní únava je vysoká (forma TSB ", "Riding fatigue is high (TSB form ") + (form != null ? Math.round(form) : "—") + L("), nohy dnes šetřím.", "), so I'm sparing your legs today.") };
  return { protect: false, reason: "" };
}
// What the AI adjustment on the gym screen sees of the day: readiness, the
// athlete's status and whether and why the legs are spared, with the other
// sports' leg load (Revize 2026-10-16, nález 27).
export function gymDayFacts(context) {
  const r = context?.adaptive?.recovery, legs = legProtection(context), sport = sportMuscleLoad(context);
  return { readiness: { zone: r?.zone || null, score: r?.score ?? null, flags: r?.flags || [] }, athleteStatus: context?.athleteState?.status || 'active', legs: { protect: legs.protect, reason: legs.reason || null, sportLoad: Object.fromEntries([...sport].filter(([m]) => LEG_MUSCLES.has(m)).map(([m, v]) => [m, Math.round(v * 100) / 100])) } };
}
function recentMuscleExposure(history, contextDate) {
  const exposure = new Map();
  for (const row of history || []) {
    const def = EXERCISES[normalizeExerciseName(row.exercise)];
    if (!def || String(row.type || "WORK").toUpperCase() !== "WORK") continue;
    const age = daysBetween(row.workout_date, contextDate);
    if (age > 7) continue;
    exposure.set(def.muscle, (exposure.get(def.muscle) || 0) + 1);
  }
  return exposure;
}
// Fatigue of each muscle from the last three days only: muscles recover in
// 48–72 hours, so training them twice a week must not cut their volume.
function acuteMuscleLoad(history, contextDate) {
  const load = new Map();
  for (const row of history || []) {
    const def = EXERCISES[normalizeExerciseName(row.exercise)]; if (!def || row.planned) continue;
    const age = daysBetween(row.workout_date, contextDate); if (age > 3) continue;
    const rpe = num(row.rpe), effort = rpe == null ? 0.8 : clamp(rpe / 10, 0.5, 1.1), recency = age <= 1 ? 1 : age === 2 ? 0.6 : 0.3;
    load.set(def.muscle, (load.get(def.muscle) || 0) + def.fatigue * effort * recency);
  }
  return load;
}
function recentMuscleLoad(history, contextDate) {
  const load = new Map();
  for (const row of history || []) {
    const def = EXERCISES[normalizeExerciseName(row.exercise)]; if (!def) continue;
    const age = daysBetween(row.workout_date, contextDate); if (age > 14) continue;
    const rpe = num(row.rpe), effort = rpe == null ? 0.8 : clamp(rpe / 10, 0.5, 1.1), recency = age <= 3 ? 1 : age <= 7 ? 0.65 : 0.35;
    load.set(def.muscle, (load.get(def.muscle) || 0) + def.fatigue * effort * recency);
  }
  return load;
}
// Completed sets plus the exercises of gym plans on the days around (one row
// each), so a second session in the same week picks different exercises.
function selectionHistory(context) {
  const done = context?.strength?.recentCompletedSets || [];
  const planned = (context?.strength?.plannedSessions || []).flatMap(s => (s.exercises || []).map(exercise => ({ exercise, workout_date: s.date, type: "WORK", rpe: null, set_no: 1, planned: true, sets: Number(s.sets?.[exercise]) || null })));
  // A variant stands for its main exercise too: the main one would become the same variant again.
  const asParent = r => { const parent = EXERCISES[normalizeExerciseName(r.exercise)]?.variantOf; return parent ? [r, { ...r, exercise: parent, planned: true }] : [r]; };
  return [...done, ...planned].flatMap(asParent);
}
// A gym day's rows ([type, exercise, set, kg, reps, …, done]) as a planned
// session: its exercises, the work sets of each and the first set's load.
export function plannedSessionFromRows(date, rows) {
  const work = (Array.isArray(rows) ? rows : []).filter(r => Array.isArray(r) && r[1] && String(r[0] || "WORK").toUpperCase() === "WORK" && !["TRUE", "true", "1", "ANO", "✓"].includes(String(r[8] ?? "")));
  const exercises = [...new Set(work.map(r => String(r[1])))], sets = {}, loads = {};
  for (const r of work) {
    const ex = String(r[1]); sets[ex] = (sets[ex] || 0) + 1;
    const kg = Number(String(r[3] ?? "").replace(",", "."));
    if (!loads[ex]) loads[ex] = { kg: String(r[3] ?? "").trim() !== "" && Number.isFinite(kg) ? kg : null, reps: String(r[4] ?? "") };
  }
  return { date, exercises, sets, loads };
}
// Movement groups as the parts of a split: what a session trained most.
const SPLIT_PART = { horizontalPush: "push", verticalPush: "push", triceps: "push", lateralRaise: "push", horizontalPull: "pull", verticalPull: "pull", biceps: "pull", rearDelts: "pull", forearms: "pull", traps: "pull", quad: "legs", hinge: "legs", unilateral: "legs", posterior: "legs", calves: "legs", hips: "legs" };
// Gym days a week from which the sessions are a split instead of full body:
// four are upper and lower body, five and more push, pull and legs.
export const SPLIT_FROM = 4;
export function splitParts(weeklyGymDays) {
  const n = Number(weeklyGymDays) || 0;
  return n >= 5 ? ["push", "pull", "legs"] : n >= SPLIT_FROM ? ["upper", "lower"] : null;
}
// Gym days in the week of `date`: the week plan's gym chips, or more when the
// sessions done, planned and about to be built that week are more.
export function weeklyGymDays(date, planDays = [], dates = []) {
  const day = dateKey(date); if (!day) return 0;
  const t = Date.parse(day + "T12:00:00Z"), monday = new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 86400000).toISOString().slice(0, 10);
  const sunday = new Date(Date.parse(monday + "T12:00:00Z") + 6 * 86400000).toISOString().slice(0, 10);
  const inWeek = new Set([day, ...dates.map(dateKey)].filter(d => d && d >= monday && d <= sunday));
  const planned = (Array.isArray(planDays) ? planDays : []).filter(list => Array.isArray(list) && list.includes("gym")).length;
  return Math.max(planned, inWeek.size);
}
// Exercises per session from its length: about 9–10 minutes each with
// warm-ups and rests; the timing check below trims what does not fit.
export function exerciseCountFor(minutes) {
  const m = Number(minutes);
  if (!Number.isFinite(m) || m <= 0) return 6;
  return m <= 35 ? 3 : m <= 50 ? 5 : m <= 65 ? 6 : m <= 80 ? 7 : 8;
}
const LEG_MUSCLES = new Set(["quads", "hamstrings", "glutes", "adductors", "abductors", "calves"]);
// Sex is taken into account, not used to rank muscle groups: the session's
// structure is the same for everyone. It sets the starting loads without
// history and, in a close call between variants of one movement, leans a
// woman's choice towards the glute-biased one.
export function athleteSex(context, options = {}) {
  const sex = options.sex ?? context?.profile?.sex;
  return sex === "female" || sex === "male" ? sex : "";
}
// Work for the big leg muscles (not calves alone).
export const trainsLegs = exercises => (exercises || []).some(x => ["quads", "hamstrings", "glutes"].includes(EXERCISES[normalizeExerciseName(x)]?.muscle));
// The catalogue's default loads come from a male athlete's history. Without
// any own or similar exercise history a woman starts lighter; women are
// relatively stronger in the lower body than in the upper body.
export function startingLoadScale(muscle, sex) {
  if (sex !== "female") return 1;
  return LEG_MUSCLES.has(muscle) ? 0.7 : 0.55;
}
// Exercises stuck at the same load for three sessions without more reps.
// The variants of each main exercise, in catalog order.
const VARIANTS = {};
for (const [name, def] of Object.entries(EXERCISES)) if (def.variantOf) (VARIANTS[def.variantOf] ||= []).push(name);
export const variantsOf = name => VARIANTS[name] || [];
// The member of a main exercise's family (it and its variants) for the date:
// blocks of five ISO weeks (Monday to Sunday) take turns, so a variant stays
// 4–6 weeks of training before the next one. Variants that do not fit are skipped.
export function variantFor(name, date, fits = () => true) {
  const family = [name, ...variantsOf(name).filter(fits)];
  const day = Math.floor(Date.parse(dateKey(date) + "T12:00:00Z") / 86400000);
  if (family.length < 2 || !Number.isFinite(day)) return name;
  // Grips of one machine (grip) take turns every three weeks: the machine and
  // its progression stay, only the hands move (Petr 2026-11-30, audit
  // pestrosti, bod 8). Other variants keep their five weeks.
  const weeks = family.slice(1).every(n => EXERCISES[n].grip) ? 3 : 5;
  return family[Math.floor(Math.floor((day + 3) / 7) / weeks) % family.length];
}
// Rotates grips of the same machine after two consecutive completed sessions
// on one grip, preferring whichever fitting grip was done longest ago.
export function gripForSession(name, date, history = [], fits = () => true) {
  const root = EXERCISES[name]?.grip ? EXERCISES[name].variantOf : name;
  const grips = variantsOf(root).filter(n => EXERCISES[n]?.grip);
  if (!grips.length) return fits(name) ? name : root;
  const family = [root, ...grips].filter(fits);
  if (family.length < 2) return fits(name) ? name : (family[0] || name);
  const today = dateKey(date);
  if (!today) return variantFor(root, date, fits);
  const familySet = new Set(family);
  const byDate = new Map();
  for (const r of history || []) {
    const ex = normalizeExerciseName(r.exercise);
    if (!familySet.has(ex) || String(r.type || "WORK").toUpperCase() !== "WORK" || r.planned) continue;
    const d = dateKey(r.workout_date);
    if (!d || d >= today || daysBetween(d, today) > 42) continue;
    if (!byDate.has(d)) byDate.set(d, ex);
  }
  const sessions = [...byDate.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  if (!sessions.length) return variantFor(root, date, fits);
  const latest = sessions[0][1];
  let streak = 0;
  for (const [, ex] of sessions) {
    if (ex === latest) streak++;
    else break;
  }
  if (streak < 2 && familySet.has(latest)) return latest;
  const lastSeen = new Map();
  for (const [d, ex] of sessions) if (!lastSeen.has(ex)) lastSeen.set(ex, d);
  const idx = family.indexOf(latest);
  const order = idx >= 0 ? [...family.slice(idx + 1), ...family.slice(0, idx)] : family;
  let best = order[0], bestGap = -1;
  for (const g of order) {
    const gap = lastSeen.has(g) ? daysBetween(lastSeen.get(g), today) : Infinity;
    if (gap > bestGap) { best = g; bestGap = gap; }
  }
  return best;
}
// Stagnation is judged against the reps the plan asks for (the goal's), not
// the catalogue's; a stalled variant frees its main exercise's place in the
// block too (audit pestrosti 2026-11-30, chyba 16).
export function stalledExercises(rows, date, repsOf = ex => EXERCISES[ex].reps) {
  const byExercise = new Map();
  for (const r of rows || []) {
    const ex = normalizeExerciseName(r.exercise);
    if (!EXERCISES[ex] || String(r.type || "WORK").toUpperCase() !== "WORK" || r.planned) continue;
    (byExercise.get(ex) || byExercise.set(ex, []).get(ex)).push(r);
  }
  // A stall counts only while the exercise is still its family's latest: a
  // variant left behind for another grip or the main lift no longer stalls the
  // family (Gemini review 2026-11-30, 2).
  const head = ex => EXERCISES[ex].variantOf && EXERCISES[EXERCISES[ex].variantOf] ? EXERCISES[ex].variantOf : ex, newest = new Map(), lastOf = list => list.reduce((m, r) => dateKey(r.workout_date) > m ? dateKey(r.workout_date) : m, "");
  for (const [ex, list] of byExercise) if (lastOf(list) > (newest.get(head(ex)) || "")) newest.set(head(ex), lastOf(list));
  return new Set([...byExercise].filter(([ex, list]) => lastOf(list) >= newest.get(head(ex)) && progressionDecision(list, ex, repsOf(ex), 1, date, priorMuscleSets(rows, ex))?.stalled).flatMap(([ex]) => EXERCISES[ex].variantOf ? [ex, EXERCISES[ex].variantOf] : [ex]));
}
// The reps of each exercise for the athlete's goal, as workRows plans them.
function goalRepsOf(context) {
  const experience = context?.trainingSetup?.experience || '', chosen = STRENGTH_GOALS.includes(context?.trainingSetup?.goal) ? context.trainingSetup.goal : 'auto';
  const goal = chosen === 'auto' ? recommendedGoal(context?.profile?.mainSport || context?.trainingSetup?.history?.mainSport || '', experience) : chosen;
  return ex => goalReps(EXERCISES[ex], goal, experience);
}

// The block's main lifts: per movement pattern, the main exercise (with its
// variants) done in the most sessions of the last 42 days (at least three, ties
// to the latest). The block changes with variantFor's five-week variant or a stall.
const ANCHOR_BONUS = 5;
const MAX_ONE_SIDED = 2;
export function blockAnchors(rows, date) {
  const days = new Map();
  for (const r of rows || []) {
    // A variant counts for its main exercise (variantFor turns one into the other every five weeks).
    const name = normalizeExerciseName(r.exercise), ex = EXERCISES[name]?.variantOf && EXERCISES[EXERCISES[name].variantOf] ? EXERCISES[name].variantOf : name, d = dateKey(r.workout_date), def = EXERCISES[ex];
    if (!def?.warmup || !d || r.planned || String(r.type || "WORK").toUpperCase() !== "WORK" || daysBetween(d, date) <= 0) continue;
    (days.get(ex) || days.set(ex, new Set()).get(ex)).add(d);
  }
  const best = new Map();
  for (const [ex, set] of days) {
    const list = [...set].sort(), recent = list.filter(d => daysBetween(d, date) <= 42).length, last = list.at(-1), pattern = EXERCISES[ex].pattern;
    if (recent < 3 || recent > 4) continue;
    const b = best.get(pattern);
    if (!b || recent > b.recent || recent === b.recent && last > b.last) best.set(pattern, { ex, recent, last });
  }
  return new Set([...best.values()].map(b => b.ex));
}

// The athlete's thumbs (exercise-feedback.js): disliked exercises are left
// out while the pattern or group has another one; a liked one wins a close call.
const LIKED_BONUS = 0.4;
// Bands, a ball or the floor stand in when the place has nothing better, and
// so do the Cossack squats (tagged as inner thighs, a muscle the main leg
// exercises never count, so they always looked the freshest). Elsewhere they
// wait behind the loaded exercises of their pattern; where every candidate is
// one of them (home, body weight) the order stays as before.
const STAND_IN_STATIONS = new Set(["resistance_bands", "mini_band", "floor_mats", "gym_ball"]);
const STAND_IN_EXERCISES = new Set(["Dumbbell Cossack Squat", "Cossack Squat"]);
// Floor exercises that are real strength or power work, not a stand-in.
const FLOOR_STRENGTH = new Set(["Nordic Hamstring Curl", "Squat Jump", "Pogo Hop"]);
const STAND_IN_PENALTY = 3;
export const isStandIn = name => STAND_IN_EXERCISES.has(name) || (!FLOOR_STRENGTH.has(name) && EXERCISE_STATIONS[name]?.length > 0 && EXERCISE_STATIONS[name].every(id => STAND_IN_STATIONS.has(id)));

// The main sport (profile, else the training history) decides which exercises
// of a pattern come first. A cyclist needs strong legs for the pedal stroke
// (heavy squats, presses and hinges) and a back and trunk that hold the position;
// a runner single-leg strength, calves and soleus, and hamstrings that take the
// stride (Nordic curls). A near tie still goes to recency and muscle load.
const SPORT_FAVOURITES = {
  cycling: ["Barbell Back Squat", "Leg Press", "Hack Squat", "Pendulum Squat", "Belt Squat", "Barbell Romanian Deadlift", "Dumbbell Romanian Deadlift", "Trap Bar Deadlift", "Hip Thrust Machine", "Barbell Hip Thrust", "Dumbbell Bulgarian Split Squat", "Smith Machine Split Squat", "Back Extension", "Kettlebell Swing", "Seated Cable Row", "Chest-Supported Machine Row", "Single-Arm Dumbbell Row", "Pallof Press"],
  running: ["Dumbbell Bulgarian Split Squat", "Smith Machine Split Squat", "Dumbbell Step-Up", "Box Step-Up", "Dumbbell Reverse Lunge", "Barbell Split Squat", "Single-Leg Dumbbell Romanian Deadlift", "Dumbbell Romanian Deadlift", "Hip Thrust Machine", "Nordic Hamstring Curl", "Lying Leg Curl", "Single-Leg Calf Raise", "Seated Calf Raise", "Standing Calf Raise", "Pallof Press", "Back Extension"]
};
SPORT_FAVOURITES.triathlon = [...new Set([...SPORT_FAVOURITES.running, ...SPORT_FAVOURITES.cycling.slice(0, 6)])];
const SPORT_BONUS = 1.5;
export const mainSportOf = context => context?.profile?.mainSport || context?.trainingSetup?.history?.mainSport || "";
const sportFavours = (sport, name) => (SPORT_FAVOURITES[sport] || []).includes(name);

// A runner jumps once a week: a few low-volume sets at the start, while fresh
// (stiffer tendons and a better running economy). Not on a day the legs are
// spared for a key session, a lighter day, poor recovery or without leg work.
export const PLYOMETRICS = ["Box Jump", "Squat Jump", "Pogo Hop"];
const PLYO_SPORTS = new Set(["running", "triathlon"]);
const PLYO_EVERY_DAYS = 6;
// "Another suggestion" in the gym builder: the exercises already shown (a
// variant as its main exercise too) go to the back of their movement's
// queue. A preference, not a filter: a movement with nothing else keeps them.
const SHOWN_PENALTY = 20;
function shownBefore(options) {
  const shown = new Set();
  for (const name of options.avoidExercises || []) { const ex = normalizeExerciseName(name); if (!ex) continue; shown.add(ex); if (EXERCISES[ex]?.variantOf) shown.add(EXERCISES[ex].variantOf); }
  return shown;
}
function taste(options) {
  return { liked: new Set((options.likedExercises || []).map(normalizeExerciseName)), disliked: new Set((options.dislikedExercises || []).map(normalizeExerciseName)) };
}

function choosePlan(context, options = {}) {
  const history = selectionHistory(context);
  const muscleLoad = recentMuscleLoad(history, context.date);
  const muscleExposure = recentMuscleExposure(history, context.date);
  const dates = completedWorkoutDates(context?.strength?.recentCompletedSets || []);
  const recentWorkoutCount = dates.filter(d => daysBetween(d, context.date) <= 10).length;
  const protection = legProtection(context), weekUpper = options.focusSource === 'week' && options.focus === 'upper';
  const protectLegs = protection.protect || weekUpper;

  const lastExerciseDate = new Map(), recentDatesByEx = new Map();
  const todayKey = dateKey(context.date);
  for (const row of history) {
    const d = dateKey(row.workout_date);
    const exercise = normalizeExerciseName(row.exercise);
    if (d && exercise && (!lastExerciseDate.has(exercise) || daysBetween(d, context.date) < daysBetween(lastExerciseDate.get(exercise), context.date))) {
      lastExerciseDate.set(exercise, d);
    }
    if (d && exercise && d < todayKey && daysBetween(d, context.date) <= 28) {
      let set = recentDatesByEx.get(exercise);
      if (!set) { set = new Set(); recentDatesByEx.set(exercise, set); }
      set.add(d);
    }
  }

  // Preferences, not filters: an exercise done or planned within 4 days and a
  // muscle trained this week count against it, but every movement pattern
  // still gets its best available exercise. Ties go to the pattern's main
  // exercise (listed first).
  // A movement group used recently (rows after a row two days ago) counts
  // against all its exercises, so horizontal and vertical pushes and pulls,
  // and knee and hip leg patterns, take turns from session to session.
  const groupRecency = ex => {
    const group = groupOf[ex], last = group && lastGroupDate.get(group);
    return last ? 2 * Math.exp(-daysBetween(last, context.date) / 5) : 0;
  };
  // Three sessions at the same load without more reps: another variant of
  // the movement takes over for a while (a new stimulus), if there is one.
  const stalled = stalledExercises(context?.strength?.recentCompletedSets, context.date, goalRepsOf(context)), stallSwaps = {};
  // A block (strength coach, 2026-11-21): the main lift (one with warm-up sets)
  // the athlete did most in the last six weeks, at least three times, stays the lift
  // of its movement group, so its load can progress session after session. It
  // gives way when it stalls; its variant changes every five weeks (variantFor).
  const anchors = blockAnchors(context?.strength?.recentCompletedSets, context.date);
  const score = (ex, rank = 0, withStall = true) => {
    const def = EXERCISES[ex], last = lastExerciseDate.get(ex);
    // An accessory (no warm-up sets) decays across 7/14/21 days plus 28-day
    // frequency so multi-day splits rotate variants week to week.
    const gap = last ? daysBetween(last, context.date) : Infinity;
    const recent = def?.warmup
      ? (gap <= 4 ? 3 : 0)
      : (gap <= 7 ? 3.5 : gap <= 9 ? 1.5 : 0);
    const freq = Math.max(0, Math.min(4, recentDatesByEx.get(ex)?.size || 0) - 1) * (def?.warmup ? 0.35 : 0.9);
    const anchor = anchors.has(ex) && !(withStall && stalled.has(ex)) ? ANCHOR_BONUS : 0;
    const oneSided = def?.unilateral && oneSidedPicked >= MAX_ONE_SIDED ? 10 : 0;
    return (shown.has(ex) ? SHOWN_PENALTY : 0) + recent + freq - anchor + oneSided + groupRecency(ex) + (adjacentGroups.has(groupOf[ex]) ? 6 : 0) + (muscleExposure.get(def?.muscle) || 0) * 0.3 + (muscleLoad.get(def?.muscle) || 0) * 0.2 + rank * 0.05 + (emphasis[def?.muscle] || 0) + (usedPatterns.has(def?.pattern) ? 1 : 0) + (withStall && stalled.has(ex) ? 3 : 0) + (isStandIn(ex) ? STAND_IN_PENALTY : 0) - (sportFavours(sport, ex) ? SPORT_BONUS : 0) - (liked.has(ex) ? LIKED_BONUS : 0);
  };

  // Only a close call between variants: recency and muscle load still decide.
  const female = athleteSex(context, options) === "female";
  const emphasis = female ? { glutes: -0.2, abductors: -0.1 } : {};
  const sexNote = female ? L(" Výchozí váhy bez historie a výběr variant cviků zohledňují profil (žena).", " Starting weights without history and the choice of exercise variants take your profile (female) into account.") : "";

  const forceUpper = options.forceProtectLegs === true || options.focus === "upper"&&options.focusSource!=='week';
  const forceLower = options.focus === "lower";
  const { liked, disliked } = taste(options), sport = mainSportOf(context), shown = shownBefore(options);
  // A one-leg slot of its own only for runners and triathletes; otherwise one-
  // and two-leg exercises compete for it (audit pestrosti, bod 10).
  const oneLeg = ["running", "triathlon"].includes(sport) ? "unilateral" : ["unilateral", "quad"];
  // One short night with normal HRV and resting heart rate makes the session
  // lighter (recoveryFactor), not a day without legs: that takes a very short
  // night (under 4.5 h) or a short one with a low readiness too.
  const recovery=recoverySignals(context),readiness=context?.adaptive?.recovery?.score??100,sleepMin=recovery.sleepMin;
  const acuteRecovery=readiness<55||sleepMin!=null&&(sleepMin<270||sleepMin<330&&readiness<70);

  const candidatesByPattern = {
    horizontalPush: ["Dumbbell Bench Press", "Machine Chest Press", "Barbell Bench Press", "Incline Dumbbell Press", "Pec Deck", "Cable Fly", "Low-to-High Cable Fly", "Incline Smith Machine Press", "Incline Barbell Bench Press", "Smith Machine Bench Press", "Flat-Bench Cable Fly", "Cable Bench Press", "Standing Cable Chest Press", "Decline Cable Bench Press", "High-to-Low Cable Fly", "Incline Cable Bench Press", "Standing Single-Arm Cable Chest Press", "Single-Arm Cable Fly", "Decline Machine Chest Press", "Incline Machine Chest Press", "Dumbbell Chest Fly", "Wall Push-Up"],
    horizontalPull: ["Seated Cable Row", "Standing Machine Row", "Single-Arm Dumbbell Row", "Single-Arm Cable Row", "Wide-Grip Seated Cable Row", "Barbell Row", "Chest-Supported Machine Row", "T-Bar Row", "TRX Row", "Inverted Row", "Smith Machine Bent-Over Row", "Standing Straight-Bar Cable Row", "Supinating Cable Row", "Underhand Machine Row", "Iso-Lateral Machine Row", "Seal Row", "Kettlebell Gorilla Row", "Kettlebell Renegade Row", "Band Row", "Barbell Landmine Row", "Meadows Row", "Reverse Snow Angel", "Prone W Raise"],
    verticalPush: ["Seated Dumbbell Shoulder Press", "Machine Shoulder Press", "Arnold Press", "Barbell Overhead Press", "Landmine Press", "Smith Machine Overhead Press", "Cable Overhead Press", "Dumbbell Push Press", "Double Kettlebell Overhead Press", "Band Overhead Press", "Bent-Knee Pike Push-Up"],
    verticalPull: ["Lat Pulldown", "Cable Pullover", "Close-Grip Lat Pulldown", "Pull-Up", "Assisted Pull-Up", "Chin-Up", "Straight-Arm Lat Pulldown", "Neutral-Grip Lat Pulldown", "Single-Arm Lat Pulldown", "Wide-Grip Lat Pulldown", "Underhand Lat Pulldown", "Machine High Row", "Machine Lat Pullover", "Dumbbell Pullover", "Kneeling Band Pulldown", "Prone Lat Pull"],
    lateralRaise: ["Cable Lateral Raise", "Standing Machine Lateral Raise", "Dumbbell Lateral Raise", "Leaning Cable Lateral Raise", "Band Lateral Raise", "Side-Lying Shoulder Abduction"],
    biceps: ["Dumbbell Curl", "Hammer Curl", "Cable Curl", "Incline Dumbbell Curl", "Cable Rope Hammer Curl", "EZ Bar Curl", "Preacher Curl", "Machine Preacher Curl", "Bayesian Cable Curl", "Dumbbell Concentration Curl", "Zottman Curl", "Barbell Curl", "Spider Curl", "Band Curl", "Self-Resisted Biceps Curl"],
    triceps: ["Rope Triceps Pushdown", "Overhead Cable Triceps Extension", "Cable Triceps Kickback", "Overhead Dumbbell Triceps Extension", "EZ Bar Skull Crusher", "Dip", "Assisted Dip", "Close-Grip Smith Machine Bench Press", "Straight-Bar Triceps Pushdown", "Overhead Straight-Bar Cable Triceps Extension", "Cross-Body Cable Triceps Extension", "Reverse-Grip Triceps Pushdown", "Single-Arm Overhead Cable Triceps Extension", "Machine Triceps Extension", "Close-Grip Push-Up on a Dumbbell", "Bench Dip", "Diamond Push-Up", "Close-Grip Barbell Bench Press", "Close-Grip Wall Push-Up"],
    rearDelts: ["Reverse Pec Deck", "Cable Rear Delt Fly", "Face Pull", "Dumbbell Rear Delt Fly", "Band Pull-Apart", "Cable External Rotation", "Single-Arm Cable Rear Delt Row", "Cuban Press", "Barbell Rear Delt Row", "Prone Y-T Raise"],
    core: ["Machine Crunch", "Cable Crunch", "Pallof Press", "Cable Woodchop", "Back Extension", "Hanging Leg Raise", "Medicine Ball Slam", "Cable Side Bend", "Machine Back Extension", "Captain's Chair Knee Raise", "Torso Rotation Machine", "Dumbbell Russian Twist", "Bicycle Crunch", "Bird Dog", "Crunch", "Reverse Crunch", "Superman", "V-Up", "Quadruped Shoulder Tap", "Dead Bug Heel Tap"],
    quad: ["Leg Press", "Pendulum Squat", "Leg Extension", "Goblet Squat", "Dumbbell Sumo Squat", "Barbell Back Squat", "Smith Machine Squat", "Barbell Front Squat", "Hack Squat", "Smith Machine Front Squat", "Belt Squat", "Dumbbell Front Squat", "Dumbbell Squat", "Dumbbell Thruster", "Band Squat", "Squat to Calf Raise"],
    hinge: ["Dumbbell Romanian Deadlift", "Barbell Romanian Deadlift", "Hip Thrust Machine", "Barbell Hip Thrust", "Cable Pull-Through", "Single-Leg Dumbbell Romanian Deadlift", "Trap Bar Deadlift", "Kettlebell Swing", "Glute Kickback Machine", "Smith Machine Sumo Romanian Deadlift", "Reverse Hack Squat", "Reverse Hyperextension", "Dumbbell Deadlift", "Barbell Deadlift", "Sumo Deadlift", "Bodyweight Hip Hinge"],
    unilateral: ["Dumbbell Bulgarian Split Squat", "Dumbbell Reverse Lunge", "Dumbbell Step-Up", "Smith Machine Split Squat", "Box Step-Up", "Dumbbell Cossack Squat", "Alternating Goblet Curtsy Lunge", "Goblet Split Squat", "Dumbbell Lateral Lunge", "Dumbbell Walking Lunge", "Barbell Split Squat", "Forward Lunge", "Bodyweight Split Squat", "Bodyweight Reverse Lunge"],
    posterior: ["Lying Leg Curl", "Seated Leg Curl", "Band Leg Curl", "Stability Ball Leg Curl", "Hamstring Bridge Walkout", "Hamstring Bridge"],
    calves: ["Standing Calf Raise", "Single-Leg Calf Raise", "Seated Calf Raise", "Leg Press Calf Raise", "Bent-Knee Calf Raise"],
    // Inner and outer thighs take a turn with the calves and the core on a leg
    // day; before, only a hips focus had them (audit pestrosti 2026-11-30, chyba 5).
    hips: ["Hip Abduction Machine", "Hip Adduction Machine"],
    // Grip and upper traps help posture on the bike and in daily life; they
    // are not a priority, so they take a turn about every second week.
    forearms: ["Dumbbell Wrist Curl", "Cable Reverse Curl", "Dumbbell Reverse Wrist Curl", "Reverse-Grip Barbell Curl", "Wrist Roller", "Quadruped Palm Lift"],
    traps: ["Dumbbell Shrug", "Smith Machine Shrug", "Cable Upright Row", "Barbell Shrug", "Dumbbell Upright Row", "Barbell Upright Row", "Prone Y Raise"]
  };

  // Bodyweight work last in its pattern, and in its movement group like the rest: a
  // leg day yesterday counts against a bodyweight squat too (Revize 2026-10-16, nález 25).
  candidatesByPattern.horizontalPush.push('Push-Up');candidatesByPattern.quad.push('Bodyweight Squat');candidatesByPattern.hinge.push('Glute Bridge');candidatesByPattern.core.push('Dead Bug');
  const groupOf = {}, lastGroupDate = new Map();
  for (const [group, list] of Object.entries(candidatesByPattern)) for (const ex of list) groupOf[ex] ??= group;
  // A variant (variantOf) belongs to its main exercise's group: a leg day of
  // variants is still a leg day for the split and the days around it.
  for (const [ex, def] of Object.entries(EXERCISES)) if (def.variantOf && groupOf[def.variantOf]) groupOf[ex] ??= groupOf[def.variantOf];
  // The nearest day, before or after: planned sessions later in the week count too.
  for (const [ex, d] of lastExerciseDate) { const group = groupOf[ex]; if (group && (!lastGroupDate.has(group) || daysBetween(d, context.date) < daysBetween(lastGroupDate.get(group), context.date))) lastGroupDate.set(group, d); }

  // Gym days next to this one (done, planned, or about to be built in the same
  // week plan) make a block: no exercise again within 48 hours, no movement
  // group of the day before or after, and the third day in a row is lighter.
  const gymDates = new Map();
  // Today counts only with sets already done (a second session after today's
  // Pull, 636 check); today's planned session is the one being built.
  const note = (date, exercise, done = false) => { const d = dateKey(date); if (!d || (d === dateKey(context.date) && !done)) return; if (!gymDates.has(d)) gymDates.set(d, new Set()); if (exercise) gymDates.get(d).add(normalizeExerciseName(exercise)); };
  for (const row of context?.strength?.recentCompletedSets || []) if (String(row.type || "WORK").toUpperCase() === "WORK") note(row.workout_date, row.exercise, true);
  for (const session of context?.strength?.plannedSessions || []) { note(session.date); for (const ex of session.exercises || []) note(session.date, ex); }
  for (const d of options.blockDates || []) note(d);
  const adjacentExercises = new Set(), adjacentGroups = new Set();
  // A variant counts as its main exercise too, as the main one becomes the variant again.
  for (const [d, list] of gymDates) if (daysBetween(d, context.date) <= 1) for (const ex of list) { adjacentExercises.add(ex); if (EXERCISES[ex]?.variantOf) adjacentExercises.add(EXERCISES[ex].variantOf); if (groupOf[ex]) adjacentGroups.add(groupOf[ex]); }
  const shift = k => new Date(Date.parse(dateKey(context.date) + "T12:00:00Z") + k * 86400000).toISOString().slice(0, 10);
  const inBlock = [...gymDates.keys()].some(d => daysBetween(d, context.date) === 1);
  // The movement groups and small muscles of sets done today: a second session
  // today leaves them out while the slot has another (636: after the day's
  // Pull, Build workout gave back and biceps again).
  // A focus the athlete chose (upper, lower) keeps all its groups.
  const doneToday = options.focus ? new Set() : new Set([...(gymDates.get(dateKey(context.date)) || [])].map(ex => groupOf[ex]).filter(Boolean));
  const thirdInRow = gymDates.has(shift(-1)) && gymDates.has(shift(-2));
  // Sets of each small muscle within three days either side.
  const nearbySets = {};
  for (const row of history) {
    const def = EXERCISES[normalizeExerciseName(row.exercise)];
    if (def && daysBetween(row.workout_date, context.date) <= 3) nearbySets[def.muscle] = (nearbySets[def.muscle] || 0) + (row.planned ? row.sets || 2 : 1);
  }

  // Small muscles (arms, core, shoulders, calves) take turns by how few sets
  // they got in the last 14 days; calves of a cyclist or runner also count the riding.
  const sportLoad = sportMuscleLoad(context), accessoryMuscle = { core: "core", biceps: "biceps", triceps: "triceps", lateralRaise: "side_delts", rearDelts: "rear_delts", calves: "calves", forearms: "forearms", traps: "traps" };
  const accessorySets = {};
  for (const row of history) {
    const def = EXERCISES[normalizeExerciseName(row.exercise)];
    if (def && daysBetween(row.workout_date, context.date) <= 14) accessorySets[def.muscle] = (accessorySets[def.muscle] || 0) + (row.planned ? row.sets || 2 : 1);
  }
  const accessories = Object.keys(accessoryMuscle).map((group, order) => ({ group, order, sets: (accessorySets[accessoryMuscle[group]] || 0) + (group === "calves" ? 2 * (sportLoad.get("calves") || 0) + 2 : 0) + (group === "forearms" || group === "traps" ? 4 : 0) }))
    .sort((a, b) => a.sets - b.sets || a.order - b.order).map(x => x.group)
    // A small muscle done today gives its slot to the next one (636).
    .filter(g => !doneToday.has(g));
  // In a block a small muscle of the day before or after waits, and one with
  // eight sets within three days has had enough for now.
  const freshAccessories = accessories.filter(g => !adjacentGroups.has(g) && (nearbySets[accessoryMuscle[g]] || 0) < 8);

  // An exercise actually done in the last two days is left out entirely.
  const used = new Set((options.excludeExercises || []).map(normalizeExerciseName));
  for (const row of context?.strength?.recentCompletedSets || []) {
    const ex = normalizeExerciseName(row.exercise);
    if (ex && daysBetween(row.workout_date, context.date) <= 2) used.add(ex);
  }
  // Nor one done or planned the day before or after (the same exercise only after 48 hours).
  for (const ex of adjacentExercises) used.add(ex);
  // A movement already in the session (e.g. a hip thrust) counts against its twin.
  const usedPatterns = new Set();
  let oneSidedPicked = 0;
  function pick(patterns) {
    const all = [].concat(patterns), fresh = all.filter(p => !doneToday.has(p));
    if (!fresh.length) return undefined;
    patterns = fresh;
    // A disliked exercise only when the pattern has nothing else.
    const pool = withoutDisliked([].concat(patterns).flatMap(p => (candidatesByPattern[p] || []).map((ex, rank) => ({ ex, rank }))).filter(({ ex }) => EXERCISES[ex] && availableAt(ex) && fitsEquipment(ex,context.trainingSetup) && !used.has(ex)), disliked, x => x.ex);
    const ex = pool.slice().sort((a, b) => score(a.ex, a.rank) - score(b.ex, b.rank))[0]?.ex;
    const plain = pool.slice().sort((a, b) => score(a.ex, a.rank, false) - score(b.ex, b.rank, false))[0]?.ex;
    if (ex && plain !== ex && stalled.has(plain)) stallSwaps[ex] = plain;
    // A main exercise and its variants (a grip) never both in one session.
    if (ex) { used.add(ex); for (const v of [EXERCISES[ex].variantOf, ...variantsOf(ex), ...variantsOf(EXERCISES[ex].variantOf)]) if (v) used.add(v); usedPatterns.add(EXERCISES[ex].pattern); if (EXERCISES[ex].unilateral) oneSidedPicked++; }
    return ex;
  }
  // Ordered by priority; the session length decides how many are kept.
  const build = groups => groups.map(pick).filter(Boolean);
  const base = {
    stallSwaps,
    muscleExposure: Object.fromEntries(muscleExposure),
    recentWorkoutCount,
    muscleLoad,
    plannedSessions: context?.strength?.plannedSessions || [],
    inBlock,
    lighterDay: false
  };

  // The small muscles of an Upper Body session in turn. From 60 minutes
  // (six exercises) biceps and triceps come first, so an upper day always
  // has both arms: 75 minutes of Upper Body had no curl in 7 of 16
  // sessions, as core and shoulders took the three free places (Petr 2026-11-14).
  const upperSmall = () => {
    const small = accessories.filter(g => g !== "calves");
    if ((Number(options.maxExercises) || exerciseCountFor(Number(options.sessionMinutes) || options.durationMinutes)) < 6) return small;
    return [...small.filter(g => g === "biceps" || g === "triceps"), ...small.filter(g => g !== "biceps" && g !== "triceps")];
  };

  // Four and more gym days a week: a split. The part that rested longest comes
  // next (done and planned sessions within a week either side), legs not
  // before a key session. The athlete's own focus or poor recovery decide first.
  const parts = splitParts(options.weeklyGymDays);
  // A part needs its main movements with the equipment there: without a bar or a
  // cable a Pull was only Bird Dog, did not count as pulled and came back three
  // days in a row (636 check, 2026-11-30).
  const can = pattern => (candidatesByPattern[pattern] || []).some(ex => EXERCISES[ex] && availableAt(ex) && fitsEquipment(ex, context.trainingSetup));
  const main = { push: [["horizontalPush", "verticalPush"]], pull: [["verticalPull", "horizontalPull"]], legs: [["quad", "hinge"]], upper: [["horizontalPush", "verticalPush"], ["verticalPull", "horizontalPull"]], lower: [["quad", "hinge"]] };
  const buildable = part => (main[part] || []).every(any => any.some(can));
  const usable = p => !(protectLegs && (p === "legs" || p === "lower")) && buildable(p);
  if (parts?.some(usable) && !forceUpper && !forceLower && !(acuteRecovery && !forceLower)) {
    const partOf = list => {
      const count = {}; for (const ex of list) { const p = SPLIT_PART[groupOf[ex]]; if (p) count[p] = (count[p] || 0) + 1; }
      const total = Object.values(count).reduce((a, b) => a + b, 0) || 1;
      const trained = new Set(Object.entries(count).filter(([, c]) => c / total >= 0.35).map(([p]) => p));
      if (trained.has("push") || trained.has("pull")) trained.add("upper");
      if (trained.has("legs")) trained.add("lower");
      return trained;
    };
    const rested = part => Math.min(99, ...[...gymDates].filter(([, list]) => partOf(list).has(part)).map(([d]) => daysBetween(d, context.date)));
    // The date itself in the text, never "N days ago": the text stays on the plan
    // and a count would go stale the next day (606: "5 days ago" on a Saturday for a Sunday).
    // For the sentence only the days behind: a session planned ahead is no "last trained" (667 check: "last trained Sun 13 Dec" on a Thursday).
    const lastOf = part => [...gymDates].filter(([d, list]) => d < dateKey(context.date) && partOf(list).has(part)).map(([d]) => d).sort().at(-1);
    const lastDay = d => new Date(d + "T12:00:00Z").toLocaleDateString(L("cs-CZ", "en-GB"), { weekday: "short", day: "numeric", month: L("numeric", "short"), timeZone: "UTC" });
    const allowed = parts.filter(usable);
    const upperAccessories = upperSmall();
    const templates = {
      push: ["horizontalPush", "verticalPush", "lateralRaise", "triceps", ["horizontalPush", "verticalPush"], "core", "lateralRaise", "triceps"],
      pull: ["verticalPull", "horizontalPull", "rearDelts", "biceps", ["horizontalPull", "verticalPull"], "core", "forearms", "traps"],
      legs: ["quad", "hinge", oneLeg, "posterior", ["calves", "hips"], "core", ["quad", "hinge"]],
      upper: ["horizontalPush", "horizontalPull", "verticalPush", "verticalPull", ...upperAccessories.slice(0, 4)],
      lower: ["quad", "hinge", oneLeg, "posterior", ["calves", "hips"], "core"]
    };
    // The part that rested longest whose main movements the picks really
    // filled (a staging Pull day was only Bicycle Crunches, 1.1.1 check: the
    // equipment had a pull, the picks left none); none filled, the full-body
    // session below.
    // Next to other sports the week's gyms may mostly be upper body (gym_upper), so while the week has no leg work yet
    // (legsDue, legsNear and laterGym come from strength-gateway.js) a day free for the legs takes them first, and its last gym gets the full body with
    // reserve below when the legs are to be spared: what a week with fewer gyms has on each such day. Never the day after leg work.
    const legsPart = parts.at(-1), legsDue = options.legsDue === true && buildable(legsPart) && !options.legsNear;
    if (legsDue && protectLegs && !options.laterGym) allowed.length = 0;
    if (options.legsDue === true && options.legsNear && allowed.length > 1) allowed.splice(0, allowed.length, ...allowed.filter(p => p !== legsPart));
    const legsFirst = p => legsDue && p === legsPart ? 1 : 0;
    let part = null, exercises = [];
    for (const p of allowed.slice().sort((a, b) => legsFirst(b) - legsFirst(a) || rested(b) - rested(a) || parts.indexOf(a) - parts.indexOf(b))) {
      const saved = [new Set(used), new Set(usedPatterns), oneSidedPicked, { ...stallSwaps }];
      const list = build(templates[p]);
      // Each main group filled (Upper Body: a push and a pull), and at least 3 exercises.
      if ((main[p] || []).every(group => list.some(ex => group.some(pat => (candidatesByPattern[pat] || []).includes(ex)))) && list.length >= 3) { part = p; exercises = list; break; }
      for (const k of Object.keys(stallSwaps)) delete stallSwaps[k];
      Object.assign(stallSwaps, saved[3]);
      used.clear(); for (const x of saved[0]) used.add(x);
      usedPatterns.clear(); for (const x of saved[1]) usedPatterns.add(x);
      oneSidedPicked = saved[2];
    }
    if (part) {
    const names = { push: L("Push: prsa, ramena, triceps", "Push: chest, shoulders, triceps"), pull: L("Pull: záda, biceps", "Pull: back, biceps"), legs: L("Nohy", "Legs"), upper: "Upper Body", lower: "Lower Body" };
    const label = { push: L("tlaky (prsa, ramena, triceps)", "pushing (chest, shoulders, triceps)"), pull: L("tahy (záda, biceps)", "pulling (back, biceps)"), legs: L("nohy", "legs"), upper: L("horní polovina těla", "upper body"), lower: L("dolní polovina těla", "lower body") };
    const days = Math.round(Number(options.weeklyGymDays));
    const fourthInRow = thirdInRow && gymDates.has(shift(-3));
    return {
      ...base,
      name: names[part],
      split: part,
      exercises,
      rationale: L("Při " + days + " posilovnách týdně trénuješ ve splitu (" + parts.map(p => label[p]).join(" / ") + "), aby se partie nepřekrývaly a stihly zregenerovat. Na řadu přichází " + label[part] + ": " + (!lastOf(part) ? "v posledních dnech nebyly na programu." : "naposledy " + lastDay(lastOf(part))) + " Cviky se střídají podle toho, co jsi dělal naposledy.", "With " + days + " gym sessions a week you train a split (" + parts.map(p => label[p]).join(" / ") + "), so the muscle groups don't overlap and have time to recover. This session is " + label[part] + ": " + (!lastOf(part) ? "not trained in the last days." : "last trained " + lastDay(lastOf(part)) + ".") + " The exercises rotate by what you did last.") + sexNote,
      lighterDay: fourthInRow,
      protectedLegs: part === "legs" || part === "lower" ? false : protectLegs
    };
    }
  }

  if (forceUpper || (acuteRecovery && !forceLower)) {
    const shortAcute = acuteRecovery && !forceUpper;
    return {
      ...base,
      name: "Upper Body",
      exercises: build(shortAcute
        ? [["horizontalPush", "verticalPush"], ["horizontalPull", "verticalPull"], ["horizontalPush", "verticalPush"], ["horizontalPull", "verticalPull"]]
        : [["horizontalPush", "verticalPush"], ["horizontalPull", "verticalPull"], ["horizontalPull", "verticalPull"], ...upperSmall().slice(0, 2), ["horizontalPush", "verticalPush"], ...upperSmall().slice(2)]),
      rationale: (forceUpper
        ? L("Na tvoje přání šetřím nohy a trénink soustředím na horní část těla; cviky vybírám podle čerstvosti a nedávné svalové zátěže.", "As you asked, I'm sparing your legs and focusing on the upper body; exercises are chosen by freshness and recent muscle load.")
        : L("Velmi slabá regenerace dnes dočasně omezuje zatížení nohou. Dej přednost odpočinku, případný gym zkrať; nohy znovu zařadíme, až se stav zlepší.", "Very poor recovery temporarily limits leg loading today. Prioritize rest and keep any gym session short; legs come back once you've recovered.")) + sexNote,
      lighterDay: shortAcute,
      lighterForRecovery: shortAcute,
      protectedLegs: true
    };
  }

  if (forceLower) {
    // One knee-dominant movement, one hip hinge, then accessories.
    const exercises = build(["quad", "hinge", "posterior", oneLeg, "core", "calves", "quad"]);
    return {
      ...base,
      name: "Lower Body",
      exercises: exercises.length ? exercises : ["Leg Press", "Lying Leg Curl"],
      rationale: L("Na tvoje přání soustředím trénink na dolní část těla; skladba nejprve zajistí různé pohybové vzory a teprve potom vybírá podle čerstvosti a nedávné svalové zátěže.", "As you asked, the workout focuses on the lower body; it first covers different movement patterns and then chooses by freshness and recent muscle load.") + sexNote,
      protectedLegs: false
    };
  }

  // Full body: the leg pattern whose turn it is (knee or hip), a push and a
  // pull (horizontal or vertical, alternating), the other leg pattern, then
  // the small muscles in turn, a second pull and push for longer sessions.
  const leg = pick(["quad", "hinge", "posterior", "unilateral"]);
  const kneeFirst = ["quad", "unilateral"].some(p => (candidatesByPattern[p] || []).includes(leg));
  // In a block of gym days: one push and one pull (the direction the day
  // before and after did not have), the second leg pattern, then the small
  // muscles whose turn it is; a second push or pull only from a fresh group.
  const freshPair = pair => pair.filter(p => !adjacentGroups.has(p));
  const exercises = inBlock
    ? [leg, ...build([["horizontalPush", "verticalPush"], ["horizontalPull", "verticalPull"], kneeFirst ? ["hinge", "posterior"] : ["quad", "unilateral"], ...freshAccessories, ...[freshPair(["horizontalPull", "verticalPull"]), freshPair(["horizontalPush", "verticalPush"])].filter(x => x.length)])].filter(Boolean)
    : [leg, ...build([["horizontalPush", "verticalPush"], ["horizontalPull", "verticalPull"], kneeFirst ? ["hinge", "posterior"] : ["quad", "unilateral"], accessories[0], accessories[1], ["horizontalPull", "verticalPull"], accessories[2], ["horizontalPush", "verticalPush"], accessories[3]])].filter(Boolean);
  const reason = protection.reason || (weekUpper ? L("Podle plánu týdne je blízko klíčový trénink.", "According to the week plan, a key session is coming up.") : "");
  const fmt = d => { const w = new Date(d + "T12:00:00Z").getUTCDay(); return L(["v neděli", "v pondělí", "v úterý", "ve středu", "ve čtvrtek", "v pátek", "v sobotu"][w], "on " + ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][w]); };
  const neighbours = [...gymDates.keys()].filter(d => daysBetween(d, context.date) === 1).sort().map(fmt);
  const blockText = inBlock ? " " + L("Navazuje na posilovnu " + neighbours.join(" a ") + ": jiné pohybové vzory, žádný cvik dřív než po 48 hodinách a malé svaly se střídají." + (thirdInRow ? " Třetí den v řadě je lehčí: méně sérií a váhy nejvýš jako dřív v bloku." : ""), "It follows on from the gym " + neighbours.join(" and ") + ": other movement patterns, no exercise again within 48 hours, and the small muscles take turns." + (thirdInRow ? " The third day in a row is lighter: fewer sets and loads no higher than earlier in the block." : "")) : "";
  return {
    ...base,
    lighterDay: thirdInRow,
    name: (protectLegs?L("Full Body s rezervou","Full Body with reserve"):"Full Body") + (thirdInRow ? L(", lehčí den", ", lighter day") : ""),
    exercises,
    rationale: blockText.trim() + (blockText ? " " : "") + (protectLegs?L("Vyvážený silový trénink zahrnuje i nohy. " + reason + " Proto mají nohy nejvýše 2 pracovní série na cvik, váhu jako obvykle a rezervu 2–3 opakování; horní část těla trénuje naplno.", "A balanced strength workout includes the legs too. " + reason + " So the legs get at most 2 work sets per exercise at their usual weight with 2–3 reps in reserve; the upper body trains in full."):L("Vyvážený silový trénink zahrnuje dolní i horní část těla v plné dávce. Výběr cviků zohledňuje skutečné silové tréninky a čerstvost jednotlivých svalů.", "A balanced strength workout covers the lower and upper body at a full dose. The choice of exercises takes your actual strength sessions and the freshness of each muscle into account.")) + sexNote,
    protectedLegs: protectLegs,
    protectionReason: reason
  };
}
// Three ramp-up sets before the first main lift; later main lifts need one.
export function warmupRows(exercise, workKg = null, first = true, step = null) {
  const def = EXERCISES[exercise]; if (!def?.warmup) return [];
  const reference = workKg ?? def.baseKg; if (reference == null) return [];
  const execution = def.unilateral ? "UNILATERAL" : DEFAULT_EXECUTION, fmt = kgText;
  // Bodyweight with kg = added weight (pull-ups, dips): no added weight in
  // the warm-up, and without added work weight one easy set of 3 is enough.
  const bodyweight = def.baseKg === 0;
  if (bodyweight && !(reference > 0)) return [["WARMUP", exercise, "1", "0", "3", "", "", "", "FALSE", "[WARMUP]", "🎥 Video", "", execution]];
  const load = f => bodyweight && reference * f < 2.5 ? 0 : resolveLoad(exercise, Math.max(2, reference * f), step);
  const kg = load(0.4), kg2 = load(0.65), kg3 = load(0.8);
  if (!first) return [["WARMUP", exercise, "1", fmt(kg2), "5", "", "", "", "FALSE", "[WARMUP]", "🎥 Video", "", execution]];
  return [["WARMUP", exercise, "1", fmt(kg), "8", "", "", "", "FALSE", "[WARMUP]", "🎥 Video", "", execution], ["WARMUP", exercise, "2", fmt(kg2), "5", "", "", "", "FALSE", "[WARMUP]", "", "", execution], ["WARMUP", exercise, "3", fmt(kg3), "3", "", "", "", "FALSE", "[WARMUP]", "", "", execution]];
}
// afterBreak: no gym session for 14 days or more; the muscle has no recent
// load then because of the break, which is no reason for an extra set.
function adaptiveSetCount(exercise, muscleLoad, recoveryFactorValue, volumeModifier = 1, afterBreak = false) {
  const def = EXERCISES[exercise];
  const base = Number(def?.sets) || 3;
  const recentLoad = Number(muscleLoad?.get(def?.muscle) || 0);
  let sets = base;

  // Start from the exercise's normal volume, then adapt it to recent
  // muscle-specific load and whole-system recovery.
  if (recentLoad >= 4) sets -= 1;
  else if (recentLoad >= 2.5 && base >= 3) sets -= 1;

  if (recoveryFactorValue < 0.90) sets -= 1;
  else if (recoveryFactorValue >= 0.97 && recentLoad < 0.8 && !afterBreak && volumeModifier >= 0.95) sets += 1;

  // Keep the range deliberately conservative: accessories can move between
  // 2–3 sets, while main movements can move between 2–4 sets.
  const minSets = 2;
  const maxSets = base >= 3 ? 4 : 3;
  const scaled = sets * clamp(volumeModifier, 0.70, 1.05);
  sets = volumeModifier < 0.9 ? Math.floor(scaled) : Math.round(scaled);
  return clamp(sets, minSets, maxSets);
}

const kgText = x => L(String(x).replace(".", ","), String(x));
// What the load is based on, in one short line next to the exercise.
function progressionNote(estimate) {
  if (estimate.source !== "own-history") return "";
  // An imperial athlete reads the load in lb, the plan's numbers stay kg (Revize 2026-10-16, nález 28).
  const load = kg => isImperial() ? kgText(Math.round(kgToLb(kg) * 10) / 10) + " lb" : kgText(kg) + " kg";
  const last = L("minule ", "last time ") + (estimate.referenceSets > 1 ? estimate.referenceSets + "× " : "") + estimate.referenceReps + L(" op. @ ", " reps @ ") + load(estimate.referenceKg) + (estimate.referenceRpe != null ? ", RPE " + kgText(estimate.referenceRpe) : "");
  const diff = Math.round((estimate.kg - estimate.referenceKg) * 100) / 100, signed = (diff > 0 ? "+" : "") + load(diff);
  // A deload week's lighter weight: the step down from last time, with no goal.
  if (estimate.deload || estimate.progression === "increase") return (estimate.deload ? "↓ " : "↑ ") + last + " → " + signed;
  if (estimate.progression === "decrease") return "↓ " + last + " → " + signed + L(", ať udržíš rozsah opakování", " to stay in the rep range");
  if (estimate.progression === "return") return L("po delší pauze lehčeji (", "lighter after a longer break (") + last + ")";
  if (estimate.fatigueHold) return "= " + last + L(" po " + Math.round(estimate.priorSets) + " sériích na stejný sval – váha zůstává", " after " + Math.round(estimate.priorSets) + " sets for the same muscle – weight stays");
  if (estimate.stalled) return "= " + last + L(" – 3× bez posunu: přidej opakování, jinak příště vyměníme cvik", " – 3× without progress: add a rep, otherwise we'll swap the exercise next time");
  return "= " + last + L(" – cíl: o opakování víc", " – goal: one more rep");
}
// Someone with no strength sets here yet: the catalogue loads (an experienced
// athlete's working weights) are cut to a careful first guess. What they then
// actually lift drives the next session (own-history progression).
export const FIRST_SESSION_LOAD = 0.6;
const FIRST_SESSION_NOTE = () => L("první trénink: váha je opatrný odhad, uprav ji tak, aby ti zbyla 2–3 opakování v rezervě (RPE 7)", "first session: the weight is a careful estimate; adjust it so you have 2–3 reps in reserve (RPE 7)");
export const CATALOGUE_SCALE = { beginner: FIRST_SESSION_LOAD, regular: 0.8, experienced: 1 };
const NEW_EXERCISE_NOTE = () => L("nový cvik: váha je odhad, uprav ji tak, aby ti zbyla 2–3 opakování v rezervě", "new exercise: the weight is an estimate; adjust it so you have 2–3 reps in reserve");
const TEST_SET_NOTE = () => L("zkušební série: začni lehčí vahou, se kterou zvládneš opakování s rezervou 3–4; podle ní nastav další série (RPE 7–8)", "test set: start with a lighter weight you can do with 3–4 reps in reserve; set the next sets from it (RPE 7–8)");
// Core work keeps its own repetitions when a training plan sets them for the rest.
const CORE_PATTERNS = new Set(["core", "anti_rotation", "rotation", "trunk_flexion", "trunk_extension", "slam"]);
// The athlete's gym goal (onboarding.js trainingSetup.goal): strength is few
// heavy reps on the main lifts, muscle the middle range, fitness many light
// reps, and two steps in between. "auto" follows the main sport
// (recommendedGoal). A beginner's main lifts stay at 6–8 even for strength,
// while the technique settles.
export const STRENGTH_GOALS = ['auto', 'strength', 'strength_muscle', 'muscle', 'muscle_fitness', 'fitness'];
// A cyclist needs strong legs without much weight (strength and muscle), a
// runner light, durable legs (muscle and fitness), a lifter muscle. Without a
// known sport each exercise keeps its own range ("auto").
export function recommendedGoal(mainSport, experience) {
  const goal = { cycling: 'strength_muscle', running: 'muscle_fitness', triathlon: 'muscle_fitness', strength: 'muscle' }[mainSport] || 'auto';
  return experience === 'beginner' && goal === 'strength_muscle' ? 'muscle' : goal;
}
export function goalReps(def, goal, experience) {
  // ownReps: a repetition that is not a lift (a Wrist Roller roll-up) keeps its own range.
  if (!def || !goal || goal === 'auto' || CORE_PATTERNS.has(def.pattern) || def.ownReps || !def.baseKg) return def?.reps;
  const main = def.warmup === true, heavy = def.fatigue >= .7, beginner = experience === 'beginner';
  if (goal === 'strength') return main ? (beginner ? '6–8' : '3–6') : heavy ? '6–8' : def.reps;
  if (goal === 'strength_muscle') return main ? (beginner ? '6–8' : '5–8') : heavy ? '6–10' : '8–12';
  if (goal === 'muscle') return main ? '6–10' : '8–12';
  if (goal === 'muscle_fitness') return main ? '8–12' : '12–15';
  if (goal === 'fitness') return '12–15';
  return def.reps;
}
// A dumbbell the athlete has, before the note is written: a step up goes to
// the next heavier one than last time and a step back to the next lighter one
// (steps of 5 kg would otherwise round every increase away, and a 2,5 kg step
// skips a pair: 4 → 8 kg with a 6 kg pair at home), else the nearest. A step
// up that no dumbbell allows holds.
export function dumbbellFor(estimate, weights) {
  const have = (Array.isArray(weights) ? weights : []).map(Number).filter(kg => kg > 0).sort((a, b) => a - b), kg = Number(estimate?.kg);
  if (!have.length || !(kg > 0)) return estimate;
  const up = estimate.progression === "increase", down = estimate.progression === "decrease" || estimate.progression === "return";
  const last = Number(estimate.referenceKg) > 0 ? Number(estimate.referenceKg) : null;
  // A gap in the gym's list (32.5 → 45 kg) is no step up: hold the last weight (Petr 2026-12-11).
  const next = up ? have.find(w => last != null ? w > last + 1e-9 : w >= kg - 1e-9) : null;
  const best = up ? (last != null && next != null && next - last > Math.max(5, last * 0.25) ? last : next ?? have.at(-1))
    : down ? [...have].reverse().find(w => last != null ? w < last - 1e-9 : w <= kg + 1e-9) ?? have[0]
    : have.reduce((a, b) => Math.abs(b - kg) < Math.abs(a - kg) ? b : a);
  const out = { ...estimate, kg: best };
  if (estimate.referenceKg != null && best === Number(estimate.referenceKg) && (up || down)) out.progression = "hold";
  return out;
}
// One short tempo cue in the set note by the goal and the level, worded for
// any direction of the lift (a pulldown's lifting phase pulls down; audit
// pestrosti, bod 13c). Not for core work or an exercise whose note sets its own pace.
// An endurance athlete (ride, run, triathlon) lifts the loaded squats, leg
// presses, lunges, step-ups and hip thrusts with intent: down under control, up
// as fast as the load allows; a beginner or the first weeks after a break still
// in a steady rhythm. The app shows these two cues in the live workout, before
// the warm-up and at the end of each rest, so their wording stays as it is here.
const EXPLOSIVE_SPORTS = new Set(["cycling", "running", "triathlon"]);
const EXPLOSIVE_PATTERNS = new Set(["quad", "unilateral_quad", "lunge", "glute_press", "hip_extension"]);
// Of those patterns, never fast: an isolated knee extension, the back
// extensions (a spine loaded in a swing), stability work and side lunges, and
// the thrusters, which have their own flow.
const NOT_EXPLOSIVE = /leg extension|hyperextension|back extension|overhead squat|lateral lunge|curtsy|cossack|thruster/i;
export function tempoCue(def, goal, experience, afterBreak = false, sport = "", name = "") {
  if (!def || CORE_PATTERNS.has(def.pattern) || /pauz|pause|zastaven|tempo|výdrž|hold/i.test(def.note || "")) return "";
  if (EXPLOSIVE_SPORTS.has(sport) && EXPLOSIVE_PATTERNS.has(def.pattern) && def.baseKg > 0 && !NOT_EXPLOSIVE.test(name)) {
    return experience === "beginner" || afterBreak ? L("tempo: dolů 2 s, nahoru 1 s", "tempo: lower in 2 s, up in 1 s") : L("tempo: dolů 2–3 s, nahoru výbušně", "tempo: lower in 2–3 s, explode up");
  }
  if (experience === "beginner" || afterBreak) return L("tempo: spouštěcí fáze 2 s, zvedací 1 s, bez odrazu", "tempo: lowering phase 2 s, lifting phase 1 s, no bounce");
  if (goal === "strength" || goal === "strength_muscle") return L("tempo: spouštěcí fáze 2–3 s, zvedací fáze s důrazem, bez švihu", "tempo: lowering phase 2–3 s, lifting phase with intent, no swinging");
  if (goal === "muscle") return L("tempo: spouštěcí fáze 3 s, v plném stahu krátce zmáčkni", "tempo: lowering phase 3 s, squeeze briefly at full contraction");
  if (goal === "muscle_fitness" || goal === "fitness") return L("tempo: plynule, spouštěcí fáze 2 s", "tempo: smooth, lowering phase 2 s");
  return "";
}
function workRows(exercise, historyMap, factor, protectedLegs, muscleLoad, volumeModifier = 1, maxSets = 4, sex = "", today = null, firstSession = false, planReps = null, goal = 'auto', experience = '', dumbbells = null, afterBreak = false, phaseRpe = null, sport = '') {
  // The catalogue's loads are an experienced athlete's: anyone else starts an
  // exercise new to them lighter, as on the first session.
  const def = EXERCISES[exercise], fallbackKg = def.baseKg == null ? null : def.baseKg * startingLoadScale(def.muscle, sex) * (firstSession ? FIRST_SESSION_LOAD : CATALOGUE_SCALE[experience] ?? CATALOGUE_SCALE.regular);
  const reps = planReps && !CORE_PATTERNS.has(def.pattern) && !def.ownReps ? planReps : goalReps(def, goal, experience);
  // Legs spared for a key session keep their rep range and their progression
  // (heavy, fewer sets: Rønnestad 2010, Schumann 2022), with no extra set, so
  // never more than the 2 sets the caller allows (audit 2026-11-06, 6.2,
  // replacing Revize 2026-10-16, nález 26).
  const spared = protectedLegs && LEG_MUSCLES.has(def.muscle);
  let estimate = estimateStartingLoad({ exercise, history: [...historyMap.values()].flat(), targetReps: reps, fallbackKg, loadFactor: factor, today, phaseRpe });
  if (EXERCISE_INTELLIGENCE[exercise]?.loadUnit === "per_hand_kg") estimate = dumbbellFor(estimate, dumbbells);
  const kg = estimate.kg, execution = def.unilateral ? "UNILATERAL" : DEFAULT_EXECUTION;
  // Strength for an experienced athlete: one more set of the main lifts.
  const extra = !spared && !planReps && (goal === 'strength' || goal === 'strength_muscle') && experience === 'experienced' && def.warmup ? 1 : 0;
  const sets = Math.min(adaptiveSetCount(exercise, muscleLoad, factor, volumeModifier, afterBreak) + extra, maxSets + extra);
  const progression = progressionNote(estimate);
  const tempo = tempoCue(def, goal, experience, afterBreak, firstSession ? '' : sport, exercise);
  const note = (estimate.source === "cross-exercise-estimate" ? def.note + L("; odhad z ", "; estimated from ") + estimate.referenceExercise + L(", ověř RPE", ", check the RPE") : def.note) + (tempo ? "; " + tempo : "") + (progression ? "; " + progression : "") + (firstSession ? "; " + FIRST_SESSION_NOTE() : estimate.source === "catalogue-default" && kg != null ? "; " + NEW_EXERCISE_NOTE() : "");
  const rows = [];
  for (let i = 0; i < sets; i++) rows.push(["WORK", exercise, String(i + 1), kg == null ? "" : kgText(kg), reps, "", "", "", "FALSE", note, i === 0 ? "🎥 Video" : "", "", execution]);
  return { rows, kg, sets, estimate };
}

// Strength deload: after four solid weeks in a row (two or more sessions each
// and none much lighter than the others) the fifth week is lighter, so the
// strength built can show. The week after a deload has a light week among the
// last four, so the next deload comes four weeks later. By the gym level
// (Profile → Experience): an intermediate after five weeks, a beginner after
// twelve (in practice none while they learn: the sets read reach about that
// far); stalls, illness and the shared recovery week still lighten a week.
const DELOAD_WEEKS = { beginner: 12, regular: 5, experienced: 4 };
export function strengthDeload(history, date, experience = "") {
  const n = DELOAD_WEEKS[experience] || 4;
  const DAY = 86400000, monday = d => { const t = Date.parse(dateKey(d) + "T12:00:00Z"); return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10); };
  if (!dateKey(date)) return null;
  const thisWeek = monday(date), weeks = new Map();
  for (const r of history || []) {
    if (r.planned || String(r.type || "WORK").toUpperCase() !== "WORK" || !dateKey(r.workout_date)) continue;
    const w = monday(r.workout_date); if (w >= thisWeek) continue;
    const e = weeks.get(w) || { sets: 0, days: new Set(), marked: false }; e.sets++; e.days.add(dateKey(r.workout_date)); if (/odlehčen|deload|semaine de décharge|semana de descarga/i.test(String(r.note || ""))) e.marked = true; weeks.set(w, e);
  }
  const last = Array.from({ length: n }, (_, i) => i + 1).map(k => weeks.get(new Date(Date.parse(thisWeek + "T12:00:00Z") - k * 7 * DAY).toISOString().slice(0, 10)));
  if (last.some(w => !w || w.days.size < 2)) return null;
  // A lighter week among them (a deload, marked or with clearly fewer sets per session) resets the count.
  const perDay = last.map(w => w.sets / w.days.size), sorted = [...perDay].sort((a, b) => a - b), median = (sorted[Math.floor((n - 1) / 2)] + sorted[Math.ceil((n - 1) / 2)]) / 2;
  if (last.some(w => w.marked) || perDay.some(v => v < median * 0.85)) return null;
  const cs = { 4: "Čtyři týdny", 5: "Pět týdnů", 12: "Dvanáct týdnů" }[n], en = { 4: "Four", 5: "Five", 12: "Twelve" }[n];
  return { weeks: n, reason: L(cs + " po sobě s plným tréninkem: tento týden je odlehčený (méně sérií, lehčí váha, RPE do 7), aby se síla mohla projevit.", en + " full training weeks in a row: this is a deload week (fewer sets, lighter weight, RPE up to 7) so the strength you've built can show.") };
}
// Dumbbell exercises ask for a dumbbell the athlete has: the nearest of their
// weights (kg per hand), the lighter one when two are as near. A drop set must
// be lighter than the row before it: the nearest lighter dumbbell, and with
// none lighter (or a drop as heavy as its set) the drop set goes; the set
// before it stays the last one, to failure (Petr 2026-11-29).
export function snapDumbbells(rows, weights) {
  const have = (Array.isArray(weights) ? weights : []).map(Number).filter(kg => kg > 0).sort((a, b) => a - b);
  const kgOf = row => Number(String(row?.[3] ?? "").replace(",", "."));
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], kg = kgOf(row), drop = row[0] === "DROP";
    const before = drop && rows[i - 1]?.[1] === row[1] ? kgOf(rows[i - 1]) : null;
    const options = drop ? have.filter(w => w < before) : have;
    if (EXERCISE_INTELLIGENCE[row[1]]?.loadUnit === "per_hand_kg" && kg > 0 && have.length) {
      if (options.length) row[3] = String(options.reduce((a, b) => Math.abs(b - kg) < Math.abs(a - kg) ? b : a)).replace(".", ",");
      else { rows.splice(i--, 1); continue; }
    }
    if (drop && !(kgOf(row) < before)) rows.splice(i--, 1);
  }
  return rows;
}

// A saved or shared workout (workout-templates.js) planned for the athlete:
// its exercises, order, sets and repetitions stay; the loads come from the
// athlete's own history and today's readiness, as in a generated plan. An
// exercise outside the catalogue keeps its sets with no load.
export function templateStrengthPlan(context, template, options = {}) {
  const policy = trainingStatus(context?.athleteState);
  if (policy.paused) throw refusal(policy.headline + '. ' + policy.guidance[0]);
  assertGymDay(context, options);
  // A return, Nemoc or a deload week makes a saved workout lighter too: a set less (fewer in a deload week),
  // the weights held and reps in reserve, no set to failure.
  const deload = redDayDeload(context, gymDeload(context)), beginner = context?.trainingSetup?.experience === 'beginner';
  const factor = deload && (!deload.gapReturn || deload.lowReadiness) ? Math.min(recoveryFactor(context), 0.89) : recoveryFactor(context), history = context?.strength?.recentCompletedSets || [], historyMap = recentExerciseMap([...history, ...(context?.strength?.olderSets || [])]);
  const firstSession = !history.length, sex = athleteSex(context, options);
  // An exercise loading a part the coach remembers as painful is left out, as in a generated plan.
  const pain = painfulExercises(context?.athleteState?.memories), left = [];
  const rows = [], loadEstimates = [];
  let warmedUp = false;
  for (const item of template.exercises || []) {
    const exercise = EXERCISES[item.name] ? item.name : normalizeExerciseName(item.name);
    if (pain.avoid.has(exercise)) { left.push(exercise); continue; }
    const asked = Math.max(1, Math.min(10, Number(item.sets) || 3)), reps = String(item.reps || '10');
    const sets = !deload ? asked : Math.max(1, deload.illness || deload.gapReturn ? asked - 1 : Math.round(asked * 0.6));
    if (!EXERCISES[exercise]) {
      // An exercise the app doesn't know has no weight to start from: the
      // first set is a test set, and its weight sets the rest.
      const note = text => deload ? deloadNote(text, deload) : text;
      rows.push(["WORK", item.name, "1", "", reps, "", "", "", "FALSE", note(TEST_SET_NOTE()), "🎥 Video", "", DEFAULT_EXECUTION]);
      for (let i = 1; i < sets; i++) rows.push(["WORK", item.name, String(i + 1), "", reps, "", "", "", "FALSE", note(L("váhu podle zkušební série", "weight from the test set")), "", "", DEFAULT_EXECUTION]);
      continue;
    }
    const work = workRows(exercise, historyMap, factor, false, new Map(), 1, 10, sex, context.date, firstSession, reps, 'auto', '', context?.trainingSetup?.dumbbellWeights);
    // A deload week: about 10 % lighter than last time, with its reps (deloadWork).
    const deloadReps = deload && !deload.illness && !deload.gapReturn && work.estimate?.source === 'own-history' && work.estimate.referenceReps > 0;
    const lighter = deload ? deloadWork(work, exercise, deload, context) : false;
    const first = work.rows[0];
    const own = Array.from({ length: sets }, (_, i) => { const r = first.slice(); r[2] = String(i + 1); r[4] = CORE_PATTERNS.has(EXERCISES[exercise].pattern) || deloadReps ? first[4] : reps; r[10] = i === 0 ? first[10] : ""; if (deload) r[9] = deloadNote(r[9], deload, lighter); return r; });
    const warmup = warmupRows(exercise, work.kg, !warmedUp, work.estimate?.step);
    if (warmup.length) warmedUp = true;
    rows.push(...warmup, ...own);
    loadEstimates.push({ exercise, sets, ...work.estimate });
  }
  if (!rows.some(r => r[0] === 'WORK')) throw refusal(left.length ? L('Všechny cviky tréninku zatěžují bolest ' + pain.parts.join(', ') + ', kterou si kouč pamatuje. Vyber jiný trénink.', 'Every exercise of this workout loads the ' + pain.parts.join(', ') + ' pain the coach remembers. Choose another workout.') : L('Trénink nemá žádný cvik.', 'The workout has no exercise.'));
  configureStrengthCoaching(rows, EXERCISES, { factor, recoveryScore: context?.adaptive?.recovery?.score ?? null, firstSession: firstSession || beginner || Boolean(deload) });
  // The workout's own length, else the time its exercises take.
  const estimated = estimateStrengthTiming(rows, EXERCISES, 60).estimatedMinutes;
  const timing = estimateStrengthTiming(rows, EXERCISES, Number(template.minutes) || estimated);
  snapDumbbells(rows, context?.trainingSetup?.dumbbellWeights);
  // The warm-up, the cardio and the stretching as in a generated plan (Posilovna).
  const routines = planRoutines(rows, name => EXERCISES[name]?.muscle, context?.trainingSetup || {}, timing.requestedMinutes || 60, { date: context.date, pain: painAreas(context?.athleteState?.memories).map(a => a.id), sport: context.profile?.mainSport || context.trainingSetup?.history?.mainSport || '' });
  const from = String(options.fromName || '').trim();
  const rationale = (from ? L('Trénink ti posílá ' + from + '. ', from + ' sent you this workout. ') : '') + (deload ? (deload.illness || deload.gapReturn ? L('Cviky zůstaly, tentokrát je méně sérií a víc opakování v rezervě.', 'The exercises stay; this time there are fewer sets and more reps in reserve.') : deload.redDay ? L('Cviky zůstaly.', 'The exercises stay.') : L('Cviky zůstaly, série, opakování a váhy jsou tento týden lehčí.', 'The exercises stay; sets, reps and weights are lighter this week.')) : L('Cviky, série a opakování zůstaly, váhy jsou podle tvých tréninků a dnešní připravenosti.', 'The exercises, sets and reps stay; the weights follow your own workouts and today\'s readiness.')) + (left.length ? ' ' + L('Kvůli bolesti ' + pain.parts.join(', ') + ' vynechávám: ' + left.join(', ') + '.', 'Because of the ' + pain.parts.join(', ') + ' pain I leave out: ' + left.join(', ') + '.') : '') + (firstSession ? ' ' + L('První trénink v aplikaci: váhy jsou opatrný odhad, uprav je tak, aby ti zbyla 2–3 opakování v rezervě.', 'Your first workout in the app: the weights are a careful estimate; adjust them so you keep 2–3 reps in reserve.') : '');
  return { date: context.date, planName: String(template.name || L('Trénink', 'Workout')).slice(0, 80), deload, rationale: (deload ? deload.reason + ' ' : '') + rationale, timing, focusMuscles: [], loadFactor: factor, protectedLegs: false, recentCompletedSets: history.length, loadEstimates, rows, template: true, ...routines };
}

// Chest (coach eval run 43, S36): the heaviest press not done in the last
// days, not stalled and not shown before first (else the best ranked), then another angle
// (incline, fly, decline) before a second flat press, and no angle twice in a
// row while another is left.
const chestAngle = name => /fly|pec deck/i.test(name) ? 'fly' : /incline/i.test(name) ? 'incline' : /decline/i.test(name) ? 'decline' : 'flat';
function chestOrder(ranked, skip) {
  const pool = ranked.filter(name => chestAngle(name) !== 'fly' && !skip(name));
  const out = [pool.length ? pool.reduce((a, b) => EXERCISES[b].fatigue > EXERCISES[a].fatigue ? b : a) : ranked[0]];
  for (let rest = ranked.filter(name => name !== out[0]); rest.length;) {
    const next = rest.find(name => !out.some(x => chestAngle(x) === chestAngle(name))) || rest.find(name => chestAngle(name) !== chestAngle(out.at(-1))) || rest[0];
    out.push(next); rest = rest.filter(name => name !== next);
  }
  return out;
}

// The first gym session within two weeks of Nemoc ending (athlete-state.js
// recoveredAt): the loads hold and there is a set less, as in a deload
// (audit wave 2, 9.3; Elliott 2020, a graded return).
function afterIllness(context) {
  const back = dateKey(context?.athleteState?.recoveredAt), date = dateKey(context?.date);
  if (!back || !date || date < back) return null;
  const days = (Date.parse(date + "T12:00:00Z") - Date.parse(back + "T12:00:00Z")) / 86400000;
  if (days > 13 || (context?.strength?.recentCompletedSets || []).some(r => dateKey(r.workout_date) >= back && dateKey(r.workout_date) < date)) return null;
  return { illness: true, reason: L("První trénink po nemoci: váhy se drží a série je o jednu méně. Když se potíže vrátí, přestaň a odpočívej.", "Your first workout after being ill: the weights hold and there is one set less. If the symptoms come back, stop and rest.") };
}

// Why today's gym is lighter, or null: the first session after Nemoc
// (afterIllness), a return after a break (gymReturn), the shared recovery week
// or the gym's own deload. A generated plan and a saved workout alike
// (prověrka tréninků 2026-12-18, bod 25).
// A steady load stays at or above CTL × 7 for weeks, so the load rule can
// call one recovery week after another: in the gym three full weeks come
// between two lighter ones. A falling HRV or a sudden heavy week lightens it whenever it comes.
function lighterLately(history, date) {
  const monday = Date.parse(date + "T12:00:00Z") - ((new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7) * 86400000, day = n => new Date(monday - n * 86400000).toISOString().slice(0, 10);
  return (history || []).some(r => dateKey(r.workout_date) >= day(21) && dateKey(r.workout_date) < day(0) && DELOAD.test(String(r.note || "")));
}
function gymDeload(context) {
  let shared = context?.recoveryWeek;
  if (shared?.recovery && ["three_weeks", "five_weeks"].includes(shared.reason) && lighterLately(context?.strength?.recentCompletedSets, dateKey(context.date))) shared = { ...shared, recovery: false, reason: null };
  const back = gymReturn(context?.strength?.recentCompletedSets, context?.date);
  return afterIllness(context) || (back ? { gapReturn: true, reason: L("Návrat do posilovny po " + back.gap + " dnech: série je o jednu méně a 3 opakování v rezervě" + (back.gap > 56 ? " první 4 tréninky." : " první 2 tréninky."), "Back in the gym after " + back.gap + " days: one set less and 3 reps in reserve" + (back.gap > 56 ? " for the first 4 sessions." : " for the first 2 sessions.")) } : null) || (shared?.recovery ? { shared: true, reason: L("Regenerační týden pro celý trénink (" + (shared.reason === "three_weeks" ? "po třech týdnech aspoň 10 % nad udržovací zátěží" : shared.reason === "five_weeks" ? "po pěti týdnech bez lehčího" : shared.reason === "hrv_trend" ? "HRV za poslední týden pod tvým běžným pásmem" : "po náročném týdnu") + "): posilovna je odlehčená – méně sérií, lehčí váha, RPE do 7.", "Recovery week for all training (" + (shared.reason === "three_weeks" ? "after three weeks at least 10 % above maintenance load" : shared.reason === "five_weeks" ? "after five weeks without a lighter one" : shared.reason === "hrv_trend" ? "HRV over the last week below your usual range" : "after a hard week") + "): the gym is lighter – fewer sets, lighter weights, RPE up to 7.") } : shared?.known ? null : strengthDeload(context?.strength?.recentCompletedSets, context.date, context.trainingSetup?.experience));
}

// A workout asked for on a red morning: as light as a deload week's, for this one day. A return, Nemoc or
// a deload week already lightens it: the reason says the readiness is low too, and no weight goes up.
function redDayDeload(context, deload) {
  if (context?.adaptive?.recovery?.zone !== 'red') return deload;
  const low = L('Připravenost je dnes nízká (červená zóna), lepší by bylo volno.', 'Readiness is low today (red zone), so rest would be better.');
  if (deload) return { ...deload, lowReadiness: true, reason: low + ' ' + deload.reason };
  return { redDay: true, reason: low + ' ' + L('Tohle je lehčí verze: méně sérií, lehčí váhy a 3 opakování v rezervě.', 'This is a lighter version: fewer sets, lighter weights and 3 reps in reserve.') };
}

// A deload week's weight and reps for one exercise (generated and saved workouts alike), in place;
// true when the weight went down.
function deloadWork(work, exercise, deload, context) {
  const est=work.estimate,assisted=EXERCISE_INTELLIGENCE[exercise]?.loadUnit==='assistance_kg';
  let lighter=false;
  // Last time's set was already an easy one of a lighter week; a hard set logged there still goes down.
  const easedLast=est?.referenceDeload&&(est.referenceRpe??8)<=8;
  if(deload&&!deload.illness&&!deload.gapReturn&&est?.source==='own-history'&&est.referenceReps>0){
    if(est.referenceKg>0&&!assisted&&!easedLast){
      let kg=resolveLoad(exercise,est.referenceKg*.9,est.step);
      if(kg>=est.referenceKg)kg=resolveLoad(exercise,est.referenceKg-(est.step||2.5),est.step);
      // With the athlete's own dumbbells: the one nearest 90 % that is lighter.
      const own=EXERCISE_INTELLIGENCE[exercise]?.loadUnit==='per_hand_kg'?(context?.trainingSetup?.dumbbellWeights||[]).map(Number).filter(w=>w>0):[];
      if(own.length)kg=own.filter(w=>w<est.referenceKg).reduce((a,b)=>a==null||Math.abs(b-est.referenceKg*.9)<Math.abs(a-est.referenceKg*.9)?b:a,null)??est.referenceKg;
      // At the machine's lightest weight there is nothing lighter (a cable: the lightest it ever carried).
      if(est.floorKg>0)kg=Math.max(kg,est.floorKg);
      lighter=kg<est.referenceKg;
      if(lighter)work.kg=Math.min(work.kg??kg,kg);
    }
    // Lighter: last time's reps (one fewer after RPE 9), within the range, so
    // the week after starts from a set in range. At the same weight (body
    // weight, an assisted machine, nothing lighter) the reps alone make the
    // 3 in reserve: one fewer per RPE point over 7 (RPE 9 × 8 → 6).
    const rpe=est.referenceRpe??8,range=String(work.rows[0]?.[4]??'').split(/[–-]/).map(x=>parseInt(x,10)),lo=range[0],hi=range.at(-1);
    // With only lighter sessions behind it, last time's reps already hold the reserve: taking more off
    // each time ended at one squat (simulated athletes, 2026-12-23).
    let reps=easedLast?est.referenceReps:lighter?est.referenceReps-(rpe>=9?1:0):est.referenceReps-Math.max(1,Math.round(rpe-7));
    if(Number.isFinite(hi))reps=Math.min(reps,hi);
    // Not up to a range far above last time's reps (a saved 12–15 after a
    // set of 5): 90 % of that weight is no deload for 12 reps.
    if(lighter&&Number.isFinite(lo)&&est.referenceReps>=lo-2)reps=Math.max(reps,lo);
    reps=Math.max(1,reps);
    const before=progressionNote(est);
    if(lighter)work.estimate={...est,kg:work.kg,deload:true};
    const after=progressionNote(work.estimate);
    for(const row of work.rows){
      if(lighter)row[3]=kgText(work.kg);
      row[4]=String(reps);
      // The note follows the weight: no "=" or "one more rep" for a weight 10 % lighter.
      if(lighter&&before)row[9]=row[9].replace(before,after).replace(', váha jako obvykle,',',').replace(' at your usual weight,',',');
    }
  }
  return lighter;
}

// The set's instruction in a lighter session: the reserve replaces "one more rep".
function deloadNote(note, deload, lighter = false) {
  return note.replace(/ – (?:cíl: o opakování víc|goal: one more rep)/,'')+(deload.illness?L('; po nemoci: stejná váha, 3 opakování v rezervě','; after being ill: same weight, 3 reps in reserve'):deload.gapReturn?L('; po pauze: 3 opakování v rezervě','; after a break: 3 reps in reserve'):deload.redDay?(lighter?L('; nízká připravenost: lehčí váha, 3 opakování v rezervě','; low readiness: lighter weight, 3 reps in reserve'):L('; nízká připravenost: 3 opakování v rezervě','; low readiness: 3 reps in reserve')):(lighter?L('; odlehčený týden: lehčí váha, 3 opakování v rezervě','; deload week: lighter weight, 3 reps in reserve'):L('; odlehčený týden: 3 opakování v rezervě','; deload week: 3 reps in reserve')));
}

// R4 (Petr 2026-11-26): back in the gym after more than 21 days without it,
// the first 2 sessions (4 after more than 56 days) are held like a deload: a
// set less and reps in reserve; the weights come from progressionDecision
// (10 % lighter after 21 days, 20 % after 56). Coach practice.
function gymReturn(history, date) {
  const days = [...new Set((history || []).map(r => dateKey(r.workout_date)).filter(d => d && d < dateKey(date)))].sort();
  if (!days.length) return null;
  // No session yet after the break: today's gap.
  const now = daysBetween(days.at(-1), date);
  if (now > 21) return { gap: now, done: 0 };
  for (let i = days.length - 1; i > 0; i--) {
    const gap = daysBetween(days[i - 1], days[i]), done = days.length - i;
    if (gap > 21) return done < (gap > 56 ? 4 : 2) ? { gap, done } : null;
  }
  return null;
}

// A red morning or signs of illness (breathing or temperature raised in
// sleep, a sick check-in) leave the gym out today, as the ride and the run
// (Revize doporučování tréninků 2026-10-16, nález 22), a generated plan and a
// saved workout alike (load ramp-back review 2026-11-25, C5). A low readiness
// alone stops only what the app or the coach would plan by themselves: an
// athlete who asks for a workout gets a lighter one that says so (askedOnRed,
// 2026-12-28). Signs of illness stop both.
function assertGymDay(context, { askedOnRed = false } = {}) {
  const warning=gymDayWarning(context);
  if(warning&&!(askedOnRed&&!illnessSigns(context)))throw refusal(warning);
}
const illnessSigns = context => (context?.adaptive?.recovery?.flags||[]).some(f=>/^(respiration|skin_temp|wrist_temp)_elevated$/.test(f))||context?.checkin==='sick';
// The same check as a sentence, for a workout the athlete starts themselves
// (Repeat last, an exercise added in the live gym): it never blocks it, the
// loads only hold (load ramp-back review 2026-11-25, C2). Null on a good day.
export function gymDayWarning(context) {
  const ill=illnessSigns(context);
  if(!(context?.adaptive?.recovery?.zone==='red'||ill))return null;
  return (context?.checkin==='sick'?L('V Deníku máš Nemoc. Posilovnu dnes vynech a odpočívej.','You marked Sick in your Journal. Skip the gym today and rest.'):ill?L('Dech nebo teplota ve spánku jsou nad tvým obvyklým rozmezím. Posilovnu dnes vynech, nanejvýš lehké protažení.','Your breathing or temperature in sleep is above your usual range. Skip the gym today, at most some easy stretching.'):L('Připravenost je dnes nízká (červená zóna). Posilovnu dnes vynech, nanejvýš lehké protažení.','Readiness is low today (red zone). Skip the gym today, at most some easy stretching.'));
}
// No completed gym set in the 14 days before the day (the same 14 days after
// which the loads hold, strength-intelligence.js progressionDecision).
function gymBreak(history, date) {
  const last = (history || []).map(r => dateKey(r.workout_date)).filter(d => d && d < dateKey(date)).sort().at(-1);
  return Boolean(last) && daysBetween(last, date) >= 14;
}

// The chosen time is the whole session (Petr 2026-12-10): the warm-up, the
// stretching and the cardio that are on take their minutes out of it and the
// plan is built for the rest, the way a session of that length always was.
export function generateStrengthPlan(context, options = {}) {
  // The same session on a fresh day, built once and only when a short lighter one has to name its reason (freshPlan below).
  let fresh;
  const freshPlan = () => fresh ??= sizedStrengthPlan({ ...context, recovery: {}, sleepSessions: null, adaptive: { ...context?.adaptive, recovery: null, strengthVolumeModifier: 1 } }, { ...options, asFresh: true });
  return sizedStrengthPlan(context, { ...options, freshPlan });
}

function sizedStrengthPlan(context, options) {
  const whole = buildStrengthPlan(context, options);
  const asked = Number(options.durationMinutes), routines = whole.timing.sessionMinutes - whole.timing.estimatedMinutes;
  if (!(asked > 0) || options.sessionMinutes || routines <= 0) return whole;
  // Own long routines never take more than half: the session then runs over the chosen time, and says so.
  // A short session with chosen muscles can be too small to build without the routines' time: then they stay on top.
  // The routines follow the exercises, so the plan for the rest can bring a minute more of them: built again a little shorter.
  // A shorter build that fails keeps the last plan that was built.
  let lift = Math.max(asked - routines, Math.ceil(asked / 2)), plan;
  try { plan = buildStrengthPlan(context, { ...options, durationMinutes: lift, sessionMinutes: asked }); }
  catch { return whole; }
  for (let tries = 0; tries < 3 && plan.timing.sessionMinutes > asked && lift > Math.ceil(asked / 2); tries++) {
    lift = Math.max(lift - (plan.timing.sessionMinutes - asked), Math.ceil(asked / 2));
    try { plan = buildStrengthPlan(context, { ...options, durationMinutes: lift, sessionMinutes: asked }); }
    catch { break; }
  }
  // The second of two chosen shoulder parts was given up for time the session still has: a little more of it for the lifting.
  for (let more = lift + 1; missesShoulder(plan) && more <= lift + asked - plan.timing.sessionMinutes; more++) {
    try {
      const longer = buildStrengthPlan(context, { ...options, durationMinutes: more, sessionMinutes: asked });
      if (longer.timing.sessionMinutes <= asked && !missesShoulder(longer)) return longer;
    } catch { break; }
  }
  return plan;
}

function missesShoulder(plan) {
  const parts = plan.focusMuscles.filter(id => SHOULDER_PARTS.includes(id));
  return parts.length === 2 && parts.some(id => !plan.rows.some(r => r[0] === 'WORK' && [r[1], EXERCISES[r[1]]?.variantOf].some(name => FOCUS_GROUPS[id].exercises.includes(name))));
}

function buildStrengthPlan(context, options = {}) {
  // Sets per exercise and the arms of an upper day follow the whole session the athlete chose, not the
  // lifting left after the warm-up and stretching: 60 minutes gave 2 sets of everything (training review 2026-12-18, point 22).
  const sessionLength = Number(options.sessionMinutes) || Number(options.durationMinutes) || 0;
  const policy=trainingStatus(context?.athleteState);
  // The gateway explicitly marks its read-only deployment diagnostic; ordinary
  // gym requests and previews still obey the athlete's status.
  if(policy.paused&&!options.diagnosticPreview)throw refusal(policy.headline+'. '+policy.guidance[0]);
  if(!options.diagnosticPreview)assertGymDay(context,options);
  options = { ...options, focus: normalizeGymFocus(options.focus) };
  const pain = painfulExercises(context?.athleteState?.memories);
  if (pain.avoid.size) options = { ...options, excludeExercises: [...(options.excludeExercises || []), ...pain.avoid] };
  // An exercise the athlete told the coach they do not want ("Nechce floor press").
  const unwanted = unwantedExercises(context?.athleteState?.memories);
  if (unwanted.length) options = { ...options, excludeExercises: [...(options.excludeExercises || []), ...unwanted] };
  // A machine that does not work, as the coach remembers (point 11).
  const broken = Array.isArray(context?.athleteState?.brokenStations) ? context.athleteState.brokenStations.filter(stationName) : [];
  if (broken.length) options = { ...options, excludeExercises: [...(options.excludeExercises || []), ...stationExercises(broken)] };
  // The shared recovery week decides when it is known; four solid gym weeks
  // in a row are the fallback for athletes without Intervals.icu loads.
  const deload = options.noDeload ? null : redDayDeload(context, gymDeload(context));
  // A deload week holds the loads (no increase, no set to failure).
  const chosen = { ...choosePlan(context, options), ...(options.asFresh ? { lighterDay: false, lighterForRecovery: false } : {}) }, factor = deload && (!deload.gapReturn || deload.lowReadiness) ? Math.min(recoveryFactor(context), 0.89) : recoveryFactor(context), history = context?.strength?.recentCompletedSets || [], historyMap = recentExerciseMap([...history, ...(context?.strength?.olderSets || [])]);
  const firstSession = !history.length, afterBreak = gymBreak(history, context.date);
  let focusMuscles = options.focusMuscles == null ? null : validateFocusMuscles(options.focusMuscles);
  const planPhase = !focusMuscles && options.planPhase?.exercises?.length ? options.planPhase : null;
  const coachSession = !focusMuscles && !planPhase && options.coachSession?.exercises?.length ? options.coachSession : null, coachSets = new Map((coachSession?.exercises || []).map(e => [e.name, Math.round(Number(e.sets))]));
  if (options.focusMuscles != null && !focusMuscles) throw refusal(L('Vyber 1 až 5 známých partií.', 'Choose 1 to 5 known muscle groups.'));
  const excluded = new Set((options.excludeExercises || []).map(normalizeExerciseName));
  // With nothing left out every equipment has an exercise, so an empty choice is then a fault of the catalogue.
  const noExercise = message => excluded.size ? refusal(message) : new Error(message);
  // A chosen group that only a sore part's exercises train (quads with a sore
  // knee) is left out while other chosen groups remain (audit 2026-11-07, point 5).
  const spared = group => FOCUS_GROUPS[group].exercises.some(name => pain.avoid.has(name)) && !FOCUS_GROUPS[group].exercises.some(name => EXERCISES[name] && !PLYOMETRICS.includes(name) && !excluded.has(name));
  if (focusMuscles?.some(spared) && !focusMuscles.every(spared)) focusMuscles = focusMuscles.filter(group => !spared(group));
  const { liked, disliked } = taste(options), mainSport = mainSportOf(context), shown = shownBefore(options);
  const selection = selectionHistory(context);
  const weeklyExposure = recentMuscleExposure(selection, context.date);
  const weeklyLoad = recentMuscleLoad(selection, context.date);
  const lastExerciseDate = new Map(), recentFocusDatesByEx = new Map();
  const focusTodayKey = dateKey(context.date);
  for (const row of selection) {
    const exercise = normalizeExerciseName(row.exercise), date = dateKey(row.workout_date);
    if (exercise && date && (!lastExerciseDate.has(exercise) || daysBetween(date, context.date) < daysBetween(lastExerciseDate.get(exercise), context.date))) lastExerciseDate.set(exercise, date);
    if (exercise && date && date < focusTodayKey && daysBetween(date, context.date) <= 28) {
      let set = recentFocusDatesByEx.get(exercise);
      if (!set) { set = new Set(); recentFocusDatesByEx.set(exercise, set); }
      set.add(date);
    }
  }
  const stalled = stalledExercises(history, context.date, goalRepsOf(context)), stallSwaps = { ...(chosen.stallSwaps || {}) };
  // The group's exercises, best first (the first one may carry a stall swap).
  const rankedExercises = group => {
    // Jumps come only as a runner's weekly jumps, never as a group's strength work.
    const candidates = withoutDisliked(FOCUS_GROUPS[group].exercises.filter(name => EXERCISES[name] && !PLYOMETRICS.includes(name) && availableAt(name) && fitsEquipment(name,context.trainingSetup) && !excluded.has(name)), disliked);
    if (!candidates.length) throw noExercise(spared(group) ? L('Partii ' + FOCUS_GROUPS[group].label + ' teď vynechám kvůli bolesti ' + pain.parts.join(', ') + ', kterou si kouč pamatuje. Vyber jinou partii.', 'I\'ll leave out ' + FOCUS_GROUPS[group].label + ' for now because of the ' + pain.parts.join(', ') + ' pain the coach remembers. Choose another muscle group.') : L('Pro partii ' + FOCUS_GROUPS[group].label + ' není dostupný cvik.', 'No exercise is available for ' + FOCUS_GROUPS[group].label + '.'));
    const score = (name, withStall = true) => {
      const def = EXERCISES[name], last = lastExerciseDate.get(name);
      const gap = last ? daysBetween(last, context.date) : Infinity;
      const recent = def.warmup
        ? (gap <= 4 ? 2 : 0)
        : (gap <= 7 ? 3.5 : gap <= 9 ? 1.5 : 0);
      const freq = Math.max(0, Math.min(4, recentFocusDatesByEx.get(name)?.size || 0) - 1) * (def.warmup ? 0.35 : 0.9);
      const legPenalty = chosen.protectedLegs && ['quads', 'hamstrings', 'hips'].includes(group) ? def.fatigue * 2 : 0;
      // The group's list is curated main movement first (hip thrust before
      // abduction), so its order breaks near ties.
      const order = FOCUS_GROUPS[group].exercises.indexOf(name) * .05;
      return (shown.has(name) ? SHOWN_PENALTY : 0) + recent + freq + (weeklyExposure.get(def.muscle) || 0) * .3 + (weeklyLoad.get(def.muscle) || 0) * .2 + legPenalty + def.fatigue * .1 + order + (withStall && stalled.has(name) ? 3 : 0) + (isStandIn(name) ? STAND_IN_PENALTY : 0) - (sportFavours(mainSport, name) ? SPORT_BONUS : 0) - (liked.has(name) ? LIKED_BONUS : 0);
    };
    const ranked = candidates.slice().sort((a, b) => score(a) - score(b)), best = ranked[0], plain = candidates.slice().sort((a, b) => score(a, false) - score(b, false))[0];
    if (plain !== best && stalled.has(plain)) stallSwaps[best] = plain;
    return ranked;
  };
  const maxExercises = Number(options.maxExercises) || exerciseCountFor(options.durationMinutes);
  const wished = (Array.isArray(context?.athleteState?.focusGroups) ? context.athleteState.focusGroups : []).filter(g => FOCUS_GROUPS[g]), added = [];
  // The second shoulder part's exercise.
  let exercises, partsLeft = null;
  if (focusMuscles) {
    // Chosen groups fill the session's length: the best exercise of each group
    // first, then the next ones in turn (95 minutes of glutes, biceps and rear
    // delts is 8 exercises, not 3). The timing check below trims any excess.
    // Legs kept fresh for a key ride get their one best exercise, no more.
    const ranked = focusMuscles.map(group => chosen.protectedLegs && ['quads', 'hamstrings', 'hips', 'calves'].includes(group) ? rankedExercises(group).slice(0, 1) : group === 'chest' ? chestOrder(rankedExercises(group), name => stalled.has(name) || shown.has(name) || lastExerciseDate.has(name) && daysBetween(lastExerciseDate.get(name), context.date) < 5) : rankedExercises(group));
    // A chosen group gives at most three exercises (below), a different
    // movement first where it has one (wrist curl, reverse wrist curl, reverse
    // curl): 75 minutes of forearms were all six of them, four reverse curls
    // among them (Petr 2026-11-09). The session is shorter instead.
    for (let g = 0; g < ranked.length; g++) {
      const seen = new Set(), first = [], rest = [];
      for (const name of ranked[g]) { const pattern = focusMuscles[g] === 'chest' ? chestAngle(name) : focusPattern(name); (seen.has(pattern) ? rest : first).push(name); seen.add(pattern); }
      ranked[g] = [...first, ...rest];
    }
    // Two or three shoulder parts take turns within one list: Ramena next to
    // chest is one group, not three (Petr 2026-11-07).
    const parts = focusMuscles.flatMap((group, i) => SHOULDER_PARTS.includes(group) ? [i] : []);
    if (parts.length > 1) {
      const lists = parts.map(i => ranked[i]), longest = Math.max(...lists.map(list => list.length));
      ranked[parts[0]] = Array.from({ length: longest }, (_, k) => lists.map(list => list[k])).flat().filter(Boolean);
      for (const i of parts.slice(1).reverse()) ranked.splice(i, 1);
    }
    // The merged shoulder parts count as one big group.
    const listGroups = focusMuscles.filter((group, i) => !parts.slice(1).includes(i));
    for (let g = 0; g < ranked.length; g++) ranked[g] = ranked[g].slice(0, parts.length > 1 && g === parts[0] ? FOCUS_BIG.exercises : focusCap(listGroups[g]).exercises);
    const next = ranked.map(() => 0);
    exercises = [];
    // Two parts of the shoulder picked by themselves each get an exercise once every group has one: with six
    // groups' worth of time side and rear shoulders came as side only. All three are one group, Ramena.
    partsLeft = parts.length === 2 ? ranked[parts[0]][1] ?? null : null;
    const total = Math.max(ranked.length + (partsLeft ? 1 : 0), maxExercises);
    for (let added = true; added && exercises.length < total;) {
      added = false;
      for (let g = 0; g < ranked.length && exercises.length < total; g++) {
        while (next[g] < ranked[g].length && exercises.includes(ranked[g][next[g]])) next[g]++;
        if (next[g] < ranked[g].length) { exercises.push(ranked[g][next[g]++]); added = true; }
      }
      if (partsLeft && !exercises.includes(partsLeft) && exercises.length < total) exercises.push(partsLeft);
    }
  } else if (planPhase) {
    // A training plan's phase (training-plans.js): its exercises, each the first
    // of its alternatives the athlete's equipment allows. When none of them
    // fits, an exercise for the same muscle that does, so the movement stays
    // in the session instead of dropping out.
    const usable = name => EXERCISES[name] && availableAt(name) && fitsEquipment(name, context.trainingSetup) && !excluded.has(name) && !disliked.has(name);
    const sameMuscle = slot => { const muscle = EXERCISES[[].concat(slot).find(name => EXERCISES[name])]?.muscle; return muscle ? Object.keys(EXERCISES).filter(name => EXERCISES[name].muscle === muscle && usable(name) && !PLYOMETRICS.includes(name)).sort((a, b) => EXERCISES[a].fatigue - EXERCISES[b].fatigue)[0] : null; };
    exercises = [...new Set(planPhase.exercises.map(slot => [].concat(slot).find(usable) || sameMuscle(slot)).filter(Boolean))].slice(0, maxExercises);
  } else if (coachSession) {
    // The coach's own session (gym-compose.js): its exercises in its order,
    // through the same filters; its sets only lower the rules' cap below.
    exercises = [...new Set(coachSession.exercises.map(e => e.name))].filter(ex => EXERCISES[ex] && !PLYOMETRICS.includes(ex) && availableAt(ex) && fitsEquipment(ex, context.trainingSetup) && !excluded.has(ex) && !disliked.has(ex)).slice(0, maxExercises);
  } else {
    exercises = chosen.exercises.filter(ex => !excluded.has(ex)&&fitsEquipment(ex,context.trainingSetup)).slice(0, maxExercises);
    // A lasting wish ("chci víc zad", point 10): a full-body session without
    // the group gets its best exercise third, so the length trim keeps it;
    // one group a session, in turns, so the session stays balanced. A split
    // day, legs kept fresh or a plan's phase stay as they are.
    const turn = Math.floor(Date.parse(dateKey(context.date) + 'T12:00:00Z') / 864e5) % (wished.length || 1);
    for (const group of [...wished.slice(turn), ...wished.slice(0, turn)]) {
      if (added.length) break;
      if (chosen.split || exercises.some(ex => FOCUS_GROUPS[group].exercises.includes(ex)) || (chosen.protectedLegs && LEG_GROUPS.includes(group))) continue;
      let best = null; try { best = rankedExercises(group).find(ex => !exercises.includes(ex)); } catch { /* none fits */ }
      if (best) { exercises = [...exercises.slice(0, 2), best, ...exercises.slice(2)].slice(0, Math.max(maxExercises, 3)); added.push(group); }
    }
  }

  // A main exercise with variants (variantOf): the same one for five weeks,
  // then the next one the athlete's equipment allows. A band or floor variant
  // takes a turn only for an exercise that is a stand-in itself.
  const fits = name => availableAt(name) && fitsEquipment(name, context.trainingSetup) && !excluded.has(name) && !disliked.has(name);
  const isGripFamily = ex => Boolean(EXERCISES[ex]?.grip || variantsOf(ex).some(v => EXERCISES[v].grip));
  const variantOf = ex => {
    // A strength test lifts the plan's own exercises each time: another variant would not compare.
    if (planPhase?.test) return ex;
    if (coachSession && isGripFamily(ex)) return ex;
    const pred = name => fits(name) && (!isStandIn(name) || isStandIn(ex));
    return isGripFamily(ex) ? gripForSession(ex, context.date, history, pred) : variantFor(ex, context.date, pred);
  };
  // At most two one-sided exercises a session (each takes twice the time): a
  // two-sided exercise keeps its own form when its variant of the five weeks
  // would be the third (Petr 2026-11-24: single-leg press, curl and calf raise
  // with a split squat in every leg day).
  let oneSided = exercises.filter(ex => EXERCISES[ex]?.unilateral).length;
  const turned = new Map(exercises.map(ex => { const v = variantOf(ex); if (v !== ex && EXERCISES[v]?.unilateral && !EXERCISES[ex]?.unilateral) { if (oneSided >= MAX_ONE_SIDED) return [ex, ex]; oneSided++; } return [ex, v]; }));
  exercises = [...new Set(exercises.map(ex => turned.get(ex)))];
  // One grip of a machine a session (a focus day picks from all grips, and
  // the main one may have turned into another grip).
  const machineOf = ex => EXERCISES[ex]?.grip ? EXERCISES[ex].variantOf : variantsOf(ex).some(v => EXERCISES[v].grip) ? ex : null;
  exercises = exercises.filter((ex, i) => !machineOf(ex) || exercises.findIndex(other => machineOf(other) === machineOf(ex)) === i);
  // The coach's sets follow its exercise to the variant the rules take this week.
  for (const e of coachSession?.exercises || []) { const v = turned.get(e.name) ?? variantOf(e.name); if (v !== e.name) coachSets.set(v, Math.min(coachSets.get(v) ?? 4, Math.round(Number(e.sets)) || 4)); }

  // Warm-up compounds first (heaviest first), then other non-core exercises
  // (compounds before isolations by fatigue), and core/lower-back last (NSCA).
  const tier = name => {
    const def = EXERCISES[name];
    if (def?.warmup === true) return 0;
    if (def?.muscle === "core" || def?.muscle === "lower_back" || def?.pattern === "core") return 2;
    return 1;
  };
  exercises = exercises.sort((a, b) => tier(a) - tier(b) || (tier(a) === 1 ? (EXERCISES[b]?.fatigue || 0) - (EXERCISES[a]?.fatigue || 0) : 0));

  // A runner's jumps go first, before the heavy sets (see PLYOMETRICS).
  const sportLoad = sportMuscleLoad(context);
  const tiredLegs = (sportLoad.get('quads') || 0) >= 1 || (sportLoad.get('calves') || 0) >= 1;
  const since = ex => lastExerciseDate.has(ex) ? daysBetween(lastExerciseDate.get(ex), context.date) : 99, lastJump = Math.min(...PLYOMETRICS.map(since));
  const recoveryScore = context?.adaptive?.recovery?.score;
  const jumpDay = PLYO_SPORTS.has(mainSport) && !focusMuscles && !planPhase && !deload && !chosen.protectedLegs && !chosen.lighterDay && !tiredLegs && !(recoveryScore < 55)
    && lastJump >= PLYO_EVERY_DAYS && exercises.some(ex => LEG_MUSCLES.has(EXERCISES[ex]?.muscle));
  // A beginner in the gym jumps low only (pogo hops, squat jumps), no box jumps yet.
  const jump = jumpDay ? PLYOMETRICS.filter(name => fits(name) && !(context.trainingSetup?.experience === "beginner" && name === "Box Jump")).sort((a, b) => since(b) - since(a))[0] : null;
  if (jump) { if (exercises.length >= maxExercises) exercises.pop(); exercises.unshift(jump); }

  const rows = [], loadEstimates = [];
  const muscleLoad = acuteMuscleLoad(history, context.date);
  for(const [muscle,dose] of sportLoad)muscleLoad.set(muscle,(muscleLoad.get(muscle)||0)+dose);
  // Legs the athlete asked for are trained in full; only a key ride today or
  // tomorrow keeps a reserve, with three sets instead of two.
  const explicitLegs = options.focus === 'lower' || (focusMuscles || []).some(id => ['quads', 'hamstrings', 'hips', 'calves'].includes(id));
  const nearRide = legProtection(context);
  const durationVolume = sessionLength > 0 && sessionLength <= 45 ? .75 : sessionLength > 0 && sessionLength <= 60 ? .9 : 1;
  const volumeModifier = Math.min(Number(context?.adaptive?.strengthVolumeModifier) || 1, durationVolume, deload ? 0.6 : 1, chosen.lighterDay ? 0.7 : 1);
  // An exercise planned a few days before (the same one, 48 hours or more
  // apart) keeps that day's reps and is never heavier; a lighter day goes a step down.
  const earlierLoad = new Map();
  for (const s of (context?.strength?.plannedSessions || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)))) {
    if (!(String(s.date) < String(context.date)) || daysBetween(s.date, context.date) > 4) continue;
    for (const [ex, load] of Object.entries(s.loads || {})) earlierLoad.set(normalizeExerciseName(ex), load);
  }
  const experience = context.trainingSetup?.experience || '', chosenGoal = STRENGTH_GOALS.includes(context.trainingSetup?.goal) ? context.trainingSetup.goal : 'auto';
  const sport = context.profile?.mainSport || context.trainingSetup?.history?.mainSport || '';
  const goal = planPhase ? 'auto' : chosenGoal === 'auto' ? recommendedGoal(sport, experience) : chosenGoal;
  // A beginner's sets follow the chosen time too, at most 3 per exercise, so
  // 90 minutes are not cut to an hour of 2 sets each (audit 2026-11-06, 6.4).
  const maxSets = Math.min(chosen.lighterDay ? 3 : 4, sessionLength > 0 && sessionLength <= 45 ? 2 : sessionLength > 0 && sessionLength <= 60 ? 3 : 4, experience === 'beginner' ? 3 : 4, goal === 'fitness' ? 3 : 4);
  let warmedUp = false;
  // Before a key ride or run the big leg muscles get five sets at most in all, under the six hard sets that
  // spoil it (week-planner.js HARD_LEG_SETS, Petr 2026-12-23); every exercise stays.
  const BIG_LEGS = new Set(['quads', 'hamstrings', 'glutes']), weekKey = options.focusSource === 'week' && options.focus === 'upper';
  const keyAhead = chosen.protectedLegs && !explicitLegs && (weekKey || nearRide.protect && !nearRide.past), bigLeg = ex => BIG_LEGS.has(EXERCISES[ex]?.muscle);
  let legsLeft = keyAhead ? HARD_LEG_SETS - 1 : Infinity, legExercisesLeft = exercises.filter(bigLeg).length;
  for (const exercise of exercises) {
    const muscle=EXERCISES[exercise].muscle;
    // A big session of another sport in the last day (a 2-hour run, a 3-hour
    // ride) also lowers the dose of the muscles it used.
    // Legs of an endurance athlete are almost never fresh: a moderate dose
    // (1–1.5) keeps three sets with a reserve, only a big one cuts to two.
    const sport=sportLoad.get(muscle)||0, leg=LEG_MUSCLES.has(muscle);
    const moderated=leg&&(explicitLegs?nearRide.protect:!chosen.protectedLegs&&sport>=1&&sport<1.5);
    const reducedDose=!moderated&&(leg?!explicitLegs&&(chosen.protectedLegs||sport>=1.5):sport>=1);
    const cap=Math.min(reducedDose?Math.min(2,maxSets):moderated?Math.min(3,maxSets):maxSets,planPhase?.sets||4,coachSets.get(exercise)>=1?coachSets.get(exercise):4,bigLeg(exercise)?Math.max(1,legsLeft-(--legExercisesLeft)):4);
    // Legs next to hard endurance days keep their weight and its progression,
    // only with fewer sets (audit 2026-11-06, 6.2); other muscles go lighter.
    const work = workRows(exercise, historyMap, (reducedDose||moderated)&&!leg?factor*.9:factor, chosen.protectedLegs&&!explicitLegs, muscleLoad, volumeModifier, cap, athleteSex(context, options), context.date, firstSession, planPhase?.reps||null, goal, experience, context?.trainingSetup?.dumbbellWeights, afterBreak, parseFloat(String(planPhase?.rpe ?? '').replace(',', '.')) || null,
      // Fast lifting only on a day that would also allow jumps: no deload, spared or tired legs, lighter day or poor recovery.
      deload || chosen.protectedLegs || chosen.lighterDay || tiredLegs || recoveryScore < 55 ? '' : mainSport);
    if (bigLeg(exercise)) legsLeft -= work.rows.length;
    // The third gym day in a row: about 30 % fewer sets, never under two.
    if (chosen.lighterDay && work.rows.length > 2) { work.rows.splice(Math.max(2, Math.round(work.rows.length * 0.7))); work.sets = work.rows.length; }
    const earlier = earlierLoad.get(exercise);
    if (earlier) {
      const floor = work.estimate?.floorKg || 0, cap = earlier.kg == null ? null : Math.max(chosen.lighterDay ? earlier.kg * 0.9 : earlier.kg, floor);
      for (const row of work.rows) {
        const kg = Number(String(row[3]).replace(",", "."));
        if (cap != null && row[3] !== "" && Number.isFinite(kg) && kg > cap) row[3] = kgText(Math.max(resolveLoad(exercise, cap, work.estimate?.step), floor));
        if (earlier.reps) row[4] = earlier.reps;
      }
      if (cap != null && work.kg != null) work.kg = Math.min(work.kg, cap);
    }
    if(planPhase)for(const row of work.rows)row[9]+=L('; '+planPhase.phaseName+': RPE '+planPhase.rpe,'; '+planPhase.phaseName+': RPE '+planPhase.rpe);
    if(reducedDose)for(const row of work.rows)row[9]+=leg?L('; nohy vedle náročného tréninku: nejvýše 2 pracovní série, váha jako obvykle, nech si 2–3 opakování v rezervě (RPE 7)','; legs next to a hard session: at most 2 work sets at your usual weight, keep 2–3 reps in reserve (RPE 7)'):L('; sportovní zátěž: nejvýše 2 pracovní série, nech si 3–4 opakování v rezervě (RPE 6–7)','; load from other sports: at most 2 work sets, keep 3–4 reps in reserve (RPE 6–7)');
    // A deload week goes about 10 % under last session's top weight, always at
    // least one step under it, with at most last time's reps and one fewer after
    // an RPE 9 or harder: a best is never easy at its own weight (60 kg × 8 at
    // RPE 9 → 55 kg × 7; Low row 55, then 50 → 45; Petr 2026-11-30, Bell 2023
    // deload consensus). Not on an assisted machine, where less is harder.
    const lighter=deloadWork(work,exercise,deload,context);
    // One instruction per set: the deload's reserve replaces "one more rep".
    if(deload)for(const row of work.rows)row[9]=deloadNote(row[9],deload,lighter);
    if(moderated)for(const row of work.rows)row[9]+=explicitLegs?L('; blízko je náročný trénink: nech si 2–3 opakování v rezervě (RPE 7)','; a hard session is coming up: keep 2–3 reps in reserve (RPE 7)'):L('; nohy po vytrvalostním tréninku: nech si 2–3 opakování v rezervě (RPE 7)','; legs after endurance training: keep 2–3 reps in reserve (RPE 7)');
    if(stallSwaps[exercise])for(const row of work.rows)row[9]+=L('; místo '+stallSwaps[exercise]+': 3 tréninky bez posunu, nový podnět (k původnímu cviku se vrátíme)','; instead of '+stallSwaps[exercise]+': 3 sessions without progress, a new stimulus (we\'ll return to the original exercise)');
    const warmup = warmupRows(exercise, work.kg, !warmedUp, work.estimate?.step);
    if (warmup.length) warmedUp = true;
    rows.push(...warmup, ...work.rows);
    loadEstimates.push({ exercise, sets: work.sets, reducedDose, moderated, ...work.estimate });
  }
  const requestedMinutes = Number(options.durationMinutes) > 0 ? Number(options.durationMinutes) : Math.max(60, (Number(options.maxExercises) || 5) * 12);
  const configure = () => configureStrengthCoaching(rows, EXERCISES, { factor, muscleLoad, protectedLegs: chosen.protectedLegs, recoveryScore: context?.adaptive?.recovery?.score ?? null, firstSession: firstSession || experience === 'beginner', goal, floors: new Map(loadEstimates.filter(e => e.floorKg > 0).map(e => [e.exercise, e.floorKg])) });
  configure();
  // The warm-up before and the stretching after (each on unless turned off in
  // Posilovna) come on top of the chosen time, which is for the lifting.
  const withWarmup = context.trainingSetup?.warmup !== false, withStretching = context.trainingSetup?.stretching !== false;
  const muscleOf = name => EXERCISES[name]?.muscle;
  let warmup = null, stretching = null;
  // The whole session's length sizes the routines; requestedMinutes is the lifting's share.
  const sessionMinutes = Number(options.sessionMinutes) || requestedMinutes;
  const size = routineSize(sessionMinutes);
  // Built for the day and the main sport, as long as Posilovna says (or an own one).
  const routineOptions = { date: context.date, sport: context.profile?.mainSport || context.trainingSetup?.history?.mainSport || '', pain: painAreas(context?.athleteState?.memories).map(a => a.id) };
  const routinesNow = () => { const all = routinesFor(rows, muscleOf, context.trainingSetup || {}, sessionMinutes, routineOptions); warmup = withWarmup ? all.warmup : null; stretching = withStretching ? all.stretching : null; };
  routinesNow();
  // About ten work sets per chosen group (six for a small one): more in one
  // session adds little to the gain (~11 fractional sets, Remmert et al. 2025,
  // SportRxiv 537, preprint). A set goes from the group's exercise with the
  // most sets, the later one on a tie.
  if (focusMuscles) {
    const groupOf = name => { const base = EXERCISES[name]?.variantOf ?? name; const g = focusMuscles.find(id => FOCUS_GROUPS[id].exercises.includes(base) || FOCUS_GROUPS[id].exercises.includes(name)); return SHOULDER_PARTS.includes(g) ? 'shoulders' : g; };
    const count = name => rows.filter(r => r[0] === 'WORK' && r[1] === name).length;
    for (let trimmed = true; trimmed;) {
      trimmed = false;
      const names = [...new Set(rows.filter(r => r[0] === 'WORK').map(r => r[1]))];
      for (const group of new Set(names.map(groupOf))) {
        const own = names.filter(name => groupOf(name) === group);
        if (own.reduce((sum, name) => sum + count(name), 0) <= (group === 'shoulders' ? FOCUS_BIG : focusCap(group)).sets) continue;
        const most = own.slice().reverse().sort((a, b) => count(b) - count(a))[0];
        if (count(most) < 2) continue;
        rows.splice(rows.findLastIndex(r => r[0] === 'WORK' && r[1] === most), 1);
        trimmed = true;
      }
      if (trimmed) { configure(); routinesNow(); }
    }
  }
  // The lifting keeps two thirds of the session: the cardio gives way first (fitCardio).
  const cardioAsked = cardioFor(context.trainingSetup || {}, size.cardio);
  const cardioNow = () => fitCardio(cardioAsked, sessionMinutes, (Number(warmup?.minutes) || 0) + (Number(stretching?.minutes) || 0));
  const routineMinutes = () => { const c = cardioNow(); return (Number(warmup?.minutes) || 0) + (Number(stretching?.minutes) || 0) + (Number(c?.start) || 0) + (Number(c?.end) || 0); };
  const measure = () => estimateStrengthTiming(rows, EXERCISES, requestedMinutes);
  let timing = measure();
  while (timing.totalSeconds > requestedMinutes * 60) {
    // Take a set from the exercise with the most sets (the later one on a tie),
    // so the volume stays even instead of one exercise keeping four sets.
    const names = [...new Set(rows.filter(r => r[0] === 'WORK').map(r => r[1]))];
    const count = name => rows.filter(r => r[0] === 'WORK' && r[1] === name).length;
    const removable = names.slice().reverse().filter(name => count(name) > (focusMuscles ? 1 : 2)).sort((a, b) => count(b) - count(a))[0];
    const second = partsLeft && (turned.get(partsLeft) ?? partsLeft);
    if (removable) rows.splice(rows.findLastIndex(r => r[0] === 'WORK' && r[1] === removable), 1);
    // Every group is down to one set: the second shoulder part goes before the session fails.
    else if (names.includes(second)) { for (let i = rows.length - 1; i >= 0; i--) if (rows[i][1] === second) rows.splice(i, 1); }
    else if (!focusMuscles && names.length > 1) { const last = names.at(-1); for (let i = rows.length - 1; i >= 0; i--) if (rows[i][1] === last) rows.splice(i, 1); }
    else throw refusal(L('Zvolené partie se s rozcvičením a pauzami nevejdou do ' + requestedMinutes + ' minut. Vyber méně partií nebo delší čas.', 'The chosen muscle groups with warm-up and rests don\'t fit into ' + requestedMinutes + ' minutes. Choose fewer groups or more time.'));
    configure(); routinesNow(); timing = measure();
  }
  // A lighter day whose exercises are all at two sets already (a short session)
  // leaves out its last exercise, so it is lighter in fact and not only by name.
  if (chosen.lighterDay && !coachSession) {
    const names = [...new Set(rows.filter(r => r[0] === 'WORK').map(r => r[1]))], setsOf = name => new Set(rows.filter(r => r[0] === 'WORK' && r[1] === name).map(r => r[2])).size;
    // A chosen group keeps its only exercise: the last one of a group with two goes instead, or none
    // (Upper back, Lats, Rear shoulders, Biceps came without a shoulder exercise, Petr 2026-12-22).
    // An exercise shared by two chosen groups (a sumo squat for quads and hips) counts for both.
    const allShoulders = focusMuscles && SHOULDER_PARTS.every(id => focusMuscles.includes(id));
    const groupsOf = name => { const base = EXERCISES[name]?.variantOf ?? name; return focusMuscles.filter(g => FOCUS_GROUPS[g].exercises.includes(name) || FOCUS_GROUPS[g].exercises.includes(base)).map(g => allShoulders && SHOULDER_PARTS.includes(g) ? 'shoulders' : g); };
    const dropped = focusMuscles ? names.findLast(name => groupsOf(name).every(g => names.some(other => other !== name && groupsOf(other).includes(g)))) : names.at(-1);
    if (dropped && names.length > 2 && names.every(name => setsOf(name) <= 2)) { for (let i = rows.length - 1; i >= 0; i--) if (rows[i][1] === dropped) rows.splice(i, 1); configure(); routinesNow(); timing = measure(); }
  }
  for (let i = loadEstimates.length - 1; i >= 0; i--) {
    loadEstimates[i].sets = rows.filter(r => r[0] === 'WORK' && r[1] === loadEstimates[i].exercise).length;
    if (!loadEstimates[i].sets) loadEstimates.splice(i, 1);
  }
  // All three shoulder parts read as Ramena, the way the app picks them.
  const wholeShoulder = focusMuscles && SHOULDER_PARTS.every(id => focusMuscles.includes(id));
  const focusLabels = focusMuscles?.filter(id => !wholeShoulder || !SHOULDER_PARTS.slice(1).includes(id))
    .map(id => wholeShoulder && id === SHOULDER_PARTS[0] ? L('Ramena', 'Shoulders') : FOCUS_GROUPS[id].label).join(', ');
  const legCaution = explicitLegs && nearRide.protect;
  const cautionText = legCaution ? nearRide.reason + L(' Nohy proto mají nejvýše 3 série a je potřeba u nich držet rezervu 2–3 opakování.', ' So the legs get at most 3 sets and you should keep 2–3 reps in reserve on them.') : '';
  // A session well under the chosen time says its real length and why, before the goal: the app folds the
  // text to two lines, and 65 minutes with 10 sets looked like a mistake (Petr 2026-12-22).
  const realMinutes = timing.estimatedMinutes + routineMinutes();
  // Legs are spared for a hard session ahead; after a big one they are simply tired.
  const spares = chosen.protectedLegs && nearRide.protect && loadEstimates.some(e => LEG_MUSCLES.has(EXERCISES[e.exercise]?.muscle));
  const tiredMuscles = loadEstimates.some(e => e.reducedDose || (muscleLoad.get(EXERCISES[e.exercise]?.muscle) || 0) >= 2.5), tired = factor < .9 || tiredMuscles;
  const canAdd = focusMuscles && focusMuscles.length - (wholeShoulder ? 2 : 0) < 5;
  const lighterToday = chosen.lighterForRecovery || chosen.lighterDay || Number(context?.adaptive?.strengthVolumeModifier) < .9;
  // The lighter day is the reason only when it takes most of the missing time; otherwise the chosen groups need no more.
  const workSets = list => list.filter(r => r[0] === 'WORK').length;
  let tooFew = false;
  if (focusMuscles && lighterToday && !options.asFresh && Number(options.durationMinutes) > 0 && realMinutes < sessionMinutes - 10) {
    try {
      const fresh = options.freshPlan();
      tooFew = workSets(fresh.rows) <= workSets(rows) || sessionMinutes - fresh.timing.sessionMinutes > (sessionMinutes - realMinutes) / 2;
    } catch { /* the plan that was built keeps its reason */ }
  }
  // Fewer groups shorten the session only when the exercises fill it, not the athlete's own long warm-up or stretching.
  const canDrop = focusMuscles?.length > 1 && routineMinutes() <= sessionMinutes / 2;
  const lengthText = !(Number(options.durationMinutes) > 0) ? ''
    : focusMuscles && realMinutes > sessionMinutes + 5 ? canDrop ? L('Trénink zabere asi ' + realMinutes + ' min místo ' + sessionMinutes + '; na kratší trénink vyber méně partií. ', 'This workout takes about ' + realMinutes + ' min instead of ' + sessionMinutes + '; pick fewer muscle groups for a shorter one. ')
      : L('Trénink zabere asi ' + realMinutes + ' min místo ' + sessionMinutes + '. ', 'This workout takes about ' + realMinutes + ' min instead of ' + sessionMinutes + '. ')
    : realMinutes >= sessionMinutes - 10 ? ''
    : deload ? L('Trénink zabere asi ' + realMinutes + ' min místo ' + sessionMinutes + '. ', 'This workout takes about ' + realMinutes + ' min instead of ' + sessionMinutes + '. ')
    : tooFew && !tiredMuscles && !legCaution && !spares ? L('Trénink zabere asi ' + realMinutes + ' min místo ' + sessionMinutes + ': na zvolené partie to dnes stačí. ', 'This workout takes about ' + realMinutes + ' min instead of ' + sessionMinutes + ': that is enough for the chosen muscle groups today. ')
    : !tooFew && (chosen.lighterForRecovery || !chosen.lighterDay && Number(context?.adaptive?.strengthVolumeModifier) < .9) ? L('Trénink zabere asi ' + realMinutes + ' min místo ' + sessionMinutes + ': regenerace je dnes slabší, proto má méně sérií. ', 'This workout takes about ' + realMinutes + ' min instead of ' + sessionMinutes + ': your recovery is lower today, so it has fewer sets. ')
    : !tooFew && chosen.lighterDay ? L('Trénink zabere asi ' + realMinutes + ' min místo ' + sessionMinutes + ': cvičíš několik dní v řadě, proto má méně sérií. ', 'This workout takes about ' + realMinutes + ' min instead of ' + sessionMinutes + ': you have several gym days in a row, so it has fewer sets. ')
    : (legCaution || spares) && !nearRide.past ? L('Trénink zabere asi ' + realMinutes + ' min místo ' + sessionMinutes + ': nohy šetřím kvůli náročnému tréninku. ', 'This workout takes about ' + realMinutes + ' min instead of ' + sessionMinutes + ': I\'m sparing your legs for a hard session. ')
    : tired || legCaution || spares ? L('Trénink zabere asi ' + realMinutes + ' min místo ' + sessionMinutes + ': svaly unavené z posledních tréninků mají méně sérií. ', 'This workout takes about ' + realMinutes + ' min instead of ' + sessionMinutes + ': muscles tired from recent training get fewer sets. ')
    : canAdd ? L('Trénink zabere asi ' + realMinutes + ' min místo ' + sessionMinutes + '; na delší trénink přidej další partii. ', 'This workout takes about ' + realMinutes + ' min instead of ' + sessionMinutes + '; add another muscle group for a longer one. ')
    : L('Trénink zabere asi ' + realMinutes + ' min místo ' + sessionMinutes + '. ', 'This workout takes about ' + realMinutes + ' min instead of ' + sessionMinutes + '. ');
  // A session the week chose, rebuilt later (weekSession: the morning card, a new
  // language): the reasons above explain another choice, one for the day before
  // or a full body, so only what shapes its sets is said.
  const weekRationale = () => chosen.protectedLegs && chosen.protectionReason && loadEstimates.some(e => LEG_MUSCLES.has(EXERCISES[e.exercise]?.muscle)) ? L('Trénink vybral týdenní plán. ' + chosen.protectionReason + ' Proto mají nohy nejvýše 2 pracovní série na cvik a rezervu 2–3 opakování.', 'The week plan chose this workout. ' + chosen.protectionReason + ' So the legs get at most 2 work sets per exercise with 2–3 reps in reserve.')
    : L('Trénink vybral týdenní plán. Série a váhy se řídí tvými posledními tréninky a regenerací.', 'The week plan chose this workout. Its sets and weights follow your recent workouts and recovery.');
  const baseRationale = coachSession && options.weekSession ? weekRationale() : focusMuscles ? L('Zvolené partie: ', 'Chosen muscle groups: ') + focusLabels + L('. Cviky zohledňují nedávné posilování, regeneraci a cyklistickou zátěž. ', '. The exercises take recent strength work, recovery and cycling load into account. ') + cautionText : chosen.rationale + (cautionText ? ' ' + cautionText : '');
  const fmtDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString(L('cs-CZ', 'en-GB'), { weekday: 'short', day: 'numeric', month: L('numeric', 'short'), timeZone: 'UTC' });
  // "po 7. 12., út 8. 12. a ne 13. 12." (the Czech date keeps its dot, the sentence adds no second one).
  // In date order (TF 671: "Sun 6 Dec, Sat 12 Dec, Sun 13 Dec and Thu 10 Dec").
  const nearbyDays = (coachSession && options.weekSession ? [] : chosen.plannedSessions || []).map(x => String(x.date)).sort().map(fmtDay);
  const nearby = nearbyDays.length ? [(nearbyDays.length > 1 ? nearbyDays.slice(0, -1).join(', ') + L(' a ', ' and ') : '') + nearbyDays.at(-1).replace(/\.$/, '')] : [];
  const swapped = Object.entries(stallSwaps).filter(([ex]) => rows.some(r => r[1] === ex)).map(([ex, old]) => old + ' → ' + ex);
  const extraMinutes = [warmup && [L('rozcvička', 'warm-up'), warmup.minutes], stretching && [L('protažení', 'stretching'), stretching.minutes]].filter(Boolean);
  const extraText = extraMinutes.length ? L(' Navíc ', ' On top: ') + extraMinutes.map(([name, min]) => name + ' ' + min + ' min').join(L(' a ', ' and ')) + '.' : '';
  const goalLine = {
    strength: L('síla: hlavní cviky v nižším počtu opakování s delší pauzou', 'strength: the main lifts in fewer reps with longer rests'),
    strength_muscle: L('síla a svaly: těžší hlavní cviky, doplňky ve středním rozsahu', 'strength and muscle: heavier main lifts, accessories in the middle range'),
    muscle: L('svaly: střední rozsah opakování', 'muscle: the middle rep range'),
    muscle_fitness: L('svaly a kondice: víc opakování a kratší pauzy', 'muscle and fitness: more reps and shorter rests'),
    fitness: L('kondice: hodně opakování a krátké pauzy', 'fitness: many reps and short rests')
  }[goal];
  const goalText = goalLine ? (chosenGoal === 'auto' ? L('Cíl podle tvého sportu – ', 'Goal from your sport – ') : L('Cíl ', 'Goal ')) + goalLine + '. ' : '';
  const wishText = added.length ? L('Víc partie ' + added.map(g => FOCUS_GROUPS[g].label.toLowerCase()).join(', ') + ', jak sis přál. ', 'More ' + added.map(g => FOCUS_GROUP_EN[g] || g).join(', ') + ', as you asked. ') : '';
  const brokenText = broken.length ? L('Mimo provoz: ' + broken.map(stationName).join(', ') + '. ', 'Out of order: ' + broken.map(stationName).join(', ') + '. ') : '';
  const rationale = goalText + wishText + brokenText + (firstSession ? L('První trénink v aplikaci: váhy jsou opatrný odhad a žádná série nejde do selhání; po zapsání skutečných vah se další trénink řídí tvými výkony. ', 'Your first workout in the app: weights are a careful estimate and no set goes to failure; once you log your actual weights, the next workout follows your performance. ') : '') + baseRationale + (pain.parts.length ? L(' Podle toho, co si trenér pamatuje o bolesti (' + pain.parts.join(', ') + '), vynechávám cviky, které ji zatěžují.', ' From what the coach remembers about pain (' + pain.parts.join(', ') + '), I leave out exercises that load it.') : '') + (sportLoad.size?L(' Zátěž z ostatních sportů upravuje dávku zapojených svalů; nenahrazuje jejich silový trénink.', ' Load from other sports adjusts the dose for the muscles involved; it doesn\'t replace their strength training.'):'') + (nearby.length ? L(' Cviky se liší od plánu na ' + nearby.join(' a ') + '.', ' The exercises differ from the plan for ' + nearby.join(' and ') + '.') : '') + (swapped.length ? L(' Po třech trénincích bez posunu nová varianta: ', ' A new variant after three sessions without progress: ') + swapped.join(', ') + '.' : '') + (jump ? L(' Jednou týdně na začátku krátké výskoky (' + jump + '): pružnější šlachy a úspornější běh.', ' Once a week short jumps at the start (' + jump + '): springier tendons and a more economical stride.') : '');
  snapDumbbells(rows, context?.trainingSetup?.dumbbellWeights);
  assignIntensities(rows, { phaseRpe: planPhase?.rpe });
  if(!rows.some(r=>r[0]==='WORK'))throw noExercise(L('Pro toto vybavení nebyl nalezen vhodný cvik. Uprav vybavení v průvodci.', 'No suitable exercise was found for this equipment. Adjust your equipment in the setup guide.'));
  const rawPlanName = focusMuscles ? L("Cílený trénink: ", "Targeted workout: ") + focusLabels : planPhase ? planPhase.name : coachSession?.name ? coachSession.name : chosen.name;
  const deloadSuffix = deload ? (deload.illness ? L(', po nemoci', ', after being ill') : deload.gapReturn ? L(', po pauze', ', after a break') : deload.redDay ? L(', lehčí den', ', lighter day') : L(', odlehčený týden', ', deload week')) : '';
  const planName = deloadSuffix && !HELD_NAME.test(rawPlanName) && !rawPlanName.includes(deloadSuffix) ? rawPlanName + deloadSuffix : rawPlanName;
  return { date: context.date, planName, deload, rationale: (deload ? deload.reason + ' ' : '') + lengthText + (planPhase ? planPhase.rationale + ' ' : '') + (coachSession?.why ? coachSession.why + ' ' : '') + rationale + L(' Časový plán: přibližně ' + (timing.estimatedMinutes + routineMinutes()) + ' z ' + sessionMinutes + ' minut včetně rozcvičky, protažení, kardia, pauz a nastavování strojů.', ' Time plan: about ' + (timing.estimatedMinutes + routineMinutes()) + ' of ' + sessionMinutes + ' minutes including the warm-up, stretching, cardio, rests and machine setup.') + extraText, timing: { ...timing, requestedMinutes: sessionMinutes, liftMinutes: options.sessionMinutes ? Math.max(sessionMinutes - routineMinutes(), Math.ceil(sessionMinutes / 2)) : requestedMinutes, routineSeconds: (warmup?.seconds || 0) + (stretching?.seconds || 0), sessionMinutes: timing.estimatedMinutes + routineMinutes() }, warmup, stretching, spare: planRoutines(rows, muscleOf, context.trainingSetup || {}, requestedMinutes, routineOptions).spare, cardio: cardioNow(), goal, focusMuscles: focusMuscles || [], loadFactor: factor, protectedLegs: chosen.protectedLegs, recentCompletedSets: history.length, recentCompletedWorkoutCount: chosen.recentWorkoutCount, balance:{sportMuscleLoad:Object.fromEntries(sportLoad),strengthCoverage:strengthCoverage(context,EXERCISES)}, adaptive: { volumeModifier, recoveryScore: context?.adaptive?.recovery?.score ?? null, legReadiness: context?.adaptive?.legReadiness ?? null }, loadEstimates, rows,
    // Other exercises the athlete's filters allow for each muscle of the
    // session (equipment, pain, dislikes, broken machines): the coach's swaps (gym-compose.js).
    swaps: Object.fromEntries([...new Set(exercises.filter(ex => !PLYOMETRICS.includes(ex)).map(ex => EXERCISES[ex]?.muscle).filter(Boolean))].map(muscle => {
      const gripSiblings = [...new Set(exercises
        .filter(ex => EXERCISES[ex]?.muscle === muscle && !PLYOMETRICS.includes(ex))
        .flatMap(ex => {
          const root = EXERCISES[ex]?.grip ? EXERCISES[ex].variantOf : variantsOf(ex).some(v => EXERCISES[v]?.grip) ? ex : null;
          if (!root) return [];
          return [root, ...variantsOf(root).filter(v => EXERCISES[v]?.grip)].filter(name => !exercises.includes(name) && fits(name));
        }))];
      const regular = Object.keys(EXERCISES)
        .filter(name => EXERCISES[name].muscle === muscle && !PLYOMETRICS.includes(name) && !exercises.includes(name) && !gripSiblings.includes(name) && fits(name) && variantOf(name) === name)
        .sort((a, b) => EXERCISES[a].fatigue - EXERCISES[b].fatigue || a.localeCompare(b))
        .slice(0, 10);
      return [muscle, [...regular, ...gripSiblings]];
    })) };
}

export { EXERCISES };
