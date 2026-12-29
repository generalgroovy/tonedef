import test from "node:test";
import assert from "node:assert/strict";
import {
  createNote, defaultProject, emptyEvent, midiOf, reconcileInstrument, validateProject,
} from "../src/model.js";

function chordProject(open, frets) {
  const project = defaultProject();
  project.settings.stringCount = open.length;
  open.forEach((midi, i) => { project.settings[`open${i}`] = midi; });
  const event = emptyEvent();
  event.notes = frets.map((fret, i) => createNote(`s${i}`, fret));
  project.events = [event];
  project.selectedId = event.id;
  return validateProject(project);
}

test("A flexible pitch yields the only playable string to its neighbor in either entry order", () => {
  const p = chordProject([38, 43], [9, 0]);
  const settings = { ...p.settings, open0: 40, open1: 45 };
  const [b, g] = p.events[0].notes;
  for (const order of [[b, g], [g, b]]) {
    p.events[0].notes = order;
    const before = structuredClone(p);
    const result = reconcileInstrument(p, settings, "pitches");
    const notes = result.events[0].notes;
    assert.deepEqual(notes.map(n => n.id), order.map(n => n.id));
    assert.deepEqual(notes.find(n => n.id === b.id), { ...b, stringId: "s1", fret: 2 });
    assert.deepEqual(notes.find(n => n.id === g.id), { ...g, stringId: "s0", fret: 3 });
    assert.deepEqual(p, before);
  }
});

test("The best fingering agrees with brute force across tunings, capos and impossible chords", () => {
  const p = chordProject([40, 41, 42], [0, 1, 2]);
  const old = p.events[0].notes;
  const pitches = old.map(n => midiOf(n, p.settings));
  const permutations = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const cost = notes => [
    notes.reduce((sum, n, i) => sum + Math.abs(n.fret - old[i].fret), 0),
    notes.filter((n, i) => n.stringId !== old[i].stringId).length,
  ];
  const tuning = [37, 39, 40, 42, 44];
  let possible = 0, impossible = 0;
  for (const open0 of tuning) for (const open1 of tuning)
    for (const open2 of tuning) for (const capo of [0, 1]) {
      const settings = { ...p.settings, open0, open1, open2, capo, fretCount: 5, fretMax: 5 };
      const alternatives = permutations.map(strings =>
        strings.map((s, i) => ({ stringId: `s${s}`, fret: pitches[i] - settings[`open${s}`] })))
        .filter(notes => notes.every(n => n.fret >= capo && n.fret <= 5))
        .map(cost).sort(([a, b], [c, d]) => a - c || b - d);
      if (!alternatives.length) {
        impossible++;
        assert.throws(() => reconcileInstrument(p, settings, "pitches"), /Cannot preserve/);
      } else {
        possible++;
        const [event] = reconcileInstrument(p, settings, "pitches").events;
        assert.deepEqual(event.notes.map(n => midiOf(n, settings)), pitches);
        assert.deepEqual(cost(event.notes), alternatives[0]);
      }
    }
  assert.ok(possible > 0 && impossible > 0);
});

test("A twelve-string unison keeps all voices and ignores generation-only filters", () => {
  const p = chordProject(Array(12).fill(40), Array(12).fill(0));
  const settings = { ...p.settings, lowPitch: 80, enabled0: false, capo: 1 };
  for (let i = 0; i < 12; i++) settings[`open${i}`] = 39;
  const result = reconcileInstrument(p, settings, "pitches");
  assert.deepEqual(result.events[0].notes, p.events[0].notes.map(n => ({ ...n, fret: 1 })));
});

test("Retuning preserves user interpretations and spelling exactly while the pitches survive", () => {
  const p = chordProject([45, 50, 55, 59], [3, 2, 0, 10]);
  const event = p.events[0];
  event.interpretation = "9:m7"; // A minor seventh over C, also interpretable as C6.
  event.notes[0].spelling = "B#2";
  event.notes[1].spelling = "Fb3";
  const settings = { ...p.settings, open0: 43 };
  const moved = reconcileInstrument(p, settings, "pitches").events[0];
  assert.equal(moved.interpretation, event.interpretation);
  assert.deepEqual(moved.notes[0], { ...event.notes[0], fret: 5 });
  const retuned = reconcileInstrument(p, settings, "positions").events[0];
  assert.equal(retuned.interpretation, null);
  assert.equal(retuned.notes[0].spelling, undefined);
  assert.equal(retuned.notes[1].spelling, "Fb3");

  event.locked = true;
  const before = structuredClone(p);
  for (const policy of ["pitches", "positions"]) {
    const unaffected = reconcileInstrument(p, { ...p.settings, fretMax: 9 }, policy);
    assert.deepEqual(unaffected.events[0], event);
    for (const change of [settings, { ...p.settings, capo: 1 }, { ...p.settings, stringCount: 3 }])
      assert.throws(() => reconcileInstrument(p, change, policy), /locked/);
  }
  assert.deepEqual(p, before);
});
