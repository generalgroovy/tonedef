import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, createNote, defaultProject, emptyEvent, validateProject } from '../src/model.js';
import { scorePlan } from '../src/score.js';
import { printSystems, staffLayout } from '../src/staff.js';
import { scorePrintMarkup } from '../src/print-score.js';

function notes(...durations) {
  const project = defaultProject();
  project.events = durations.map(t => ({ ...emptyEvent('melody', t), notes: [createNote('s1', 3)] }));
  project.selectedId = project.events[0].id;
  return project;
}

test('A capo and unison pitches retain both physical frets across a bar and silence on rests', () => {
  const p = notes(480, 48);
  p.settings.capo = 3;
  p.events[0].kind = 'chord';
  p.events[0].notes.push(createNote('s0', 8));
  p.events[1] = emptyEvent('rest', 48);
  const plan = scorePlan(validateProject(p));
  assert.deepEqual(plan.events[0].tab, [{ string: 5, fret: 3 }, { string: 6, fret: 8 }]);
  assert.deepEqual(plan.strings[0], { number: 1, name: 'E4' });
  const { svg, sticky } = staffLayout(plan, { tab: true });
  assert.equal(svg.match(/data-tab-step="1"/g).length, 4);
  assert.match(svg, />\(8\)</);
  assert.doesNotMatch(svg, /data-tab-step="2"/);
  assert.match(sticky, />E4</);
  assert.doesNotMatch(staffLayout(plan).svg, /data-tab-string/);
});

test('Accidentals persist at the same written octave, cancel on naturals and reset after bars and line breaks', () => {
  const p = notes(96,96,96,96,96);
  for (const i of [0,1,3,4]) p.events[i].notes[0] = { ...createNote('s1', 4), spelling:'C#3' };
  const plan = scorePlan(p);
  const { svg } = staffLayout(plan);
  assert.equal(svg.match(/data-accidental="♯"/g).length, 3);
  assert.equal(svg.match(/data-accidental="♮"/g).length, 1);
  const [cut] = printSystems(plan, { range: { min: 2, max: 2 } });
  assert.match(cut.svg, /data-accidental="♯"/);
  assert.doesNotMatch(cut.svg, /data-staff-step="[1345]"/);
});

test('Adjacent altered unisons keep distinct heads, accidental columns and dots', () => {
  const p = notes(144);
  p.events[0].kind = 'chord';
  p.events[0].notes = ['C3','C#3','D3','D#3'].map((spelling,i) => {
    p.settings['open' + i] = 48 + i;
    return { ...createNote('s' + i, 0), spelling };
  });
  const { svg } = staffLayout(scorePlan(validateProject(p)));
  const heads = [...svg.matchAll(/<ellipse cx="(-?\d+)" cy="(-?\d+)"/g)];
  assert.equal(new Set(heads.map(h => h[1])).size, 4, 'four separate lanes on two adjacent staff positions');
  assert.equal(svg.match(/data-accidental=/g).length, 4);
  assert.equal(svg.match(/r="1.8"/g).length, 4);
});

test('Compound beats and mixed triplets expose exact timing, with one label for an incomplete selection', () => {
  for (const meter of ['6/8','9/8','12/8']) {
    const p = notes(96,96,96);
    p.settings.meter = meter;
    const plan = scorePlan(p);
    assert.deepEqual(plan.events[1].fragments.map(f => f.ticks), [48,48]);
    assert.equal(plan.events[1].fragments[1].tieIn, true);
    assert.equal(plan.ticks, 288);
  }
  const bar = notes(432);
  bar.settings.meter = '9/8';
  assert.deepEqual(scorePlan(bar).parts.map(p => p.ticks), [144, 288]);
  const plan = scorePlan(notes(32,32,16,16,32,32,32));
  assert.equal(plan.parts[0].group, 4);
  assert.equal(plan.parts[4].group, 3);
  const lines = printSystems(plan, { printWidth: 190 });
  assert.equal(lines.length, 2);
  assert.equal(lines[0].last.index, 3);
  const [part] = printSystems(plan, { range: {min:5,max:5} });
  assert.match(part.svg, />3:2</);
  assert.doesNotMatch(part.svg, /undefined|NaN|Infinity/);
});

test('Printable systems span long held steps and preserve exact custom lengths and escaped titles', () => {
  const p = notes(1536,5);
  p.settings.meter = '2/4';
  p.title = 'Practice <img src=x> & read';
  const lines = printSystems(scorePlan(p), { printWidth: 221 });
  assert.ok(lines.length > 2);
  assert.ok(lines[0].last.tieOut);
  assert.ok(lines[1].first.tieIn);
  assert.match(lines[1].svg, /data-tie/);
  const html = scorePrintMarkup(p, { tab: false });
  assert.match(html, /5 ticks/);
  assert.match(html, /Practice &lt;img src=x&gt; &amp; read/);
  assert.doesNotMatch(html, /<img|data-tab-string/);
});

test('128 twelve-string chords wrap into complete printable systems without changing the source', () => {
  const p = notes(...Array(128).fill(96));
  p.settings.stringCount = 12;
  for (let i=0; i<12; i++) p.settings['open'+i] = 42 + i;
  for (const e of p.events) {
    e.kind = 'chord';
    e.notes = Array.from({length:12},(_,i) => createNote('s'+i,0));
  }
  const before = clone(p);
  const html = scorePrintMarkup(validateProject(p));
  assert.equal(html.match(/data-staff-step=/g).length, 128);
  assert.equal(html.match(/data-tab-step=/g).length, 128 * 12);
  const lines = html.match(/class="print-system"/g).length;
  assert.ok(lines > 10);
  assert.equal(html.match(/quarter notes\/min/g).length, lines);
  assert.equal(html.match(/data-tab-string="12"/g).length, 128);
  assert.doesNotMatch(html, /NaN|Infinity|undefined/);
  assert.deepEqual(p, before);
});
