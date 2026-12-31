import test from "node:test";
import assert from "node:assert/strict";
import { createNote, defaultProject, emptyEvent, example, midiOf, validateProject } from "../src/model.js";
import { suggestFingering } from "../src/fingering.js";

function pattern(...rows) {
  const p = defaultProject();
  p.events = rows.map(row => {
    const event = emptyEvent(!row ? "rest" : row.length === 1 ? "melody" : "chord", 48);
    event.notes = (row ?? []).map(([index, fret]) => createNote("s" + index, fret));
    return event;
  });
  p.selectedId = p.events[0]?.id ?? null;
  return p;
}

const whole = p => suggestFingering(p, { min: 1, max: Math.max(1, p.events.length) });
const middle = p => suggestFingering(p, { min: 2, max: 2 });

test("A passage can use both outside neighbors across rests without changing them or the saved project", () => {
  const p = pattern([[1, 3]], null, [[0, 10]], [[1, 2]]);
  Object.assign(p.settings, { leftHanded: true, fretMin: 2, lowPitch: 72, highPitch: 72, keyMask: 1 });
  p.events[0].locked = true;
  p.events[2].notes[0].spelling = "D3";
  const saved = structuredClone(p);
  const result = suggestFingering(p, { min: 2, max: 3 });
  const expected = structuredClone(saved);
  Object.assign(expected.events[2].notes[0], { stringId: "s2", fret: 0 });
  assert.deepEqual(result, {
    project: expected, before: 52, after: 6, changedNotes: 1, changedSteps: 1, reason: "",
    changes: [{ step: 3, from: { stringId: "s0", fret: 10 }, to: { stringId: "s2", fret: 0 } }],
  });
  assert.deepEqual(p, saved);
  assert.deepEqual(suggestFingering(p, { min: 2, max: 3 }), result);
  result.project.events[0].notes[0].fret++;
  assert.deepEqual(p, saved);
});

test("Repeated pitches prefer the same position, with ties resolved by fewer note edits", () => {
  const p = pattern([[1, 3]], [[0, 8]], [[1, 3]]);
  const result = whole(p);
  assert.deepEqual([result.before, result.after, result.changedNotes], [32, 0, 1]);
  assert.deepEqual(result.project.events.map(e => e.notes[0].stringId), ["s1", "s1", "s1"]);
  assert.equal(whole(result.project).project, null);
  for (const limit of [
    p => { p.settings.enabled1 = false; },
    p => { p.practice.stringIds = ["s0", "s2"]; },
    p => { p.settings.practiceRanges[1].min = 4; },
    p => { p.settings.fretMin = 4; },
    p => { p.settings.fretMax = 2; },
  ]) {
    const restricted = structuredClone(p);
    limit(restricted);
    const attempt = middle(restricted);
    assert.equal(attempt.project, null);
    assert.equal(attempt.after, attempt.before);
  }
});

test("Capo is the effective open string, including outside the visible fretted region", () => {
  const p = pattern([[1, 5]], [[0, 12]], [[1, 4]]);
  Object.assign(p.settings, { capo: 2, fretMin: 4, fretMax: 5 });
  assert.deepEqual(middle(p).changes[0].to, { stringId: "s2", fret: 2 });
  p.settings.allowOpen = false;
  assert.equal(middle(p).project, null);
  p.settings.allowOpen = true;
  p.settings.practiceRanges[2].min = 3;
  assert.equal(middle(p).project, null);
});

test("Locked opens keep the hand at its last fretted position, even across a passage boundary", () => {
  const p = pattern([[0, 12]], [[2, 0]], [[2, 2]], [[2, 0]], [[0, 12]]);
  p.events.forEach((event, i) => { event.locked = i !== 2; });
  const one = suggestFingering(p, { min: 3, max: 3 });
  assert.deepEqual([one.before, one.after], [68, 8]);
  const all = whole(p);
  assert.deepEqual([all.before, all.after], [76, 16]);
  assert.deepEqual(all.project, one.project);
  assert.deepEqual(all.changes, [{ step: 3, from: { stringId: "s2", fret: 2 }, to: { stringId: "s0", fret: 12 } }]);
});

test("Re-entrant tuning keeps unison voices, reversed note entry, picking order and interpretation", () => {
  const p = pattern([[4, 4], [0, 10]]);
  Object.assign(p.settings, { stringCount: 5, open0: 40, open1: 48, open2: 44, open3: 44, open4: 46 });
  Object.assign(p.events[0], { picking: "down", fingers: "i m", interpretation: "2:5" });
  p.events[0].notes[0].spelling = "D3";
  const result = whole(p);
  const expected = structuredClone(p);
  Object.assign(expected.events[0].notes[0], { stringId: "s3", fret: 6 });
  Object.assign(expected.events[0].notes[1], { stringId: "s2", fret: 6 });
  assert.deepEqual(result.project, expected);
  assert.deepEqual([result.before, result.after, result.changedNotes, result.changedSteps], [30, 0, 2, 1]);
  assert.deepEqual(result.changes.map(c => c.from.stringId), ["s0", "s4"]);
});

test("A changed chord fits the requested fretted span, while the original is always available", () => {
  const p = pattern([[0, 10], [2, 3]]);
  Object.assign(p.settings, { stringCount: 3, open2: 49, maxSpan: 1 });
  assert.equal(whole(p).project, null);
  p.settings.maxSpan++;
  const result = whole(p);
  assert.deepEqual([result.before, result.after], [30, 8]);
  assert.deepEqual(result.changes[0].to, { stringId: "s1", fret: 5 });
});

test("Two repeated chords improve together even when either change alone ties the original", () => {
  const low = [[1, 3], [2, 3]], high = [[0, 8], [1, 8]];
  const p = pattern(low, high, high, low);
  p.events[0].locked = p.events[3].locked = true;
  for (const step of [2, 3])
    assert.equal(suggestFingering(p, { min: step, max: step }).project, null);

  const result = whole(p);
  assert.deepEqual([result.before, result.after, result.changedSteps, result.changedNotes], [32, 0, 2, 4]);
  assert.deepEqual(result.changes.map(c => c.step), [2, 2, 3, 3]);
  const ids = project => project.events.map(e => e.notes.map(n => n.id));
  assert.deepEqual(ids(result.project), ids(p));
  for (const event of result.project.events)
    assert.deepEqual(event.notes.map(n => [n.stringId, n.fret]), [["s1", 3], ["s2", 3]]);
});

test("Empty, locked, invalid and already comfortable passages give no arbitrary replacements", () => {
  const p = pattern(null, [[0, 8]]);
  p.events[1].locked = true;
  assert.match(whole(p).reason, /unlock/i);
  assert.match(whole(pattern()).reason, /sounding/i);
  assert.match(whole(pattern(null)).reason, /sounding/i);
  for (const range of [{ min: 0, max: 1 }, { min: 2, max: 1 }, { min: 1, max: 3 }, { min: 1.5, max: 2 }])
    assert.throws(() => suggestFingering(p, range), /step/i);
  for (const simple of [pattern([[0, 5]]), example("melody")]) {
    const result = whole(simple);
    assert.equal(result.project, null);
    assert.equal(result.before, result.after);
    assert.ok(result.reason);
    assert.deepEqual(result.changes, []);
  }
});

test("Whole-path scores and edit counts agree with exhaustive melody search on bass and alternate tunings", () => {
  // Independent oracle: try all 4^4 string assignments, scoring fret numbers
  // directly. Include open strings and pitches outside the default key.
  for (const tuning of [[28, 33, 38, 43], [40, 43, 42, 44], [40, 40, 40, 40]]) {
    for (const capo of [0, 2]) {
      const p = pattern([[0, 10]], [[1, 5]], [[2, 2]], [[3, 4]]);
      Object.assign(p.settings, { stringCount: 4, capo });
      tuning.forEach((open, i) => { p.settings["open" + i] = open; });
      const pitches = p.events.map(e => midiOf(e.notes[0], p.settings));
      const possible = [];
      for (let code = 0; code < 256; code++) {
        const strings = pitches.map((_, i) => Math.floor(code / 4 ** i) % 4);
        const frets = pitches.map((pitch, i) => pitch - tuning[strings[i]]);
        if (frets.some(f => f < capo || f > 12)) continue;
        const held = frets.filter(f => f > capo);
        let score = 0;
        for (let i = 1; i < held.length; i++) {
          const d = Math.abs(held[i] - held[i - 1]);
          score += 2 * Math.min(d, 3) + 4 * Math.max(d - 3, 0);
        }
        for (let i = 1; i < strings.length; i++) score += 2 * Math.abs(strings[i] - strings[i - 1]);
        possible.push([score, strings.filter((s, i) => s !== i).length]);
      }
      possible.sort(([a, x], [b, y]) => a - b || x - y);
      const result = whole(p);
      assert.deepEqual([result.after, result.changedNotes], possible[0]);
      const candidate = validateProject(result.project ?? p);
      assert.deepEqual(candidate.events.map(e => midiOf(e.notes[0], candidate.settings)), pitches);
    }
  }
});

test("A twelve-string instrument keeps six independent voices without permuting chord notes", () => {
  const p = pattern([[0, 3], [2, 3], [4, 3], [6, 3], [8, 3], [10, 3]]);
  p.settings.stringCount = 12;
  for (let i = 0; i < 12; i++) p.settings["open" + i] = 40;
  const { project, after } = whole(p);
  const strings = project.events[0].notes.map(n => Number(n.stringId.slice(1)));
  assert.equal(after, 0);
  assert.deepEqual(strings, Array.from({ length: 6 }, (_, index) => strings[0] + index));
});
