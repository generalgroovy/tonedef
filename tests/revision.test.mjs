import assert from 'node:assert/strict';
import test from 'node:test';
import { clone, createNote, defaultProject, emptyEvent } from '../src/model.js';
import { finishSession, practiceJournal, SESSION_LIMIT } from '../src/practice-journal.js';
import { makeReviewSet, questionStore, reviewOnNeck } from '../src/review-sets.js';
import { recallTargets } from '../src/recall-round.js';

function pattern() {
  const p = defaultProject();
  const note = fret => ({ ...emptyEvent('melody', 96), notes: [createNote('s1', fret)] });
  p.events = [note(3), emptyEvent('rest', 96), note(3), note(5)];
  p.selectedId = p.events[0].id;
  p.title = 'Only inside the self-check';
  return p;
}

function saved() {
  return finishSession(pattern(), { min: 1, max: 3 }, {
    active: true, startTempo: 75, attempts: [{ tempo: 75, rating: 'retry' }],
  }, 24, 'A private note', 100);
}

test('1.15 archives restore without trusting local keys or object property order', () => {
  const a = { ...saved(), id: 2 };
  const b = { ...a, id: 1, note: 'Another result' };
  const c = Object.fromEntries(Object.entries({ ...a, id: 77 }).reverse());
  c.project = Object.fromEntries(Object.entries(a.project).reverse());
  const text = JSON.stringify({ format: 'tonedef.history.v1', sessions: [a, b, c, b] });
  const rows = practiceJournal.readArchive(text);
  assert.ok(rows.every(row => !Object.hasOwn(row, 'id')));
  const original = clone(rows);
  const local = [{ ...a, id: 1 }];
  const { additions, duplicates } = practiceJournal.preview(local, rows);
  assert.equal(duplicates, 3);
  assert.equal(additions.length, 1);
  assert.equal(additions[0].note, b.note);
  assert.deepEqual(rows, original);
  assert.deepEqual(local, [{ ...a, id: 1 }]);
  assert.equal(practiceJournal.preview([...local, ...additions], rows).additions.length, 0);
});

test('Reject a broken file, unsupported format, invalid nested project or invalid attempt as one unit', () => {
  const good = saved(), before = clone(good);
  for (const bad of ['{', 'null', '[]', '{}', JSON.stringify(good), practiceJournal.archive([]),
    practiceJournal.archive(Array(SESSION_LIMIT + 1).fill({})), questionStore.archive([{}])])
    assert.throws(() => practiceJournal.readArchive(bad));
  for (const edit of [n => n.id = '0', n => n.version++, n => n.range.max = 7,
    n => n.project.events[0].notes[0].fret = 100, n => n.project.randomize = null,
    n => n.attempts = [{ rating: 'retry', tempo: 0 }], n => n.attempts = [null]]) {
    const bad = clone(good);
    edit(bad);
    assert.throws(() => practiceJournal.readArchive(practiceJournal.archive([good, bad])), /Item 2/);
  }
  assert.deepEqual(good, before);
});

test('Capacity includes damaged local entries, never evicts and allows duplicate reimport at capacity', () => {
  const a = saved(), b = { ...a, note: 'New note' };
  const local = Array(SESSION_LIMIT - 1).fill(null).concat(a);
  assert.equal(practiceJournal.preview(local, [a]).additions.length, 0);
  assert.throws(() => practiceJournal.preview(local, [a, b]), /full/);
  assert.equal(local.length, SESSION_LIMIT);
  assert.equal(local.at(-1), a);
});

test('Saved melody review retains exact pitches and original step numbers on a new neck without project data', () => {
  const p = pattern(), old = clone(p);
  const missed = recallTargets(p, 'melody').targets.slice(0, 2);
  const row = makeReviewSet('melody', '', p.settings, missed);
  const text = questionStore.archive([row]);
  assert.ok(!text.includes(p.title) && !text.includes('positions') && !text.includes('events'));
  assert.deepEqual(p, old);
  const [restored] = questionStore.readArchive(text);
  const current = defaultProject();
  Object.assign(current.settings, { enabled1: false, keyMask: 0, tonic: 10 });
  const snapshot = clone(current);
  const { targets } = reviewOnNeck(restored, current.settings);
  assert.deepEqual(targets.map(t => [t.step, t.midi, t.exact]), [[1, 48, true], [3, 48, true]]);
  assert.ok(targets.every(t => t.positions.every(n => n.stringId !== 's1' && n.midi === 48)));
  assert.deepEqual(current, snapshot);
  current.settings.enabled0 = false;
  assert.throws(() => reviewOnNeck(restored, current.settings), /out of reach/);
});

test('Note, interval and ear sets retain their key, spelling, display string and octave rules', () => {
  const p = pattern();
  Object.assign(p.settings, { keyMask: 4095, tonic: 1, tonicSpelling: 'Db' });
  for (const kind of ['notes', 'intervals', 'ear']) {
    const missed = recallTargets(p, kind, { stringId: 's3' }).targets.slice(0, 3);
    const row = makeReviewSet(kind, 's3', p.settings, missed);
    assert.equal(row.string, 3);
    assert.equal(row.key.tonicSpelling, 'Db');
    const changed = defaultProject().settings;
    Object.assign(changed, { stringCount: 4, keyMask: 0, tonic: 5, capo: 1, fretMax: 16 });
    const { targets, stringId } = reviewOnNeck(row, changed);
    assert.equal(stringId, 's1');
    assert.deepEqual(targets.map(t => t.interval), missed.map(t => t.interval));
    assert.deepEqual(targets.map(t => t.midi), missed.map(t => t.midi));
    assert.ok(targets.every(t => !t.exact && t.positions.every(n => n.stringId === 's1' && n.fret >= 1)));
    if (kind === 'ear') assert.throws(() => reviewOnNeck(row, { ...changed, volume: 0 }), /sound/);
    assert.throws(() => reviewOnNeck(row, { ...changed, stringCount: 2 }), /needs string 3/);
    assert.throws(() => reviewOnNeck(row, { ...changed, enabled1: false }), /needs string 3/);
  }
});

test('Question archives reject spoofed answers and de-duplicate the same set saved on another day', () => {
  const p = pattern();
  const row = makeReviewSet('melody', '', p.settings, recallTargets(p, 'melody').targets);
  const later = { ...row, finishedAt: row.finishedAt + 1 };
  assert.equal(questionStore.preview([row], [later]).duplicates, 1);
  for (const change of [r => r.version++, r => r.kind = 'constructor', r => r.string = 1, r => r.questions = [],
    r => r.questions[0].midi = 128, r => r.questions[1].step = 1, r => r.key.tonicSpelling = '<bad>',
    r => r.key.tonicSpelling = 'B', r => r.key.accidentals = [], r => r.key.tonic = -1]) {
    const bad = clone(row);
    change(bad);
    assert.throws(() => questionStore.readArchive(questionStore.archive([row, bad])), /Item 2/);
  }
  const int = makeReviewSet('intervals', '', p.settings, recallTargets(p, 'intervals').targets);
  int.questions[0].midi += 12;
  assert.throws(() => reviewOnNeck(int, p.settings));
});
