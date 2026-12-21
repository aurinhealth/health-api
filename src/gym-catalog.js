import {EXERCISES,CATALOGUE_SCALE,FIRST_SESSION_LOAD,startingLoadScale,goalReps} from './strength-generator.js';
import {restFor} from './strength-timing.js';
import {EXERCISE_INTELLIGENCE,LOAD_UNITS,cableStackFloor,findExerciseAlternatives,estimateStartingLoad,resolveLoad} from './strength-intelligence.js';
import {L} from './lang.js';
import {exerciseAliases,normalizeExerciseName} from './strength-normalization.js';
import {availableAt,hasKnownStations,stationLabel} from './gym-equipment.js';
import {withoutDisliked} from './exercise-feedback.js';

const MUSCLES_CS={chest:'Hrudník',back:'Záda',shoulders:'Ramena',quads:'Přední stehna',hamstrings:'Zadní stehna',glutes:'Hýždě',biceps:'Biceps',triceps:'Triceps',core:'Střed těla',adductors:'Vnitřní stehna',abductors:'Vnější stehna',rear_delts:'Zadní ramena',side_delts:'Boční ramena',calves:'Lýtka',forearms:'Předloktí',traps:'Trapézy',lower_back:'Spodní záda'};
const MUSCLES_EN={chest:'Chest',back:'Back',shoulders:'Shoulders',quads:'Quads',hamstrings:'Hamstrings',glutes:'Glutes',biceps:'Biceps',triceps:'Triceps',core:'Core',adductors:'Adductors',abductors:'Abductors',rear_delts:'Rear shoulders',side_delts:'Side shoulders',calves:'Calves',forearms:'Forearms',traps:'Traps',lower_back:'Lower back'};
export const muscleLabel=id=>L(MUSCLES_CS,MUSCLES_EN)[id]||id;
const searchTerms={
  "Wall Push-Up": "klik o zeď",
  "Prone W Raise": "zvedání paží do w vleže na břiše",
  "Prone Lat Pull": "stahování loktů vleže na břiše",
  "Reverse Snow Angel": "obrácený anděl vleže na břiše",
  "Bent-Knee Pike Push-Up": "klik s boky nahoře a pokrčenými koleny",
  "Self-Resisted Biceps Curl": "bicepsový zdvih proti odporu druhé ruky",
  "Close-Grip Wall Push-Up": "úzký klik o zeď",
  "Hamstring Bridge": "most s oporou o paty",
  "Hamstring Bridge Walkout": "kroky patami v mostu",
  "Bodyweight Hip Hinge": "předklon z kyčlí bez zátěže",
  "Bodyweight Reverse Lunge": "výpad vzad bez zátěže",
  "Squat to Calf Raise": "dřep s výponem",
  "Dead Bug Heel Tap": "střídavé doteky patou vleže",
  "Quadruped Shoulder Tap": "doteky ramen na všech čtyřech",
  "Bodyweight Split Squat": "dřep ve výpadu bez zátěže",
  "Prone Y Raise": "zvedání paží do y vleže na břiše",
  "Side-Lying Shoulder Abduction": "upažování vleže na boku bez zátěže",
  "Quadruped Palm Lift": "zvedání dlaní na všech čtyřech",
  'Dumbbell Bench Press':'bench tlaky jednoručky prsa',
  'Seated Cable Row':'veslování přítahy záda',
  'Seated Dumbbell Shoulder Press':'tlaky ramena jednoručky',
  'Leg Press':'legpress tlak nohama stehna',
  'Lying Leg Curl':'zakopávání hamstringy',
  'Cable Curl':'biceps kladka',
  'Dumbbell Curl':'biceps jednoručky',
  'Hammer Curl':'kladivo biceps',
  'Rope Triceps Pushdown':'triceps stahování kladka',
  'Machine Crunch':'břicho zkracovačky sklapovačky stroj abs bench crunch',
  'Machine Chest Press':'tlaky prsa hrudník',
  'Machine Shoulder Press':'tlaky ramena',
  'Lat Pulldown':'stahování horní kladky záda',
  'Standing Machine Row':'veslování přítahy záda',
  'Pendulum Squat':'dřep stehna',
  'Leg Extension':'předkopávání stehna',
  'Hip Thrust Machine':'hýždě zdvih pánve',
  'Dumbbell Romanian Deadlift':'rumunský mrtvý tah jednoručky',
  'Barbell Romanian Deadlift':'rumunský mrtvý tah osa',
  'Dumbbell Bulgarian Split Squat':'bulharský dřep',
  'Hip Adduction Machine':'přitahování stehen',
  'Hip Abduction Machine':'roznožování stehna',
  'Pec Deck':'rozpažování prsa',
  'Reverse Pec Deck':'zadní ramena rozpažování',
  'Cable Lateral Raise':'upažování ramena kladka',
  'Cable Pullover':'pullover záda',
  'Cable Rear Delt Fly':'zadní ramena kladka',
  'Pallof Press':'antirotace břicho střed těla',
  'Cable Woodchop':'rotace břicho kladka',
  'Back Extension':'hyperextenze záklony spodní záda roman chair římská lavice back extension',
  'Standing Calf Raise':'výpony lýtka',
  'Cable Crunch':'břicho zkracovačky kladka',
  'Barbell Bench Press':'benchpress osa tlaky prsa',
  'Incline Dumbbell Press':'šikmá lavice tlaky jednoručky prsa',
  'Single-Arm Dumbbell Row':'přítah jednoručky jednoruč záda',
  'Standing Machine Lateral Raise':'upažování boční ramena stroj',
  'Face Pull':'face pull zadní ramena lano kladka',
  'Overhead Cable Triceps Extension':'triceps za hlavou lano kladka',
  'Goblet Squat':'dřep jednoručka goblet',
  'Cable Glute Kickback':'kickback zanožování hýždě kladka',
  'Cable Pull-Through':'pull through hýždě lano kladka předklon',
  'Cable Hip Abduction':'unožování hýždě kladka abdukce',
  'Barbell Hip Thrust':'hip thrust osa hýždě zdvih pánve lavice',
  'Dumbbell Reverse Lunge':'výpady vzad hýždě stehna jednoručky',
  'Dumbbell Step-Up':'výstupy na lavici hýždě stehna step up',
  'Single-Leg Dumbbell Romanian Deadlift':'jednonožný rumunský mrtvý tah hamstringy hýždě',
  'Dumbbell Sumo Squat':'sumo dřep široký vnitřní stehna hýždě jednoručka',
  'High-Foot Leg Press':'legpress hýždě nohy vysoko',
  'Forward-Leaning Hip Abduction Machine':'roznožování hýždě předklon abdukce',
  'Glute-Focused Back Extension':'hyperextenze hýždě roman chair',
  'Cable Fly':'rozpažování prsa kladky crossover',
  'Low-to-High Cable Fly':'rozpažování zdola horní prsa kladky',
  'Single-Arm Cable Row':'přítah jednoruč kladka záda veslování',
  'Close-Grip Lat Pulldown':'stahování horní kladky úzký úchop záda',
  'Wide-Grip Seated Cable Row':'přítahy široký úchop horní záda',
  'Barbell Row':'přítah osy v předklonu záda',
  'Dumbbell Lateral Raise':'upažování ramena jednoručky',
  'Arnold Press':'arnold tlaky ramena jednoručky',
  'Dumbbell Rear Delt Fly':'zadní ramena rozpažování v předklonu jednoručky',
  'Incline Dumbbell Curl':'biceps šikmá lavice jednoručky',
  'Cable Rope Hammer Curl':'kladivo biceps lano kladka',
  'Cable Triceps Kickback':'triceps kickback zapažování kladka',
  'Overhead Dumbbell Triceps Extension':'triceps za hlavou jednoručka',
  'Single-Leg Calf Raise':'výpony jednonož lýtka jednoručka',
  'Barbell Back Squat':'dřep s osou klec stehna hýždě',
  'Barbell Front Squat':'čelní dřep osa klec stehna',
  'Smith Machine Squat':'dřep smith stroj stehna',
  'Smith Machine Split Squat':'bulharský dřep smith hýždě výpad',
  'Smith Machine Hip Thrust':'hip thrust smith hýždě zdvih pánve',
  'Incline Smith Machine Press':'tlaky šikmá lavice smith horní prsa',
  'Barbell Overhead Press':'tlak osy nad hlavu ramena military press',
  'Dumbbell Wrist Curl':'předloktí zápěstí flexe úchop',
  'Dumbbell Reverse Wrist Curl':'předloktí zápěstí extenze nadhmat',
  'Cable Reverse Curl':'předloktí obrácený bicepsový zdvih nadhmat kladka',
  'Dumbbell Shrug':'trapézy krčení ramen jednoručky',
  'Barbell Shrug':'trapézy krčení ramen osa',
  'Smith Machine Shrug':'trapézy krčení ramen smith',
  'Cable Upright Row':'trapézy přítah k bradě kladka ramena',
  'Barbell Good Morning':'spodní záda dobré ráno předklon osa',
  'Pull-Up':'shyby hrazda nadhmat záda laty',
  'Chin-Up':'shyby podhmat hrazda biceps záda laty',
  'Assisted Pull-Up':'asistované shyby stroj protizávaží záda laty',
  'Hanging Leg Raise':'přednožování ve visu hrazda břicho',
  'Dip':'kliky na bradlech dipy triceps prsa',
  'Assisted Dip':'asistované kliky na bradlech dipy stroj protizávaží triceps',
  'Kettlebell Swing':'kettlebell švihy swing hýždě kyčle',
  'EZ Bar Curl':'biceps ez osa bicepsový zdvih',
  'EZ Bar 21s':'biceps ez osa bicepsový zdvih jednadvacítky 21 polovina',
  'EZ Bar Skull Crusher':'triceps francouzský tlak vleže ez osa lebka',
  'Preacher Curl':'biceps scottova lavice ez osa',
  'Band Pull-Apart':'roztahování gumy zadní ramena lopatky guma',
  'Hack Squat':'hack dřep stroj stehna',
  'Seated Leg Curl':'zakopávání vsedě hamstringy zadní stehna',
  'Glute Kickback Machine':'zanožování stroj kickback hýždě',
  'Seated Calf Raise':'výpony vsedě lýtka',
  'T-Bar Row':'t-bar přítah v předklonu záda',
  'Chest-Supported Machine Row':'přítah s oporou hrudníku stroj záda veslování',
  'TRX Row':'trx závěsný systém přítahy záda vlastní váha',
  'Incline Barbell Bench Press':'šikmá lavice osa tlaky horní prsa benchpress',
  'Trap Bar Deadlift':'mrtvý tah trap bar šestihranná osa hýždě stehna',
  'Landmine Press':'landmine tlak jednoruč ramena osa',
  'Medicine Ball Slam':'medicinbal slam hody o zem břicho výbušnost',
  'Box Step-Up':'výstupy na bednu box step up hýždě stehna',
  "Smith Machine Bench Press":"bench smith tlak prsa lavice",
  "Decline Smith Machine Bench Press":"negativní bench smith spodní prsa",
  "Inverted Row":"přítahy vlastní vahou inverted row smith záda",
  "Smith Machine Bent-Over Row":"přítah v předklonu smith záda veslování",
  "Smith Machine Overhead Press":"tlak nad hlavu smith ramena",
  "Seated Smith Machine Overhead Press":"tlak nad hlavu vsedě smith ramena",
  "Close-Grip Smith Machine Bench Press":"úzký bench smith triceps",
  "Smith Machine Front Squat":"čelní dřep smith stehna",
  "Smith Machine Sumo Romanian Deadlift":"rumunský mrtvý tah sumo smith zadní stehna",
  "Smith Machine Calf Raise":"výpony lýtka smith",
  "Smith Machine Reverse Lunge":"výpady výpad vzad smith hýždě stehna lunge",
  "Smith Machine Romanian Deadlift":"rumunský mrtvý tah smith zadní stehna hýždě rdl",
  "Barbell Reverse Lunge":"výpady výpad vzad osa hýždě stehna lunge",
  "Landmine Squat":"dřep landmine stehna hýždě",
  "Landmine Reverse Lunge":"výpady výpad vzad landmine hýždě stehna lunge",
  "Landmine Rotation":"rotace landmine střed těla břicho šikmé",
  "Trap Bar Shrug":"krčení ramen trap bar trapézy shrug",
  "Trap Bar Romanian Deadlift":"rumunský mrtvý tah trap bar zadní stehna hýždě rdl",
  "Kettlebell Goblet Squat":"dřep kettlebell goblet stehna hýždě",
  "Flat-Bench Cable Fly":"rozpažování na lavici kladky prsa",
  "Cable Bench Press":"bench kladky tlak prsa",
  "Standing Cable Chest Press":"tlak ve stoje kladky prsa",
  "Decline Cable Bench Press":"negativní tlak kladky spodní prsa",
  "High-to-Low Cable Fly":"rozpažování shora dolů kladky spodní prsa",
  "Incline Cable Bench Press":"šikmý tlak kladky horní prsa",
  "Standing Single-Arm Cable Chest Press":"tlak jednoruč kladka prsa",
  "Single-Arm Cable Fly":"rozpažování jednoruč kladka prsa",
  "Standing Straight-Bar Cable Row":"přítah ve stoje tyč kladka záda",
  "Supinating Cable Row":"přítah s vytočením dlaně kladka záda",
  "Straight-Arm Lat Pulldown":"stahování napnutých paží kladka laty",
  "Straight-Arm Rope Pulldown":"stahování lana napnuté paže laty",
  "Cable External Rotation":"zevní rotace ramene kladka rotátory",
  "Cable Front Raise":"předpažování kladka přední ramena",
  "Cable Overhead Press":"tlak nad hlavu kladky ramena",
  "Single-Arm Cable Rear Delt Row":"přítah zadní ramena jednoruč kladka",
  "Leaning Cable Lateral Raise":"upažování v náklonu kladka boční ramena",
  "Straight-Bar Triceps Pushdown":"stahování tyče triceps kladka",
  "Overhead Straight-Bar Cable Triceps Extension":"tricepsový tlak za hlavou tyč kladka",
  "Cross-Body Cable Triceps Extension":"triceps přes tělo kladka jednoruč",
  "Reverse-Grip Triceps Pushdown":"stahování podhmatem triceps kladka",
  "Single-Arm Overhead Cable Triceps Extension":"triceps za hlavou jednoruč kladka",
  "Cable Side Bend":"úklony kladka šikmé břicho",
  "Single-Arm Rope Triceps Pushdown":"stahování jednoruč lano triceps",
  "V-Bar Triceps Pushdown":"stahování v tyč triceps",
  "Low-to-High Cable Woodchop":"dřevorubec zespodu nahoru kladka rotace",
  "Bench-Supported Straight-Leg Cable Kickback":"zanožování napnutá noha lavice kladka hýždě",
  "30-Degree Cable Shrug":"krčení ramen kladky trapézy",
  "Cable Wrist Curl":"flexe zápěstí kladka předloktí",
  "Straight-Bar Cable Face Pull":"face pull tyč zadní ramena",
  "Kneeling Rope Face Pull":"face pull v kleku lano",
  "Seated Rope Face Pull":"face pull vsedě lano",
  "Single-Leg Lying Cable Leg Curl":"zakopávání vleže kladka jednonož",
  "Single-Arm Underhand Cable Row":"přítah jednoruč podhmatem kladka",
  "Seated Straight-Bar Cable Row":"přítah tyče vsedě lavice kladka",
  "Decline Machine Chest Press":"negativní tlak stroj spodní prsa",
  "Incline Machine Chest Press":"šikmý tlak stroj horní prsa",
  "Neutral-Grip Lat Pulldown":"stahování neutrální úchop laty",
  "Single-Arm Lat Pulldown":"stahování jednoruč laty",
  "Wide-Grip Lat Pulldown":"stahování široký úchop laty",
  "Underhand Lat Pulldown":"stahování podhmat laty",
  "Leg Press Calf Raise":"lýtka leg press výpony",
  "Single-Leg Press":"leg press jednonož stehna",
  "Reverse Hack Squat":"reverse hack dřep hýždě",
  "Underhand Machine Row":"přítah podhmatem stroj opora hrudníku",
  "Machine High Row":"high row stroj na kotouče laty",
  "Iso-Lateral Machine Row":"iso lateral row stroj na kotouče záda",
  "Machine Lat Pullover":"pullover stroj laty",
  "Machine Back Extension":"záklony vsedě stroj spodní záda",
  "Reverse Hyperextension":"reverse hyper zanožování hýždě",
  "Machine Preacher Curl":"bicepsový stroj scott",
  "Machine Triceps Extension":"tricepsový stroj vsedě",
  "Belt Squat":"belt squat dřep opasek",
  "Captain's Chair Knee Raise":"zvedání kolen kapitánská židle břicho",
  "Torso Rotation Machine":"rotace trupu stroj šikmé břicho",
  "Dumbbell Chest Fly":"rozpažování jednoručky lavice prsa fly",
  "Incline Dumbbell Chest Fly":"šikmé rozpažování jednoručky horní prsa",
  "Neutral-Grip High-Incline Dumbbell Press":"šikmý tlak jednoručky neutrální úchop vysoký sklon",
  "Neutral-Grip Dumbbell Bench Press":"bench jednoručky neutrální úchop prsa triceps",
  "Single-Arm Dumbbell Bench Press":"jednoruč bench jednoručka prsa střed těla",
  "Chest-Supported Dumbbell Row":"přítahy jednoručky šikmá lavice opora hrudníku záda",
  "Dumbbell Back Extension":"záklony římská lavice jednoručka spodní záda hyperextenze",
  "Dumbbell Pullover":"pullover jednoručka za hlavu laty prsa",
  "Cuban Press":"cuban press rotátorová manžeta ramena vytáčení",
  "Dumbbell Front Raise":"předpažování jednoručky přední ramena",
  "Incline Dumbbell Front Raise":"předpažování šikmá lavice jednoručky přední ramena",
  "Dumbbell Push Press":"push press jednoručky tlak nad hlavu odraz nohou",
  "Seated Dumbbell Lateral Raise":"upažování vsedě jednoručky boční ramena",
  "Seated Dumbbell Rear Delt Fly":"zadní ramena rozpažování vsedě předklon jednoručky",
  "Dumbbell Upright Row":"přítah k bradě jednoručky trapézy ramena",
  "Side Plank Lateral Raise":"upažování boční vzpor plank ramena šikmé břicho",
  "Single-Arm Dumbbell Overhead Press":"tlak nad hlavu jednoruč ve stoje ramena střed těla",
  "Standing Dumbbell Shoulder Press":"tlak nad hlavu ve stoje jednoručky ramena",
  "Bayesian Cable Curl":"bayesian curl kladka biceps za tělem",
  "Close-Grip Push-Up on a Dumbbell":"úzké kliky jednoručka triceps",
  "Cross-Body Hammer Curl":"kladivový zdvih přes tělo biceps předloktí",
  "Dumbbell Concentration Curl":"koncentrovaný zdvih biceps vsedě jednoručka",
  "Dumbbell Preacher Curl":"scottova lavice jednoručky biceps",
  "Dumbbell Skull Crusher":"francouzský tlak jednoručky vleže triceps skullcrusher",
  "Dumbbell Triceps Kickback":"zapažování jednoručka triceps kickback",
  "Zottman Curl":"zottman zdvih biceps předloktí jednoručky",
  "Dumbbell Cossack Squat":"kozácký dřep jednoručka přitahovače boční dřep",
  "Cross-Body Dumbbell Romanian Deadlift":"rumunský tah jedna noha jednoručka opačná ruka zadní stehna",
  "Dumbbell Deadlift":"mrtvý tah jednoručky hýždě záda",
  "Feet-Elevated Dumbbell Glute Bridge":"hýžďový most nohy na lavici jednoručka",
  "Dumbbell Front Squat":"přední dřep jednoručky na ramenou kvadricepsy",
  "Alternating Goblet Curtsy Lunge":"curtsy výpad křížený výpad jednoručka hýždě",
  "Goblet Bulgarian Split Squat":"bulharský dřep goblet jednoručka u hrudníku",
  "Goblet Split Squat":"dřep ve výpadu split squat jednoručka goblet",
  "Dumbbell Lateral Lunge":"výpad do strany jednoručka hýždě vnitřní stehna",
  "Dumbbell Overhead Squat":"dřep s jednoručkou nad hlavou mobilita ramena",
  "Single-Leg Dumbbell Hip Thrust":"hip thrust jedna noha jednoručka hýždě",
  "Dumbbell Squat":"dřep s jednoručkami podél těla",
  "Dumbbell Thruster":"thruster jednoručky dřep tlak nad hlavu",
  "Dumbbell Tibialis Raise":"tibialis zvedání špiček jednoručka holeň",
  "Dumbbell Walking Lunge":"výpady v chůzi jednoručky hýždě stehna",
  "Heels-Elevated Dumbbell Front Squat":"dřep paty na kotouči jednoručky kvadricepsy",
  "Dumbbell Russian Twist":"ruský twist jednoručka šikmé břicho",
  "Dumbbell Side Bend":"úklony jednoručka šikmé břicho",
  "Single-Arm Dumbbell Clean and Press":"nadhoz a tlak jednoručka jednoruč",
  "Dumbbell Superman":"superman jednoručky spodní záda vleže",
  "Dumbbell Windmill":"windmill větrný mlýn jednoručka šikmé břicho rameno",
  "Bench Dip":"kliky na lavici za zády triceps",
  "Barbell Floor Press":"floor press tlak na zemi osa triceps prsa",
  "Barbell Deadlift":"mrtvý tah osa klasický záda hýždě",
  "Barbell Pullover":"pullover osa za hlavu laty",
  "Rack Pull":"rack pull mrtvý tah z pojistek",
  "Pendlay Row":"pendlay přítah osy ze země záda",
  "Seal Row":"seal row přítah vleže na lavici osa",
  "Barbell Rear Delt Row":"přítah osy zadní ramena široký úchop",
  "Barbell Upright Row":"přítah osy k bradě trapézy",
  "Seated Barbell Overhead Press":"vojenský tlak vsedě osa ramena",
  "Barbell Curl":"bicepsový zdvih osa rovná",
  "Barbell Drag Curl":"drag curl osa po těle biceps",
  "Barbell Skull Crusher":"francouzský tlak osa vleže skullcrusher",
  "Reverse-Grip Barbell Curl":"zdvih nadhmatem osa předloktí",
  "Spider Curl":"spider curl šikmá lavice biceps",
  "Banded Barbell Back Squat":"dřep s osou a gumami výbušnost",
  "Barbell Glute Bridge":"hýžďový most osa na zemi",
  "Barbell Split Squat":"dřep ve výpadu s osou",
  "Barbell Thruster":"thruster osa dřep tlak nad hlavu",
  "Deficit Deadlift":"mrtvý tah z deficitu na kotouči",
  "Pause Squat":"dřep s pauzou dole osa",
  "Sumo Deadlift":"sumo mrtvý tah široký postoj",
  "Kettlebell Gorilla Row":"gorilla row kettlebell přítah",
  "Kettlebell Renegade Row":"renegade row kettlebell vzpor přítah",
  "Single-Arm Kettlebell Row":"přítah kettlebellu jednoruč lavice",
  "Double Kettlebell Clean and Press":"nadhoz a tlak dva kettlebelly",
  "Kettlebell Push Press":"push press kettlebelly",
  "Single-Arm Kettlebell Overhead Press":"tlak kettlebell jednoruč do strany",
  "Double Kettlebell Overhead Press":"vojenský tlak dva kettlebelly ramena",
  "Kettlebell Goblet Curl":"zdvih kettlebellu oběma rukama biceps",
  "Kettlebell Romanian Deadlift":"rumunský tah kettlebell zadní stehna",
  "Kettlebell Sumo Deadlift":"sumo mrtvý tah kettlebell",
  "Kettlebell Thruster":"thruster kettlebelly",
  "Kettlebell Windmill":"windmill kettlebell",
  "Turkish Get-Up":"turecký vztyk turkish get up kettlebell",
  "Kneeling Band Pulldown":"stahování gumy v kleku laty",
  "Band Pullover":"pullover s gumou laty",
  "Band Row":"přítah gumy záda",
  "Seated Band Pulldown":"stahování gumy vsedě",
  "Straight-Arm Band Pulldown":"stahování gumy natažené paže laty",
  "Band External Rotation":"vytáčení ramene guma rotátorová manžeta",
  "Band High Face Pull":"face pull guma zadní ramena",
  "Band Lateral Raise":"upažování s gumou boční ramena",
  "Band Overhead Press":"tlak nad hlavu guma ramena",
  "Single-Arm Band Lateral Raise":"upažování jednoruč guma",
  "Band Curl":"bicepsový zdvih guma",
  "Band Triceps Kickback":"zapažování s gumou triceps",
  "Band Glute Bridge":"hýžďový most s minigumou",
  "Band Good Morning":"good morning s gumou předklon",
  "Band Leg Curl":"zakopávání s gumou zadní stehna",
  "Band Pull-Through":"pull through s gumou hýždě",
  "Band Romanian Deadlift":"rumunský tah s gumou",
  "Band Squat":"dřep s gumou",
  "Banded Eccentric Tibialis Raise":"tibialis guma holeň",
  "Band Hip Abduction":"abdukce minigumou boční hýždě",
  "Banded Clamshell":"mušle clamshell minigumou",
  "Plate Front Raise":"předpažování s kotoučem přední ramena",
  "Wrist Roller":"navíjení kotouče předloktí wrist roller",
  "Plate Forward Lunge":"výpad vpřed s kotoučem",
  "EZ Bar Reverse Preacher Curl":"scottova lavice nadhmat ez osa předloktí",
  "Barbell Landmine Row":"přítah landmine osa záda",
  "Meadows Row":"meadows row landmine jednoruč",
  "TRX Squat":"dřep s trx závěs",
  "Kneeling Push-Up":"kliky na kolenou",
  "Decline Push-Up":"kliky nohy na lavici",
  "Incline Push-Up":"kliky s rukama na lavici",
  "B-Stance Back Extension":"hyperextenze jedna noha b stance hýždě",
  "Prone Y-T Raise":"zvedání paží Y T vleže lopatky",
  "Diamond Push-Up":"diamantové kliky úzké triceps",
  "Bent-Knee Calf Raise":"výpony pokrčené koleno soleus lýtka",
  "Alternating Lateral Lunge":"výpady do strany vlastní váha střídavě",
  "Bodyweight Box Squat":"dřep na lavici bednu vlastní váha",
  "Side-Lying Hip Abduction":"unožování vleže na boku",
  "Bulgarian Split Squat":"bulharský dřep vlastní váha",
  "Cossack Squat":"kozácký dřep vlastní váha",
  "Eccentric Heel Drop":"excentrické výpony lýtka achilovka",
  "Fire Hydrant":"fire hydrant boční hýždě vzpor klečmo",
  "Forward Lunge":"výpad vpřed vlastní váha",
  "Frog Pump":"frog pump hýžďový most žabák",
  "Front-Foot-Elevated Split Squat":"dřep ve výpadu přední noha vyvýšená",
  "Nordic Hamstring Curl":"nordické zakopávání zadní stehna",
  "Box Jump":"výskoky na bednu plyometrie výbušnost box jump",
  "Squat Jump":"výskoky z podřepu plyometrie výbušnost jump squat",
  "Pogo Hop":"poskoky po špičkách plyometrie lýtka kotníky běh",
  "Single-Leg Glute Bridge":"hýžďový most na jedné noze",
  "Single-Leg Step-Down":"sestup ze schodu jedna noha koleno",
  "Tibialis Raise":"zvedání špiček u zdi holeň tibialis",
  "Walking Lunge":"výpady v chůzi vlastní váha",
  "Bicycle Crunch":"bicykl sklapovačky šikmé břicho",
  "Bird Dog":"bird dog pes ptáček stabilita trupu",
  "Crunch":"zkracovačky sklapovačky břicho",
  "Decline Sit-Up":"sed lehy šikmá lavice hlavou dolů",
  "Reverse Crunch":"zpětné zkracovačky spodní břicho",
  "Superman":"superman spodní záda vleže na břiše",
  "V-Up":"v-up sklapovačky do V břicho",
  "Stability Ball Leg Curl":"zakopávání na gymballu zadní stehna",
  "Slider Leg Curl":"zakopávání na klouzačkách zadní stehna",
  "Close-Grip Barbell Bench Press":"bench úzký úchop osa triceps",
  "Reverse-Grip Barbell Bench Press":"bench podhmatem osa horní prsa",
  "Wide-Grip Barbell Bench Press":"bench široký úchop osa prsa",
  "High-Incline Barbell Bench Press":"šikmý bench vysoký sklon osa",
  "Decline Barbell Bench Press":"bench hlavou dolů negativní lavice osa",
  "Decline Dumbbell Bench Press":"tlak jednoručky hlavou dolů negativní lavice",
  "Band Assisted Pull-Up":"shyby s gumou dopomoc",
  "Neutral-Grip Pull-Up":"shyby neutrální úchop paralelní madla",
  "Weighted Pull-Up":"shyby se zátěží opasek",
  "Wide-Grip Pull-Up":"shyby široký úchop"
};

export function gymExerciseCatalog(){
  // Every exercise whose stations the app knows (METAGYM Kutná Hora or the
  // usual equipment of other gyms), with the station; the app offers the
  // athlete those of their own gym (the stations of each exercise);
  // standardGym: METAGYM Kutná Hora (the "gym" preset) has it.
  return Object.entries(EXERCISES).filter(([name])=>EXERCISE_INTELLIGENCE[name]&&hasKnownStations(name)).map(([name,def])=>({name,muscle:muscleLabel(def.muscle),sets:def.sets,reps:def.reps,search:[searchTerms[name]||'',stationLabel(name)||'',...exerciseAliases(name).filter(a=>a!==name.toLowerCase())].join(' ').trim(),note:def.note||'',station:stationLabel(name),standardGym:availableAt(name)}));
}

// What can take the place of an exercise in the plan: the same muscle,
// possible in the gym, the most similar first, with the load from the
// athlete's own history (or a similar exercise) when there is one.
// The load for an exercise put into a plan by hand or by the AI coach, from
// the athlete's own history of it or of a variant (barbell squat → Smith
// squat). An exercise unlike anything done before stays without a weight.
// today: the day the load is for, so a break holds the weight (14 days) or
// takes it down (more than 21 days) as in a generated plan.
// loadFactor under 0.9 (a red or ill day) keeps a load that would go up.
// targetReps: the reps it is planned for, when not the catalogue's (the goal's).
export function gymLoadEstimate(exercise,history=[],today=null,loadFactor=1,targetReps=null){
  const name=normalizeExerciseName(exercise),def=EXERCISES[name];if(!def)return null;
  const estimate=estimateStartingLoad({exercise:name,history,targetReps:targetReps||def.reps,fallbackKg:null,today,loadFactor});
  if(estimate.kg==null)return null;
  // From another exercise never more than twice the catalogue's start, as the
  // generator (Revize 2026-10-16, nález 21: a 150 kg back squat gave a 135 kg pendulum squat).
  const kg=estimate.source==='cross-exercise-estimate'&&def.baseKg>0?Math.min(estimate.kg,resolveLoad(name,def.baseKg*2)):estimate.kg;
  return {kg:Math.max(kg,estimate.floorKg||0),source:estimate.source,reference:estimate.referenceExercise||null};
}
// An exercise with no own or similar history starts where the generator
// starts it: the catalogue's load, lighter for a woman and below the
// experienced level, first-session light without any strength history
// (strength-generator.js workRows). start: {sex, experience}.
export function catalogueStartLoad(exercise,{sex='',experience=''}={},history=[]){
  const name=normalizeExerciseName(exercise),def=EXERCISES[name];if(!(def?.baseKg>0))return null;
  const scale=history.length?CATALOGUE_SCALE[experience]??CATALOGUE_SCALE.regular:FIRST_SESSION_LOAD;
  // A cable stack's start holds here too.
  const floor=EXERCISE_INTELLIGENCE[name]?.loadUnit===LOAD_UNITS.CABLE_STACK_KG?cableStackFloor(history):0;
  return {kg:Math.max(resolveLoad(name,def.baseKg*startingLoadScale(def.muscle,sex)*scale),floor),source:'catalogue-default',reference:null};
}
// Exercises the athlete gave a thumbs down (taste.disliked) are offered only
// when nothing else fits; liked ones come first among equally similar ones.
// fits: what the athlete's gym has, kept before the 8 are cut (a small home
// gym still gets its 8 from further down, not what is left of the first 8).
export function gymAlternatives(exercise,history=[],exclude=[],taste={},fits=name=>availableAt(name),start={},today=null){
  // A first swap should offer a manageable version of the same movement.
  const easier = {
    'Push-Up': ['Wall Push-Up', 'Kneeling Push-Up'],
    'Diamond Push-Up': ['Close-Grip Wall Push-Up'],
    'Pull-Up': ['Assisted Pull-Up', 'Band Assisted Pull-Up', 'Lat Pulldown', 'Prone Lat Pull'],
    'Dip': ['Close-Grip Wall Push-Up', 'Rope Triceps Pushdown'],
    'Dumbbell Bulgarian Split Squat': ['Bodyweight Split Squat', 'Bodyweight Squat'],
    'Nordic Hamstring Curl': ['Hamstring Bridge'],
    'Hamstring Bridge Walkout': ['Hamstring Bridge']
  };
  const name=normalizeExerciseName(exercise),skip=new Set([name,...exclude.map(normalizeExerciseName)]);
  if(!EXERCISE_INTELLIGENCE[name])return [];
  const liked=new Set((taste.liked||[]).map(normalizeExerciseName));
  const found=findExerciseAlternatives(name,history).filter(a=>EXERCISES[a.name]&&hasKnownStations(a.name)&&!skip.has(a.name)&&fits(a.name));
  const ranked=withoutDisliked(found,taste.disliked,a=>a.name).map((a,i)=>({a,i})).sort((x,y)=>(x.i-(liked.has(x.a.name)?1.5:0))-(y.i-(liked.has(y.a.name)?1.5:0))).map(x=>x.a);
  if (start.experience === 'beginner' && !history.length && Object.hasOwn(easier, name)) {
    const rank = a => easier[name].includes(a.name) ? easier[name].indexOf(a.name) : Infinity;
    ranked.sort((a,b) => rank(a) - rank(b));
  } else if (start.experience !== 'beginner') {
    // The easier body-weight versions are for beginners: anyone else gets the gym's
    // own swaps first (a regular lifter's DB bench is not swapped for a wall push-up).
    const easy = new Set(['Wall Push-Up', 'Close-Grip Wall Push-Up', 'Kneeling Push-Up', 'Prone Lat Pull', 'Bodyweight Split Squat', 'Hamstring Bridge', 'Self-Resisted Biceps Curl']);
    ranked.sort((a,b) => easy.has(a.name) - easy.has(b.name));
  }
  return ranked.slice(0,8).map(a=>{
    const def=EXERCISES[a.name],reps=goalReps(def,start.goal,start.experience)||def.reps;
    const estimate=gymLoadEstimate(a.name,history,today,1,reps)||catalogueStartLoad(a.name,start,history)||{kg:null,source:'no-reference'};
    // The weight is only suggested, never carried over 1:1 from another
    // exercise (strength coach S1, 2026-11-16): "suggested" with a reference in
    // the history, "start-light" with only the catalogue's start load or none.
    // A main lift swapped in gets one warm-up set first, at 65 % for 5 as the
    // generator ramps a later main lift (strength-generator.js warmupRows).
    // As the generator plans the swapped-in exercise (point 23 of the training
    // review 2026-12-18): the goal's reps, its own rest in the note ("[Pauza
    // N s]", which the app's timer reads), the day's lighter load (start.dayFactor,
    // a yellow day or a deload) and whether it is an isolation exercise, the only
    // kind a drop set or a set to failure stays on.
    const factor=start.dayFactor>0&&start.dayFactor<1?start.dayFactor:1,raw=estimate.kg??null;
    const assisted=EXERCISE_INTELLIGENCE[a.name]?.loadUnit==='assistance_kg';
    // An assisted machine's kg helps: less of it would be harder, so it keeps it.
    const kg=raw!=null&&factor<1&&!assisted?resolveLoad(a.name,raw*factor):raw,known=kg!=null&&!['catalogue-default','no-reference'].includes(estimate.source);
    const rest=restFor(def,start.goal),isolation=def.fatigue<=.5&&!def.warmup&&def.pattern!=='jump';
    return {name:a.name,muscle:muscleLabel(def.muscle),sets:def.sets,reps,kg,source:estimate.source,note:`${def.note||''} [Pauza ${rest} s]`.trim(),rest,isolation,station:stationLabel(a.name)||'',warmup:Boolean(def.warmup),
      weight:known?'suggested':'start-light',...(def.warmup&&kg>0?{warmupSet:{kg:resolveLoad(a.name,Math.max(2,kg*0.65)),reps:5}}:{})};
  });
}

export function findGymExercises(query,items=gymExerciseCatalog()){
  const norm=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('cs').trim();
  const words=norm(query).split(/\s+/).filter(Boolean);
  return items.filter(item=>words.every(word=>norm([item.name,item.muscle,item.search].join(' ')).includes(word))).sort((a,b)=>a.name.localeCompare(b.name,'cs'));
}
