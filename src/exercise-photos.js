// Photos of the start and end position for catalog exercises, from the public
// domain Free Exercise DB (github.com/yuhonas/free-exercise-db, Unlicense).
// Each entry names the closest exercise there; exercises without a close
// match are left out and fall back to drawings from RepDB's free tier, or else
// to a still from their video.
const BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/';
// RepDB free tier (github.com/RepDB/exercise-dataset): flat 512 px drawings,
// free in a commercial app with the visible credit the app shows in Settings.
// Square, so the app shows them uncropped. Only drawings of the same movement
// with the same equipment; "<id>~" marks a pair RepDB stores end first.
const REPDB_BASE = 'https://raw.githubusercontent.com/RepDB/exercise-dataset/main/images/flat/';

const PHOTOS = {
  'Dead Bug': 'Dead_Bug', 'Push-Up': 'Pushups', 'Bodyweight Squat': 'Bodyweight_Squat', 'Glute Bridge': 'Butt_Lift_Bridge',
  'Dumbbell Bench Press': 'Dumbbell_Bench_Press', 'Seated Cable Row': 'Seated_Cable_Rows', 'Seated Dumbbell Shoulder Press': 'Dumbbell_Shoulder_Press',
  'Leg Press': 'Leg_Press', 'Lying Leg Curl': 'Lying_Leg_Curls', 'Cable Curl': 'Standing_Biceps_Cable_Curl',
  'Dumbbell Curl': 'Dumbbell_Bicep_Curl', 'Hammer Curl': 'Hammer_Curls', 'Rope Triceps Pushdown': 'Triceps_Pushdown',
  'Machine Crunch': 'Ab_Crunch_Machine', 'Machine Chest Press': 'Leverage_Chest_Press', 'Machine Shoulder Press': 'Machine_Shoulder_Military_Press',
  'Lat Pulldown': 'Wide-Grip_Lat_Pulldown', 'Leg Extension': 'Leg_Extensions', 'Hip Thrust Machine': 'Barbell_Hip_Thrust',
  'Dumbbell Romanian Deadlift': 'Stiff-Legged_Dumbbell_Deadlift', 'Barbell Romanian Deadlift': 'Romanian_Deadlift',
  'Dumbbell Bulgarian Split Squat': 'Split_Squat_with_Dumbbells', 'Hip Adduction Machine': 'Thigh_Adductor', 'Hip Abduction Machine': 'Thigh_Abductor',
  'Pec Deck': 'Butterfly', 'Reverse Pec Deck': 'Reverse_Machine_Flyes',
  'Cable Pullover': 'Straight-Arm_Pulldown', 'Cable Rear Delt Fly': 'Cable_Rear_Delt_Fly', 'Pallof Press': 'Pallof_Press',
  'Back Extension': 'Hyperextensions_Back_Extensions', 'Standing Calf Raise': 'Standing_Calf_Raises', 'Cable Crunch': 'Cable_Crunch',
  'Barbell Bench Press': 'Barbell_Bench_Press_-_Medium_Grip', 'Incline Dumbbell Press': 'Incline_Dumbbell_Press', 'Single-Arm Dumbbell Row': 'One-Arm_Dumbbell_Row',
  'Face Pull': 'Face_Pull', 'Overhead Cable Triceps Extension': 'Cable_Rope_Overhead_Triceps_Extension', 'Goblet Squat': 'Goblet_Squat',
  'Cable Glute Kickback': 'One-Legged_Cable_Kickback', 'Cable Pull-Through': 'Pull_Through', 'Barbell Hip Thrust': 'Barbell_Hip_Thrust',
  'Dumbbell Reverse Lunge': 'Dumbbell_Rear_Lunge', 'Dumbbell Step-Up': 'Dumbbell_Step_Ups', 'Dumbbell Sumo Squat': 'Plie_Dumbbell_Squat',
  'High-Foot Leg Press': 'Leg_Press', 'Glute-Focused Back Extension': 'Hyperextensions_Back_Extensions', 'Cable Fly': 'Cable_Crossover',
  'Low-to-High Cable Fly': 'Low_Cable_Crossover', 'Single-Arm Cable Row': 'Seated_One-arm_Cable_Pulley_Rows',
  'Close-Grip Lat Pulldown': 'Close-Grip_Front_Lat_Pulldown', 'Wide-Grip Seated Cable Row': 'Seated_Cable_Rows', 'Barbell Row': 'Bent_Over_Barbell_Row',
  'Dumbbell Lateral Raise': 'Side_Lateral_Raise', 'Arnold Press': 'Arnold_Dumbbell_Press', 'Dumbbell Rear Delt Fly': 'Dumbbell_Lying_Rear_Lateral_Raise',
  'Incline Dumbbell Curl': 'Incline_Dumbbell_Curl', 'Cable Rope Hammer Curl': 'Cable_Hammer_Curls_-_Rope_Attachment',
  'Overhead Dumbbell Triceps Extension': 'Standing_Dumbbell_Triceps_Extension',
  'Barbell Back Squat': 'Barbell_Squat', 'Barbell Front Squat': 'Front_Barbell_Squat',
  'Smith Machine Squat': 'Smith_Machine_Squat', 'Smith Machine Split Squat': 'Smith_Single-Leg_Split_Squat', 
  'Incline Smith Machine Press': 'Smith_Machine_Incline_Bench_Press', 'Barbell Overhead Press': 'Standing_Military_Press',
  'Dumbbell Wrist Curl': 'Seated_Dumbbell_Palms-Up_Wrist_Curl', 'Dumbbell Reverse Wrist Curl': 'Seated_Dumbbell_Palms-Down_Wrist_Curl',
  'Cable Reverse Curl': 'Reverse_Cable_Curl', 'Dumbbell Shrug': 'Dumbbell_Shrug', 'Barbell Shrug': 'Barbell_Shrug',
  'Smith Machine Shrug': 'Smith_Machine_Behind_the_Back_Shrug', 'Cable Upright Row': 'Upright_Cable_Row', 'Barbell Good Morning': 'Good_Morning',
  'Pull-Up': 'Pullups', 'Chin-Up': 'Chin-Up', 'Assisted Pull-Up': 'Band_Assisted_Pull-Up', 'Hanging Leg Raise': 'Hanging_Leg_Raise',
  'Dip': 'Dips_-_Chest_Version', 'Assisted Dip': 'Dip_Machine', 'Kettlebell Swing': 'One-Arm_Kettlebell_Swings', 'EZ Bar Curl': 'EZ-Bar_Curl',
  'EZ Bar 21s': 'EZ-Bar_Curl',
  'EZ Bar Skull Crusher': 'EZ-Bar_Skullcrusher', 'Preacher Curl': 'Preacher_Curl', 'Band Pull-Apart': 'Band_Pull_Apart',
  'Hack Squat': 'Hack_Squat', 'Seated Leg Curl': 'Seated_Leg_Curl', 'Glute Kickback Machine': 'Glute_Kickback', 'Seated Calf Raise': 'Seated_Calf_Raise',
  'T-Bar Row': 'T-Bar_Row_with_Handle', 'Chest-Supported Machine Row': 'Lying_T-Bar_Row', 'TRX Row': 'Suspended_Row',
  'Incline Barbell Bench Press': 'Barbell_Incline_Bench_Press_-_Medium_Grip', 'Trap Bar Deadlift': 'Trap_Bar_Deadlift',
  'Medicine Ball Slam': 'Overhead_Slam', 'Box Step-Up': 'Dumbbell_Step_Ups',
  "Wide-Grip Lat Pulldown": "Wide-Grip_Lat_Pulldown", "Underhand Lat Pulldown": "Underhand_Cable_Pulldowns", "Straight-Arm Lat Pulldown": "Straight-Arm_Pulldown", "Straight-Arm Rope Pulldown": "Straight-Arm_Pulldown", "Straight-Bar Triceps Pushdown": "Triceps_Pushdown", "V-Bar Triceps Pushdown": "Triceps_Pushdown", "Single-Arm Cable Fly": "Single-Arm_Cable_Crossover", "Straight-Bar Cable Face Pull": "Face_Pull", "Seated Rope Face Pull": "Face_Pull", "Kneeling Rope Face Pull": "Face_Pull", "Single-Arm Overhead Cable Triceps Extension": "Cable_Rope_Overhead_Triceps_Extension", "Overhead Straight-Bar Cable Triceps Extension": "Cable_Rope_Overhead_Triceps_Extension", "Seated Straight-Bar Cable Row": "Seated_Cable_Rows", "Single-Arm Underhand Cable Row": "Seated_One-arm_Cable_Pulley_Rows", "Bench-Supported Straight-Leg Cable Kickback": "One-Legged_Cable_Kickback", "Decline Machine Chest Press": "Leverage_Decline_Chest_Press", "Incline Machine Chest Press": "Leverage_Incline_Chest_Press", "Neutral-Grip Lat Pulldown": "Close-Grip_Front_Lat_Pulldown",
  "Dumbbell Chest Fly": "Dumbbell_Flyes", "Incline Dumbbell Chest Fly": "Incline_Dumbbell_Flyes", "Neutral-Grip High-Incline Dumbbell Press": "Hammer_Grip_Incline_DB_Bench_Press", "Neutral-Grip Dumbbell Bench Press": "Dumbbell_Bench_Press_with_Neutral_Grip", "Single-Arm Dumbbell Bench Press": "One_Arm_Dumbbell_Bench_Press", "Chest-Supported Dumbbell Row": "Dumbbell_Incline_Row", "Dumbbell Back Extension": "Hyperextensions_Back_Extensions", "Dumbbell Pullover": "Bent-Arm_Dumbbell_Pullover", "Cuban Press": "Cuban_Press", "Dumbbell Front Raise": "Front_Dumbbell_Raise", "Incline Dumbbell Front Raise": "Front_Incline_Dumbbell_Raise", "Seated Dumbbell Lateral Raise": "Seated_Side_Lateral_Raise", "Seated Dumbbell Rear Delt Fly": "Seated_Bent-Over_Rear_Delt_Raise", "Dumbbell Upright Row": "Standing_Dumbbell_Upright_Row", "Single-Arm Dumbbell Overhead Press": "Dumbbell_One-Arm_Shoulder_Press", "Standing Dumbbell Shoulder Press": "Standing_Dumbbell_Press", "Close-Grip Push-Up on a Dumbbell": "Close-Grip_Push-Up_off_of_a_Dumbbell", "Cross-Body Hammer Curl": "Cross_Body_Hammer_Curl", "Dumbbell Concentration Curl": "Concentration_Curls", "Dumbbell Preacher Curl": "One_Arm_Dumbbell_Preacher_Curl", "Dumbbell Skull Crusher": "Lying_Dumbbell_Tricep_Extension", "Dumbbell Triceps Kickback": "Tricep_Dumbbell_Kickback", "Zottman Curl": "Zottman_Curl", "Goblet Bulgarian Split Squat": "Split_Squat_with_Dumbbells", "Dumbbell Squat": "Dumbbell_Squat", "Dumbbell Walking Lunge": "Dumbbell_Lunges", "Dumbbell Russian Twist": "Russian_Twist", "Dumbbell Side Bend": "Dumbbell_Side_Bend", "Dumbbell Superman": "Superman", "Dumbbell Windmill": "Kettlebell_Windmill", "Bench Dip": "Bench_Dips", "Barbell Floor Press": "Floor_Press", "Barbell Deadlift": "Barbell_Deadlift", "Barbell Pullover": "Bent-Arm_Barbell_Pullover", "Rack Pull": "Rack_Pulls", "Pendlay Row": "Bent_Over_Barbell_Row", "Seal Row": "Lying_Cambered_Barbell_Row", "Barbell Rear Delt Row": "Barbell_Rear_Delt_Row", "Barbell Upright Row": "Upright_Barbell_Row", "Seated Barbell Overhead Press": "Seated_Barbell_Military_Press", "Barbell Curl": "Barbell_Curl", "Barbell Drag Curl": "Drag_Curl", "Barbell Skull Crusher": "Lying_Triceps_Press", "Reverse-Grip Barbell Curl": "Reverse_Barbell_Curl", "Spider Curl": "Spider_Curl", "Banded Barbell Back Squat": "Squat_with_Bands", "Barbell Glute Bridge": "Barbell_Glute_Bridge", "Barbell Split Squat": "Barbell_Lunge", "Deficit Deadlift": "Deficit_Deadlift", "Pause Squat": "Barbell_Squat", "Sumo Deadlift": "Sumo_Deadlift", "Kettlebell Gorilla Row": "Two-Arm_Kettlebell_Row", "Kettlebell Renegade Row": "Alternating_Renegade_Row", "Single-Arm Kettlebell Row": "One-Arm_Kettlebell_Row", "Kettlebell Push Press": "Double_Kettlebell_Push_Press", "Single-Arm Kettlebell Overhead Press": "One-Arm_Kettlebell_Military_Press_To_The_Side", "Double Kettlebell Overhead Press": "Two-Arm_Kettlebell_Military_Press", "Kettlebell Thruster": "Kettlebell_Thruster", "Kettlebell Windmill": "Kettlebell_Windmill", "Turkish Get-Up": "Kettlebell_Turkish_Get-Up_Squat_style", "Band External Rotation": "External_Rotation_with_Band", "Band Lateral Raise": "Lateral_Raise_-_With_Bands", "Band Overhead Press": "Shoulder_Press_-_With_Bands", "Single-Arm Band Lateral Raise": "Lateral_Raise_-_With_Bands", "Band Good Morning": "Band_Good_Morning", "Band Leg Curl": "Seated_Band_Hamstring_Curl", "Band Pull-Through": "Pull_Through", "Band Squat": "Squats_-_With_Bands", "Plate Front Raise": "Front_Plate_Raise", "Wrist Roller": "Wrist_Roller", "EZ Bar Reverse Preacher Curl": "Reverse_Barbell_Preacher_Curls", "Barbell Landmine Row": "Bent_Over_Two-Arm_Long_Bar_Row", "Meadows Row": "One-Arm_Long_Bar_Row", "Decline Push-Up": "Decline_Push-Up", "Incline Push-Up": "Incline_Push-Up", "Diamond Push-Up": "Push-Ups_-_Close_Triceps_Position", "Nordic Hamstring Curl": "Natural_Glute_Ham_Raise", "Single-Leg Glute Bridge": "Single_Leg_Glute_Bridge", "Walking Lunge": "Bodyweight_Walking_Lunge", "Bicycle Crunch": "Air_Bike", "Crunch": "Crunch", "Decline Sit-Up": "Sit-Up", "Reverse Crunch": "Reverse_Crunch", "Superman": "Superman", "Stability Ball Leg Curl": "Ball_Leg_Curl", "Close-Grip Barbell Bench Press": "Close-Grip_Barbell_Bench_Press", "Wide-Grip Barbell Bench Press": "Wide-Grip_Barbell_Bench_Press", "Decline Barbell Bench Press": "Decline_Barbell_Bench_Press", "Decline Dumbbell Bench Press": "Decline_Dumbbell_Bench_Press", "Band Assisted Pull-Up": "Band_Assisted_Pull-Up", "Neutral-Grip Pull-Up": "V-Bar_Pullup", "Weighted Pull-Up": "Pullups",
  // Matched on 24 Oct 2026 against the database's exercise list (same movement and equipment).
  "Cable Woodchop": "Standing_Cable_Wood_Chop", "Forward-Leaning Hip Abduction Machine": "Thigh_Abductor", "Smith Machine Bench Press": "Smith_Machine_Bench_Press", "Decline Smith Machine Bench Press": "Smith_Machine_Decline_Press", "Inverted Row": "Inverted_Row", "Smith Machine Bent-Over Row": "Smith_Machine_Bent_Over_Row", "Smith Machine Overhead Press": "Smith_Machine_Overhead_Shoulder_Press", "Seated Smith Machine Overhead Press": "Smith_Machine_Overhead_Shoulder_Press", "Close-Grip Smith Machine Bench Press": "Smith_Machine_Close-Grip_Bench_Press", "Smith Machine Calf Raise": "Smith_Machine_Calf_Raise", "Flat-Bench Cable Fly": "Flat_Bench_Cable_Flyes", "Standing Cable Chest Press": "Cable_Chest_Press", "High-to-Low Cable Fly": "Cable_Crossover", "Incline Cable Bench Press": "Incline_Cable_Chest_Press", "Cable External Rotation": "External_Rotation_with_Cable", "Cable Front Raise": "Front_Cable_Raise", "Cable Overhead Press": "Cable_Shoulder_Press", "Reverse-Grip Triceps Pushdown": "Reverse_Grip_Triceps_Pushdown", "Single-Arm Rope Triceps Pushdown": "Cable_One_Arm_Tricep_Extension", "Low-to-High Cable Woodchop": "Standing_Cable_Lift", "30-Degree Cable Shrug": "Cable_Shrugs", "Cable Wrist Curl": "Cable_Wrist_Curl", "Single-Arm Lat Pulldown": "One_Arm_Lat_Pulldown", "Leg Press Calf Raise": "Calf_Press_On_The_Leg_Press_Machine", "Machine High Row": "Leverage_High_Row", "Iso-Lateral Machine Row": "Leverage_Iso_Row", "Reverse Hyperextension": "Reverse_Hyperextension", "Machine Preacher Curl": "Machine_Preacher_Curls", "Machine Triceps Extension": "Machine_Triceps_Extension", "Machine Crunch": "Ab_Crunch_Machine", "Captain's Chair Knee Raise": "Knee_Hip_Raise_On_Parallel_Bars", "Forward Lunge": "Bodyweight_Walking_Lunge", "V-Up": "Jackknife_Sit-Up", "Slider Leg Curl": "Platform_Hamstring_Slides", "Reverse-Grip Barbell Bench Press": "Reverse_Triceps_Bench_Press", "High-Incline Barbell Bench Press": "Barbell_Incline_Bench_Press_-_Medium_Grip"
};

const REPDB = {
  'Cable Lateral Raise': 'cable-lateral-raise', 'Standing Machine Row': 'rowing-machine', 'Single-Leg Dumbbell Romanian Deadlift': 'single-leg-romanian-deadlift~',
  'Cable Triceps Kickback': 'cable-tricep-kickback', 'Single-Leg Calf Raise': 'single-leg-calf-raise',
  'Smith Machine Hip Thrust': 'smith-machine-hip-thrust', 'Landmine Press': 'landmine-press',
  'Smith Machine Front Squat': 'smith-machine-front-squat', 'Single-Leg Press': 'single-leg-press',
  'Machine Back Extension': 'machine-back-extension',
  'Dumbbell Push Press': 'dumbbell-push-press', 'Dumbbell Deadlift': 'dumbbell-deadlift', 'Dumbbell Front Squat': 'dumbbell-front-squat',
  'Double Kettlebell Clean and Press': 'double-kettlebell-clean-and-press', 'Kettlebell Sumo Deadlift': 'kettlebell-sumo-deadlift',
  'Band Romanian Deadlift': 'banded-romanian-deadlift~', 'Band Hip Abduction': 'banded-standing-hip-abduction',
  'Banded Clamshell': 'banded-clamshell', 'TRX Squat': 'trx-squat', 'Kneeling Push-Up': 'knee-push-ups',
  'Bodyweight Box Squat': 'box-squat', 'Side-Lying Hip Abduction': 'standing-hip-abduction', 'Cossack Squat': 'cossack-squat',
  'Fire Hydrant': 'fire-hydrant', 'Bird Dog': 'bird-dog', 'Box Jump': 'box-jump', 'Squat Jump': 'jump-squat',
  'Wide-Grip Pull-Up': 'wide-grip-pull-ups', 'Barbell Thruster': 'thruster', 'Band Glute Bridge': 'banded-glute-bridge'
};

// Start and end frames picked by hand from the exercise's own technique video
// (29 Oct 2026), where neither photo source has the exercise and YouTube's
// automatic frames miss the movement; served from public/exercise-frames/.
// The value is the video's channel, credited under the frames.
const FRAMES = {
  'Standing Machine Lateral Raise': 'Ascendancy Fitness',
  'Cable Hip Abduction': 'Hammer Fitness',
  'Smith Machine Sumo Romanian Deadlift': 'Hammer Fitness',
  'Standing Single-Arm Cable Chest Press': 'Andrew Heming',
  'Standing Straight-Bar Cable Row': "Germain Craddock's EVA",
  'Supinating Cable Row': 'OPEX Fitness',
  'Single-Arm Cable Rear Delt Row': 'arkansasonline',
  'Cross-Body Cable Triceps Extension': 'Thrive',
  'Cable Side Bend': 'Fitway - Workout Trainer',
  'Single-Leg Lying Cable Leg Curl': 'Hammer Fitness',
  'Reverse Hack Squat': 'OriGym',
  'Machine Lat Pullover': 'Scott Abel Coaching',
  'Belt Squat': 'Nexus Performance Australia',
  'Torso Rotation Machine': 'Live Lean TV Daily Exercises',
  'Side Plank Lateral Raise': 'Jenny LaBaw',
  'Bayesian Cable Curl': 'Rune | FitByRune',
  'Dumbbell Cossack Squat': 'Jeremy Smith',
  'Cross-Body Dumbbell Romanian Deadlift': 'Advanced Movement',
  'Goblet Split Squat': 'Horton Barbell',
  'Dumbbell Overhead Squat': 'Bobby Maximus',
  'Single-Leg Dumbbell Hip Thrust': 'Live Lean TV Daily Exercises',
  'Dumbbell Thruster': 'IronmasterPro',
  'Dumbbell Tibialis Raise': 'Live Lean TV Daily Exercises',
  'Heels-Elevated Dumbbell Front Squat': 'Julia Pettee',
  'Single-Arm Dumbbell Clean and Press': 'The Gym Starter',
  'Kettlebell Romanian Deadlift': 'FCF Coach Jaye',
  'Kneeling Band Pulldown': 'Live Lean TV Daily Exercises',
  'Band Pullover': 'PersonalBestOz',
  'Band Row': 'Get Healthy U - with Chris Freytag',
  'Seated Band Pulldown': 'Clench Fitness',
  'Band High Face Pull': 'Horton Barbell',
  'Band Curl': 'YuryFit',
  'Band Triceps Kickback': 'Whitney Wiser Savage',
  'Plate Forward Lunge': 'TrainToSmileTV',
  'Alternating Lateral Lunge': 'Ambitious Athletics',
  'Bulgarian Split Squat': 'Live Lean TV Daily Exercises',
  'Single-Leg Step-Down': 'Horton Barbell'
};

// Start and end position photo URLs for an exercise, or an empty list.
// Video frames are paths on this site; the route makes them absolute.
export function exercisePhotos(exercise) {
  const id = PHOTOS[exercise];
  if (id) return [0, 1].map(i => BASE + id + '/' + i + '.jpg');
  const rep = REPDB[exercise];
  if (!rep) return FRAMES[exercise] ? ['start', 'end'].map(end => '/exercise-frames/' + frameSlug(exercise) + '-' + end + '.webp') : [];
  const slug = rep.replace(/~$/, ''), ends = rep.endsWith('~') ? ['peak', 'start'] : ['start', 'peak'];
  return ends.map(end => REPDB_BASE + slug + '-' + end + '.webp');
}

// Width to height of the photos: Free Exercise DB is 3:2, RepDB square, video frames 16:9.
export function exercisePhotoAspect(exercise) {
  if (PHOTOS[exercise]) return 1.5;
  return REPDB[exercise] ? 1 : FRAMES[exercise] ? 16 / 9 : 1.5;
}

// The channel whose video the frames come from, or null.
export function exercisePhotoCredit(exercise) {
  return !PHOTOS[exercise] && !REPDB[exercise] && FRAMES[exercise] || null;
}

function frameSlug(exercise) {
  return exercise.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export const PHOTO_IDS = PHOTOS;
export const REPDB_IDS = REPDB;
export const FRAME_CREDITS = FRAMES;
