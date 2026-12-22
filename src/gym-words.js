// Words the plan's rules look for in a stored plan's name and notes, in every
// language the plan can be written in (cs, en, de, fr, es).

export const DELOAD = /odlehčený týden|deload week|deload-woche|semaine de décharge|semana de descarga/i;

// A lighter week, or the days after an illness or a break.
const HELD = "odlehčený týden|po nemoci|po pauze|deload week|after being ill|after a break|deload-woche|nach krankheit|nach einer pause"
  + "|semaine de décharge|après une maladie|après une pause|semana de descarga|tras una enfermedad|tras estar enfermo|tras una pausa|tras un descanso";
export const HELD_NAME = new RegExp(HELD, "i");
// French puts a (no-break) space before the colon.
export const HELD_NOTE = new RegExp(`; (?:${HELD})\\s?:[^;]*$`, "i");
