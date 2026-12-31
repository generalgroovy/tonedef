import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, createNote, defaultProject, emptyEvent, importProject } from '../src/model.js';
import { finishSession, checkSession, reviewTargets, resumeSession } from '../src/practice-journal.js';
import { freshPracticeSession, practiceIdentity, practiceSessionStep } from '../src/practice-coach.js';

function pattern() {
  const p = defaultProject();
  const e = emptyEvent('chord', 96);
  e.notes = [createNote('s1', 3), createNote('s2', 2)];
  e.picking = 'alternate';
  p.events = [emptyEvent('rest', 96), e];
  p.selectedId = p.events[0].id;
  return p;
}
const range = { min: 2, max: 2 };
function record(p, ratings, time = 100) {
  let session = practiceSessionStep(freshPracticeSession(), 'start', 70);
  for (const [action, tempo] of ratings) session = practiceSessionStep(session, action, tempo);
  return finishSession(p, range, { ...session, startTempo: 70 }, 12, '  Even pulse   ', time);
}

test('A check captures an independent snapshot and reopens the last rated tempo with its first step selected', () => {
  const p = pattern(), original = clone(p);
  const entry = record(p, [['retry', 70], ['clean', 65]]);
  assert.deepEqual(p, original);
  assert.equal(entry.startTempo, 70);
  assert.equal(entry.elapsedSeconds, 12);
  assert.equal(entry.note, 'Even pulse');
  assert.equal(entry.project.version, 2);
  p.events.length = 0;
  assert.deepEqual(entry.project, original);
  const resumed = resumeSession(entry);
  assert.equal(resumed.project.settings.tempo, 65);
  assert.equal(resumed.project.selectedId, original.events[1].id);
  assert.equal(resumed.project.events.length, 2);
  assert.equal(resumeSession(entry, 70).project.settings.tempo, 70);
  resumed.project.events.length = 0;
  resumed.range.min = 1;
  assert.deepEqual(entry.project, original);
  assert.deepEqual(entry.range, range);
  assert.throws(() => resumeSession(entry, 60), /never rated/);
});

test('Latest self-rating resolves the same passage and speed regardless of title, IDs, filter choices or save order', () => {
  const a = record(pattern(), [['retry', 70], ['clean', 65], ['retry', 65]]);
  const b = pattern();
  b.title = 'Renamed';
  b.events[1].notes.reverse();
  b.settings.enabled0 = false;
  const slower = record(b, [['clean', 65]], 101);
  assert.deepEqual(reviewTargets([a, slower]), [{ entry: a, tempo: 70 }]);
  assert.deepEqual(reviewTargets([a, slower, record(b, [['clean', 70]], 102)]), []);
  const faster = record(b, [['retry', 75], ['clean', 75]], 103);
  assert.deepEqual(reviewTargets([faster]), []);
  assert.equal(a.attempts.length, 3);
});

test('Alternate stroke parity, fretboard positions, tuning and duration distinguish review targets', () => {
  const p = pattern();
  const a = record(p, [['retry', 60]]);
  const b = record(p, [['clean', 60]], 102);
  b.project.events.shift();
  b.project.selectedId = b.project.events[0].id;
  b.range = { min: 1, max: 1 };
  assert.deepEqual(reviewTargets([b, a]), [{ entry: a, tempo: 60 }]);
  b.project.events[0].picking = 'up';
  assert.deepEqual(reviewTargets([b, a]), []);
  for (const edit of [n => n.events[1].duration++, n => n.settings.open2++, n => n.events[1].notes[0].fret++]) {
    const next = clone(p);
    edit(next);
    assert.notEqual(practiceIdentity(next), practiceIdentity(p));
    assert.equal(reviewTargets([record(next, [['clean', 60]], 103), a]).length, 1);
  }
});

test('Reject empty, corrupt or unplayable sessions and coercible physical string IDs before use', () => {
  const p = pattern(), good = record(p, [['retry', 70]]);
  for (const change of [
    e => e.version++, e => e.id = '7', e => e.range.max++, e => e.range = { min: 1, max: 1 },
    e => e.attempts = [], e => e.attempts = Array(1), e => e.attempts[0].tempo = 0,
    e => e.attempts[0].rating = 'almost', e => e.note = 'a'.repeat(241), e => e.elapsedSeconds = -1,
    e => e.finishedAt = Infinity, e => e.project.events[1].notes[0].stringId = ['s1'],
  ]) {
    const bad = clone(good);
    change(bad);
    assert.throws(() => checkSession(bad));
  }
  assert.throws(() => record(p, []), /Rate a pass/);
  p.events[1].notes[0].stringId = ['s1'];
  assert.throws(() => importProject(JSON.stringify(p)), /outside/);
});
