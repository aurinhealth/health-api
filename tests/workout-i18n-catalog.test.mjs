import test from 'node:test';
import assert from 'node:assert/strict';
import * as cycling from '../src/cycling-workouts.js';
import * as running from '../src/running-workouts.js';
import { workoutEn } from '../src/workout-i18n.js';

// TF 667: "Předzávodní aktivace (60 min)" with steps "otvírák, svižně" in the
// English app. Every catalog workout reads English in English.
test('the English catalog has no Czech left in names, texts or step notes', () => {
  const catalog = [...Object.values(cycling), ...Object.values(running)].filter(Array.isArray).flat().filter(w => w?.name);
  const czech = /[áčďéěíňóřšťúůýž]|\b(lehce|volně|svižně|otvírák|klus|práh)\b/i;
  const left = new Set();
  for (const w of catalog) {
    const en = workoutEn(w);
    for (const key of ['name', 'description', 'cadence', 'source_name']) if (czech.test(en[key] || '')) left.add(en[key]);
    for (const m of String(en.structure_json || '').matchAll(/"note":"([^"]*)"/g)) if (czech.test(m[1])) left.add(m[1]);
  }
  assert.deepEqual([...left], []);
});
