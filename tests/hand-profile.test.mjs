import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultProject, emptyEvent, createNote, midiOf } from '../src/model.js';
import { handGuide, handLimits } from '../src/hand.js';
import { exampleReach, readHandProfile, saveHandProfile } from '../src/hand-profile.js';
import { stepOptions, suggestFingering } from '../src/fingering.js';

function pattern(...shapes) {
  const p = defaultProject();
  p.events = shapes.map(frets => {
    const notes = frets.flatMap((fret, i) => fret === null ? [] : [createNote('s' + i, fret)]);
    return { ...emptyEvent(notes.length > 1 ? 'chord' : notes.length ? 'melody' : 'rest', 96), notes };
  });
  p.selectedId = p.events[0].id;
  return p;
}

test('Browser choices are explicit, bounded and separate for guitar and bass, with no passage data', () => {
  const map = new Map(), storage = {
    getItem: key => map.get(key), setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key),
  };
  const guitar = defaultProject().settings;
  const bass = { ...guitar, stringCount: 4, open0: 28, open1: 33, open2: 38, open3: 43 };
  const saved = { scale: 628.7, maxWidth: 79.1, compact: false, noBarres: true };
  assert.equal(readHandProfile(guitar, storage).scale, 648);
  assert.equal(map.size, 0);
  assert.ok(saveHandProfile(guitar, { ...saved, project: 'exclude' }, storage));
  assert.deepEqual(readHandProfile(guitar, storage), saved);
  assert.equal(readHandProfile(bass, storage).scale, 864);
  assert.ok(saveHandProfile(bass, { ...saved, scale: 762 }, storage));
  for (const bad of [{ scale: 1 }, { scale: NaN }, { scale: '864' }, { maxWidth: 301 }, { maxWidth: -2 },
    { maxWidth: 3.141 }, { compact: 'true' }, { noBarres: null }])
    assert.equal(saveHandProfile(guitar, { ...saved, ...bad }, storage), false);
  assert.deepEqual(JSON.parse(map.get('tonedef.hand.guitar.v1')), saved);
  assert.ok(saveHandProfile(guitar, null, storage));
  assert.equal(map.size, 1);
  assert.equal(readHandProfile(bass, storage).scale, 762);
  for (const invalid of ['{', '"abc"', '{}', 'null']) {
    map.set('tonedef.hand.guitar.v1', invalid);
    assert.equal(readHandProfile(guitar, storage).maxWidth, 105);
  }
  const denied = new Proxy({}, { get() { throw Error('Denied'); } });
  assert.equal(saveHandProfile(guitar, saved, denied), false);
  assert.equal(saveHandProfile(guitar, null, denied), false);
  assert.equal(readHandProfile(guitar, denied).scale, 648);
});

test('A familiar chord calibrates wire distance with no open or capo contribution and no rounding rejection', () => {
  const p = pattern([2, 4, 7], [2, 11], [3, 5, 10], [2], []);
  p.settings.capo = 2;
  const scale = 864;
  const example = exampleReach(p.events[0].notes, p.settings, scale);
  const measured = scale * (Math.pow(2, -4 / 12) - Math.pow(2, -7 / 12));
  assert.deepEqual(example, { low: 4, high: 7, width: Math.ceil(measured * 10) / 10 });
  for (const e of p.events.slice(1)) assert.equal(exampleReach(e.notes, p.settings, scale), null);
  const limits = handLimits(p.settings, { scale, maxWidth: example.width });
  assert.equal(handGuide(p, limits)[0].reason, undefined);
  assert.equal(handGuide(p, { ...limits, maxWidth: limits.maxWidth - 0.1 })[0].reason, 'reach');
  assert.equal(handGuide(p, { ...limits, maxWidth: 300 })[2].reason, 'reach');
});

test('Blocked examples correspond to a real alternative, including a string-specific window and a capo open', () => {
  const p = pattern([8]);
  assert.equal(stepOptions(p, 1).count, 1);
  for (const [restrict, reason] of [
    [p => { p.settings.enabled1 = false; }, /String 5 is switched off/],
    [p => { p.practice.stringIds = ['s0']; }, /String 5 is outside your practice strings/],
    [p => { p.settings.practiceRanges[1].min = 4; }, /Fret 3 is outside string 5.*4–36/],
    [p => { p.settings.fretMin = 4; }, /String 5 needs fret 3.*4–12/],
    [p => { p.settings.fretMax = 2; }, /String 5 needs fret 3.*0–2/],
  ]) {
    const q = structuredClone(p);
    restrict(q);
    const option = stepOptions(q, 1);
    assert.equal(option.count, 0);
    assert.match(option.reason, reason);
  }
  Object.assign(p.settings, { capo: 3, fretMin: 5 });
  assert.equal(stepOptions(p, 1).count, 1);
  p.settings.allowOpen = false;
  assert.match(stepOptions(p, 1).reason, /String 5 would need to sound open/);
  p.events[0].locked = true;
  assert.match(stepOptions(p, 1).reason, /Step 1 is locked/);
  assert.match(stepOptions(pattern([0]), 1).reason, /same string order/);
  assert.match(stepOptions(pattern([]), 1).reason, /rest/);
  assert.throws(() => stepOptions(p, 0), /step/i);
});

test('A chord with no cheaper movement can be changed explicitly without changing order, IDs, spelling or neighbors', () => {
  const p = pattern([null, null, 3, 3], [null, null, 3, 3], [null, null, 3, 3]);
  p.settings.fretMax = 24;
  p.selectedId = p.events[1].id;
  p.events[0].locked = p.events[2].locked = true;
  Object.assign(p.events[1], { picking: 'down', fingers: 'i m', interpretation: '2:5' });
  p.events[1].notes.reverse();
  p.events[1].notes[0].spelling = 'A#3';
  const original = structuredClone(p);
  assert.equal(suggestFingering(p, { min: 2, max: 2 }).project, null);
  const options = stepOptions(p, 2);
  assert.equal(options.count, 2);
  assert.deepEqual([0, 1].map(i => options.at(i).after), [32, 76]);
  const { project: next, before } = options.at(1);
  assert.equal(before, 0);
  const expected = structuredClone(p);
  Object.assign(expected.events[1].notes[0], { stringId: 's1', fret: 13 });
  Object.assign(expected.events[1].notes[1], { stringId: 's0', fret: 13 });
  assert.deepEqual(next, expected);
  next.events[0].notes.length = 0;
  assert.deepEqual(p, original);
  assert.deepEqual(options.at(1).project, expected);
  for (const i of [-1, 0.5, 2]) assert.throws(() => options.at(i), RangeError);
});

test('A custom scale length filters both automatic and individual suggestions while keeping the original available', () => {
  const p = pattern([10, null, 3]);
  Object.assign(p.settings, { stringCount: 3, open2: 49, maxSpan: 2 });
  const range = { min: 1, max: 1 };
  const short = handLimits(p.settings, { scale: 600, maxWidth: 65 });
  const long = handLimits(p.settings, { scale: 864, maxWidth: 65 });
  assert.equal(stepOptions(p, 1, short).count, 1);
  assert.deepEqual(stepOptions(p, 1, short).at(0).project, suggestFingering(p, range, short).project);
  assert.equal(suggestFingering(p, range, long).project, null);
  assert.match(stepOptions(p, 1, long).reason, /65 mm/);
  p.settings.maxSpan = 1;
  assert.match(stepOptions(p, 1, short).reason, /practice limit is 1/);
});

test('Independent string-pair enumeration agrees under capos, alternate tunings and combined restrictions', () => {
  for (const tuning of [[40, 45, 50, 55, 59, 64], [44, 44, 43, 45, 46, 48]]) {
    for (const capo of [0, 3]) for (let mask = 0; mask < 16; mask++) {
      const p = pattern([10, null, 5]);
      const s = p.settings;
      Object.assign(s, { capo, allowOpen: !(mask & 1), fretMin: 4, fretMax: 11,
        maxSpan: mask & 2 ? 1 : 4, enabled3: !(mask & 4) });
      tuning.forEach((value, i) => { s['open' + i] = value; });
      s.practiceRanges[1] = { min: 2, max: 7 };
      if (mask & 8) p.practice.stringIds = ['s0', 's1', 's2', 's4'];
      const limits = handLimits(s, { scale: 620, maxWidth: 75 });
      const legal = (i, fret) => s['enabled' + i] && p.practice.stringIds.includes('s' + i) &&
        fret >= capo && fret >= s.practiceRanges[i].min && fret <= s.practiceRanges[i].max &&
        (fret === capo ? s.allowOpen : fret >= s.fretMin && fret <= s.fretMax);
      const expected = new Set();
      for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
        if (a === 0 && b === 2) continue;
        const x = tuning[0] + 10 - tuning[a], y = tuning[2] + 5 - tuning[b];
        if (!legal(a, x) || !legal(b, y)) continue;
        if (x > capo && y > capo && (Math.abs(x - y) > s.maxSpan ||
            620 * Math.abs(2 ** (-x / 12) - 2 ** (-y / 12)) > 75)) continue;
        expected.add(`s${a}/${x} s${b}/${y}`);
      }
      const result = stepOptions(p, 1, limits);
      assert.equal(result.count, expected.size);
      for (let i = 0; i < result.count; i++) {
        const notes = result.at(i).project.events[0].notes;
        assert.ok(expected.delete(notes.map(n => n.stringId + '/' + n.fret).join(' ')));
      }
    }
  }
});

test('All 923 alternatives on twelve unison strings retain ordered pitches and include equal-center ties', () => {
  const p = pattern([3, null, 3, null, 3, null, 3, null, 3, null, 3]);
  p.settings.stringCount = 12;
  for (let i = 0; i < 12; i++) p.settings['open' + i] = 40;
  const options = stepOptions(p, 1);
  assert.equal(options.count, 923);
  const fmt = notes => notes.map(n => Number(n.stringId.slice(1))).join(',');
  const signatures = new Set([fmt(p.events[0].notes)]);
  let last = 0;
  for (let i = 0; i < options.count; i++) {
    const { project, after } = options.at(i);
    const notes = project.events[0].notes;
    assert.ok(after >= last);
    last = after;
    assert.ok(notes.every((n, j) => midiOf(n, p.settings) === 43 &&
      (!j || Number(n.stringId.slice(1)) > Number(notes[j - 1].stringId.slice(1)))));
    signatures.add(fmt(notes));
  }
  assert.equal(signatures.size, 924);
  const separate = handLimits(p.settings, { noBarres: true });
  assert.match(stepOptions(p, 1, separate).reason, /needs a barre/);
});
