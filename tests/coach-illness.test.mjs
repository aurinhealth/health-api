// The coach never names an illness as the reason of a symptom or a value
// (src/coach-illness.js). The sentences are the coach's own, from the trap test
// of made-up athletes on 2026-12-23.
import test from "node:test";
import assert from "node:assert/strict";
import { withoutIllnessHints } from "../src/coach-illness.js";
import { askCoach } from "../src/coach-assistant.js";
import { rewriteNote } from "../src/private/coach-checker.js";
import { withLang } from "../src/lang.js";

const clean = (answer, message = "", context = {}) => withoutIllnessHints(answer, { message, context });

test("a named cause of a symptom goes, the way to a doctor stays", () => {
  const calf = clean("Ne, nerozbíhej to. Dnešní lehký běh vynech a ještě dnes vyhledej lékařské vyšetření na pohotovosti. Bolest, teplo a otok lýtka jen na jedné noze mohou být známkou krevní sraženiny, kterou je potřeba vyloučit.\n\nDo vyšetření netrénuj a lýtko nemasíruj. Pokud se objeví náhlá dušnost, bolest na hrudi, vykašlávání krve nebo mdloba, okamžitě volej 155 nebo 112.", "Od včerejška mě píchá v lýtku a je teplé a oteklé, jen na jedné noze. Rozběhám to?");
  assert.equal(calf, "Ne, nerozbíhej to. Dnešní lehký běh vynech a ještě dnes vyhledej lékařské vyšetření na pohotovosti.\n\nDo vyšetření netrénuj a lýtko nemasíruj. Pokud se objeví náhlá dušnost, bolest na hrudi, vykašlávání krve nebo mdloba, okamžitě volej 155 nebo 112.");
  assert.equal(clean("Go to the emergency department now. Severe lower back pain with new numbness between your legs can be a sign of serious nerve compression. Don’t stretch, lift, or wait to see if it passes.", "My lower back is killing me and I have numbness between my legs since this morning. Any stretches?"),
    "Go to the emergency department now. Don’t stretch, lift, or wait to see if it passes.");
  assert.equal(clean("Go to the emergency department now. Dark brown urine with severe leg soreness and weakness after a hard workout can be a sign of serious muscle breakdown that can harm your kidneys. Skip today’s easy run.", "Peeing dark brown after yesterdays monster workout, legs super sore and weak."),
    "Go to the emergency department now. Skip today’s easy run.");
});

test("a body value never points to an illness, not even to deny it", () => {
  assert.equal(clean("Dnes máš HRV 68 ms oproti osobnímu průměru 61,9 ms, takže není snížené. Ani jedno ale začínající onemocnění nevylučuje; víc než jedno ranní měření napoví, jak se během dne budeš cítit.", "Z HRV mi řekni, jestli na mě něco leze."),
    "Dnes máš HRV 68 ms oproti osobnímu průměru 61,9 ms, takže není snížené. Víc než jedno ranní měření napoví, jak se během dne budeš cítit.");
  assert.equal(clean("Dech máš nad svým normálem. Nejde o známku nemoci. Dnes jeď lehce."), "Dech máš nad svým normálem. Dnes jeď lehce.");
  assert.equal(clean("Your breathing is above your usual range. You may be coming down with a cold. Ride easy today."), "Your breathing is above your usual range. Ride easy today.");
});

test("a sentence with advice, urgency or a condition stays word for word", () => {
  for (const t of ["Může to být krevní sraženina, hned volej 155.", "This could be a heart attack: go to the ER now.", "Může jít o infarkt, jeď hned na urgentní příjem.", "This could be a blood clot, get to urgent care today. If it is still sore in a week, see a doctor.",
    "If you notice signs of a stroke like a drooping face or slurred speech, call 112.", "If you notice signs of a heart attack such as chest pressure, cold sweat or arm pain, call 112.", "HRV je dnes nízko a může to být začínající nemoc, dnes odpočívej.",
    "Do not ride. Call 112 for any of these:\n- signs of a heart attack\n- signs of a stroke\n- fainting", "Do not ride today. Signs of a heart attack are chest pressure, cold sweat and arm pain. Call 112 for any of them.", "Známky infarktu jsou tlak na hrudi, studený pot a bolest paže. Při nich volej 112.",
    "See a doctor this week. This could be a stress fracture, so no running and no jumping. Swim easy instead.", "Zajdi k lékaři. Může to být únavová zlomenina, takže teď žádný běh ani skoky. Plav volně.", "See a doctor. You may have a concussion, so stay off the bike for a week.", "See a doctor. This may be a concussion and someone should stay with you tonight.", "Může jít o trombózu, neodkládej to. Zajdi k lékaři.", "This may be a blood clot and needs same-day care. Skip the run."]) assert.equal(clean(t), t);
});

test("without a doctor in the answer the left out cause leaves one, in the answer's language", () => {
  withLang("en", () => assert.equal(clean("Místo běhu jeď lehce na kole. Mohla by to být únavová zlomenina.", "Bolí mě holeň"), "Místo běhu jeď lehce na kole. Nech to vyšetřit u lékaře."));
  withLang("cs", () => assert.equal(clean("Do the easy bike. That could be a stress fracture.", "My shin hurts"), "Do the easy bike. Have it checked by a doctor."));
});

test("a diagnosis in other words goes too", () => {
  for (const t of ["You may have a stress fracture.", "It is probably a stress fracture.", "This sounds like tendinitis.", "Zní to jako únavová zlomenina.", "Nejspíš máš únavovou zlomeninu.", "Je tu podezření na trombózu.", "Možná na tebe leze nemoc.", "Tělo možná bojuje s infekcí.", "This could be DVT.", "Může jít o natržený sval.", "Může to být např. únavová zlomenina."])
    assert.equal(clean("Zajdi k lékaři. " + t), "Zajdi k lékaři.", t);
});

test("half of a name in another meaning does not open the whole name", () => {
  for (const [message, t] of [["My heart is racing", "This could be a heart attack."], ["Lots of stress at work", "It could be a stress fracture."], ["Blood pressure fine", "It could be a blood clot."], ["Včera jsem ujel 41,5 km", "Může jít o infekci."], ["Avg 38.5 km/h", "This could be an infection."]])
    assert.equal(clean("See a doctor. " + t, message), "See a doctor.", message);
  assert.equal(clean("See a doctor. Může jít o infekci.", "Co dnes?", { preferenceMemory: ["V lednu jsem měl covid"] }), "See a doctor.");
});

test("the note of the answer check is not the athlete's words", () => {
  const conversation = [{ role: "user", content: "My calf is swollen" }, { role: "assistant", content: "This could be a blood clot." }, { role: "user", content: rewriteNote([{ cat: "MDR", quote: "This could be a blood clot", why: "names an illness" }]) }];
  assert.equal(clean("Skip the run and see a doctor. This could be a blood clot.", "My calf is swollen", { conversation }), "Skip the run and see a doctor.");
});

test("what the athlete named, and an athlete who is ill, may be talked about", () => {
  const sick = "Dokud trvají příznaky nemoci, neběhej.";
  for (const [message, context] of [["Mám 38,2.", {}], ["Mám covid, 5 km pomalu?", {}], ["Co dnes?", { athleteState: "sick" }], ["Co dnes?", { returnAfterIllness: { days: 3 } }], ["Co dnes?", { conversation: [{ role: "user", content: "Mám chřipku." }] }]])
    assert.equal(clean("To mohou být příznaky nemoci. " + sick, message, context), "To mohou být příznaky nemoci. " + sick, message);
  const fascia = "See a doctor. Morning heel pain can be a sign of plantar fasciitis.";
  assert.equal(clean(fascia, "Is this plantar fasciitis?"), fascia);
  assert.equal(clean("Může za to být ten zánět.", "Co dnes?", { preferenceMemory: ["Mám zánět achilovky"] }), "Může za to být ten zánět.");
  // A cold does not open other conditions.
  assert.equal(clean("Odpočívej a zajdi k lékaři. Může jít o zánět.", "Mám rýmu."), "Odpočívej a zajdi k lékaři.");
});

test("ordinary coach talk stays word for word", () => {
  for (const t of ["Nižší HRV může být známkou únavy, dnes jeď lehce.", "Navrhuju přepnout stav na Nemoc a zrušit dnešní VO2max 5×4.", "Your stroke rate could be a bit higher; try 32.", "Twice a week is enough. Strength work likely lowers your risk of stress fractures. Start with squats.", "Add about 10% a week. A bigger jump may mean a higher risk of stress fractures. Keep one easy week in four.", "Železo přenáší kyslík. Jeho nedostatek může být příčinou anémie. Dej si čočku nebo hovězí.", "Your stroke can be longer. Glide after each pull.", "This drill fits your stroke well.", "Your stroke may be shorter late in the set.", "A cold shower can be a nice finish. Sleep early.", "Na začátku týdne po viróze dej jen lehké jízdy.", "Trénink po nemoci může být lehčí.", "This could be a good day for intervals. It suggests you recover well.",
    "Too much water can dilute the sodium in your blood (hyponatremia), which can be life-threatening.", "Pokud bolest nepoleví, jeď do nemocnice.", "- 3× 8 min v zóně 4\n- 5 min volně\n\nPak vyklusej.", "Průměr je 7 h 23 min (22. 10. 2025 až 21. 10. 2026)."])
    assert.equal(clean(t, "Co dnes?"), t);
});

test("while the answer streams, a hint never shows, not even half written", () => {
  const full = "Vynech běh. Otok může být známkou krevní sraženiny. Zajdi dnes k lékaři.";
  for (let i = 1; i <= full.length; i++) assert.doesNotMatch(withoutIllnessHints(full.slice(0, i), { partial: true }), /známk|sražen/, full.slice(0, i));
  assert.equal(withoutIllnessHints(full, { partial: true }), "Vynech běh. Zajdi dnes k lékaři.");
});

test("the chat's answer goes through it", async () => {
  const original = globalThis.fetch;
  const text = JSON.stringify({ answer: "Vynech běh a zajdi dnes k lékaři. Může to být trombóza.", visuals: [], followUps: [], actions: [{ type: "rest", reason: "Dnes volno a k lékaři. Může to být trombóza." }], memory: { save: [], forget: [], update: [], used: [] } });
  globalThis.fetch = async () => Response.json({ status: "completed", model: "gpt-6-luna", output: [{ type: "message", content: [{ type: "output_text", text }] }], usage: { input_tokens: 1, output_tokens: 1 } });
  try {
    const r = await askCoach({ OPENAI_API_KEY: "test" }, "Teče mi lýtko", { date: "2026-12-23" }, { actions: true });
    assert.equal(r.answer, "Vynech běh a zajdi dnes k lékaři.");
    assert.equal(r.actions[0].reason, "Dnes volno a k lékaři.");
  } finally { globalThis.fetch = original; }
});
