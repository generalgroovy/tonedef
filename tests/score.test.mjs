import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, createNote, defaultProject, emptyEvent, MAX_EVENTS, PRESETS, SCHEMA, validateProject } from '../src/model.js';
import { LENGTHS, scorePlan, rhythmEdit } from '../src/score.js';
import { staffLayout } from '../src/staff.js';

function study(...durations) {
  const p = defaultProject();
  p.events = durations.map(duration => ({ ...emptyEvent('melody', duration), notes: [createNote('s1', 3)] }));
  p.selectedId = p.events[0]?.id ?? null;
  return p;
}

test('Written staff positions include the instrument octave, register, spelling, and physical tuning', () => {
  const p = study(96, 96, 96);
  p.events[1].notes[0].spelling = 'B#2';
  p.events[2].notes[0] = createNote('s0', 0);
  assert.deepEqual(scorePlan(p).events.map(e => e.pitches[0]), [
    { name: 'C3', signs: '', position: -2 },
    { name: 'B♯2', signs: '♯', position: -3 },
    { name: 'E2', signs: '', position: -7 },
  ]);
  const bass = study(96);
  bass.settings.stringCount = 4;
  PRESETS['Bass · 4 strings'].forEach((midi, i) => bass.settings['open' + i] = midi);
  bass.events[0].notes[0] = createNote('s0', 0);
  const plan = scorePlan(bass);
  assert.equal(plan.bass, true);
  assert.deepEqual(plan.events[0].pitches, [{ name: 'E1', signs: '', position: -2 }]);
});

test('Simultaneous natural and altered pitches are explicit regardless of string order', () => {
  const p = study(96, 96);
  p.events[0].kind = 'chord';
  p.events[0].notes.push({ ...createNote('s0', 9), spelling: 'C#3' });
  const natural = 'data-accidental="♮"';
  for (const reverse of [false, true]) {
    if (reverse) p.events[0].notes.reverse();
    const { svg } = staffLayout(scorePlan(p));
    assert.equal(svg.split(natural).length - 1, 2, 'The next natural also cancels the accidental');
  }
});

test('Tied notes cross measures without retriggering. Rests cross as silence. Compound meter uses dotted pulses', () => {
  const p = study(192, 192, 96);
  p.settings.meter = '6/8';
  p.events[2] = emptyEvent('rest', 384);
  const before = clone(p);
  const plan = scorePlan(p);
  assert.deepEqual(plan.events.map(e => [e.bar, e.pulse, e.offset]), [[1,1,0],[1,2,48],[2,1,96]]);
  assert.deepEqual(plan.events[1].fragments.map(f => [f.ticks,f.tieIn,f.tieOut]), [[96,false,true],[96,true,false]]);
  assert.deepEqual(plan.events[2].fragments.map(f => f.ticks), [48, 144, 144, 48]);
  assert.ok(plan.events[2].fragments.every(f => !f.tieIn && !f.tieOut));
  assert.deepEqual(p, before);
});

test('Dotted eighths, triplets, swing and odd imported ticks retain their exact timing', () => {
  const plan = scorePlan(study(72, 24, 32, 32, 32, 64, 32, 1));
  assert.ok(plan.parts[0].dotted);
  assert.equal(plan.parts[0].base, 8);
  assert.equal(plan.parts[2].group, 3);
  assert.equal(plan.parts[5].group, 2);
  assert.equal(plan.parts[7].custom, true);
  assert.equal(plan.ticks, 289);
  assert.match(staffLayout(plan).svg, />1t</);
  for (const [n] of LENGTHS) {
    const [part] = scorePlan(study(n)).parts;
    assert.equal(part.ticks, n);
    assert.ok(!part.custom);
  }
});

test('Every meter and supported duration keeps exact ticks, bounds and one target per event', () => {
  for (const meter of SCHEMA.meter.options) {
    for (let start = 1; start <= 1536; start += MAX_EVENTS) {
      const p = study(...Array.from({ length: MAX_EVENTS }, (_,i) => start + i));
      p.settings.meter = meter;
      const plan = scorePlan(p);
      let tick = 0;
      for (const e of plan.events) {
        assert.equal(e.start, tick);
        for (const f of e.fragments) {
          assert.equal(f.start, tick);
          tick += f.ticks;
          assert.ok(tick <= f.bar * plan.barTicks);
        }
        assert.equal(tick - e.start, p.events[e.index].duration);
      }
      assert.equal(plan.ticks, tick);
      if (start === 1) {
        const { spans, svg } = staffLayout(plan);
        assert.equal(spans.length, MAX_EVENTS);
        assert.ok(spans.every(span => span.width >= 44));
        assert.doesNotMatch(svg, /undefined|NaN|Infinity/);
      }
    }
  }
});

test('Chord splits clone every note ID, preserve spelling, locks and project, and expand a passage only when needed', () => {
  const p = study(96, 96, 96);
  p.events[0].kind = 'chord';
  p.events[0].notes.push({ ...createNote('s2', 2), spelling: 'E3' });
  p.events[1].locked = true;
  const before = clone(p);
  const result = rhythmEdit(p, 'three', null, { min: 1, max: 2 });
  const next = result.project;
  assert.deepEqual(result.range, { min: 1, max: 4 });
  assert.deepEqual(next.events.map(e => e.duration), [32,32,32,96,96]);
  assert.equal(next.events[0].id, p.events[0].id);
  assert.ok(next.events.slice(0,3).every(e => e.notes[1].spelling === 'E3'));
  assert.deepEqual(next.events[3], p.events[1]);
  assert.deepEqual(p, before);
  validateProject(next);
  const rest = rhythmEdit(p, 'rest', null, { min: 2, max: 3 });
  assert.deepEqual(rest.range, { min: 3, max: 4 });
  assert.equal(rest.project.events[1].kind, 'rest');
  assert.equal(rest.project.events[1].duration, 96);
  assert.equal(rhythmEdit(p, 'two').project.events[1].duration, 48);
  assert.equal(rhythmEdit(p, 'length', 72).project.events[0].duration, 72);
});

test('Invalid edits, kept notes, indivisible values and the event limit leave music untouched', () => {
  const p = study(95);
  assert.throws(() => rhythmEdit(p, 'three'), /evenly/);
  assert.throws(() => rhythmEdit(p, 'two'), /evenly/);
  assert.throws(() => rhythmEdit(p, 'length', 0), /length/);
  assert.throws(() => rhythmEdit(study(), 'rest'), /Choose/);
  p.events[0].locked = true;
  for (const action of ['two','three','rest','length']) assert.throws(() => rhythmEdit(p, action, 96), /Release/);
  assert.equal(p.events[0].duration, 95);
  const full = study(...Array(MAX_EVENTS).fill(96));
  assert.throws(() => rhythmEdit(full, 'rest'), /128/);
  assert.equal(full.events.length, MAX_EVENTS);
});
