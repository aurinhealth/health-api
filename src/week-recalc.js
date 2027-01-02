// Weekly recalculation offer after missed sessions (Petr 2026-12-05).
// Detects weeks where missed workouts leave the remaining plan out of balance
// (e.g. a 5-day gym split reduced to 3 days, or missed endurance sessions)
// and offers two distinct recalculation modes across user-selected upcoming days:
//   - volume: keep the same muscle focus / workout type, adjust duration & volume
//   - rethink: adapt the split / workout type to the actual remaining week
import { L } from "./lang.js";
import { shiftDate } from "./dashboard-shared.js";
import { availabilityOn } from "./training-availability.js";
import { isHardSession } from "./session-intensity.js";
import { strengthLoad } from "./training-load.js";

const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RACE_OR_TEST = /race|závod|zavod|\btest\b/i;
// A race or test stays whatever its name: marked as one (race: true, an
// Intervals.icu RACE_A/B/C event) or named so (prověrka tréninků, bod 2).
const keptAsIs = (w, title) => w?.race === true || /^RACE/i.test(String(w?.category || "")) || RACE_OR_TEST.test(title);

// What the offer shows, short: Apply builds the week again and goes on only
// when it still shows the same (the app sends the signature it showed).
const viewOf = modes => {
  const text = Object.entries(modes).map(([mode, { days }]) => mode + ":" + days.map(d => [d.date, d.to.sport, d.to.kind, d.to.title, d.to.minutes, d.alt ? d.alt.sport + d.alt.minutes : ""].join("/")).join(",")).join(";");
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

export const sportOfRecalc = a =>
  /ride|bike|cycl/i.test(a?.type || a?.sport || "") ? "ride"
    : /run/i.test(a?.type || a?.sport || "") ? "run"
    : /swim/i.test(a?.type || a?.sport || "") ? "swim"
    : /weight|strength|gym/i.test(a?.type || a?.sport || "") ? "gym"
    : null;

const minsOf = a => {
  const m = Number(a?.minutes ?? (Number(a?.durationHours) > 0 ? a.durationHours * 60 : 0));
  return m > 0 ? Math.round(m) : 60;
};

const round5 = m => Math.max(15, Math.round(m / 5) * 5);

function sportName(sport) {
  if (sport === "ride") return L("Kolo", "Ride");
  if (sport === "run") return L("Běh", "Run");
  if (sport === "swim") return L("Plavání", "Swim");
  return L("Posilovna", "Gym");
}

function enduranceTitle(sport, kind) {
  if (kind === "tempo") return L({ ride: "Kolo, tempo", run: "Běh, tempo", swim: "Plavání, tempo" }[sport] || "Tempo", { ride: "Ride, tempo", run: "Run, tempo", swim: "Swim, tempo" }[sport] || "Tempo");
  if (kind === "long") return L({ ride: "Dlouhé kolo", run: "Dlouhý běh", swim: "Delší plavání" }[sport] || "Dlouhý trénink", { ride: "Long ride", run: "Long run", swim: "Long swim" }[sport] || "Long workout");
  return L({ ride: "Kolo, vytrvalost", run: "Běh, vytrvalost", swim: "Plavání, vytrvalost" }[sport] || "Vytrvalost", { ride: "Ride, endurance", run: "Run, endurance", swim: "Swim, endurance" }[sport] || "Endurance");
}

function missedChip(sport, count) {
  if (sport === "gym") {
    if (count === 1) return L("−1 posilovna", "−1 gym");
    if (count <= 4) return L(`−${count} posilovny`, `−${count} gym`);
    return L(`−${count} posiloven`, `−${count} gym`);
  }
  if (sport === "ride") {
    if (count === 1) return L("−1 kolo", "−1 ride");
    if (count <= 4) return L(`−${count} kola`, `−${count} rides`);
    return L(`−${count} kol`, `−${count} rides`);
  }
  if (sport === "run") {
    if (count === 1) return L("−1 běh", "−1 run");
    if (count <= 4) return L(`−${count} běhy`, `−${count} runs`);
    return L(`−${count} běhů`, `−${count} runs`);
  }
  return L(`−${count} plavání`, `−${count} swim`);
}

function missedCountLabel(count) {
  if (count === 1) return L("1 vynechaný", "1 missed");
  if (count <= 4) return L(`${count} vynechané`, `${count} missed`);
  return L(`${count} vynechaných`, `${count} missed`);
}

function gymCountPhrase(n) {
  if (n === 1) return L("1 posilovna", "1 gym");
  if (n <= 4) return L(`${n} posilovny`, `${n} gym sessions`);
  return L(`${n} posiloven`, `${n} gym sessions`);
}

function gymGenitivePhrase(n) {
  if (n === 1) return L("1 posilovny", "1 gym");
  if (n <= 4) return L(`${n} posiloven`, `${n} gym sessions`);
  return L(`${n} posiloven`, `${n} gym sessions`);
}

export function gymSplitFocus(title) {
  const t = String(title || "");
  if (/\bpush\b|prsa|hrudník|tlak|drücken|poussée|empuje/i.test(t)) return "push";
  if (/\bpull\b|záda|tah|ziehen|tirage|tracción|tirón/i.test(t)) return "pull";
  if (/\blegs?\b|nohy|beine|unterkörper|jambes|bas du corps|piernas|tren inferior|doln[ií]|lower/i.test(t)) return "lower";
  if (/\bupper\b|horn[ií]|vršek|oberkörper|haut du corps|tren superior/i.test(t)) return "upper";
  return null;
}

export function recalcSignature({ weekStart, missed = [], upcoming = [] }) {
  const m = [...missed].map(x => `${x.date}:${x.sport}`).sort().join(",");
  const u = [...upcoming].map(x => `${x.id}:${x.date}:${x.sport}:${x.minutes}:${x.title}`).sort().join(",");
  return `${weekStart}|m:${m}|u:${u}`;
}

// The user already answered this week's offer (Keep or Recalculate) and no
// other workout was missed since. The upcoming part of the signature is left
// out: Recalculate itself changes the upcoming workouts, so it never matches again.
const missedPart = signature => String(signature || "").split("|u:")[0];
export function recalcDecided(stored, recalc) {
  return Boolean(stored && recalc && ["kept", "applied"].includes(stored.status) && missedPart(stored.signature) === missedPart(recalc.signature));
}

// What the generator really builds for each offered gym day (estimate(day, to)
// in minutes): when it comes out more than 10 min shorter than offered,
// the offer says so and shows that length, instead of promising a time the
// workout will not have. `asked` keeps the time the plan is generated for.
export function fitRecalcGymDays(recalc, estimate, recovery = true) {
  for (const mode of Object.values(recalc?.modes || {})) for (const day of mode.days || []) for (const to of [day.to, day.alt]) {
    if (to?.sport !== "gym") continue;
    const real = Number(estimate(day, to));
    if (!(real > 0) || real >= to.minutes - 10) continue;
    to.asked = to.minutes;
    to.minutes = Math.ceil(real / 5) * 5;
    to.tss = estimateTss("gym", to.minutes);
    to.note = recovery
      ? L(`Kvůli regeneraci vyjde kratší: asi ${to.minutes} min.`, `Shorter because of your recovery: about ${to.minutes} min.`)
      : L(`Tento trénink vyjde kratší: asi ${to.minutes} min.`, `This session comes out shorter: about ${to.minutes} min.`);
  }
  // The fitted lengths are what the offer shows: Apply compares them too (a changed gym setup in between).
  if (recalc?.signature) recalc.signature = String(recalc.signature).split("|v:")[0] + "|v:" + viewOf(recalc.modes);
  return recalc;
}

function estimateTss(sport, minutes, fromMinutes, fromTss, kind) {
  if (sport === "gym") return Math.round(strengthLoad({ minutes }) || Math.round(minutes * 0.75));
  const base = Number(fromTss) > 0 && Number(fromMinutes) > 0 ? fromTss * (minutes / fromMinutes) : minutes * (kind === "tempo" ? 1.05 : 0.75);
  return Math.max(15, Math.round(base));
}

function volumeTargetMinutes(sport, origMinutes, avail, zone, runRoom, runSingle) {
  if (zone === "red") return origMinutes;
  const step = zone === "yellow" ? 10 : sport === "ride" ? 20 : sport === "swim" ? 10 : 15;
  const maxBySport = zone === "yellow"
    ? { gym: 75, run: 90, ride: 120, swim: 60 }
    : { gym: 90, run: 150, ride: 180, swim: 90 };
  let cap = maxBySport[sport] ?? 90;
  if (avail != null && avail > 0) cap = Math.min(cap, avail);
  if (sport === "run") {
    if (runSingle != null) cap = Math.min(cap, runSingle);
    if (Number.isFinite(runRoom)) cap = Math.min(cap, origMinutes + Math.max(0, runRoom));
  }
  return Math.max(origMinutes, round5(Math.min(cap, origMinutes + step)));
}

export function buildWeekRecalc({ weekStart, today, days = [], gymPlans = {}, prefs = null, readiness = null, runCap = null }) {
  if (!VALID_DATE.test(String(weekStart || "")) || !VALID_DATE.test(String(today || ""))) return null;
  const weekDates = Array.from({ length: 7 }, (_, i) => shiftDate(weekStart, i));
  const byDate = new Map((days || []).map(d => [d.date, d?.daily?.training || {}]));

  const done = [];
  const missed = [];
  const upcoming = [];

  for (const date of weekDates) {
    const t = byDate.get(date) || {};
    const planned = Array.isArray(t.planned) ? t.planned : [];
    const completed = Array.isArray(t.completed) ? t.completed : [];
    const matched = Array.isArray(t.matched) ? t.matched.filter(m => m?.planned) : [];
    const matchedIds = new Set(matched.map(m => m.planned.id).filter(Boolean));
    const pairedIds = new Set(matched.map(m => String(m.actualId ?? "")).filter(Boolean));
    const unpaired = completed.filter(a => !pairedIds.has(String(a?.id ?? "")));
    const doneLike = w => unpaired.some(a => sportOfRecalc(a) === sportOfRecalc(w) || sportOfRecalc(a) === "other");

    for (const a of completed) {
      const sp = sportOfRecalc(a);
      if (sp) done.push({ date, sport: sp, title: String(a.name || sportName(sp)), minutes: minsOf(a), hard: sp !== "gym" && isHardSession(a, sp) });
    }

    for (const w of planned) {
      const sp = sportOfRecalc(w);
      if (!sp) continue;
      if (matchedIds.has(w.id)) continue;
      const title = String(w.name || sportName(sp));
      // A planned gym with sets logged is done, also when it was too short to be an activity of its own.
      if (sp === "gym" && gymPlans?.[date]?.logged > 0) {
        if (!completed.some(a => sportOfRecalc(a) === "gym")) done.push({ date, sport: "gym", title, minutes: minsOf(w), hard: false });
        continue;
      }
      if (date < today) {
        if (doneLike(w)) continue;
        missed.push({
          id: String(w.id || `planned:${date}:${sp}`),
          date,
          sport: sp,
          title,
          minutes: minsOf(w),
          hard: sp !== "gym" && isHardSession(w, sp),
          long: (sp === "ride" && minsOf(w) >= 150) || (sp === "run" && minsOf(w) >= 90)
        });
      } else {
        if (date === today && completed.some(a => sportOfRecalc(a) === sp)) continue;
        if (keptAsIs(w, title)) continue;
        const gp = sp === "gym" ? gymPlans?.[date] : null;
        const minutes = sp === "gym" && Number(gp?.minutes) > 0 ? Math.round(Number(gp.minutes)) : minsOf(w);
        const tss = Number(w.tss) > 0 ? Math.round(Number(w.tss)) : estimateTss(sp, minutes);
        upcoming.push({
          id: String(w.id || (sp === "gym" ? `gym:${date}` : `${date}:${sp}`)),
          eventId: String(w.id || "").startsWith("planned:") ? String(w.id) : null,
          date,
          sport: sp,
          title,
          minutes,
          tss,
          hard: sp !== "gym" && isHardSession(w, sp),
          environment: /virtual|indoor/i.test(String(w.type || "")) ? "indoor" : "outdoor"
        });
      }
    }

    const gp = gymPlans?.[date];
    const hasStrengthInDaily = [...completed, ...planned].some(w => sportOfRecalc(w) === "gym");
    if (gp && !gp.cancelled && gp.stored !== false && !hasStrengthInDaily) {
      const minutes = Number(gp.minutes) > 0 ? Math.round(Number(gp.minutes)) : 60;
      const title = String(gp.title || L("Posilovna", "Gym"));
      if (gp.logged > 0) {
        done.push({ date, sport: "gym", title, minutes, hard: false });
      } else if (date < today) {
        missed.push({ id: `gym:${date}`, date, sport: "gym", title, minutes, hard: false, long: false });
      } else if (!RACE_OR_TEST.test(title)) {
        upcoming.push({
          id: `gym:${date}`,
          eventId: null,
          date,
          sport: "gym",
          title,
          minutes,
          tss: estimateTss("gym", minutes),
          hard: false,
          environment: "indoor"
        });
      }
    }
  }

  if (!upcoming.length || !missed.length) return null;

  const doneGym = new Set(done.filter(x => x.sport === "gym").map(x => x.date)).size;
  const missedGym = missed.filter(x => x.sport === "gym").length;
  const upcomingGym = upcoming.filter(x => x.sport === "gym").length;
  const origGym = doneGym + missedGym + upcomingGym;
  const effGym = doneGym + upcomingGym;
  const splitChanged = (origGym >= 4 && effGym <= 3) || (origGym >= 5 && effGym <= 4);
  const missedMinutes = missed.reduce((sum, x) => sum + (Number(x.minutes) || 60), 0);

  if (!(missed.length >= 2 || splitChanged || missedMinutes >= 60)) return null;

  const signature = recalcSignature({ weekStart, missed, upcoming });
  const zone = readiness?.zone || "green";

  const missedBySport = {};
  for (const m of missed) missedBySport[m.sport] = (missedBySport[m.sport] || 0) + 1;
  const chips = [
    missedCountLabel(missed.length),
    ...["ride", "run", "swim", "gym"].filter(s => missedBySport[s]).map(s => missedChip(s, missedBySport[s]))
  ];

  const headline = missed.length === 1
    ? L("Tento týden vypadl 1 trénink.", "1 workout was missed this week.")
    : missed.length <= 4
      ? L(`Tento týden vypadly ${missed.length} tréninky.`, `${missed.length} workouts were missed this week.`)
      : L(`Tento týden vypadlo ${missed.length} tréninků.`, `${missed.length} workouts were missed this week.`);

  const missedEndurance = missed.filter(x => x.sport !== "gym");
  const origParts = [];
  if (origGym > 0) origParts.push(gymGenitivePhrase(origGym));
  if (missedBySport.ride) origParts.push(L(missedBySport.ride === 1 ? "kola" : "kol", missedBySport.ride === 1 ? "1 ride" : `${missedBySport.ride} rides`));
  if (missedBySport.run) origParts.push(L(missedBySport.run === 1 ? "běhu" : "běhů", missedBySport.run === 1 ? "1 run" : `${missedBySport.run} runs`));
  if (missedBySport.swim) origParts.push(L("plavání", "swim"));
  const remEndurance = upcoming.filter(x => x.sport !== "gym").length + done.filter(x => x.sport !== "gym").length;
  // Gym is named only when a gym day was missed: "Instead of 5 gym sessions and
  // 1 ride, only 5 gym sessions remain" compared a number with itself.
  const summary = origParts.length && missedGym > 0
    ? (effGym > 0 && remEndurance === 0 && missedEndurance.length > 0
      ? L(`Místo ${origParts.join(" a ")} zbývají v týdnu jen ${gymCountPhrase(effGym)}. Zbytek týdne můžeš přepočítat.`, `Instead of ${origParts.join(" and ")}, only ${gymCountPhrase(effGym)} remain this week. You can recalculate the rest.`)
      : L(`Místo ${origParts.join(" a ")} máš v týdnu ${gymCountPhrase(effGym)}${remEndurance ? L(" a vytrvalost", " and endurance") : ""}. Zbytek týdne můžeš přepočítat.`, `Instead of ${origParts.join(" and ")}, this week has ${gymCountPhrase(effGym)}${remEndurance ? " and endurance" : ""}. You can recalculate the rest.`))
    : L("Zbytek týdne můžeš podle vynechaných tréninků přepočítat.", "You can recalculate the rest of the week around the missed sessions.");

  let runRoom = runCap?.cap != null ? Math.max(0, Number(runCap.cap) - (Number(runCap.committed) || 0)) : Infinity;
  const runSingle = runCap?.single != null ? Number(runCap.single) : null;

  // 1) Volume mode: preserve focus/sport, increase minutes/volume when appropriate
  const volumeDays = upcoming.map(u => {
    const avail = prefs ? availabilityOn(prefs, u.date).minutes : null;
    const nextMinutes = volumeTargetMinutes(u.sport, u.minutes, avail, zone, runRoom, runSingle);
    if (u.sport === "run" && Number.isFinite(runRoom)) runRoom = Math.max(0, runRoom - Math.max(0, nextMinutes - u.minutes));
    const delta = nextMinutes - u.minutes;
    const nextTss = estimateTss(u.sport, nextMinutes, u.minutes, u.tss, u.hard ? "tempo" : "endurance");
    const split = u.sport === "gym" ? gymSplitFocus(u.title) : null;
    const note = zone === "red"
      ? L("Připravenost je v červené, délka zůstává.", "Readiness is red, keeping duration as planned.")
      : delta > 0
        ? (u.sport === "gym"
          ? L(`+${delta} min, doplněný objem stejné partie`, `+${delta} min, extra volume for the same focus`)
          : L(`+${delta} min, plynulé navýšení délky`, `+${delta} min, gradual duration increase`))
        : L("Délka už odpovídá dostupnému času.", "Duration already matches your available time.");

    return {
      id: u.id,
      date: u.date,
      sport: u.sport,
      eventId: u.eventId,
      from: { title: u.title, minutes: u.minutes, tss: u.tss },
      to: {
        title: u.title,
        minutes: nextMinutes,
        tss: nextTss,
        sport: u.sport,
        kind: u.sport === "gym" ? "gym" : (u.hard ? "tempo" : "endurance"),
        gymFocus: split === "upper" || split === "lower" ? split : null,
        gymSplit: split,
        weeklyGymDays: u.sport === "gym" ? origGym : null,
        environment: u.environment,
        note
      }
    };
  });

  // 2) Rethink mode: adapt gym split to effGym and offer missed endurance replacement
  let runRoomRethink = runCap?.cap != null ? Math.max(0, Number(runCap.cap) - (Number(runCap.committed) || 0)) : Infinity;
  const upcomingGyms = upcoming.filter(u => u.sport === "gym");
  const lastGymId = upcomingGyms.at(-1)?.id || null;
  const missedLegs = missed.some(m => m.sport === "gym" && /legs|nohy|beine|unterkörper|jambes|bas du corps|piernas|tren inferior|lower/i.test(m.title));
  const missedUpper = missed.some(m => m.sport === "gym" && /push|pull|upper|prsa|záda|drücken|poussée|empuje|ziehen|tirage|tracción|tirón|oberkörper|haut du corps|tren superior/i.test(m.title));
  const missedBack = missed.some(m => m.sport === "gym" && /pull|záda|ziehen|tirage|tracción|tirón/i.test(m.title));
  const missedEnduranceOption = missedEndurance.find(m => !upcoming.some(u => u.sport === m.sport)) || null;
  const hardDates = new Set([...done.filter(x => x.hard).map(x => x.date), ...upcoming.filter(x => x.hard).map(x => x.date)]);
  const missedHardBySport = new Set(missed.filter(m => m.sport !== "gym" && (m.hard || m.long)).map(m => m.sport));

  let gymIndex = 0;
  const rethinkDays = upcoming.map(u => {
    const avail = prefs ? availabilityOn(prefs, u.date).minutes : null;
    const nextMinutes = volumeTargetMinutes(u.sport, u.minutes, avail, zone, runRoomRethink, runSingle);

    if (u.sport === "gym") {
      const idx = gymIndex++;
      let title = u.title;
      let gymFocus = null;
      let weeklyGymDays = effGym;
      let note = L("Skladba upravená podle zbývajících dnů v týdnu.", "Session adjusted to the remaining days this week.");

      if (splitChanged || missedGym >= 1) {
        if (effGym <= 3) {
          const consecutiveTwo = upcomingGyms.length === 2 && shiftDate(upcomingGyms[0].date, 1) === upcomingGyms[1].date;
          if (consecutiveTwo) {
            if (idx === 0) {
              title = L("Horní polovina těla", "Upper Body");
              gymFocus = "upper";
              weeklyGymDays = 4;
              note = missedBack
                ? L("Spojí tlak i vynechaná záda do jednoho horního tréninku", "Combines push and missed back work into one upper session")
                : L(`Přizpůsobeno na ${effGym} posilovny v týdnu`, `Adapted for ${effGym} gym sessions this week`);
            } else {
              if (missedLegs && missedUpper) {
                title = L("Celé tělo (nohy a tah)", "Full Body (legs and pull)");
                gymFocus = null;
                weeklyGymDays = effGym;
                note = L(`Vyrovná týden při ${effGym} posilovnách místo ${origGym}`, `Balances the week across ${effGym} gym sessions instead of ${origGym}`);
              } else {
                title = L("Dolní polovina těla", "Lower Body");
                gymFocus = "lower";
                weeklyGymDays = 4;
                note = L(`Doplní nohy a střed těla při ${effGym} posilovnách`, `Covers legs and core across ${effGym} gym sessions`);
              }
            }
          } else {
            title = L("Celé tělo", "Full Body");
            gymFocus = null;
            weeklyGymDays = effGym;
            note = L(`Vyrovná týden při ${effGym} posilovnách místo ${origGym}`, `Balances the week across ${effGym} gym sessions instead of ${origGym}`);
          }
        } else if (effGym === 4) {
          const preferUpperFirst = missedUpper && !missedLegs;
          const isUpper = preferUpperFirst ? idx % 2 === 0 : (missedLegs && !missedUpper ? idx % 2 === 1 : idx % 2 === 0);
          title = isUpper ? L("Horní polovina těla", "Upper Body") : L("Dolní polovina těla", "Lower Body");
          gymFocus = isUpper ? "upper" : "lower";
          weeklyGymDays = 4;
          note = L("Rozdělení horní a dolní poloviny těla pro 4 posilovny.", "Upper/lower split matched to 4 gym sessions.");
        }
      }

      let alt = null;
      if (u.id === lastGymId && missedEnduranceOption && zone !== "red") {
        const altSport = missedEnduranceOption.sport;
        let altCap = avail != null && avail > 0 ? Math.min(avail, 120) : 120;
        // A run within the week's running cap and the longest single run.
        if (altSport === "run") altCap = Math.min(altCap, runSingle ?? Infinity, runRoomRethink);
        const altMinutes = Math.min(Math.max(30, round5(Math.min(altCap, Math.max(45, missedEnduranceOption.minutes || 60)))), Math.floor(altCap / 5) * 5);
        if (altMinutes >= 30) alt = {
          sport: altSport,
          kind: "endurance",
          environment: "outdoor",
          title: enduranceTitle(altSport, "endurance"),
          minutes: altMinutes,
          tss: estimateTss(altSport, altMinutes, null, null, "endurance"),
          note: L(`Doplní vynechaný trénink (${sportName(altSport).toLowerCase()}).`, `Makes up the missed ${sportName(altSport).toLowerCase()} session.`)
        };
      }

      return {
        id: u.id,
        date: u.date,
        sport: "gym",
        eventId: u.eventId,
        from: { title: u.title, minutes: u.minutes, tss: u.tss },
        to: {
          title,
          minutes: nextMinutes,
          tss: estimateTss("gym", nextMinutes),
          sport: "gym",
          kind: "gym",
          gymFocus,
          gymSplit: gymFocus,
          weeklyGymDays,
          environment: "indoor",
          note
        },
        ...(alt ? { alt } : {})
      };
    }

    // Upcoming endurance day
    if (u.sport === "run" && Number.isFinite(runRoomRethink)) runRoomRethink = Math.max(0, runRoomRethink - Math.max(0, nextMinutes - u.minutes));
    let kind = u.hard ? "tempo" : "endurance";
    let title = u.title;
    let note = nextMinutes > u.minutes
      ? L(`+${nextMinutes - u.minutes} min pro vyrovnání týdenního objemu`, `+${nextMinutes - u.minutes} min to balance weekly volume`)
      : L("Zůstává beze změny.", "Stays as planned.");

    const nearHard = [shiftDate(u.date, -1), u.date, shiftDate(u.date, 1)].some(d => hardDates.has(d));
    if (!u.hard && zone === "green" && missedHardBySport.has(u.sport) && !nearHard) {
      kind = "tempo";
      title = enduranceTitle(u.sport, "tempo");
      note = L("Zařazuje tempovou část za vynechaný klíčový trénink.", "Adds tempo work to replace a missed key session.");
      hardDates.add(u.date);
      missedHardBySport.delete(u.sport);
    }

    return {
      id: u.id,
      date: u.date,
      sport: u.sport,
      eventId: u.eventId,
      from: { title: u.title, minutes: u.minutes, tss: u.tss },
      to: {
        title,
        minutes: nextMinutes,
        tss: estimateTss(u.sport, nextMinutes, u.minutes, u.tss, kind),
        sport: u.sport,
        kind,
        gymFocus: null,
        gymSplit: null,
        weeklyGymDays: null,
        environment: u.environment,
        note
      }
    };
  });

  const modes = { volume: { days: volumeDays }, rethink: { days: rethinkDays } };
  return {
    weekStart,
    signature: `${signature}|v:${viewOf(modes)}`,
    missedCount: missed.length,
    headline,
    summary,
    chips,
    modes
  };
}

// ---- Stored state per week (pending/kept/applied + undo payload) ----

export async function ensureWeekRecalcTable(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS week_recalc_state (
    user_id INTEGER NOT NULL,
    week_start TEXT NOT NULL,
    signature TEXT NOT NULL,
    status TEXT NOT NULL,
    payload_json TEXT,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, week_start)
  )`).run();
}

export async function readWeekRecalcState(db, weekStart) {
  await ensureWeekRecalcTable(db);
  const row = await db.prepare("SELECT * FROM week_recalc_state WHERE user_id=? AND week_start=?").bind(db.userId, weekStart).first();
  if (!row) return null;
  let payload = null;
  try { payload = row.payload_json ? JSON.parse(row.payload_json) : null; } catch { payload = null; }
  return { weekStart: row.week_start, signature: row.signature, status: row.status, payload, raw: row.payload_json ?? null, updatedAt: row.updated_at || null };
}

export async function saveWeekRecalcState(db, { weekStart, signature, status, payload = null }) {
  await ensureWeekRecalcTable(db);
  await db.prepare(`INSERT INTO week_recalc_state(user_id,week_start,signature,status,payload_json) VALUES(?,?,?,?,?)
    ON CONFLICT(user_id,week_start) DO UPDATE SET signature=excluded.signature,status=excluded.status,payload_json=excluded.payload_json,updated_at=CURRENT_TIMESTAMP`)
    .bind(db.userId, weekStart, signature, status, payload == null ? null : JSON.stringify(payload)).run();
}

// An Apply's changes and backups added to the week's in one statement, after
// any an earlier Apply left (a half-done one, or a double tap running at the
// same time), so none is lost; an earlier state that is not "applied" (kept,
// or put back by Undo) is replaced.
export async function appendWeekRecalcApplied(db, { weekStart, signature, mode, applied = [], backups = [] }) {
  await ensureWeekRecalcTable(db);
  await db.prepare(`INSERT INTO week_recalc_state(user_id,week_start,signature,status,payload_json) VALUES(?,?,?,'applied',?)
    ON CONFLICT(user_id,week_start) DO UPDATE SET signature=excluded.signature,status='applied',updated_at=CURRENT_TIMESTAMP,
    payload_json=CASE WHEN week_recalc_state.status='applied' AND json_valid(week_recalc_state.payload_json)
      THEN json_object('mode',json_extract(excluded.payload_json,'$.mode'),'applied',json((SELECT json_group_array(json(value)) FROM (SELECT value FROM json_each(week_recalc_state.payload_json,'$.applied') UNION ALL SELECT value FROM json_each(excluded.payload_json,'$.applied')))),'backups',json((SELECT json_group_array(json(value)) FROM (SELECT value FROM json_each(week_recalc_state.payload_json,'$.backups') UNION ALL SELECT value FROM json_each(excluded.payload_json,'$.backups')))))
      ELSE excluded.payload_json END`)
    .bind(db.userId, weekStart, signature, JSON.stringify({ mode, applied, backups })).run();
}

// After Undo: what is left of the backups read (left), only if no Apply
// added to the week meanwhile; else its new items stay after them, so the
// days it changed can still be put back. A few tries, as each is one statement.
export async function settleWeekRecalcUndo(db, { weekStart, read, left }) {
  await ensureWeekRecalcTable(db);
  let before = read;
  for (let i = 0; i < 4 && before; i++) {
    const payload = left.length || before.added?.length ? JSON.stringify({ ...before.payload, backups: [...left, ...(before.added || [])], applied: before.payload?.applied || [] }) : null;
    const done = payload
      ? await db.prepare("UPDATE week_recalc_state SET payload_json=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND week_start=? AND status='applied' AND payload_json IS ?").bind(payload, db.userId, weekStart, before.raw).run()
      : await db.prepare("DELETE FROM week_recalc_state WHERE user_id=? AND week_start=? AND status='applied' AND payload_json IS ?").bind(db.userId, weekStart, before.raw).run();
    if (done?.meta?.changes) return;
    const now = await readWeekRecalcState(db, weekStart);
    if (now?.status !== 'applied') return;
    // What this Undo read (as read, before its steps were taken off): the
    // rest is another Apply's, wherever it stands in the list now.
    let read0 = [];
    try { read0 = JSON.parse(read.raw || 'null')?.backups || []; } catch { read0 = []; }
    const known = new Set(read0.map(b => JSON.stringify(b)));
    before = { ...now, added: (now.payload?.backups || []).filter(b => !known.has(JSON.stringify(b))) };
  }
}

export async function clearWeekRecalcState(db, weekStart) {
  await ensureWeekRecalcTable(db);
  await db.prepare("DELETE FROM week_recalc_state WHERE user_id=? AND week_start=?").bind(db.userId, weekStart).run();
}
