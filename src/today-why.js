// "Why?" on Today's coach card, for everyone (with Aurin Pro or without it):
// the one main reason behind today's advice, in one sentence, from what the
// server already weighed for the day (day-verdict.js, day-decision.js). The
// numbers under it the app takes from the same Today. Rules only, never the
// AI, and never the words of an injury or an illness.
import { L } from "./lang.js";
import { reasonsSentence } from "./morning-advice.js";

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
// "7 h 12 min", as the app writes a length.
const hm = minutes => {
  const m = Math.round(minutes), h = Math.floor(m / 60), rest = m % 60;
  return h ? h + " h" + (rest ? " " + rest + " min" : "") : rest + " min";
};

function shortNight(sleep) {
  const minutes = num(sleep?.minutes), need = num(sleep?.need);
  if (!(minutes > 0)) return null;
  return need > minutes ? L(`Krátká noc: ${hm(minutes)} z potřebných ${hm(need)}.`, `A short night: ${hm(minutes)} of the ${hm(need)} you need.`) : L(`Krátká noc: ${hm(minutes)}.`, `A short night: ${hm(minutes)}.`);
}

// The first number that is off (day-verdict.js numbersOff: sleep, hrv, restingHR).
function offText(off, { sleep, hrv, restingHR }) {
  for (const key of off || []) {
    if (key === "sleep" && num(sleep?.minutes) > 0 && num(sleep?.need) > num(sleep?.minutes)) return L(`Spal jsi ${hm(sleep.minutes)} z potřebných ${hm(sleep.need)}.`, `You slept ${hm(sleep.minutes)} of the ${hm(sleep.need)} you need.`);
    if (key === "hrv" && num(hrv?.value) != null) return L(`HRV je pod tvým obvyklým rozmezím: ${Math.round(hrv.value)} ms.`, `Your HRV is below your usual range: ${Math.round(hrv.value)} ms.`);
    if (key === "restingHR" && num(restingHR?.value) != null) return L(`Klidový tep je nad tvým obvyklým rozmezím: ${Math.round(restingHR.value)}.`, `Your resting heart rate is above your usual range: ${Math.round(restingHR.value)}.`);
  }
  return null;
}

// verdict: dayVerdict's result; decision: dayDecision's; off: numbersOff's keys;
// tired: labels of muscles a session of today still loads; eased: a session
// made easier for the cycle; back: the easy days after Sick.
export function todayWhy({ verdict = null, decision = null, sick = false, off = [], sleep = null, hrv = null, restingHR = null, tired = [], eased = false, back = false } = {}) {
  if (!verdict) return null;
  if (sick) return L("V Deníku máš zaškrtnutou nemoc.", "You marked Sick in your Journal.");
  if (verdict.rest) return L("Trénink je pozastavený kvůli tvému stavu.", "Training is paused because of your status.");
  if (back) return L("Vracíš se po nemoci, proto pár lehkých dnů.", "You're coming back from being sick, so a few easy days first.");
  if (verdict.signs) return L("Teplota nebo dech ve spánku jsou nad tvým obvyklým rozmezím.", "Your temperature or breathing in sleep is above your usual range.");
  if (verdict.noSleep) return L("Noc se ještě nenahrála, takže se skóre může změnit.", "Last night isn't synced yet, so the score may change.");
  if (decision?.done) return L("Dnešní trénink máš za sebou, zbytek dne patří regeneraci.", "Today's training is done, so the rest of the day is for recovery.");
  const signals = verdict.signals || [];
  if (signals.length === 1 && signals[0].id === "short_night" && shortNight(sleep)) return shortNight(sleep);
  if (signals.length) return reasonsSentence(signals);
  if (verdict.injury) return L("Řekl jsi kouči o bolesti nebo zranění.", "You told your coach about a pain or an injury.");
  const number = offText(off, { sleep, hrv, restingHR });
  if (verdict.level !== "green") return number || L("Připravenost je pod tvým obvyklým rozmezím.", "Your readiness is below your usual range.");
  if (decision?.recovering) return L("Tělo se ještě zotavuje z posledních tréninků.", "Your body is still recovering from recent training.");
  if (verdict.saveFor) return L(`Zítra tě čeká těžký trénink: ${verdict.saveFor.title}.`, `A hard session is planned for tomorrow: ${verdict.saveFor.title}.`);
  if (eased) return L("Dnešní trénink je lehčí kvůli tvému cyklu.", "Today's session is lighter because of your cycle.");
  if (tired.length) {
    const names = tired.slice(0, 2).map(t => String(t).toLowerCase()).join(L(" a ", " and "));
    return L(`Ještě se zotavují: ${names}.`, `Still recovering: ${names}.`);
  }
  if (number) return number + " " + L("Dnes tě to ale nebrzdí.", "It doesn't hold you back today.");
  return L("V číslech tě dnes nic nebrzdí.", "Nothing in your numbers holds you back today.");
}
