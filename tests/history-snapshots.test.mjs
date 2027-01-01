import assert from 'node:assert/strict';
import test from 'node:test';
import { clone, createNote, defaultProject, emptyEvent, example, History, validateProject } from '../src/model.js';

function fullChord() {
  const project = defaultProject();
  project.settings.stringCount = 12;
  const event = emptyEvent('chord', 96);
  event.notes = Array.from({ length: 12 }, (_, i) => createNote('s' + i, i));
  project.events = [event];
  project.selectedId = event.id;
  project.practice.ladder = { pool: 3, size: 2, kind: 'order', start: null, rank: 1 };
  return validateProject(project);
}

test('Editing nested settings, notes and progression choices cannot change an undo or redo snapshot', () => {
  const initial = fullChord(), before = structuredClone(initial);
  const history = new History(initial);
  const next = clone(initial);
  next.settings.practiceRanges[1].min = 2;
  next.events[0].notes[11].fret = 13;
  next.practice.ladder.rank = 4;
  const expected = structuredClone(next);
  history.commit(next);
  const old = history.past[0], saved = history.project;
  for (const detached of [initial, next]) {
    detached.settings.practiceRanges[1].min = 4;
    detached.events[0].notes[11].fret = 7;
    detached.practice.ladder.rank = 2;
  }
  assert.deepEqual(history.project, expected);
  history.undo();
  assert.equal(history.project, old, 'Passage state uses the exact snapshot as its key');
  assert.deepEqual(history.project, before);
  history.redo();
  assert.equal(history.project, saved);
  assert.deepEqual(history.project, expected);
});

test('Plain projects retain sparse arrays, aliases and optional data, and delegate uncommon fields to native cloning', () => {
  const project = fullChord();
  project.optional = undefined;
  project.alias = project.events[0].notes[8];
  project.extra = [1, , { marker: 'left' }];
  const copy = clone(project);
  assert.deepEqual(copy, structuredClone(project));
  assert.equal(copy.alias, copy.events[0].notes[8]);
  assert.notEqual(copy.alias, project.alias);
  assert.equal(1 in copy.extra, false);
  assert.ok(Object.hasOwn(copy, 'optional'));
  project.extension = new Map([['note', project.alias]]);
  assert.deepEqual(clone(project), structuredClone(project));
  const imported = JSON.parse(JSON.stringify(project));
  imported.extra = JSON.parse('{"__proto__":{"custom":true}}');
  const unusual = clone(imported);
  assert.ok(Object.hasOwn(unusual.extra, '__proto__'));
  assert.equal(unusual.extra.custom, undefined);
});

test('A failed commit preserves both stacks, redo identity and the eighty-edit limit', () => {
  const project = example('bass'), history = new History(project);
  for (let i = 0; i < 82; i++) history.commit({ ...project, title: String(i) });
  assert.equal(history.past.length, 80);
  assert.equal(history.past[0].title, '1');
  history.undo();
  const next = history.future[0], current = history.project;
  const past = history.past.slice();
  assert.throws(() => history.commit({ ...project, unsupported: () => {} }));
  assert.equal(history.project, current);
  assert.equal(history.future[0], next);
  assert.equal(history.past.length, past.length);
  assert.ok(past.every((entry, i) => history.past[i] === entry));
  history.redo();
  assert.equal(history.project, next);
  history.undo();
  history.commit(project);
  assert.equal(history.future.length, 0);
});

test('All twelve strings stay distinct and duplicate or malformed positions are rejected', () => {
  const project = fullChord();
  for (let i = 0; i < 12; i++) {
    const bad = clone(project);
    bad.events[0].notes[(i + 1) % 12].stringId = 's' + i;
    assert.throws(() => validateProject(bad), /one fret/);
  }
  for (const id of ['s00', 's12', 'S1', ['s1'], '', 1]) {
    const bad = clone(project);
    bad.events[0].notes[0].stringId = id;
    assert.throws(() => validateProject(bad), /outside/);
  }
});
