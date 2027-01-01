import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, createNote, defaultProject, emptyEvent, validateProject } from '../src/model.js';
import { scorePlan, stepWords } from '../src/score.js';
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
  const words = scorePrintMarkup(p, { words: true });
  assert.equal(words.match(/data-word-step=/g).length, 128);
  assert.equal(words.match(/String 12, open/g).length, 128);
  assert.doesNotMatch(words, /NaN|Infinity|undefined|<svg/);
  assert.deepEqual(p, before);
});

test('A natural cancels a sharp across a printed line, and an invisible custom note never sets one', () => {
  const p = notes(96,96,96);
  p.events[0].notes[0] = { ...createNote('s1',4), spelling:'C#3' };
  const lines = printSystems(scorePlan(p), { printWidth: 140 });
  assert.match(lines[1].svg, /data-accidental="♮"/);
  assert.doesNotMatch(lines[2].svg, /data-accidental="♮"/);
  p.events[0].duration = 5;
  p.events[1].notes[0] = { ...createNote('s1',4), spelling:'C#3' };
  const { svg } = staffLayout(scorePlan(p));
  assert.match(svg, />5t</);
  assert.equal(svg.match(/data-accidental="♯"/g).length, 1);
  assert.equal(svg.match(/data-accidental="♮"/g).length, 1);
});

test('A 4/4 syncopation across beat three shows two tied halves of the step, with one written instruction', () => {
  const p = notes(144,96,144);
  const plan = scorePlan(p);
  assert.deepEqual(plan.events[1].fragments.map(f => [f.ticks,f.tieIn,f.tieOut]), [[48,false,true],[48,true,false]]);
  const text = scorePrintMarkup(p, { words: true, range: { min: 2, max: 2 } });
  assert.equal(text.match(/data-word-step/g).length, 1);
  assert.match(text, /Bar 1, pulse 2 \+ half a pulse/);
  assert.match(text, /Hold for 1 pulse/);
  assert.doesNotMatch(text, /<svg/);
});

test('Word directions preserve original picking phase, physical string-to-pitch mapping and capo opens', () => {
  const p = notes(96,144,48);
  p.settings.capo = 3;
  p.settings.meter = '6/8';
  Object.assign(p.events[1], { kind: 'chord', picking: 'alternate' });
  p.events[1].notes = [createNote('s0', 5), createNote('s1', 3)];
  p.events[2] = emptyEvent('rest', 48);
  const before = clone(p);
  const plan = scorePlan(validateProject(p));
  assert.deepEqual(stepWords(plan.events[1], plan), {
    action: 'Strum up', positions: ['String 5, open at capo 3 (C 3)', 'String 6, fret 5 (A 2)'],
    timing: 'Hold for 1 pulse', when: 'Bar 1, pulse 1 + two thirds of a pulse',
  });
  const text = scorePrintMarkup(p, { words: true, range: {min:2,max:3} });
  assert.match(text, /Strum up/);
  assert.match(text, /In 6\/8, that lasts a dotted quarter note/);
  assert.match(text, /Stay silent for one third of a pulse/);
  assert.doesNotMatch(text, /data-word-step="1"/);
  assert.deepEqual(p, before);
});

test('Words retain tiny and long durations, accidental names, escaped titles and one row per held step', () => {
  const p = notes(1,1536,1536);
  p.title = '<script>Title</script>';
  p.events[0].notes[0] = { ...createNote('s1',4), spelling:'Db3' };
  p.events[2] = emptyEvent('rest', 1536);
  const text = scorePrintMarkup(p, { words: true });
  assert.match(text, /1 tick \(96 per pulse\)/);
  assert.match(text, /D flat 3/);
  assert.match(text, /Hold for 16 pulses/);
  assert.match(text, /Stay silent for 16 pulses/);
  assert.equal(text.match(/data-word-step/g).length, 3);
  assert.match(text, /&lt;script&gt;Title/);
  const staff = scorePrintMarkup(p);
  assert.match(staff, /continues on line/);
});
