import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, FOCUS_GROUPS, fitsEquipment, generateStrengthPlan } from '../src/strength-generator.js';
import { techniqueFor } from '../src/exercise-technique.js';
import { gymAlternatives } from '../src/gym-catalog.js';
import { routineMoves } from '../src/stretching.js';
import { withLang } from '../src/lang.js';

test('each selectable body part has a home plan with no equipment', () => {
  const trainingSetup = { equipment: 'bodyweight', stations: [], experience: 'beginner', cardio: 'none' };
  const ctx = { date: '2026-12-10', trainingSetup, strength: { recentCompletedSets: [] },
    cycling: { recentActivities: [], plannedWorkouts: [] }, recovery: {} };
  for (const [group, focus] of Object.entries(FOCUS_GROUPS)) {
    const plan = generateStrengthPlan(ctx, { durationMinutes: 45, focusMuscles: [group] });
    const work = plan.rows.filter(r => r[0] === 'WORK').map(r => r[1]);
    assert.ok(work.some(n => focus.exercises.includes(n)), group);
    for (const n of work) assert.ok(fitsEquipment(n, 'bodyweight'), n);
  }
});

test('beginners can swap demanding movements and Nordic curls require foot support', () => {
  assert.equal(fitsEquipment('Nordic Hamstring Curl', 'bodyweight'), false);
  assert.ok(fitsEquipment('Nordic Hamstring Curl', { equipment: 'custom', stations: ['nordic_anchor'] }));
  for (const [from, to] of [
    ['Pull-up', 'Prone Lat Pulldown'], ['DB Bulgarian Split Squat', 'Bodyweight Split Squat'],
    ['Push-up', 'Wall Push-Up'], ['Dips', 'Close-Grip Wall Push-Up'], ['Nordic Hamstring Curl', 'Hamstring Bridge']
  ]) {
    const options = gymAlternatives(from, [], [], {}, n => fitsEquipment(n, 'bodyweight'), { experience: 'beginner' });
    assert.equal(options[0]?.name, to, from);
  }
});

test('both languages have instructions and the catalog has valid visual references', () => {
  const visual = (photos, video) => photos?.length >= 2 || /^[\w-]{11}$/.test(video || '');
  for (const lang of ['cs', 'en']) withLang(lang, () => {
    for (const n of Object.keys(EXERCISES)) {
      const t = techniqueFor(n);
      assert.ok(t.steps?.length && visual(t.photos, t.video?.id), lang + ' ' + n);
    }
    for (const moves of Object.values(routineMoves())) {
      assert.equal(new Set(moves.map(m => m.id)).size, moves.length);
      for (const m of moves) {
        assert.ok(m.name && m.seconds > 0, m.id);
        if (m.id !== 'band_single_arm_overhead_press') assert.ok(visual(m.photos, m.video), m.id);
      }
    }
  });
});
