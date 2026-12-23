import test from 'node:test';
import assert from 'node:assert/strict';
import { warmupFor, ownRoutine, routineMoves, movementGuide } from '../src/stretching.js';
import { withLang } from '../src/lang.js';

const rows = (...parts) => parts.map(m => ['WORK', m]);
const days = Array.from({ length: 30 }, (_, i) => '2027-01-' + String(i + 1).padStart(2, '0'));
const over = (parts, options = {}) => new Set(days.flatMap(date => warmupFor(rows(...parts), m => m, { date, minutes: 10, ...options }).items.map(i => i.id)));

test('reverse lunges take turns on leg days, never on an upper day', () => {
  assert.ok(over(['quads', 'glutes']).has('reverse_lunge'));
  assert.ok(!over(['chest', 'back', 'shoulders']).has('reverse_lunge'));
});

test('a painful knee, hip, thigh, glute or ankle leaves the lunges out', () => {
  for (const area of ['knee', 'hip', 'thigh', 'glute', 'ankle']) assert.ok(!over(['quads', 'glutes'], { pain: [area] }).has('reverse_lunge'), area);
});

test('an easy walk is there for an own warm-up only', () => {
  assert.ok(!over(['quads', 'glutes', 'hamstrings', 'chest']).has('easy_walk'));
  assert.ok(routineMoves().warmup.some(m => m.id === 'easy_walk'));
  const own = withLang('en', () => ownRoutine('warmup', { id: 'a', name: 'Mine', items: [{ move: 'easy_walk' }, { move: 'reverse_lunge' }] }));
  assert.deepEqual(own.items.map(i => [i.id, i.name, i.seconds, i.sides]), [['easy_walk', 'Easy walk', 180, false], ['reverse_lunge', 'Reverse lunges', 45, true]]);
});

test('both show photos and steps in both languages', () => {
  for (const id of ['easy_walk', 'reverse_lunge']) for (const lang of ['cs', 'en']) {
    const guide = withLang(lang, () => movementGuide(id));
    assert.equal(guide.photos.length, 2);
    assert.ok(guide.steps.length >= 2);
  }
});
