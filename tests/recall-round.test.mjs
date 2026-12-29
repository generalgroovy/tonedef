import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultProject, emptyEvent, createNote } from '../src/model.js';
import { newRound, recordAttempt, advanceRound, recallTargets, judgeRecall } from '../src/recall-round.js';

test('single string questions only offer answers on the enabled, visible neck including capo gaps', () => {
  const p = defaultProject();
  Object.assign(p.settings, { capo: 1, fretMin: 5, fretMax: 9, leftHanded: true, enabled4: false });
  const original = structuredClone(p);
  for (const kind of ['notes', 'intervals', 'ear']) {
    assert.equal(recallTargets(p, kind, { stringId: 's4' }).targets.length, 0);
    const { targets } = recallTargets(p, kind, { stringId: 's5' });
    const frets = targets.flatMap(t => t.positions.map(pos => pos.fret)).sort((a,b) => a-b);
    assert.deepEqual(frets, [1, 5, 7, 8]);
    for (const target of targets) {
      for (const pos of target.positions) {
        assert.equal(pos.stringId, 's5');
        assert.equal(pos.midi, p.settings.open5 + pos.fret);
        assert.ok(judgeRecall(target, pos.midi));
      }
    }
  }
  assert.deepEqual(p, original);
});

test('passage recall skips rests and unrelated chords, keeps exact pitches and original step numbers', () => {
  const p = defaultProject();
  const note = fret => ({ ...emptyEvent('melody'), notes: [createNote('s1', fret)] });
  p.events = [{ ...emptyEvent(), notes: [createNote('s2', 2), createNote('s3', 0)] },
    note(3), emptyEvent('rest'), note(3), note(5)];
  const range = { min: 2, max: 4 };
  assert.deepEqual(recallTargets(p, 'melody').targets, []);
  const { targets } = recallTargets(p, 'melody', { range, stringId: 's5' });
  assert.deepEqual(targets.map(t => [t.step, t.midi]), [[2,48],[4,48]]);
  assert.ok(targets[0].positions.every(pos => pos.midi === 48));
  assert.ok(targets[0].positions.some(pos => pos.stringId === 's1'));
  assert.ok(!judgeRecall(targets[0], 60));
  assert.equal(recallTargets(p, 'melody', { range: { min: 3, max: 3 } }).targets.length, 0);
});

test('missed steps and hints enter a separate review in order, never double score or change the full round', () => {
  const targets = [{ step: 2 }, { step: 4 }, { step: 5 }];
  let round = newRound(targets);
  assert.equal(advanceRound(round), round);
  for (const step of targets) {
    if (step.step !== 4) round = recordAttempt(recordAttempt(round, false), false);
    round = recordAttempt(round, true);
    assert.equal(recordAttempt(round, true), round);
    round = advanceRound(round);
  }
  assert.equal(round.solved, 3);
  assert.deepEqual(round.missed, [targets[0], targets[2]]);
  let review = newRound(round.missed, true);
  review = recordAttempt(advanceRound(recordAttempt(review, true)), true);
  assert.equal(review.solved, 2);
  assert.deepEqual(review.missed, []);
  assert.equal(round.missed.length, 2);
});
