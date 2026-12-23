import test from 'node:test';
import assert from 'node:assert/strict';
import { plannedStrain, proposalStrain } from '../src/app-training.js';

test('a proposed workout has the strain the Training card gives it once planned', () => {
  assert.equal(proposalStrain({ sport: 'ride', minutes: 60 }, { target_load: 62 }), plannedStrain(62));
  assert.equal(proposalStrain({ sport: 'ride', minutes: 60 }, undefined), null, 'no load, no number');
  const short = proposalStrain({ sport: 'gym', minutes: 30 }), long = proposalStrain({ sport: 'gym', minutes: 75 });
  assert.ok(short > 0 && long > short, `${short} < ${long}`);
});
