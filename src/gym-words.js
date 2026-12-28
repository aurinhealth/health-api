// Words the plan's rules look for in a stored plan's name and notes, in every
// language the plan can be written in (cs, en, de, fr, es).

export const DELOAD = /odlehčený týden|deload week|deload-woche|semaine de décharge|semana de descarga/i;

// A workout made lighter for one red morning (redDayDeload in strength-generator.js).
const RED_DAY = "nízká připravenost|low readiness|niedrige tagesform|forme du jour basse|preparación baja";
// Sets lighter on purpose, by a lighter week or a red morning: no base for the next weight.
export const EASED = new RegExp(DELOAD.source + "|" + RED_DAY, "i");

// A lighter week, or the days after an illness or a break.
const HELD = "odlehčený týden|po nemoci|po pauze|deload week|after being ill|after a break|deload-woche|nach krankheit|nach einer pause"
  + "|semaine de décharge|après une maladie|après une pause|semana de descarga|tras una enfermedad|tras estar enfermo|tras una pausa|tras un descanso|" + RED_DAY;
export const HELD_NAME = new RegExp(HELD, "i");
// French puts a (no-break) space before the colon.
export const HELD_NOTE = new RegExp(`; (?:${HELD})\\s?:[^;]*$`, "i");
