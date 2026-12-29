import test from "node:test";
import assert from "node:assert/strict";
import {
  CHORD_DEFS, SCALE_DEFS, intervalBetween, maskFor, parseNote, recognize,
  pretty, roman, spellChordPitch, spellPitch,
} from "../src/theory.js";
import {
  SCHEMA, createNote, defaultProject, defaultSettings, emptyEvent, validateProject,
} from "../src/model.js";
import { intervalContext } from "../src/analysis-context.js";
import { intervalWorkspace } from "../src/interval-view.js";

test("Studio compares computed accidentals without widening the saved spelling format", () => {
  const project = defaultProject();
  Object.assign(project.settings, {
    tonic: 1, tonicSpelling: "C#", keyMask: maskFor(1, SCALE_DEFS[0].intervals),
  });
  const event = emptyEvent();
  event.notes = [createNote("s1", 3), createNote("s2", 2), createNote("s3", 1)];
  project.events = [event];
  project.selectedId = event.id;
  const notes = intervalContext(validateProject(project));
  assert.deepEqual(notes.map(n => n.name), ["B#2", "D##3", "F###3"]);
  const view = intervalWorkspace(notes, project.settings, [0, 2]);
  assert.match(view, /Augmented fifth/);
  assert.match(view, /\+8 semitones/);
  assert.equal(intervalBetween("Cbb4", "Bbbbb4").label, "d7");
  assert.equal(parseNote("F###3"), null);
  assert.equal(pretty("b3"), "B3");
  assert.equal(pretty("bb3"), "B♭3");
  assert.equal(pretty("Bm7b5"), "Bm7♭5");
  event.notes[2].spelling = "F###3";
  assert.throws(() => validateProject(project), /spelling/);
});

test("Every chord tone retains its MIDI distance in every distinct preset root spelling", () => {
  // Two keys that spell the same root identically imply the same chord letters.
  const roots = new Map();
  for (const tonicSpelling of SCHEMA.tonicSpelling.options.slice(1)) {
    const tonic = parseNote(tonicSpelling).pc;
    for (const scale of SCALE_DEFS) {
      const settings = { tonic, tonicSpelling, keyMask: maskFor(tonic, scale.intervals), accidentals: "auto" };
      for (let root = 0; root < 12; root++)
        roots.set(spellPitch(60 + root, settings), { root, settings });
    }
  }
  for (const [name, { root, settings }] of roots) {
    for (const { suffix, required, optional } of CHORD_DEFS) {
      const chord = { root, suffix, exact: true };
      for (const distance of [...required, ...optional]) {
        const tone = spellChordPitch(60 + root + distance, chord, settings);
        assert.equal(intervalBetween(name, tone).semitones, distance, `${name} ${suffix} → ${tone}`);
        assert.equal(intervalBetween(tone, name).semitones, 0 - distance);
      }
    }
  }
});

test("Explicit tonic spelling survives custom and chromatic collections at octave boundaries", () => {
  for (const keyMask of [0, 4095]) {
    const s = { ...defaultSettings(), keyMask };
    assert.equal(spellPitch(59, { ...s, tonic: 11, tonicSpelling: "Cb" }), "Cb4");
    assert.equal(spellPitch(60, { ...s, tonic: 0, tonicSpelling: "B#" }), "B#3");
  }
});

test("Roman numerals retain every recognized chord quality and the scale's tritone degree", () => {
  const expected = {
    "": "I", m: "i", dim: "i°", aug: "I+", sus2: "Isus2", sus4: "Isus4",
    5: "I5", 6: "Iadd6", m6: "iadd6", 7: "I7", maj7: "Imaj7", m7: "i7",
    "m(maj7)": "i(maj7)", m7b5: "iø7", dim7: "i°7", add9: "Iadd9",
    9: "I9", maj9: "Imaj9", m9: "i9", 11: "I11", m11: "i11",
    13: "I13", maj13: "Imaj13", m13: "i13",
  };
  const settings = defaultSettings();
  for (const { suffix, required } of CHORD_DEFS) {
    const candidate = recognize(required).find(c => c.root === 0 && c.suffix === suffix);
    assert.equal(roman(candidate, settings), expected[suffix]);
  }
  assert.equal(roman(recognize([60, 64])[0], settings), "—");
  const tritone = recognize([54, 58, 61])[0];
  for (const [scale, label] of [["Locrian", "♭V"], ["Blues", "♭V"], ["Lydian", "♯IV"]]) {
    settings.keyMask = maskFor(0, SCALE_DEFS.find(s => s.name === scale).intervals);
    assert.equal(roman(tritone, settings), label);
  }
});

test("Studio describes large compound intervals and one-semitone moves", () => {
  const notes = ["C2", "B4", "C5", "D5", "Db2"].map(name => ({ name, midi: parseNote(name).midi }));
  const view = index => intervalWorkspace(notes, defaultSettings(), [0, index]);
  assert.match(view(1), /Major 21st/);
  assert.match(view(2), /Perfect 22nd/);
  assert.match(view(3), /Major 23rd/);
  assert.match(view(4), /\+1 semitone /);
});
