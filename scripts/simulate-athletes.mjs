#!/usr/bin/env node
// One hundred invented athletes, twelve weeks of plans each, and a list of what makes no sense.
//   node scripts/simulate-athletes.mjs [--athletes 100] [--weeks 12] [--seed 1] [--only 3,17] [--out folder] [--no-food] [--start 2027-05-03] [--situations]
// Runs only the app's own functions on this computer: the network is blocked (a call stops the run), no AI,
// no real person's data. The same seed gives the same result. Twelve
// winter weeks by default (rides and runs indoors without a forecast); --start with a Monday in May gives summer. --situations: other people, each with one thing the hundred do not meet
// (injury, shifts, a race moved, a plan joined late, …), best with --weeks 16. Findings are candidates for a coach, not verdicts.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { availableParallelism } from "node:os";
import { mkdirSync, writeFileSync } from "node:fs";
import { cohort, situations, label } from "./athlete-sim/cohort.mjs";
import { RULES } from "./athlete-sim/checks.mjs";

if (!isMainThread) {
  let network = 0;
  globalThis.fetch = async () => { network++; throw new Error("The simulation has no network"); };
  const { simulate } = await import("./athlete-sim/simulate.mjs"), { check } = await import("./athlete-sim/checks.mjs");
  parentPort.on("message", async a => {
    if (!a) return parentPort.close();
    const sim = await simulate(a, workerData);
    parentPort.postMessage({ sim, findings: check(sim), network });
  });
  parentPort.postMessage({ ready: true });
} else {
  const arg = (name, fallback) => { const i = process.argv.indexOf("--" + name); return i < 0 ? fallback : process.argv[i + 1]; };
  const only = arg("only", "").split(",").filter(Boolean).map(Number), weeks = Number(arg("weeks", 12)), started = Date.now();
  const people = (process.argv.includes("--situations") ? situations(Number(arg("seed", 1))) : cohort(Number(arg("athletes", 100)), Number(arg("seed", 1)))).filter(a => !only.length || only.includes(a.id)), queue = [...people], results = [];
  let network = 0;
  await Promise.all(Array.from({ length: Math.min(4, availableParallelism(), people.length) }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { weeks, start: arg("start", undefined), calories: !process.argv.includes("--no-food") }, execArgv: ["--no-warnings"] });
    let calls = 0;
    worker.on("message", m => { if (m.sim) { results.push(m); calls = m.network; } worker.postMessage(queue.shift() || null); });
    worker.on("error", reject); worker.on("exit", () => { network += calls; resolve(); });
  })));
  results.sort((x, y) => x.sim.athlete.id - y.sim.athlete.id);
  const findings = results.flatMap(r => r.findings), names = Object.fromEntries(people.map(a => [a.id, label(a)]));
  const sessions = results.flatMap(r => r.sim.days.flatMap(d => d.sessions)).filter(s => s.minutes);
  const lines = [`${people.length} athletes, ${weeks} weeks, ${sessions.length} sessions, ${findings.length} findings, ${network} network calls, ${Math.round((Date.now() - started) / 1000)} s`, ""];
  for (const [rule, text] of Object.entries(RULES)) {
    const list = findings.filter(f => f.rule === rule); if (!list.length) continue;
    const who = new Set(list.map(f => f.athlete)); lines.push(`## ${rule}: ${text}`, `${list.length}×, ${who.size} athletes`);
    const seen = new Set(); for (const f of list) if (!seen.has(f.athlete) && seen.size < 6) { seen.add(f.athlete); lines.push(`- ${f.date} ${f.detail} [${names[f.athlete]}]`); }
    lines.push("");
  }
  console.log(lines.join("\n"));
  const out = arg("out", null);
  // One readable diary per athlete, so a coach can go through the weeks themselves.
  const diary = ({ athlete: a, prefs, startCtl, weeks: list, days }) => [`# ${label(a)}`, `${a.sex}, ${a.age} years, ${a.height} cm, ${a.weight} kg, FTP ${Math.round(a.ftpPerKg * a.weight)} W, threshold ${a.pace} s/km, CSS ${a.css} s/100 m, goal ${a.goal}, ${a.data ? "with a watch" : "no watch"}, equipment ${a.equipment}, starting CTL ${startCtl}`, `Days Mon–Sun: ${prefs.days.map(d => d.join("+") || "–").join(", ")}; free ${a.minutes.join("/")} min`,
    ...list.flatMap(w => ["", `## Week ${w.week} (${w.phase || "no plan phase"})${w.warnings.length ? ": " + w.warnings.join(" ") : ""}`, ...days.filter((d, i) => Math.floor(i / 7) === w.week - 1).map(d => `- ${d.date.slice(5)}${d.state ? " [" + d.state + "]" : ""} CTL ${d.ctl} TSB ${d.tsb}${d.kcal ? ", " + d.kcal.target + " kcal" : ""}: ` + (d.sessions.map(s => s.sport === "gym" ? `gym ${s.asked} → ${s.minutes} min ${s.name || "NO SESSION"} (${s.exercises.map(e => `${e.name} ${e.sets}×${e.reps} ${e.kg} kg`).join("; ")})${s.done === false ? " not done" : ""}` : `${s.sport} ${s.role}${s.planKind ? "/" + s.planKind : ""}: week shows ${s.chip} min ${w.items.find(x => x.date === d.date && x.sport === s.sport)?.label || ""} → workout ${s.minutes} min ${s.name}, TSS ${s.tss}, ${s.zone}${s.done ? "" : ", not done"}`).join(" | ") || "rest"))])].join("\n");
  if (out) { mkdirSync(out + "/athletes", { recursive: true }); for (const r of results) writeFileSync(`${out}/athletes/${String(r.sim.athlete.id).padStart(3, "0")}.md`, diary(r.sim)); writeFileSync(out + "/report.md", lines.join("\n")); writeFileSync(out + "/findings.json", JSON.stringify(findings, null, 1)); writeFileSync(out + "/runs.json", JSON.stringify(results.map(r => r.sim))); }
  if (network) process.exitCode = 1;
}
