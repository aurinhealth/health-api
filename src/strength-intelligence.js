import { normalizeExerciseName } from "./strength-normalization.js";
import { strengthSetOptions } from "./gym-set-options.js";
import { EASED } from "./gym-words.js";

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

export const LOAD_UNITS = {
  PER_HAND_KG: "per_hand_kg",
  MACHINE_TOTAL_KG: "machine_total_kg",
  BARBELL_KG: "barbell_kg",
  MACHINE_PER_SIDE_KG: "machine_per_side_kg",
  CABLE_STACK_KG: "cable_stack_kg",
  // kg = added weight (a weight belt or a dumbbell); 0 = bodyweight only.
  BODYWEIGHT: "bodyweight",
  KETTLEBELL_KG: "kettlebell_kg",
  MEDICINE_BALL_KG: "medicine_ball_kg",
  // kg = the machine's counterweight: less is harder.
  ASSISTANCE_KG: "assistance_kg"
};

export const EXERCISE_INTELLIGENCE = {
  "Wall Push-Up": {"muscle": "chest", "pattern": "horizontal_push", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.25, "variants": []},
  "Prone W Raise": {"muscle": "back", "pattern": "horizontal_pull", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.25, "variants": []},
  "Prone Lat Pull": {"muscle": "back", "pattern": "vertical_pull", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.3, "variants": []},
  "Reverse Snow Angel": {"muscle": "back", "pattern": "horizontal_abduction", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.3, "variants": []},
  "Bent-Knee Pike Push-Up": {"muscle": "shoulders", "pattern": "vertical_push", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.65, "variants": []},
  "Self-Resisted Biceps Curl": {"muscle": "biceps", "pattern": "elbow_flexion", "equipment": "bodyweight", "unilateral": true, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.3, "variants": []},
  "Close-Grip Wall Push-Up": {"muscle": "triceps", "pattern": "elbow_extension", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.25, "variants": []},
  "Hamstring Bridge": {"muscle": "hamstrings", "pattern": "hip_extension", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.4, "variants": []},
  "Hamstring Bridge Walkout": {"muscle": "hamstrings", "pattern": "knee_flexion", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.55, "variants": []},
  "Bodyweight Hip Hinge": {"muscle": "hamstrings", "pattern": "hinge", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.25, "variants": []},
  "Bodyweight Reverse Lunge": {"muscle": "glutes", "pattern": "lunge", "equipment": "bodyweight", "unilateral": true, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.5, "variants": []},
  "Squat to Calf Raise": {"muscle": "quads", "pattern": "squat", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.45, "variants": []},
  "Dead Bug Heel Tap": {"muscle": "core", "pattern": "trunk", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.25, "variants": []},
  "Quadruped Shoulder Tap": {"muscle": "core", "pattern": "trunk", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.3, "variants": []},
  "Bodyweight Split Squat": {"muscle": "quads", "pattern": "unilateral_knee_dominant", "equipment": "bodyweight", "unilateral": true, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.45, "variants": []},
  "Prone Y Raise": {"muscle": "traps", "pattern": "horizontal_abduction", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.25, "variants": []},
  "Side-Lying Shoulder Abduction": {"muscle": "side_delts", "pattern": "lateral_raise", "equipment": "bodyweight", "unilateral": true, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.25, "variants": []},
  "Quadruped Palm Lift": {"muscle": "forearms", "pattern": "wrist_flexion", "equipment": "bodyweight", "unilateral": false, "loadUnit": LOAD_UNITS.BODYWEIGHT, "fatigue": 0.25, "variants": []},
  'Push-Up': {muscle:'chest',pattern:'horizontal_push',equipment:'bodyweight',unilateral:false,loadUnit:LOAD_UNITS.BODYWEIGHT,fatigue:.6,variants:[]},
  'Bodyweight Squat': {muscle:'quads',pattern:'squat',equipment:'bodyweight',unilateral:false,loadUnit:LOAD_UNITS.BODYWEIGHT,fatigue:.6,variants:[]},
  'Glute Bridge': {muscle:'glutes',pattern:'hinge',equipment:'bodyweight',unilateral:false,loadUnit:LOAD_UNITS.BODYWEIGHT,fatigue:.5,variants:[]},
  'Dead Bug': {muscle:'core',pattern:'trunk',equipment:'bodyweight',unilateral:false,loadUnit:LOAD_UNITS.BODYWEIGHT,fatigue:.3,variants:[]},
  "Dumbbell Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 1.0, variants: ["Machine Chest Press", "Barbell Bench Press", "Incline Dumbbell Press"] },
  "Barbell Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.05, variants: ["Dumbbell Bench Press", "Incline Dumbbell Press"] },
  "Incline Dumbbell Press": { muscle: "chest", pattern: "incline_push", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 1.0, variants: ["Dumbbell Bench Press", "Barbell Bench Press"] },
  "Standing Machine Lateral Raise": { muscle: "side_delts", pattern: "lateral_raise", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.4, variants: ["Cable Lateral Raise"] },
  "Single-Arm Dumbbell Row": { muscle: "back", pattern: "horizontal_pull", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.8, variants: ["Seated Cable Row", "Standing Machine Row"] },
  "Face Pull": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Reverse Pec Deck", "Cable Rear Delt Fly"] },
  "Overhead Cable Triceps Extension": { muscle: "triceps", pattern: "elbow_extension", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Rope Triceps Pushdown"] },
  "Goblet Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.9, variants: ["Pendulum Squat", "Leg Press"] },
  "Seated Cable Row": { muscle: "back", pattern: "horizontal_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 1.0, variants: ["Standing Machine Row", "Lat Pulldown"] },
  "Seated Dumbbell Shoulder Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.9, variants: ["Machine Shoulder Press"] },
  "Leg Press": { muscle: "quads", pattern: "knee_dominant", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 1.35, variants: ["Pendulum Squat", "Leg Extension", "Dumbbell Bulgarian Split Squat"] },
  "Lying Leg Curl": { muscle: "hamstrings", pattern: "knee_flexion", equipment: "machine", unilateral: true, loadUnit: LOAD_UNITS.MACHINE_PER_SIDE_KG, fatigue: 0.85, variants: ["Dumbbell Romanian Deadlift", "Barbell Romanian Deadlift", "Hip Thrust Machine"] },
  "Cable Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Dumbbell Curl", "Hammer Curl"] },
  "Dumbbell Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.45, variants: ["Cable Curl", "Hammer Curl"] },
  "Hammer Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.45, variants: ["Dumbbell Curl", "Cable Curl"] },
  "Rope Triceps Pushdown": { muscle: "triceps", pattern: "elbow_extension", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Straight-Bar Triceps Pushdown", "Overhead Cable Triceps Extension"] },
  "Machine Crunch": { muscle: "core", pattern: "trunk_flexion", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.35, variants: ["Cable Crunch"] },
  "Machine Chest Press": { muscle: "chest", pattern: "horizontal_push", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.95, variants: ["Dumbbell Bench Press"] },
  "Machine Shoulder Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.9, variants: ["Seated Dumbbell Shoulder Press"] },
  "Lat Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.9, variants: ["Seated Cable Row", "Cable Pullover"] },
  "Standing Machine Row": { muscle: "back", pattern: "horizontal_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.95, variants: ["Seated Cable Row"] },
  "Pendulum Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 1.3, variants: ["Leg Press"] },
  "Leg Extension": { muscle: "quads", pattern: "knee_extension", equipment: "machine", unilateral: true, loadUnit: LOAD_UNITS.MACHINE_PER_SIDE_KG, fatigue: 0.65, variants: ["Leg Press", "Dumbbell Bulgarian Split Squat"] },
  "Hip Thrust Machine": { muscle: "glutes", pattern: "hip_extension", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 1.0, variants: ["Dumbbell Romanian Deadlift"] },
  "Dumbbell Romanian Deadlift": { muscle: "hamstrings", pattern: "hip_hinge", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 1.0, variants: ["Barbell Romanian Deadlift", "Lying Leg Curl"] },
  "Barbell Romanian Deadlift": { muscle: "hamstrings", pattern: "hip_hinge", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.1, variants: ["Dumbbell Romanian Deadlift"] },
  "Dumbbell Bulgarian Split Squat": { muscle: "quads", pattern: "unilateral_knee_dominant", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 1.0, variants: ["Leg Press", "Leg Extension"] },
  "Hip Adduction Machine": { muscle: "adductors", pattern: "adduction", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.35, variants: [] },
  "Hip Abduction Machine": { muscle: "abductors", pattern: "abduction", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.35, variants: [] },
  "Pec Deck": { muscle: "chest", pattern: "horizontal_adduction", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.55, variants: ["Dumbbell Bench Press"] },
  "Reverse Pec Deck": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.45, variants: ["Cable Rear Delt Fly"] },
  "Cable Lateral Raise": { muscle: "side_delts", pattern: "lateral_raise", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: [] },
  "Cable Pullover": { muscle: "back", pattern: "vertical_pull", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Lat Pulldown"] },
  "Cable Rear Delt Fly": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Reverse Pec Deck"] },
  "Pallof Press": { muscle: "core", pattern: "anti_rotation", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.3, variants: ["Cable Woodchop"] },
  "Cable Woodchop": { muscle: "core", pattern: "rotation", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.3, variants: ["Pallof Press"] },
  "Back Extension": { muscle: "lower_back", pattern: "trunk_extension", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Machine Back Extension", "Superman"] },
  "Standing Calf Raise": { muscle: "calves", pattern: "plantar_flexion", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.45, variants: [] },
  "Cable Crunch": { muscle: "core", pattern: "trunk_flexion", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Machine Crunch"] },
  "Cable Glute Kickback": { muscle: "glutes", pattern: "hip_extension", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Glute-Focused Back Extension", "Hip Thrust Machine"] },
  "Cable Pull-Through": { muscle: "glutes", pattern: "hip_hinge", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.5, variants: ["Dumbbell Romanian Deadlift", "Hip Thrust Machine"] },
  "Cable Hip Abduction": { muscle: "abductors", pattern: "abduction", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.3, variants: ["Hip Abduction Machine"] },
  "Barbell Hip Thrust": { muscle: "glutes", pattern: "hip_extension", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.0, variants: ["Hip Thrust Machine"] },
  "Dumbbell Reverse Lunge": { muscle: "glutes", pattern: "lunge", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.9, variants: ["Dumbbell Step-Up", "Dumbbell Bulgarian Split Squat"] },
  "Dumbbell Step-Up": { muscle: "glutes", pattern: "lunge", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.85, variants: ["Dumbbell Reverse Lunge", "Dumbbell Bulgarian Split Squat"] },
  "Single-Leg Dumbbell Romanian Deadlift": { muscle: "hamstrings", pattern: "hip_hinge", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.8, variants: ["Dumbbell Romanian Deadlift"] },
  "Dumbbell Sumo Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.85, variants: ["Goblet Squat"] },
  "High-Foot Leg Press": { muscle: "glutes", pattern: "glute_press", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 1.2, variants: ["Leg Press", "Hip Thrust Machine"] },
  "Forward-Leaning Hip Abduction Machine": { muscle: "glutes", pattern: "abduction", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.35, variants: ["Hip Abduction Machine"] },
  "Glute-Focused Back Extension": { muscle: "glutes", pattern: "hip_extension", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.45, variants: ["Back Extension", "Cable Pull-Through"] },
  "Cable Fly": { muscle: "chest", pattern: "horizontal_adduction", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.5, variants: ["Pec Deck", "Low-to-High Cable Fly"] },
  "Low-to-High Cable Fly": { muscle: "chest", pattern: "horizontal_adduction", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Cable Fly"] },
  "Single-Arm Cable Row": { muscle: "back", pattern: "horizontal_pull", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.6, variants: ["Single-Arm Dumbbell Row", "Seated Cable Row"] },
  "Close-Grip Lat Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.85, variants: ["Lat Pulldown"], gripOf: "Lat Pulldown", gripFactor: 1 },
  "Wide-Grip Seated Cable Row": { muscle: "back", pattern: "horizontal_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.8, variants: ["Seated Cable Row"] },
  "Barbell Row": { muscle: "back", pattern: "horizontal_pull", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.05, variants: ["Single-Arm Dumbbell Row", "Seated Cable Row"] },
  "Dumbbell Lateral Raise": { muscle: "side_delts", pattern: "lateral_raise", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.35, variants: ["Cable Lateral Raise", "Standing Machine Lateral Raise"] },
  "Arnold Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.85, variants: ["Seated Dumbbell Shoulder Press"] },
  "Dumbbell Rear Delt Fly": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.35, variants: ["Reverse Pec Deck", "Face Pull"] },
  "Incline Dumbbell Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.45, variants: ["Dumbbell Curl", "Hammer Curl"] },
  "Cable Rope Hammer Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Cable Curl", "Hammer Curl"] },
  "Cable Triceps Kickback": { muscle: "triceps", pattern: "elbow_extension", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Rope Triceps Pushdown"] },
  "Overhead Dumbbell Triceps Extension": { muscle: "triceps", pattern: "elbow_extension", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.45, variants: ["Overhead Cable Triceps Extension"] },
  "Single-Leg Calf Raise": { muscle: "calves", pattern: "plantar_flexion", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.35, variants: ["Standing Calf Raise"] },
  "Barbell Back Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.4, variants: ["Smith Machine Squat", "Pendulum Squat"] },
  "Barbell Front Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.3, variants: ["Barbell Back Squat", "Goblet Squat"] },
  "Smith Machine Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.2, variants: ["Barbell Back Squat", "Pendulum Squat"] },
  "Smith Machine Split Squat": { muscle: "glutes", pattern: "lunge", equipment: "smith", unilateral: true, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.95, variants: ["Dumbbell Bulgarian Split Squat", "Dumbbell Reverse Lunge"] },
  "Smith Machine Hip Thrust": { muscle: "glutes", pattern: "hip_extension", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.0, variants: ["Barbell Hip Thrust", "Hip Thrust Machine"] },
  "Incline Smith Machine Press": { muscle: "chest", pattern: "incline_push", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.95, variants: ["Incline Dumbbell Press"] },
  "Barbell Overhead Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.0, variants: ["Seated Dumbbell Shoulder Press", "Machine Shoulder Press"] },
  "Dumbbell Wrist Curl": { muscle: "forearms", pattern: "wrist_flexion", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.25, variants: ["Cable Reverse Curl", "Dumbbell Reverse Wrist Curl"] },
  "Dumbbell Reverse Wrist Curl": { muscle: "forearms", pattern: "wrist_extension", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.25, variants: ["Cable Reverse Curl", "Dumbbell Wrist Curl"] },
  "Cable Reverse Curl": { muscle: "forearms", pattern: "reverse_curl", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.3, variants: ["Dumbbell Reverse Wrist Curl", "Hammer Curl"] },
  "Dumbbell Shrug": { muscle: "traps", pattern: "shrug", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.35, variants: ["Barbell Shrug", "Smith Machine Shrug"] },
  "Barbell Shrug": { muscle: "traps", pattern: "shrug", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.45, variants: ["Dumbbell Shrug", "Smith Machine Shrug"] },
  "Smith Machine Shrug": { muscle: "traps", pattern: "shrug", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.4, variants: ["Barbell Shrug", "Dumbbell Shrug"] },
  "Cable Upright Row": { muscle: "traps", pattern: "upright_row", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.4, variants: ["Dumbbell Shrug"] },
  "Barbell Good Morning": { muscle: "lower_back", pattern: "hip_hinge", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.9, variants: ["Back Extension"] },
  // Equipment of other gyms and home gyms (added 2026-10-11). A movement whose
  // load is not comparable (a hack squat to a leg press, a kickback machine to
  // a hip thrust) has its own pattern, so no weight carries over to it.
  "Pull-Up": { muscle: "back", pattern: "vertical_pull", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.9, variants: ["Chin-Up", "Assisted Pull-Up", "Lat Pulldown"] },
  "Chin-Up": { muscle: "back", pattern: "vertical_pull", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.9, variants: ["Pull-Up", "Assisted Pull-Up", "Close-Grip Lat Pulldown"] },
  "Assisted Pull-Up": { muscle: "back", pattern: "vertical_pull", equipment: "assisted_machine", unilateral: false, loadUnit: LOAD_UNITS.ASSISTANCE_KG, fatigue: 0.8, variants: ["Pull-Up", "Lat Pulldown"] },
  "Hanging Leg Raise": { muscle: "core", pattern: "trunk_flexion", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Machine Crunch", "Cable Crunch"] },
  "Dip": { muscle: "triceps", pattern: "dip", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.8, variants: ["Assisted Dip", "Rope Triceps Pushdown"] },
  "Assisted Dip": { muscle: "triceps", pattern: "dip", equipment: "assisted_machine", unilateral: false, loadUnit: LOAD_UNITS.ASSISTANCE_KG, fatigue: 0.7, variants: ["Dip", "Rope Triceps Pushdown"] },
  "Kettlebell Swing": { muscle: "glutes", pattern: "kettlebell_swing", equipment: "kettlebell", unilateral: false, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.7, variants: ["Cable Pull-Through", "Dumbbell Romanian Deadlift"] },
  "EZ Bar Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "ez_bar", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.5, variants: ["Preacher Curl", "Cable Curl", "Dumbbell Curl"] },
  "EZ Bar 21s": { muscle: "biceps", pattern: "elbow_flexion", equipment: "ez_bar", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.55, variants: ["EZ Bar Curl", "Barbell Curl", "Preacher Curl"] },
  "EZ Bar Skull Crusher": { muscle: "triceps", pattern: "elbow_extension", equipment: "ez_bar", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.5, variants: [] },
  "Preacher Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "ez_bar", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.45, variants: ["EZ Bar Curl", "Cable Curl"] },
  "Band Pull-Apart": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.25, variants: ["Face Pull", "Cable Rear Delt Fly"] },
  "Hack Squat": { muscle: "quads", pattern: "hack_squat", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 1.3, variants: ["Pendulum Squat", "Smith Machine Squat"] },
  "Seated Leg Curl": { muscle: "hamstrings", pattern: "knee_flexion", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.7, variants: ["Lying Leg Curl"] },
  "Glute Kickback Machine": { muscle: "glutes", pattern: "glute_kickback", equipment: "machine", unilateral: true, loadUnit: LOAD_UNITS.MACHINE_PER_SIDE_KG, fatigue: 0.4, variants: ["Cable Glute Kickback"] },
  "Seated Calf Raise": { muscle: "calves", pattern: "seated_plantar_flexion", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.35, variants: [] },
  "T-Bar Row": { muscle: "back", pattern: "horizontal_pull", equipment: "t_bar", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 1.0, variants: ["Barbell Row", "Chest-Supported Machine Row"] },
  "Chest-Supported Machine Row": { muscle: "back", pattern: "horizontal_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.8, variants: ["Seated Cable Row", "Standing Machine Row"] },
  "TRX Row": { muscle: "back", pattern: "horizontal_pull", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.6, variants: ["Single-Arm Dumbbell Row", "Seated Cable Row"] },
  "Incline Barbell Bench Press": { muscle: "chest", pattern: "incline_push", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.0, variants: ["Incline Smith Machine Press", "Incline Dumbbell Press", "Barbell Bench Press"] },
  "Trap Bar Deadlift": { muscle: "glutes", pattern: "trap_bar_deadlift", equipment: "trap_bar", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.35, variants: ["Barbell Romanian Deadlift"] },
  "Landmine Press": { muscle: "shoulders", pattern: "landmine_press", equipment: "landmine", unilateral: true, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.7, variants: [] },
  "Medicine Ball Slam": { muscle: "core", pattern: "slam", equipment: "medicine_ball", unilateral: false, loadUnit: LOAD_UNITS.MEDICINE_BALL_KG, fatigue: 0.45, variants: [] },
  "Box Step-Up": { muscle: "glutes", pattern: "lunge", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.7, variants: ["Dumbbell Step-Up", "Dumbbell Reverse Lunge"] },
  "Smith Machine Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1, variants: ["Barbell Bench Press","Machine Chest Press"] },
  "Decline Smith Machine Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1, variants: ["Smith Machine Bench Press"], variantOf: "Smith Machine Bench Press" },
  "Inverted Row": { muscle: "back", pattern: "horizontal_pull", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.6, variants: ["TRX Row"] },
  "Smith Machine Bent-Over Row": { muscle: "back", pattern: "horizontal_pull", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.95, variants: ["Barbell Row"] },
  "Smith Machine Overhead Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.95, variants: ["Barbell Overhead Press","Machine Shoulder Press"] },
  "Seated Smith Machine Overhead Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.9, variants: ["Smith Machine Overhead Press"], variantOf: "Smith Machine Overhead Press" },
  "Close-Grip Smith Machine Bench Press": { muscle: "triceps", pattern: "elbow_extension", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.8, variants: ["Smith Machine Bench Press"] },
  "Smith Machine Front Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.2, variants: ["Smith Machine Squat","Barbell Front Squat"] },
  "Smith Machine Sumo Romanian Deadlift": { muscle: "hamstrings", pattern: "hip_hinge", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1, variants: ["Barbell Romanian Deadlift"] },
  "Smith Machine Calf Raise": { muscle: "calves", pattern: "plantar_flexion", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.45, variants: ["Standing Calf Raise"], variantOf: "Standing Calf Raise" },
  "Smith Machine Reverse Lunge": { muscle: "glutes", pattern: "lunge", equipment: "smith", unilateral: true, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.9, variants: ["Dumbbell Reverse Lunge"], variantOf: "Dumbbell Reverse Lunge" },
  "Smith Machine Romanian Deadlift": { muscle: "hamstrings", pattern: "hip_hinge", equipment: "smith", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1, variants: ["Barbell Romanian Deadlift"], variantOf: "Barbell Romanian Deadlift" },
  "Barbell Reverse Lunge": { muscle: "glutes", pattern: "lunge", equipment: "barbell", unilateral: true, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1, variants: ["Dumbbell Reverse Lunge"], variantOf: "Dumbbell Reverse Lunge" },
  "Landmine Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "landmine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.9, variants: ["Goblet Squat"], variantOf: "Goblet Squat" },
  "Landmine Reverse Lunge": { muscle: "glutes", pattern: "lunge", equipment: "landmine", unilateral: true, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.8, variants: ["Dumbbell Reverse Lunge"], variantOf: "Dumbbell Reverse Lunge" },
  "Landmine Rotation": { muscle: "core", pattern: "rotation", equipment: "landmine", unilateral: true, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.3, variants: ["Cable Woodchop"], variantOf: "Cable Woodchop" },
  "Trap Bar Shrug": { muscle: "traps", pattern: "shrug", equipment: "trap_bar", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.45, variants: ["Barbell Shrug"], variantOf: "Barbell Shrug" },
  "Trap Bar Romanian Deadlift": { muscle: "hamstrings", pattern: "hip_hinge", equipment: "trap_bar", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.05, variants: ["Barbell Romanian Deadlift"], variantOf: "Barbell Romanian Deadlift" },
  "Kettlebell Goblet Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "kettlebell", unilateral: false, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.9, variants: ["Goblet Squat"], variantOf: "Goblet Squat" },
  "Flat-Bench Cable Fly": { muscle: "chest", pattern: "horizontal_adduction", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.5, variants: ["Cable Fly","Pec Deck"] },
  "Cable Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.8, variants: ["Dumbbell Bench Press"] },
  "Standing Cable Chest Press": { muscle: "chest", pattern: "horizontal_push", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.7, variants: ["Cable Fly","Machine Chest Press"] },
  "Decline Cable Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.8, variants: ["Cable Bench Press"] },
  "High-to-Low Cable Fly": { muscle: "chest", pattern: "horizontal_adduction", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Cable Fly","Low-to-High Cable Fly"] },
  "Incline Cable Bench Press": { muscle: "chest", pattern: "incline_push", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.8, variants: ["Incline Dumbbell Press"] },
  "Standing Single-Arm Cable Chest Press": { muscle: "chest", pattern: "horizontal_push", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.6, variants: ["Standing Cable Chest Press"] },
  "Single-Arm Cable Fly": { muscle: "chest", pattern: "horizontal_adduction", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.4, variants: ["Cable Fly"] },
  "Standing Straight-Bar Cable Row": { muscle: "back", pattern: "horizontal_pull", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.6, variants: ["Single-Arm Cable Row","Seated Cable Row"] },
  "Supinating Cable Row": { muscle: "back", pattern: "horizontal_pull", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.55, variants: ["Single-Arm Cable Row"] },
  "Straight-Arm Lat Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Cable Pullover","Lat Pulldown"] },
  "Straight-Arm Rope Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.4, variants: ["Straight-Arm Lat Pulldown"], variantOf: "Straight-Arm Lat Pulldown" },
  "Cable External Rotation": { muscle: "rear_delts", pattern: "external_rotation", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.2, variants: ["Face Pull"] },
  "Cable Front Raise": { muscle: "shoulders", pattern: "front_raise", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Cable Lateral Raise"] },
  "Cable Overhead Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.7, variants: ["Seated Dumbbell Shoulder Press"] },
  "Single-Arm Cable Rear Delt Row": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Cable Rear Delt Fly","Face Pull"] },
  "Leaning Cable Lateral Raise": { muscle: "side_delts", pattern: "lateral_raise", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Cable Lateral Raise"] },
  "Straight-Bar Triceps Pushdown": { muscle: "triceps", pattern: "elbow_extension", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Rope Triceps Pushdown"] },
  "Overhead Straight-Bar Cable Triceps Extension": { muscle: "triceps", pattern: "elbow_extension", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Overhead Cable Triceps Extension"] },
  "Cross-Body Cable Triceps Extension": { muscle: "triceps", pattern: "elbow_extension", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Rope Triceps Pushdown"] },
  "Reverse-Grip Triceps Pushdown": { muscle: "triceps", pattern: "elbow_extension", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.4, variants: ["Rope Triceps Pushdown"] },
  "Single-Arm Overhead Cable Triceps Extension": { muscle: "triceps", pattern: "elbow_extension", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Overhead Cable Triceps Extension"] },
  "Cable Side Bend": { muscle: "core", pattern: "lateral_flexion", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.3, variants: ["Cable Woodchop"] },
  "Single-Arm Rope Triceps Pushdown": { muscle: "triceps", pattern: "elbow_extension", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Rope Triceps Pushdown"], variantOf: "Rope Triceps Pushdown" },
  "V-Bar Triceps Pushdown": { muscle: "triceps", pattern: "elbow_extension", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.45, variants: ["Rope Triceps Pushdown"], variantOf: "Rope Triceps Pushdown" },
  "Low-to-High Cable Woodchop": { muscle: "core", pattern: "rotation", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.3, variants: ["Cable Woodchop"], variantOf: "Cable Woodchop" },
  "Bench-Supported Straight-Leg Cable Kickback": { muscle: "glutes", pattern: "glute_kickback", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Cable Glute Kickback"], variantOf: "Cable Glute Kickback" },
  "30-Degree Cable Shrug": { muscle: "traps", pattern: "shrug", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.3, variants: ["Dumbbell Shrug"], variantOf: "Dumbbell Shrug" },
  "Cable Wrist Curl": { muscle: "forearms", pattern: "wrist_flexion", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.2, variants: ["Dumbbell Wrist Curl"], variantOf: "Dumbbell Wrist Curl" },
  "Straight-Bar Cable Face Pull": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Face Pull"], variantOf: "Face Pull" },
  "Kneeling Rope Face Pull": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.3, variants: ["Face Pull"], variantOf: "Face Pull" },
  "Seated Rope Face Pull": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.3, variants: ["Face Pull"], variantOf: "Face Pull" },
  "Single-Leg Lying Cable Leg Curl": { muscle: "hamstrings", pattern: "knee_flexion", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.5, variants: ["Lying Leg Curl"], variantOf: "Lying Leg Curl" },
  "Single-Arm Underhand Cable Row": { muscle: "back", pattern: "horizontal_pull", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.6, variants: ["Single-Arm Cable Row"], variantOf: "Single-Arm Cable Row" },
  "Seated Straight-Bar Cable Row": { muscle: "back", pattern: "horizontal_pull", equipment: "cable", unilateral: false, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.65, variants: ["Single-Arm Cable Row","Seated Cable Row"], variantOf: "Single-Arm Cable Row" },
  "Decline Machine Chest Press": { muscle: "chest", pattern: "horizontal_push", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.9, variants: ["Machine Chest Press"] },
  "Incline Machine Chest Press": { muscle: "chest", pattern: "incline_push", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.9, variants: ["Machine Chest Press"] },
  "Neutral-Grip Lat Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.85, variants: ["Lat Pulldown","Close-Grip Lat Pulldown"], gripOf: "Lat Pulldown", gripFactor: 1 },
  "Single-Arm Lat Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "machine", unilateral: true, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.6, variants: ["Lat Pulldown"] },
  "Wide-Grip Lat Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.85, variants: ["Lat Pulldown"], gripOf: "Lat Pulldown", gripFactor: 0.9 },
  "Underhand Lat Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.85, variants: ["Lat Pulldown","Close-Grip Lat Pulldown"], gripOf: "Lat Pulldown", gripFactor: 1 },
  "Leg Press Calf Raise": { muscle: "calves", pattern: "plantar_flexion", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.45, variants: ["Standing Calf Raise"] },
  "Single-Leg Press": { muscle: "quads", pattern: "knee_dominant", equipment: "machine", unilateral: true, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 1, variants: ["Leg Press"], variantOf: "Leg Press" },
  "Reverse Hack Squat": { muscle: "glutes", pattern: "hip_hinge", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 1.1, variants: ["Hack Squat"] },
  "Underhand Machine Row": { muscle: "back", pattern: "horizontal_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.8, variants: ["Chest-Supported Machine Row"] },
  "Machine High Row": { muscle: "back", pattern: "vertical_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_PER_SIDE_KG, fatigue: 0.8, variants: ["Lat Pulldown"] },
  "Iso-Lateral Machine Row": { muscle: "back", pattern: "horizontal_pull", equipment: "machine", unilateral: true, loadUnit: LOAD_UNITS.MACHINE_PER_SIDE_KG, fatigue: 0.85, variants: ["Seated Cable Row","Chest-Supported Machine Row"] },
  "Machine Lat Pullover": { muscle: "back", pattern: "vertical_pull", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.5, variants: ["Cable Pullover"] },
  "Machine Back Extension": { muscle: "lower_back", pattern: "trunk_extension", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.4, variants: ["Back Extension"] },
  "Reverse Hyperextension": { muscle: "glutes", pattern: "hip_extension", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.5, variants: ["Glute-Focused Back Extension"] },
  "Machine Preacher Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.4, variants: ["Preacher Curl"] },
  "Machine Triceps Extension": { muscle: "triceps", pattern: "elbow_extension", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.45, variants: ["Rope Triceps Pushdown"] },
  "Belt Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "machine", unilateral: false, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 1.1, variants: ["Hack Squat","Pendulum Squat"] },
  "Captain's Chair Knee Raise": { muscle: "core", pattern: "trunk_flexion", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.35, variants: ["Hanging Leg Raise"] },
  "Torso Rotation Machine": { muscle: "core", pattern: "rotation", equipment: "machine", unilateral: true, loadUnit: LOAD_UNITS.MACHINE_TOTAL_KG, fatigue: 0.3, variants: ["Cable Woodchop"] },
  // Library part 2: free weights, bands and bodyweight (MoveKit names, own texts; added 2026-10-18).
  "Dumbbell Chest Fly": { muscle: "chest", pattern: "horizontal_adduction", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.5, variants: ["Pec Deck","Cable Fly"] },
  "Incline Dumbbell Chest Fly": { muscle: "chest", pattern: "horizontal_adduction", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.5, variants: ["Dumbbell Chest Fly"], variantOf: "Dumbbell Chest Fly" },
  "Neutral-Grip High-Incline Dumbbell Press": { muscle: "chest", pattern: "incline_push", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.95, variants: ["Incline Dumbbell Press"], variantOf: "Incline Dumbbell Press" },
  "Neutral-Grip Dumbbell Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 1, variants: ["Dumbbell Bench Press"], variantOf: "Dumbbell Bench Press" },
  "Single-Arm Dumbbell Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.85, variants: ["Dumbbell Bench Press"], variantOf: "Dumbbell Bench Press" },
  "Chest-Supported Dumbbell Row": { muscle: "back", pattern: "horizontal_pull", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.75, variants: ["Single-Arm Dumbbell Row","Chest-Supported Machine Row"], variantOf: "Chest-Supported Machine Row" },
  "Dumbbell Back Extension": { muscle: "lower_back", pattern: "trunk_extension", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.45, variants: ["Back Extension"], variantOf: "Back Extension" },
  "Dumbbell Pullover": { muscle: "back", pattern: "vertical_pull", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.55, variants: ["Cable Pullover"] },
  "Cuban Press": { muscle: "rear_delts", pattern: "external_rotation", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.35, variants: ["Cable External Rotation","Face Pull"] },
  "Dumbbell Front Raise": { muscle: "shoulders", pattern: "front_raise", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.35, variants: ["Cable Front Raise"] },
  "Incline Dumbbell Front Raise": { muscle: "shoulders", pattern: "front_raise", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.3, variants: ["Dumbbell Front Raise"], variantOf: "Dumbbell Front Raise" },
  "Dumbbell Push Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.85, variants: ["Seated Dumbbell Shoulder Press"] },
  "Seated Dumbbell Lateral Raise": { muscle: "side_delts", pattern: "lateral_raise", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.3, variants: ["Dumbbell Lateral Raise"], variantOf: "Dumbbell Lateral Raise" },
  "Seated Dumbbell Rear Delt Fly": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.3, variants: ["Dumbbell Rear Delt Fly"], variantOf: "Dumbbell Rear Delt Fly" },
  "Dumbbell Upright Row": { muscle: "traps", pattern: "upright_row", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.4, variants: ["Cable Upright Row"] },
  "Side Plank Lateral Raise": { muscle: "side_delts", pattern: "lateral_raise", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.35, variants: ["Dumbbell Lateral Raise"], variantOf: "Dumbbell Lateral Raise" },
  "Single-Arm Dumbbell Overhead Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.7, variants: ["Seated Dumbbell Shoulder Press"], variantOf: "Seated Dumbbell Shoulder Press" },
  "Standing Dumbbell Shoulder Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.85, variants: ["Seated Dumbbell Shoulder Press"], variantOf: "Seated Dumbbell Shoulder Press" },
  "Bayesian Cable Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "cable", unilateral: true, loadUnit: LOAD_UNITS.CABLE_STACK_KG, fatigue: 0.35, variants: ["Cable Curl"] },
  "Close-Grip Push-Up on a Dumbbell": { muscle: "triceps", pattern: "elbow_extension", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.5, variants: ["Push-Up"] },
  "Cross-Body Hammer Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.35, variants: ["Hammer Curl"], variantOf: "Hammer Curl" },
  "Dumbbell Concentration Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.3, variants: ["Dumbbell Curl","Preacher Curl"] },
  "Dumbbell Preacher Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.4, variants: ["Preacher Curl"], variantOf: "Preacher Curl" },
  "Dumbbell Skull Crusher": { muscle: "triceps", pattern: "elbow_extension", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.45, variants: ["EZ Bar Skull Crusher"], variantOf: "EZ Bar Skull Crusher" },
  "Dumbbell Triceps Kickback": { muscle: "triceps", pattern: "elbow_extension", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.3, variants: ["Cable Triceps Kickback"], variantOf: "Cable Triceps Kickback" },
  "Zottman Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.4, variants: ["Dumbbell Curl","Hammer Curl"] },
  "Dumbbell Cossack Squat": { muscle: "adductors", pattern: "lunge", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.6, variants: ["Goblet Squat","Dumbbell Sumo Squat"] },
  "Cross-Body Dumbbell Romanian Deadlift": { muscle: "hamstrings", pattern: "hip_hinge", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.6, variants: ["Single-Leg Dumbbell Romanian Deadlift"], variantOf: "Single-Leg Dumbbell Romanian Deadlift" },
  "Dumbbell Deadlift": { muscle: "glutes", pattern: "hip_hinge", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.85, variants: ["Trap Bar Deadlift","Dumbbell Romanian Deadlift"] },
  "Feet-Elevated Dumbbell Glute Bridge": { muscle: "glutes", pattern: "hip_extension", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.5, variants: ["Glute Bridge","Hip Thrust Machine"], variantOf: "Glute Bridge" },
  "Dumbbell Front Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.85, variants: ["Goblet Squat","Barbell Front Squat"] },
  "Alternating Goblet Curtsy Lunge": { muscle: "glutes", pattern: "lunge", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.6, variants: ["Dumbbell Reverse Lunge"] },
  "Goblet Bulgarian Split Squat": { muscle: "quads", pattern: "lunge", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.8, variants: ["Dumbbell Bulgarian Split Squat"], variantOf: "Dumbbell Bulgarian Split Squat" },
  "Goblet Split Squat": { muscle: "quads", pattern: "lunge", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.7, variants: ["Dumbbell Bulgarian Split Squat","Dumbbell Reverse Lunge"] },
  "Dumbbell Lateral Lunge": { muscle: "glutes", pattern: "lunge", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.6, variants: ["Dumbbell Reverse Lunge"] },
  "Dumbbell Overhead Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.6, variants: ["Goblet Squat"] },
  "Single-Leg Dumbbell Hip Thrust": { muscle: "glutes", pattern: "hip_extension", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.55, variants: ["Barbell Hip Thrust","Hip Thrust Machine"], variantOf: "Barbell Hip Thrust" },
  "Dumbbell Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.85, variants: ["Goblet Squat"] },
  "Dumbbell Thruster": { muscle: "quads", pattern: "squat", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 1, variants: ["Goblet Squat","Seated Dumbbell Shoulder Press"] },
  "Dumbbell Tibialis Raise": { muscle: "calves", pattern: "dorsiflexion", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.2, variants: ["Tibialis Raise"] },
  "Dumbbell Walking Lunge": { muscle: "glutes", pattern: "lunge", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.8, variants: ["Dumbbell Reverse Lunge"] },
  "Heels-Elevated Dumbbell Front Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.8, variants: ["Dumbbell Front Squat"], variantOf: "Dumbbell Front Squat" },
  "Dumbbell Russian Twist": { muscle: "core", pattern: "rotation", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.3, variants: ["Cable Woodchop"] },
  "Dumbbell Side Bend": { muscle: "core", pattern: "lateral_flexion", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.3, variants: ["Cable Side Bend"], variantOf: "Cable Side Bend" },
  "Single-Arm Dumbbell Clean and Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.8, variants: ["Seated Dumbbell Shoulder Press"] },
  "Dumbbell Superman": { muscle: "lower_back", pattern: "trunk_extension", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.3, variants: ["Superman"], variantOf: "Superman" },
  "Dumbbell Windmill": { muscle: "core", pattern: "lateral_flexion", equipment: "dumbbell", unilateral: true, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.4, variants: ["Cable Side Bend"] },
  "Bench Dip": { muscle: "triceps", pattern: "elbow_extension", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.5, variants: ["Dip","Assisted Dip"] },
  "Barbell Floor Press": { muscle: "chest", pattern: "horizontal_push", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.9, variants: ["Barbell Bench Press"], variantOf: "Barbell Bench Press" },
  "Barbell Deadlift": { muscle: "glutes", pattern: "hip_hinge", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.3, variants: ["Trap Bar Deadlift","Barbell Romanian Deadlift"] },
  "Barbell Pullover": { muscle: "back", pattern: "vertical_pull", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.55, variants: ["Cable Pullover","Dumbbell Pullover"] },
  "Rack Pull": { muscle: "glutes", pattern: "hip_hinge", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.1, variants: ["Barbell Deadlift"], variantOf: "Barbell Deadlift" },
  "Pendlay Row": { muscle: "back", pattern: "horizontal_pull", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1, variants: ["Barbell Row"], variantOf: "Barbell Row" },
  "Seal Row": { muscle: "back", pattern: "horizontal_pull", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.75, variants: ["Chest-Supported Machine Row","Barbell Row"] },
  "Barbell Rear Delt Row": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.6, variants: ["Face Pull","Dumbbell Rear Delt Fly"] },
  "Barbell Upright Row": { muscle: "traps", pattern: "upright_row", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.5, variants: ["Cable Upright Row","Dumbbell Upright Row"] },
  "Seated Barbell Overhead Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.9, variants: ["Barbell Overhead Press"], variantOf: "Barbell Overhead Press" },
  "Barbell Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.45, variants: ["EZ Bar Curl","Dumbbell Curl"] },
  "Barbell Drag Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.45, variants: ["Barbell Curl"], variantOf: "Barbell Curl" },
  "Barbell Skull Crusher": { muscle: "triceps", pattern: "elbow_extension", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.5, variants: ["EZ Bar Skull Crusher"], variantOf: "EZ Bar Skull Crusher" },
  "Reverse-Grip Barbell Curl": { muscle: "forearms", pattern: "reverse_curl", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.35, variants: ["Cable Reverse Curl"] },
  "Spider Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.35, variants: ["Preacher Curl","Incline Dumbbell Curl"] },
  "Banded Barbell Back Squat": { muscle: "quads", pattern: "squat", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.2, variants: ["Barbell Back Squat"], variantOf: "Barbell Back Squat" },
  "Barbell Glute Bridge": { muscle: "glutes", pattern: "hip_extension", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.75, variants: ["Barbell Hip Thrust"], variantOf: "Barbell Hip Thrust" },
  "Barbell Split Squat": { muscle: "quads", pattern: "lunge", equipment: "barbell", unilateral: true, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.9, variants: ["Smith Machine Split Squat","Dumbbell Bulgarian Split Squat"] },
  "Barbell Thruster": { muscle: "quads", pattern: "squat", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.1, variants: ["Barbell Front Squat","Dumbbell Thruster"] },
  "Deficit Deadlift": { muscle: "glutes", pattern: "hip_hinge", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.3, variants: ["Barbell Deadlift"], variantOf: "Barbell Deadlift" },
  "Pause Squat": { muscle: "quads", pattern: "squat", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.2, variants: ["Barbell Back Squat"], variantOf: "Barbell Back Squat" },
  "Sumo Deadlift": { muscle: "glutes", pattern: "hip_hinge", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1.2, variants: ["Trap Bar Deadlift","Barbell Deadlift"] },
  "Kettlebell Gorilla Row": { muscle: "back", pattern: "horizontal_pull", equipment: "kettlebell", unilateral: true, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.75, variants: ["Single-Arm Dumbbell Row"] },
  "Kettlebell Renegade Row": { muscle: "back", pattern: "horizontal_pull", equipment: "kettlebell", unilateral: true, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.75, variants: ["Single-Arm Dumbbell Row"] },
  "Single-Arm Kettlebell Row": { muscle: "back", pattern: "horizontal_pull", equipment: "kettlebell", unilateral: true, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.65, variants: ["Single-Arm Dumbbell Row"], variantOf: "Single-Arm Dumbbell Row" },
  "Double Kettlebell Clean and Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "kettlebell", unilateral: false, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.95, variants: ["Seated Dumbbell Shoulder Press"] },
  "Kettlebell Push Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "kettlebell", unilateral: false, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.85, variants: ["Dumbbell Push Press"], variantOf: "Dumbbell Push Press" },
  "Single-Arm Kettlebell Overhead Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "kettlebell", unilateral: true, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.7, variants: ["Double Kettlebell Overhead Press"], variantOf: "Double Kettlebell Overhead Press" },
  "Double Kettlebell Overhead Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "kettlebell", unilateral: false, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.85, variants: ["Seated Dumbbell Shoulder Press"] },
  "Kettlebell Goblet Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "kettlebell", unilateral: false, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.4, variants: ["Dumbbell Curl"], variantOf: "Dumbbell Curl" },
  "Kettlebell Romanian Deadlift": { muscle: "hamstrings", pattern: "hip_hinge", equipment: "kettlebell", unilateral: false, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.8, variants: ["Dumbbell Romanian Deadlift"], variantOf: "Dumbbell Romanian Deadlift" },
  "Kettlebell Sumo Deadlift": { muscle: "glutes", pattern: "hip_hinge", equipment: "kettlebell", unilateral: false, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.8, variants: ["Sumo Deadlift"], variantOf: "Sumo Deadlift" },
  "Kettlebell Thruster": { muscle: "quads", pattern: "squat", equipment: "kettlebell", unilateral: false, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 1, variants: ["Dumbbell Thruster"], variantOf: "Dumbbell Thruster" },
  "Kettlebell Windmill": { muscle: "core", pattern: "lateral_flexion", equipment: "kettlebell", unilateral: true, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.4, variants: ["Dumbbell Windmill"], variantOf: "Dumbbell Windmill" },
  "Turkish Get-Up": { muscle: "core", pattern: "trunk", equipment: "kettlebell", unilateral: true, loadUnit: LOAD_UNITS.KETTLEBELL_KG, fatigue: 0.6, variants: ["Dead Bug"] },
  "Kneeling Band Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Lat Pulldown"] },
  "Band Pullover": { muscle: "back", pattern: "vertical_pull", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.35, variants: ["Cable Pullover"], variantOf: "Cable Pullover" },
  "Band Row": { muscle: "back", pattern: "horizontal_pull", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Seated Cable Row","Single-Arm Cable Row"] },
  "Seated Band Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Kneeling Band Pulldown"], variantOf: "Kneeling Band Pulldown" },
  "Straight-Arm Band Pulldown": { muscle: "back", pattern: "vertical_pull", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.35, variants: ["Straight-Arm Lat Pulldown"], variantOf: "Straight-Arm Lat Pulldown" },
  "Band External Rotation": { muscle: "rear_delts", pattern: "external_rotation", equipment: "band", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.2, variants: ["Cable External Rotation"], variantOf: "Cable External Rotation" },
  "Band High Face Pull": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.3, variants: ["Face Pull"], variantOf: "Face Pull" },
  "Band Lateral Raise": { muscle: "side_delts", pattern: "lateral_raise", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.25, variants: ["Dumbbell Lateral Raise","Cable Lateral Raise"] },
  "Band Overhead Press": { muscle: "shoulders", pattern: "vertical_push", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Seated Dumbbell Shoulder Press"] },
  "Single-Arm Band Lateral Raise": { muscle: "side_delts", pattern: "lateral_raise", equipment: "band", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.2, variants: ["Band Lateral Raise"], variantOf: "Band Lateral Raise" },
  "Band Curl": { muscle: "biceps", pattern: "elbow_flexion", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.3, variants: ["Dumbbell Curl"] },
  "Band Triceps Kickback": { muscle: "triceps", pattern: "elbow_extension", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.25, variants: ["Cable Triceps Kickback"], variantOf: "Cable Triceps Kickback" },
  "Band Glute Bridge": { muscle: "glutes", pattern: "hip_extension", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Glute Bridge"] },
  "Band Good Morning": { muscle: "lower_back", pattern: "hip_hinge", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Barbell Good Morning"], variantOf: "Barbell Good Morning" },
  "Band Leg Curl": { muscle: "hamstrings", pattern: "knee_flexion", equipment: "band", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.3, variants: ["Lying Leg Curl","Seated Leg Curl"] },
  "Band Pull-Through": { muscle: "glutes", pattern: "hip_hinge", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Cable Pull-Through"], variantOf: "Cable Pull-Through" },
  "Band Romanian Deadlift": { muscle: "hamstrings", pattern: "hip_hinge", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Dumbbell Romanian Deadlift"], variantOf: "Dumbbell Romanian Deadlift" },
  "Band Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.5, variants: ["Bodyweight Squat","Goblet Squat"] },
  "Banded Eccentric Tibialis Raise": { muscle: "calves", pattern: "dorsiflexion", equipment: "band", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.15, variants: ["Tibialis Raise"], variantOf: "Tibialis Raise" },
  "Band Hip Abduction": { muscle: "abductors", pattern: "abduction", equipment: "band", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.25, variants: ["Hip Abduction Machine","Cable Hip Abduction"] },
  "Banded Clamshell": { muscle: "abductors", pattern: "abduction", equipment: "band", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.2, variants: ["Band Hip Abduction"], variantOf: "Band Hip Abduction" },
  "Plate Front Raise": { muscle: "shoulders", pattern: "front_raise", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.35, variants: ["Dumbbell Front Raise"], variantOf: "Dumbbell Front Raise" },
  "Wrist Roller": { muscle: "forearms", pattern: "wrist_flexion", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.25, variants: ["Dumbbell Wrist Curl"] },
  "Plate Forward Lunge": { muscle: "glutes", pattern: "lunge", equipment: "barbell", unilateral: true, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.6, variants: ["Forward Lunge"], variantOf: "Forward Lunge" },
  "EZ Bar Reverse Preacher Curl": { muscle: "forearms", pattern: "reverse_curl", equipment: "ez_bar", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.3, variants: ["Cable Reverse Curl","Reverse-Grip Barbell Curl"] },
  "Barbell Landmine Row": { muscle: "back", pattern: "horizontal_pull", equipment: "landmine", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.85, variants: ["T-Bar Row","Barbell Row"] },
  "Meadows Row": { muscle: "back", pattern: "horizontal_pull", equipment: "landmine", unilateral: true, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.7, variants: ["Single-Arm Dumbbell Row","Barbell Landmine Row"] },
  "TRX Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.5, variants: ["Bodyweight Squat"] },
  "Kneeling Push-Up": { muscle: "chest", pattern: "horizontal_push", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Push-Up"], variantOf: "Push-Up" },
  "Decline Push-Up": { muscle: "chest", pattern: "incline_push", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.65, variants: ["Push-Up"], variantOf: "Push-Up" },
  "Incline Push-Up": { muscle: "chest", pattern: "horizontal_push", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.45, variants: ["Push-Up"], variantOf: "Push-Up" },
  "B-Stance Back Extension": { muscle: "glutes", pattern: "hip_extension", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Glute-Focused Back Extension"], variantOf: "Glute-Focused Back Extension" },
  "Prone Y-T Raise": { muscle: "rear_delts", pattern: "horizontal_abduction", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.25, variants: ["Band Pull-Apart","Face Pull"] },
  "Diamond Push-Up": { muscle: "triceps", pattern: "elbow_extension", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.55, variants: ["Push-Up","Dip"] },
  "Bent-Knee Calf Raise": { muscle: "calves", pattern: "plantar_flexion", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.25, variants: ["Seated Calf Raise","Single-Leg Calf Raise"] },
  "Alternating Lateral Lunge": { muscle: "glutes", pattern: "lunge", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.45, variants: ["Dumbbell Lateral Lunge"], variantOf: "Dumbbell Lateral Lunge" },
  "Bodyweight Box Squat": { muscle: "quads", pattern: "knee_dominant", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.45, variants: ["Bodyweight Squat"], variantOf: "Bodyweight Squat" },
  "Side-Lying Hip Abduction": { muscle: "abductors", pattern: "abduction", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.2, variants: ["Hip Abduction Machine"] },
  "Bulgarian Split Squat": { muscle: "quads", pattern: "lunge", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.6, variants: ["Dumbbell Bulgarian Split Squat"], variantOf: "Dumbbell Bulgarian Split Squat" },
  "Cossack Squat": { muscle: "adductors", pattern: "lunge", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Dumbbell Cossack Squat"], variantOf: "Dumbbell Cossack Squat" },
  "Eccentric Heel Drop": { muscle: "calves", pattern: "plantar_flexion", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.3, variants: ["Single-Leg Calf Raise"], variantOf: "Single-Leg Calf Raise" },
  "Fire Hydrant": { muscle: "abductors", pattern: "abduction", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.2, variants: ["Hip Abduction Machine"] },
  "Forward Lunge": { muscle: "glutes", pattern: "lunge", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.45, variants: ["Dumbbell Reverse Lunge"] },
  "Frog Pump": { muscle: "glutes", pattern: "hip_extension", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.3, variants: ["Glute Bridge"], variantOf: "Glute Bridge" },
  "Front-Foot-Elevated Split Squat": { muscle: "quads", pattern: "lunge", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.55, variants: ["Goblet Split Squat"], variantOf: "Goblet Split Squat" },
  "Nordic Hamstring Curl": { muscle: "hamstrings", pattern: "knee_flexion", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.6, variants: ["Lying Leg Curl","Seated Leg Curl"] },
  "Single-Leg Glute Bridge": { muscle: "glutes", pattern: "hip_extension", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.35, variants: ["Glute Bridge"], variantOf: "Glute Bridge" },
  "Single-Leg Step-Down": { muscle: "quads", pattern: "lunge", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Dumbbell Step-Up","Box Step-Up"] },
  "Tibialis Raise": { muscle: "calves", pattern: "dorsiflexion", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.15, variants: ["Dumbbell Tibialis Raise"] },
  "Walking Lunge": { muscle: "glutes", pattern: "lunge", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.5, variants: ["Dumbbell Walking Lunge"], variantOf: "Dumbbell Walking Lunge" },
  "Bicycle Crunch": { muscle: "core", pattern: "rotation", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.3, variants: ["Cable Woodchop"] },
  "Bird Dog": { muscle: "core", pattern: "trunk", equipment: "bodyweight", unilateral: true, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.2, variants: ["Dead Bug"] },
  "Crunch": { muscle: "core", pattern: "trunk_flexion", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.25, variants: ["Machine Crunch","Cable Crunch"] },
  "Decline Sit-Up": { muscle: "core", pattern: "trunk_flexion", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Machine Crunch"], variantOf: "Machine Crunch" },
  "Reverse Crunch": { muscle: "core", pattern: "trunk_flexion", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.3, variants: ["Hanging Leg Raise"] },
  "Box Jump": { muscle: "quads", pattern: "jump", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.35, variants: ["Squat Jump"] },
  "Squat Jump": { muscle: "quads", pattern: "jump", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.35, variants: ["Box Jump"] },
  "Pogo Hop": { muscle: "calves", pattern: "jump", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.25, variants: ["Squat Jump"] },
  "Superman": { muscle: "lower_back", pattern: "trunk_extension", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.25, variants: ["Back Extension"] },
  "V-Up": { muscle: "core", pattern: "trunk_flexion", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Hanging Leg Raise"] },
  "Stability Ball Leg Curl": { muscle: "hamstrings", pattern: "knee_flexion", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Lying Leg Curl","Seated Leg Curl"] },
  "Slider Leg Curl": { muscle: "hamstrings", pattern: "knee_flexion", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.4, variants: ["Stability Ball Leg Curl"], variantOf: "Stability Ball Leg Curl" },
  "Close-Grip Barbell Bench Press": { muscle: "triceps", pattern: "elbow_extension", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.9, variants: ["Close-Grip Smith Machine Bench Press","Dip"] },
  "Reverse-Grip Barbell Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.95, variants: ["Barbell Bench Press"], variantOf: "Barbell Bench Press" },
  "Wide-Grip Barbell Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1, variants: ["Barbell Bench Press"], variantOf: "Barbell Bench Press" },
  "High-Incline Barbell Bench Press": { muscle: "chest", pattern: "incline_push", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 0.95, variants: ["Incline Barbell Bench Press"], variantOf: "Incline Barbell Bench Press" },
  "Decline Barbell Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "barbell", unilateral: false, loadUnit: LOAD_UNITS.BARBELL_KG, fatigue: 1, variants: ["Barbell Bench Press"], variantOf: "Barbell Bench Press" },
  "Decline Dumbbell Bench Press": { muscle: "chest", pattern: "horizontal_push", equipment: "dumbbell", unilateral: false, loadUnit: LOAD_UNITS.PER_HAND_KG, fatigue: 0.9, variants: ["Dumbbell Bench Press"], variantOf: "Dumbbell Bench Press" },
  "Band Assisted Pull-Up": { muscle: "back", pattern: "vertical_pull", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.75, variants: ["Assisted Pull-Up"], variantOf: "Assisted Pull-Up" },
  "Neutral-Grip Pull-Up": { muscle: "back", pattern: "vertical_pull", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.9, variants: ["Pull-Up"], variantOf: "Pull-Up" },
  "Weighted Pull-Up": { muscle: "back", pattern: "vertical_pull", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 1, variants: ["Pull-Up"], variantOf: "Pull-Up" },
  "Wide-Grip Pull-Up": { muscle: "back", pattern: "vertical_pull", equipment: "bodyweight", unilateral: false, loadUnit: LOAD_UNITS.BODYWEIGHT, fatigue: 0.9, variants: ["Pull-Up"], variantOf: "Pull-Up" }
};

function n(v) { const x = Number(v); return Number.isFinite(x) ? x : null; }
function dateKey(v) { return String(v || "").slice(0, 10); }
function latestByDate(rows) { return [...(rows || [])].sort((a, b) => String(b.workout_date).localeCompare(String(a.workout_date)) || Number(b.set_no || 0) - Number(a.set_no || 0)); }
export function parseRepRange(value) { const m = String(value || "").match(/(\d+)\s*[–-]\s*(\d+)/); return m ? { min: Number(m[1]), max: Number(m[2]) } : null; }
// The weight a set was done with. Reps saved with no weight leave it unknown
// (null), not 0 kg; only a bodyweight exercise needs none. Such a set still
// counts as doing the exercise for the break rules.
function loggedKg(row, meta) { return row.actual_kg == null || row.actual_kg === "" ? (meta?.loadUnit === LOAD_UNITS.BODYWEIGHT ? 0 : null) : n(row.actual_kg); }
function completedRowsForExercise(history, exercise) {
  const canonical = normalizeExerciseName(exercise).toLowerCase();
  return (history || []).filter(r => normalizeExerciseName(r.exercise).toLowerCase() === canonical && String(r.type || "WORK").toUpperCase() === "WORK" && Number(r.completed) === 1);
}

function scoreSimilarity(from, to) {
  const a = EXERCISE_INTELLIGENCE[from], b = EXERCISE_INTELLIGENCE[to];
  if (!a || !b) return 0;
  let score = 0;
  if (a.muscle === b.muscle) score += 0.40;
  if (a.pattern === b.pattern) score += 0.35;
  if (a.equipment === b.equipment) score += 0.10;
  if (a.unilateral === b.unilateral) score += 0.05;
  if (a.loadUnit === b.loadUnit) score += 0.10;
  return score;
}

// A variant of the same movement: listed as one, or the same muscle and pattern.
function relatedExercises(from, to) {
  const a = EXERCISE_INTELLIGENCE[from], b = EXERCISE_INTELLIGENCE[to];
  if (!a || !b) return false;
  return (a.variants || []).includes(to) || (b.variants || []).includes(from) || (a.muscle === b.muscle && a.pattern === b.pattern);
}
// How a weight carries over between equipment, on the cautious side: a barbell
// holds about twice one dumbbell, a machine stack a bit less than that; another
// tool of the same kind (Smith instead of a free bar, another machine) a tenth
// less. Cable stacks and per-side machines differ too much to compare.
const UNIT_TRANSFER = {
  [LOAD_UNITS.PER_HAND_KG + ">" + LOAD_UNITS.BARBELL_KG]: 2.0, [LOAD_UNITS.BARBELL_KG + ">" + LOAD_UNITS.PER_HAND_KG]: 0.4,
  [LOAD_UNITS.PER_HAND_KG + ">" + LOAD_UNITS.MACHINE_TOTAL_KG]: 1.8, [LOAD_UNITS.MACHINE_TOTAL_KG + ">" + LOAD_UNITS.PER_HAND_KG]: 0.45,
  [LOAD_UNITS.BARBELL_KG + ">" + LOAD_UNITS.MACHINE_TOTAL_KG]: 0.9, [LOAD_UNITS.MACHINE_TOTAL_KG + ">" + LOAD_UNITS.BARBELL_KG]: 0.9
};
function transferFactor(from, to) {
  const a = EXERCISE_INTELLIGENCE[from], b = EXERCISE_INTELLIGENCE[to];
  if (!a || !b || !relatedExercises(from, to) || a.loadUnit === LOAD_UNITS.BODYWEIGHT || b.loadUnit === LOAD_UNITS.BODYWEIGHT) return null;
  // A machine's number belongs to that machine: its lever, sled and
  // counterweight differ from any other's (a 150 kg leg press is no 150 kg
  // pendulum squat or 50 kg goblet squat), so it carries over to nothing else
  // (Revize doporučování tréninků 2026-10-16, nález 21).
  if (a.equipment === "machine") return null;
  if (a.loadUnit === b.loadUnit) return a.equipment === b.equipment && a.pattern === b.pattern ? 1 : 0.9;
  // Across load units only a listed variant (DB bench → barbell bench), not any
  // exercise of the muscle (a leg press is not a heavier squat).
  const variant = (a.variants || []).includes(to) || (b.variants || []).includes(from);
  return variant ? UNIT_TRANSFER[a.loadUnit + ">" + b.loadUnit] ?? null : null;
}

export const LOAD_RULES = {
  // METAGYM dumbbells: use a practical standard until the exact rack inventory is verified.
  // Light pairs from 2.5 kg are needed for raises, flies and starting loads of women.
  DUMBBELL: { min: 2.5, max: 50, step: 2.5, strict: true },
  // Cable stacks are machine-specific; 2.5 kg is the temporary conservative default.
  CABLE_STACK: { min: 2.5, max: null, step: 2.5, strict: true },
  // Plate-loaded machines and barbells can be built from 1.25 kg plates per side.
  PLATE_LOADED: { min: 2.5, max: null, step: 2.5, strict: false },
  BARBELL: { min: 10, max: null, step: 2.5, strict: true },
  // Added weight on bodyweight work: none to start.
  BODYWEIGHT: { min: 0, max: null, step: 2.5, strict: false },
  // The usual kettlebell sizes 4, 8, 12 … 32 kg.
  KETTLEBELL: { min: 4, max: 48, step: 4, strict: true },
  MEDICINE_BALL: { min: 1, max: 15, step: 1, strict: true },
  // The counterweight of an assisted machine, down to none.
  ASSISTANCE: { min: 0, max: null, step: 5, strict: false }
};

function loadRule(meta) {
  if (!meta) return LOAD_RULES.PLATE_LOADED;
  if (meta.loadUnit === LOAD_UNITS.PER_HAND_KG) return LOAD_RULES.DUMBBELL;
  if (meta.loadUnit === LOAD_UNITS.CABLE_STACK_KG) return LOAD_RULES.CABLE_STACK;
  if (meta.loadUnit === LOAD_UNITS.BARBELL_KG) return LOAD_RULES.BARBELL;
  if (meta.loadUnit === LOAD_UNITS.MACHINE_TOTAL_KG || meta.loadUnit === LOAD_UNITS.MACHINE_PER_SIDE_KG) return LOAD_RULES.PLATE_LOADED;
  if (meta.loadUnit === LOAD_UNITS.BODYWEIGHT) return LOAD_RULES.BODYWEIGHT;
  if (meta.loadUnit === LOAD_UNITS.KETTLEBELL_KG) return LOAD_RULES.KETTLEBELL;
  if (meta.loadUnit === LOAD_UNITS.MEDICINE_BALL_KG) return LOAD_RULES.MEDICINE_BALL;
  if (meta.loadUnit === LOAD_UNITS.ASSISTANCE_KG) return LOAD_RULES.ASSISTANCE;
  return LOAD_RULES.PLATE_LOADED;
}

function roundToStep(value, step, min = 0, max = null) {
  if (value == null || !Number.isFinite(value)) return null;
  let rounded = Math.max(min, Math.round(value / step) * step);
  if (max != null) rounded = Math.min(max, rounded);
  return Math.round(rounded * 100) / 100;
}

// step: the exercise's own step when its history shows one (stackStep).
export function resolveLoad(exercise, value, step = null) {
  exercise = normalizeExerciseName(exercise);
  const meta = EXERCISE_INTELLIGENCE[exercise];
  const rule = loadRule(meta);
  return roundToStep(value, step || rule.step, rule.min, rule.max);
}

// A machine or cable stack has its own steps: a lat pulldown may go in 5 kg
// where a cable goes in 2.5 kg. Once the athlete logged a whole 5 kg instead
// of a planned load in between (50 kg for a planned 47.5) and the last three
// sessions are all in whole 5 kg, the exercise steps by 5 kg; a load in
// between logged again brings back the usual step (Petr 2026-11-07).
const STACK_UNITS = new Set([LOAD_UNITS.MACHINE_TOTAL_KG, LOAD_UNITS.MACHINE_PER_SIDE_KG, LOAD_UNITS.CABLE_STACK_KG]);
const whole5 = kg => kg > 0 && Math.abs(kg / 5 - Math.round(kg / 5)) < 1e-9;
function stackStep(meta, rule, sessions, dates) {
  if (!STACK_UNITS.has(meta?.loadUnit) || rule.step >= 5) return rule.step;
  const skipped = dates.some(d => sessions.get(d).some(s => s.planned > 0 && !whole5(s.planned) && whole5(s.kg)));
  return skipped && dates.slice(0, 3).every(d => sessions.get(d).every(s => whole5(s.kg))) ? 5 : rule.step;
}

function normalizeRpe(value) {
  const x = n(value);
  // 0 is used by the sheet/import pipeline for an unknown RPE, not for an
  // actual maximal-effort score.
  return x != null && x > 0 && x <= 10 ? x : null;
}

function progressionMultiplier(reps, rpeValue, targetReps) {
  const rpe = normalizeRpe(rpeValue);
  const range = parseRepRange(targetReps);
  if (rpe == null) return 1;
  if (rpe >= 9.5) return 0.92;
  if (rpe >= 9) return 0.95;
  if (range && reps != null && reps >= range.max && rpe <= 8) return 1.025;
  if (rpe <= 6.5) return 1.05;
  if (rpe <= 7.5) return 1.025;
  return 1;
}

function recoveryMultiplier(loadFactor) { return clamp(0.92 + 0.08 * loadFactor, 0.92, 1); }

function scoreHistoryRow(r, targetReps) {
  const range = parseRepRange(targetReps);
  const reps = n(r.actual_reps), rpe = normalizeRpe(r.rpe);
  let score = 0;
  if (range && reps >= range.min && reps <= range.max) score += 3;
  if (range && reps >= range.max) score += 1;
  if (rpe != null && rpe <= 8) score += 2;
  if (rpe != null && rpe >= 9.5) score -= 2;
  return score;
}

function selectReference(rows, targetReps, meta) {
  const usable = latestByDate(rows).filter(r => loggedKg(r, meta) != null && n(r.actual_reps) != null);
  if (!usable.length) return null;
  const latestDate = String(usable[0].workout_date || "").slice(0, 10);
  const latestWorkout = usable.filter(r => String(r.workout_date || "").slice(0, 10) === latestDate);
  const candidates = latestWorkout.length ? latestWorkout : usable.slice(0, 12);
  return [...candidates].sort((a, b) =>
    scoreHistoryRow(b, targetReps) - scoreHistoryRow(a, targetReps) ||
    Number(b.actual_reps || 0) - Number(a.actual_reps || 0) ||
    Number(b.set_no || 0) - Number(a.set_no || 0)
  )[0];
}

// Double progression from the latest session: all work sets at the top of the
// rep range (or an easy RPE) earn the next load step, a missed range takes a
// step back, anything else keeps the load and aims for more reps. The change
// is at least one real step of the equipment, so rounding never swallows it,
// and older sessions only count for the trend.
// A failure (F) with the reps in range is effort, not a load too heavy:
// failure and non-failure training build muscle alike (Refalo 2023,
// doi:10.1007/s40279-022-01784-y), so it only holds the load; on a main lift a
// failed first set still steps back. The range counts as missed when the
// first set or half of the sets fall short, not one late set (reps fall from
// set to set: Willardson 2005, PMID 15705039).
// An exercise done after many sets for the same muscle (prior, from
// priorMuscleSets) lifts less for the same effort (Simão 2012,
// doi:10.2165/11597240-000000000-00000). It is compared with its last session
// at a similar place in the workout; without one, an accessory exercise keeps
// its load once down to 3 reps under the range (2 under a range from below 8).
function stepDown(value, step, min = 0) { return Math.max(min, Math.floor(value / step + 1e-9) * step); }
const PRE_FATIGUE_SETS = 4, SIMILAR_FATIGUE = 2;
export function progressionDecision(rows, exercise, targetReps, loadFactor = 1, today = null, prior = null, phaseRpe = null) {
  const sessions = new Map(), unit = EXERCISE_INTELLIGENCE[normalizeExerciseName(exercise)];
  let lastDone = "";
  for (const r of rows || []) {
    const kg = loggedKg(r, unit), reps = n(r.actual_reps), date = dateKey(r.workout_date);
    if (reps != null && date > lastDone) lastDone = date;
    if (kg == null || reps == null || !date) continue;
    // A set the plan sent to failure is stored as RPE 10; that is the plan,
    // not a sign the load was too heavy, so its RPE doesn't decide the step.
    (sessions.get(date) || sessions.set(date, []).get(date)).push({ kg, reps, planned: n(r.planned_kg), set: n(r.set_no), failure: strengthSetOptions(r).toFailure, rpe: strengthSetOptions(r).toFailure ? null : normalizeRpe(r.rpe) });
  }
  // A deload week's sessions are lighter on purpose: the next weeks go on from
  // the work before it, not from 90 % of it (Gemini review 2026-11-30, 1). So
  // does a workout made lighter on a red morning.
  const deloads = new Set((rows || []).filter(r => EASED.test(String(r.note || ""))).map(r => dateKey(r.workout_date)));
  const all = [...sessions.keys()].sort((a, b) => b.localeCompare(a)), full = all.filter(d => !deloads.has(d));
  const dates = full.length ? full : all;
  if (!dates.length) return null;
  // A single number ("8") is a range of one: hitting it progresses too.
  const one = Number(String(targetReps ?? "").match(/^\s*(\d+)\s*$/)?.[1]) || null;
  const range = parseRepRange(targetReps) || (one ? { min: one, max: one } : null), meta = EXERCISE_INTELLIGENCE[normalizeExerciseName(exercise)], rule = loadRule(meta), step = stackStep(meta, rule, sessions, dates);
  // The working load is the heaviest one that reached the bottom of the range,
  // its sets in the order they were done.
  // On an assisted machine the working load is the least help, not the most
  // (20 and 30 kg of counterweight: 20; audit pestrosti 2026-11-30, chyba 18).
  const assisted = meta?.loadUnit === LOAD_UNITS.ASSISTANCE_KG, best = assisted ? Math.min : Math.max;
  const topSets = list => {
    const inRange = list.filter(s => !range || s.reps >= range.min);
    const top = best(...(inRange.length ? inRange : list).map(s => s.kg));
    return list.filter(s => s.kg === top).sort((a, b) => (a.set ?? 0) - (b.set ?? 0));
  };
  const short = (sets, slack) => Boolean(range) && (sets[0].reps < range.min - slack || sets.filter(s => s.reps < range.min - slack).length * 2 >= sets.length);
  const atTop = topSets(sessions.get(dates[0])), topKg = atTop[0].kg;
  const minReps = Math.min(...atTop.map(s => s.reps));
  const rpes = atTop.map(s => s.rpe).filter(x => x != null), maxRpe = rpes.length ? Math.max(...rpes) : null;
  const accessory = (meta?.fatigue ?? 1) < 0.7;
  const fatigueOf = d => prior?.get(d) ?? 0, fatigue = fatigueOf(dates[0]);
  const similar = dates.slice(1).filter(d => Math.abs(fatigueOf(d) - fatigue) <= SIMILAR_FATIGUE);
  // An accessory under the range at RPE 9.5 or more is too heavy as well
  // (before, only 2 reps under; audit pestrosti 2026-11-30, chyba 17).
  const tooHeavy = range ? short(atTop, 1) || (!accessory && atTop[0].rpe != null && atTop[0].rpe >= 9.5) || (accessory && minReps < range.min && maxRpe != null && maxRpe >= 9.5) : maxRpe != null && maxRpe >= 9.5;
  const fatigueHold = tooHeavy && Boolean(range) && accessory && fatigue >= PRE_FATIGUE_SETS && !similar.length && !short(atTop, range.min >= 8 ? 3 : 2);
  // RPE brake: the plan asks for M on every work set but the last (H, or F
  // on a set to failure); two or more sets at H or harder were harder than
  // planned, so the load holds (Boostcamp's auto-progression holds when the
  // logged RPE is above the prescribed one). Both sides of a one-side set
  // count as one set. A plan phase at RPE 8.5 or more asks for H on every
  // set: there only a set to failure is harder than planned.
  const hardAt = Number(phaseRpe) >= 8.5 ? 9.5 : 9;
  const hardSets = new Set(atTop.map((s, i) => s.failure || (s.rpe != null && s.rpe >= hardAt) ? s.set || "i" + i : null).filter(x => x != null)).size;
  // A stack that moves in 5 kg is a big jump for its weight (55 → 60 kg is
  // 9 %): there one set at H or harder already holds the load (Lat pulldown
  // 7.5 / 7.5 / 9 at 55 kg planned 60, done 55 / 50 / 50; audit pestrosti
  // 2026-11-30, chyba 2).
  // A set the plan sent to failure is no sign of a load too heavy there.
  const bigStep = STACK_UNITS.has(meta?.loadUnit) && step >= 5 && atTop.some(s => !s.failure && s.rpe != null && s.rpe >= hardAt);
  const harderThanPlanned = bigStep || hardSets >= 2;
  // A weight heavier than planned, tried on fewer than half of the work sets,
  // is held, not stepped up from (4 × 20 kg and 2 × 22.5 kg for a planned 20:
  // next time 22.5, not 25). A planned top set with back-off sets still steps.
  const tried = meta?.loadUnit !== LOAD_UNITS.ASSISTANCE_KG && atTop.some(s => s.planned > 0 && s.kg > s.planned) && atTop.length * 2 < sessions.get(dates[0]).length;
  // A heavier set that missed the range, or sets planned at this weight done
  // lighter, are no base for a step up (60 × 6 then 50 × 12: not 52.5; 60 × 12
  // then 50 × 8 planned at 60: not 62.5; audit pestrosti 2026-11-30, chyba 15).
  const day = sessions.get(dates[0]), heavier = (a, b) => assisted ? a < b : a > b;
  const failedHeavier = Boolean(range) && day.some(s => heavier(s.kg, topKg) && s.reps < range.min);
  const droppedFromTop = day.some(s => heavier(topKg, s.kg) && s.planned != null && !heavier(topKg, s.planned));
  let decision = "hold", kg = topKg;
  if (tooHeavy && !fatigueHold) {
    decision = "decrease";
    kg = Math.min(topKg - step, stepDown(topKg * 0.925, step, rule.min));
  } else if (!tooHeavy && !harderThanPlanned && !tried && !failedHeavier && !droppedFromTop && ((range && minReps >= range.max && (maxRpe == null || maxRpe <= 9)) || (range && minReps >= range.min && maxRpe != null && maxRpe <= 7))) {
    decision = "increase";
    const easy = maxRpe != null && maxRpe <= 6.5 && (!range || minReps >= range.max);
    kg = topKg + Math.max(step, stepDown(topKg * (easy ? 0.05 : 0.025), step));
  }
  // Body weight alone progresses by reps, not by a 2,5 kg the athlete may not
  // have; added weight (a belt) still steps up (Revize 2026-10-16, nález 25).
  if (decision === "increase" && meta?.loadUnit === LOAD_UNITS.BODYWEIGHT && topKg === 0) { decision = "hold"; kg = 0; }
  // A poor recovery day keeps the load instead of adding to it.
  if (decision === "increase" && loadFactor < 0.9) { decision = "hold"; kg = topKg; }
  // After two weeks without the exercise the load holds (audit wave 2, 9.4:
  // Chen 2022, two weeks off lower strength); after three, a little lighter.
  const gap = today ? (Date.parse(dateKey(today) + "T12:00:00Z") - Date.parse(lastDone + "T12:00:00Z")) / 86400000 : 0;
  if (gap >= 14 && decision === "increase") { decision = "hold"; kg = topKg; }
  if (gap > 21 && decision !== "decrease") { decision = "return"; kg = Math.min(topKg, stepDown(topKg * (gap > 56 ? 0.8 : 0.9), step, rule.min) || topKg); }
  // An assisted machine works the other way: progress takes counterweight
  // off, a step back (or a return after a break) adds a step of it.
  if (meta?.loadUnit === LOAD_UNITS.ASSISTANCE_KG) kg = decision === "increase" ? Math.max(rule.min, topKg - step) : decision === "decrease" || decision === "return" ? topKg + step : topKg;
  // A hold keeps the very weight logged: rounded to the 2.5 kg grid, 85 lb
  // (38.56 kg) on a pound machine came back as 37.5 kg = 82.7 lb, a weight
  // the stack does not have (audit pestrosti 2026-11-30, chyba 1).
  kg = decision === "hold" ? Math.round(topKg * 100) / 100 : resolveLoad(exercise, kg, step);
  // Stagnation: the same load for the last three sessions at a similar place
  // in the workout without more reps; a hold for fatigue is no stagnation.
  const previous = similar.slice(0, 2).map(d => sessions.get(d));
  const stalled = decision === "hold" && !fatigueHold && previous.length === 2 && previous.every(p => best(...p.map(s => s.kg)) === topKg && Math.min(...p.filter(s => s.kg === topKg).map(s => s.reps)) >= minReps);
  return { kg, decision, step, stalled, topKg, minReps, maxRpe, sets: new Set(atTop.map((s, i) => s.set ?? "i" + i)).size, date: dates[0], deload: !full.length, sessions: dates.length, range, fatigue, fatigueHold: decision === "hold" && fatigueHold, similarDate: similar[0] || null };
}

// Fatigue carried into an exercise on each day it was done: the work sets for
// its muscle done earlier that day, a synergist's at half (a press for the
// triceps, a row or pulldown for the biceps), as date → sets. A superset
// partner for another muscle adds nothing.
const SYNERGIST = { horizontal_push: { triceps: 0.5 }, incline_push: { triceps: 0.5 }, vertical_push: { triceps: 0.5 }, horizontal_pull: { biceps: 0.5 }, vertical_pull: { biceps: 0.5 } };
export function priorMuscleSets(history, exercise) {
  exercise = normalizeExerciseName(exercise);
  const muscle = EXERCISE_INTELLIGENCE[exercise]?.muscle, family = new Set(historyFamily(exercise)), out = new Map();
  if (!muscle) return out;
  const names = new Map(), canonical = name => names.get(name) ?? names.set(name, normalizeExerciseName(name)).get(name);
  const share = name => { const m = EXERCISE_INTELLIGENCE[canonical(name)]; return !m ? 0 : m.muscle === muscle ? 1 : SYNERGIST[m.pattern]?.[muscle] || 0; };
  const days = new Map();
  for (const r of history || []) {
    const date = dateKey(r.workout_date);
    if (!date || r.planned || String(r.type || "WORK").toUpperCase() !== "WORK" || (r.completed != null && Number(r.completed) !== 1)) continue;
    (days.get(date) || days.set(date, []).get(date)).push(r);
  }
  for (const [date, list] of days) {
    const sorted = list.map((r, i) => ({ r, i })).sort((a, b) => Number(a.r.plan_row ?? 0) - Number(b.r.plan_row ?? 0) || a.i - b.i).map(x => x.r);
    const first = sorted.findIndex(r => family.has(canonical(r.exercise)));
    if (first >= 0) out.set(date, sorted.slice(0, first).reduce((sum, r) => sum + share(r.exercise), 0));
  }
  return out;
}

function estimateFromOwnHistory(own, exercise, targetReps, loadFactor, today = null, prior = null, phaseRpe = null) {
  const result = progressionDecision(own, exercise, targetReps, loadFactor, today, prior, phaseRpe);
  if (!result) return null;
  const confidence = clamp(0.72 + Math.min(result.sessions, 5) * 0.055, 0.72, 1);
  return {
    kg: result.kg, source: "own-history", confidence,
    referenceExercise: exercise, referenceKg: result.topKg,
    referenceReps: result.minReps, referenceRpe: result.maxRpe,
    referenceDate: result.date, ...(result.deload ? { referenceDeload: true } : {}), performanceCount: Math.min(result.sessions, 5),
    progression: result.decision, step: result.step, stalled: result.stalled, referenceSets: result.sets,
    fatigueHold: result.fatigueHold, priorSets: result.fatigue,
    deltaPct: result.topKg ? Math.round((result.kg / result.topKg - 1) * 1000) / 10 : 0
  };
}

// A variant (variantOf) and its main exercise keep one weight history: the
// sets of the main exercise and of all its variants measured the same way
// (a cable variant of a dumbbell shrug has its own numbers).
export function historyFamily(exercise) {
  const meta = EXERCISE_INTELLIGENCE[exercise];
  if (!meta) return [exercise];
  // A one-side variant of a two-side exercise (Single-Leg Press of the leg
  // press) lifts a different weight, so it keeps its own history (Coach
  // evaluation run 26, S19: 150 kg from the leg press on one leg).
  const root = meta.variantOf || exercise;
  return [exercise, ...Object.keys(EXERCISE_INTELLIGENCE).filter(name => name !== exercise && (name === root || EXERCISE_INTELLIGENCE[name].variantOf === root) && EXERCISE_INTELLIGENCE[name].loadUnit === meta.loadUnit && Boolean(EXERCISE_INTELLIGENCE[name].unilateral) === Boolean(meta.unilateral))];
}

// A one-arm cable exercise of a two-arm one (Cable Single Arm Rope Pushdown of
// the Cable triceps extension): one arm pulls about half the stack of both.
// Without it a one-arm variant fell back to the catalogue (5 kg planned after
// 35 kg with both arms, 2026-10-23).
function oneArmOf(from, to) {
  const a = EXERCISE_INTELLIGENCE[from], b = EXERCISE_INTELLIGENCE[to];
  return Boolean(a && b && !a.unilateral && b.unilateral && a.loadUnit === LOAD_UNITS.CABLE_STACK_KG && b.loadUnit === LOAD_UNITS.CABLE_STACK_KG && a.pattern === b.pattern
    && (b.variantOf === from || (b.variants || []).includes(from) || (a.variants || []).includes(to)));
}

// A cable stack starts at its lightest plate (Petr 2026-12-21: 7.5 kg planned
// on a stack that starts at 10 kg). Once a cable set was planned below the
// lightest weight the athlete ever logged on a cable and he logged that weight
// instead, it is the stack's start: no cable exercise is planned lighter. The
// lightest weight alone says nothing (one heavy pushdown is no stack minimum).
const MAX_STACK_START_KG = 10;
export function estimateStartingLoad(args) {
  const estimate = estimateLoad(args);
  const def = EXERCISE_INTELLIGENCE[normalizeExerciseName(args.exercise)];
  if (def?.loadUnit !== LOAD_UNITS.CABLE_STACK_KG || !(estimate.kg > 0)) return estimate;
  const floor = cableStackFloor(args.history);
  return floor ? { ...estimate, kg: Math.max(estimate.kg, floor), floorKg: floor } : estimate;
}
// The cable stack's start in kg, or 0 when the history shows none.
// The stack's own numbers (before a pulley ratio rescales them), and a stack starts at 10 kg at most:
// one heavy face pull logged above its plan is no stack start for a lateral raise.
export function cableStackFloor(history) {
  const cable = (history || []).filter(r => EXERCISE_INTELLIGENCE[normalizeExerciseName(r.exercise)]?.loadUnit === LOAD_UNITS.CABLE_STACK_KG
    && String(r.type || "WORK").toUpperCase() === "WORK" && Number(r.completed) === 1 && n((r.cable_raw || r).actual_kg) > 0)
    .map(r => ({ planned: n((r.cable_raw || r).planned_kg), actual: n((r.cable_raw || r).actual_kg) }));
  if (!cable.length) return 0;
  const lightest = Math.min(...cable.map(r => r.actual));
  if (lightest > MAX_STACK_START_KG) return 0;
  return cable.some(r => r.planned > 0 && r.planned < lightest - 1e-9 && Math.abs(r.actual - lightest) < 1e-9) ? lightest : 0;
}

function estimateLoad({ exercise, history = [], targetReps = "8–15", fallbackKg = null, loadFactor = 1, today = null, phaseRpe = null }) {
  exercise = normalizeExerciseName(exercise);
  const def = EXERCISE_INTELLIGENCE[exercise];
  if (!def) return { kg: fallbackKg, source: fallbackKg == null ? "unknown" : "fallback", confidence: fallbackKg == null ? 0 : 0.2 };
  const family = historyFamily(exercise);
  const own = family.flatMap(name => completedRowsForExercise(history, name));
  const ownEstimate = own.length ? estimateFromOwnHistory(own, exercise, targetReps, loadFactor, today, priorMuscleSets(history, exercise), phaseRpe) : null;
  if (ownEstimate) return ownEstimate;
  // Another grip on the same machine (gripOf) keeps its own history, as each
  // grip lifts a little differently; its first time starts at the main grip's
  // working weight, a wide grip at 90 %, held, not stepped up (Petr
  // 2026-11-30, audit pestrosti, bod 8).
  if (def.gripOf) {
    const main = completedRowsForExercise(history, def.gripOf);
    const result = main.length ? progressionDecision(main, def.gripOf, targetReps, loadFactor, today) : null;
    if (result?.topKg > 0) {
      const base = result.decision === "return" || result.decision === "decrease" ? Math.min(result.kg, result.topKg) : result.topKg;
      return { kg: resolveLoad(exercise, base * (def.gripFactor ?? 1), result.step), source: "cross-exercise-estimate", confidence: 0.7, referenceExercise: def.gripOf, referenceKg: result.topKg, referenceRpe: result.maxRpe, referenceReps: result.minReps, referenceDate: result.date, similarity: 1, transferFactor: def.gripFactor ?? 1 };
    }
  }
  const candidates = [];
  for (const name of Object.keys(EXERCISE_INTELLIGENCE)) {
    if (family.includes(name)) continue;
    const rows = completedRowsForExercise(history, name);
    const ref = selectReference(rows, targetReps, EXERCISE_INTELLIGENCE[name]);
    if (!ref) continue;
    const kg = loggedKg(ref, EXERCISE_INTELLIGENCE[name]);
    if (kg == null) continue;
    const similarity = scoreSimilarity(name, exercise);
    const factor = transferFactor(name, exercise);
    // A one-arm cable exercise takes half of its two-arm movement's stack;
    // other one-side and two-side pairs aren't compared.
    const half = oneArmOf(name, exercise);
    if (!half && Boolean(EXERCISE_INTELLIGENCE[name].unilateral) !== Boolean(def.unilateral)) continue;
    // Only a variant of the same movement says anything about this one.
    if (factor == null || similarity < 0.75 && !(EXERCISE_INTELLIGENCE[name].variants || []).includes(exercise) && !(EXERCISE_INTELLIGENCE[exercise].variants || []).includes(name)) continue;
    candidates.push({ name, kg, rpe: normalizeRpe(ref.rpe), reps: n(ref.actual_reps), similarity, factor: half ? factor * 0.5 : factor, half, date: ref.workout_date, last: rows.map(r => dateKey(r.workout_date)).sort().at(-1) });
  }
  candidates.sort((a, b) => b.similarity - a.similarity || String(b.date).localeCompare(String(a.date)));
  const ref = candidates[0];
  if (ref) {
    let kg = ref.kg * ref.factor;
    // The same break rule as the athlete's own history (progressionDecision):
    // no step up after 14 days without the reference exercise, 10 % lighter
    // after 21 (load ramp-back review 2026-11-25, C14).
    const gap = today && ref.last ? (Date.parse(dateKey(today) + "T12:00:00Z") - Date.parse(ref.last + "T12:00:00Z")) / 86400000 : 0;
    const progress = progressionMultiplier(ref.reps, normalizeRpe(ref.rpe), targetReps);
    kg *= gap > 21 ? Math.min(1, progress) * (gap > 56 ? 0.8 : 0.9) : gap >= 14 ? Math.min(1, progress) : progress;
    kg *= recoveryMultiplier(loadFactor);
    // Never far above the catalogue's start for an exercise not done yet.
    // Half of the athlete's own two-arm weight needs no such limit.
    if (!ref.half && fallbackKg != null && Number(fallbackKg) > 0) kg = Math.min(kg, Number(fallbackKg) * 2);
    const rounded = resolveLoad(exercise, kg);
    return { kg: rounded, source: "cross-exercise-estimate", confidence: clamp(0.55 + ref.similarity * 0.45, 0.55, 1), referenceExercise: ref.name, referenceKg: ref.kg, referenceRpe: ref.rpe, referenceReps: ref.reps, referenceDate: ref.date, similarity: ref.similarity, transferFactor: ref.factor };
  }
  if (fallbackKg != null) return { kg: resolveLoad(exercise, Number(fallbackKg)), source: "catalogue-default", confidence: 0.25 };
  return { kg: null, source: "no-reference", confidence: 0 };
}

// Movements filed under a muscle they do not train: a tibialis raise lifts the
// toes with the front of the shin, filed under the lower leg as "calves". They
// stand in only for each other, never for a calf raise, nor the other way.
const OWN_SWAP_PATTERNS = new Set(["dorsiflexion"]);
const swapFits = (base, meta) => !base || (OWN_SWAP_PATTERNS.has(base.pattern) || OWN_SWAP_PATTERNS.has(meta.pattern) ? base.pattern === meta.pattern : true);

export function findExerciseAlternatives(exercise, history = [], requestedMuscle = null) {
  exercise = normalizeExerciseName(exercise);
  const base = EXERCISE_INTELLIGENCE[exercise];
  const targetMuscle = requestedMuscle || base?.muscle;
  return Object.entries(EXERCISE_INTELLIGENCE)
    .filter(([name, meta]) => name !== exercise && (!targetMuscle || meta.muscle === targetMuscle) && swapFits(base, meta))
    .map(([name, meta]) => ({ name, muscle: meta.muscle, pattern: meta.pattern, equipment: meta.equipment, unilateral: meta.unilateral, loadUnit: meta.loadUnit, similarity: base ? scoreSimilarity(exercise, name) : 0 }))
    .sort((a, b) => b.similarity - a.similarity);
}
