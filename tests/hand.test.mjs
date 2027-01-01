import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultProject, emptyEvent, createNote } from '../src/model.js';
import { fingerChange, fitsHand, fretDistance, handGuide, handLimits } from '../src/hand.js';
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

test('Full F uses an index barre under the higher fretted notes, regardless of entry order or display side', () => {
  const p = pattern([1, 3, 3, 2, 1, 1]);
  p.events[0].locked = true;
  const before = structuredClone(p);
  const guide = handGuide(p);
  assert.deepEqual(p, before);
  assert.deepEqual(guide[0].fingers, [
    { finger: 1, fret: 1, strings: ['s0', 's4', 's5'] },
    { finger: 2, fret: 2, strings: ['s3'] },
    { finger: 3, fret: 3, strings: ['s1'] },
    { finger: 4, fret: 3, strings: ['s2'] },
  ]);
  assert.equal(guide[0].width, 67);
  p.events[0].notes.reverse();
  p.settings.leftHanded = true;
  p.settings.open3 = 39;
  assert.deepEqual(handGuide(p), guide);
  const noBarres = handLimits(p.settings, { noBarres: true });
  assert.equal(handGuide(p, noBarres)[0].reason, 'barre');
  assert.equal(fitsHand(p.events[0].notes, 0, noBarres), false);
});

test('Partial barres and a shorter ring barre are recognized, and a four-note shape has a separate-finger option', () => {
  const f = pattern([null, null, 3, 2, 1, 1]);
  const b = pattern([null, 2, 4, 4, 4, 2]);
  assert.deepEqual(handGuide(f)[0].fingers[0].strings, ['s4', 's5']);
  assert.deepEqual(handGuide(b)[0].fingers, [
    { finger: 1, fret: 2, strings: ['s1', 's5'] },
    { finger: 3, fret: 4, strings: ['s2', 's3', 's4'] },
  ]);
  const [separate] = handGuide(f, handLimits(f.settings, { noBarres: true }));
  assert.deepEqual(separate.fingers.map(group => group.finger), [1, 2, 3, 4]);
  assert.ok(separate.fingers.every(group => group.strings.length === 1));
  assert.equal(handGuide(pattern([null, 3, 2, 0, 1, 0]))[0].fingers.length, 3);
});

test('A capo is an effective open and blocks any barre spanning the open string', () => {
  const p = pattern([4, 4, 3, 4, 4, 4], [3], [], [4], [5]);
  p.settings.capo = 3;
  const [chord, open, rest, one, two] = handGuide(p);
  assert.ok(chord.fingers.every(g => g.fret === 4 && g.strings.every(id => id !== 's2')));
  assert.ok(chord.fingers.every(g => !g.strings.some(id => id < 's2') || !g.strings.some(id => id > 's2')));
  assert.deepEqual(open.fingers, []);
  assert.deepEqual(rest.fingers, []);
  assert.equal(one.fingers[0].finger, 1);
  assert.equal(two.fingers[0].finger, 2);
});

test('The same fret count at a higher position is physically shorter, and short reach and long scales affect fit', () => {
  const p = pattern([1, 4], [13, 16], [1, 5], [13, 17], [14, 20]);
  assert.equal(fretDistance(0, 12, 648), 324);
  assert.ok(Math.abs(fretDistance(1, 4, 648) / 2 - fretDistance(13, 16, 648)) < 1e-10);
  const regular = handGuide(p);
  assert.deepEqual(regular.map(s => s.reason), [undefined, undefined, 'reach', undefined, 'reach']);
  const compact = handGuide(p, handLimits(p.settings, { compact: true }));
  assert.deepEqual(compact.map(s => s.reason), ['reach', undefined, 'reach', 'reach', 'reach']);
  Object.assign(p.settings, { stringCount: 4, open0: 28, open1: 33, open2: 38, open3: 43 });
  assert.equal(handLimits(p.settings).scale, 864);
  assert.equal(handGuide(p)[0].reason, 'reach');
  assert.equal(handGuide(p)[1].reason, undefined);
});

test('A descending line can prepare the little finger first, keep position across rests, then shift', () => {
  const p = pattern([4], [3], [0], [], [2], [1], [8]);
  const guide = handGuide(p);
  assert.deepEqual(guide.map(s => s.fingers[0]?.finger), [4, 3, undefined, undefined, 2, 1, 4]);
  assert.ok(guide[6].shift > 0);
  assert.deepEqual(guide.slice(0, 6).map(s => s.shift || 0), [0, 0, 0, 0, 0, 0]);
  assert.ok(handGuide(p, handLimits(p.settings, { compact: true })).slice(1, 6).some(s => s.shift));
});

test('The position search will not introduce a compact six-note barre when no barres are requested', () => {
  const p = pattern([3, null, 3, null, 3, null, 3, null, 3, null, 3]);
  p.settings.stringCount = 12;
  for (let i = 0; i < 12; i++) p.settings['open' + i] = 40;
  const range = { min: 1, max: 1 };
  const proposal = suggestFingering(p, range);
  assert.equal(handGuide(proposal.project)[0].fingers.length, 1);
  assert.equal(suggestFingering(p, range, handLimits(p.settings, { noBarres: true })).project, null);
});

test('D and A can share the index through both changes with either display direction, capo and barre preference', () => {
  const d = [null, null, 0, 2, 3, 2], a = [null, 0, 2, 2, 2, 0];
  for (const capo of [0, 3]) for (const noBarres of [false, true]) {
    const p = pattern(...[d, a, d].map(shape => shape.map(f => f === null ? null : f + capo)));
    Object.assign(p.settings, { capo, leftHanded: !!capo });
    p.events[1].notes.reverse();
    p.events[0].locked = true;
    const saved = structuredClone(p);
    const line = handGuide(p, handLimits(p.settings, { noBarres }));
    assert.deepEqual(p, saved);
    for (const step of line)
      assert.deepEqual(step.fingers[0], { finger: 1, fret: 2 + capo, strings: ['s3'] });
    assert.deepEqual(line[1].fingers.map(g => g.strings), [['s3'], ['s2'], ['s4']]);
    for (let i = 1; i < line.length; i++)
      assert.deepEqual(fingerChange(line[i - 1], line[i]), { keep: [1], move: [2, 3], lift: [], place: [] });
  }
});

test('A repeated grip stays put. A rest, effective open or unsupported grip breaks contact.', () => {
  const c = [null, 3, 2, 0, 1, 0], am = [null, 0, 2, 2, 1, 0];
  const line = handGuide(pattern(c, c, am, [], c, [0], c, [1, 12], c));
  assert.equal(fingerChange(null, line[0]), null);
  assert.deepEqual(fingerChange(line[0], line[1]), { keep: [1, 2, 3], move: [], lift: [], place: [] });
  assert.deepEqual(fingerChange(line[1], line[2]), { keep: [1, 2], move: [3], lift: [], place: [] });
  for (const i of [3, 5]) {
    assert.deepEqual(fingerChange(line[i - 1], line[i]), { keep: [], move: [], lift: [1, 2, 3], place: [] });
    assert.equal(fingerChange(line[i], line[i + 1]), null);
  }
  assert.equal(fingerChange(line[6], line[7]), null);
  assert.equal(fingerChange(line[7], line[8]), null);
});

test('A resized barre, a new finger on the same note and a fret change cannot be called a held contact', () => {
  const a = { fingers: [
    { finger: 1, strings: ['s0', 's3', 's4'], fret: 3 },
    { finger: 2, strings: ['s1'], fret: 4 },
    { finger: 3, strings: ['s2'], fret: 5 },
  ] };
  const b = { fingers: [
    { finger: 1, strings: ['s3', 's4'], fret: 3 },
    { finger: 2, strings: ['s1'], fret: 5 },
    { finger: 4, strings: ['s2'], fret: 5 },
  ] };
  assert.deepEqual(fingerChange(a, a).keep, [1, 2, 3]);
  assert.deepEqual(fingerChange(a, b), { keep: [], move: [1, 2], lift: [3], place: [4] });
  assert.deepEqual(fingerChange(b, a), { keep: [], move: [1, 2], lift: [4], place: [3] });
});

test('An unchanged full barre stays down beneath an added note, and repeated grips remain independent', () => {
  const full = [1, 1, 1, 1, 1, 1], added = [1, 2, 1, 1, 1, 1];
  const [a, b, c, d, e] = handGuide(pattern(full, added, full, [], []));
  assert.deepEqual(fingerChange(a, b), { keep: [1], move: [], lift: [], place: [2] });
  assert.deepEqual(fingerChange(b, c), { keep: [1], move: [], lift: [2], place: [] });
  assert.deepEqual(a, c);
  assert.notEqual(a.fingers, c.fingers);
  assert.notEqual(a.fingers[0].strings, c.fingers[0].strings);
  assert.notEqual(d.fingers, e.fingers);
});

test('A smaller fret gap can cost more movement. Both orders preserve pitches, neighbours and the automatic proposal', () => {
  const p = pattern([null, null, 1], [null, 1, null, 6], [null, null, 1]);
  p.events[0].locked = p.events[2].locked = true;
  const saved = structuredClone(p), range = { min: 2, max: 2 };
  assert.equal(handGuide(p)[1].reason, 'reach');
  const choices = stepOptions(p, 2);
  assert.equal(choices.differentWidths, true);
  assert.equal(choices.count, 2);
  const lowest = choices.at(0), narrowest = choices.at(0, true);
  assert.deepEqual(choices.at(1, true), lowest);
  assert.deepEqual(choices.at(1), narrowest);
  assert.deepEqual([lowest.after, narrowest.after], [12, 34]);
  assert.deepEqual([handGuide(lowest.project)[1].width, handGuide(narrowest.project)[1].width], [34, 0]);
  assert.deepEqual(suggestFingering(p, range).project, lowest.project);
  const expected = structuredClone(saved);
  Object.assign(expected.events[1].notes[0], { stringId: 's0', fret: 6 });
  assert.deepEqual(narrowest.project, expected);
  assert.deepEqual(p, saved);
  const small = stepOptions(p, 2, handLimits(p.settings, { maxWidth: 30 }));
  assert.equal(small.count, 1);
  assert.equal(small.differentWidths, false);
  assert.deepEqual(small.at(0), narrowest);
});

test('Exhaustive five-string shapes fit exactly when a four-finger guide exists and the pressed frets reproduce every note', () => {
  const p = pattern([]);
  p.settings.stringCount = 5;
  for (let i = 0; i < 4 ** 5; i++) {
    const notes = Array.from({ length: 5 }, (_, n) => createNote('s' + n, Math.floor(i / 4 ** n) % 4));
    p.events[0].notes = notes;
    p.events[0].kind = 'chord';
    const [step] = handGuide(p);
    assert.equal(fitsHand(notes, 0, handLimits(p.settings)), !step.reason);
    if (step.reason) continue;
    const sounded = [0, 0, 0, 0, 0];
    let last = 0;
    for (const { finger, fret, strings } of step.fingers) {
      assert.ok(finger > last && finger <= 4);
      last = finger;
      if (strings.length > 1) assert.ok(finger === 1 || finger === 3);
      for (let string = Number(strings[0].slice(1)); string <= Number(strings.at(-1).slice(1)); string++)
        sounded[string] = Math.max(sounded[string], fret);
    }
    assert.deepEqual(sounded, notes.map(n => n.fret));
  }
});
