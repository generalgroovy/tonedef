import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { hzFor, centsFrom, comparePitch, pitchTracker, makeDetector } from '../src/pitch.js';
import { noteLists } from '../src/check-note.js';
import { importProject } from '../src/model.js';

test('Single plucks from low bass through high guitar remain octave-correct across browser sample rates', () => {
  let maximum = 0, count = 0;
  for (const rate of [44100,48000,96000]) {
    const {size,detect} = makeDetector(rate);
    assert.ok(size <= 32768 && (size & (size-1)) === 0);
    for (let midi=23; midi<=100; midi++) {
      const offset = (midi%5-2)*12;
      const hz = hzFor(midi + offset/100);
      const data = Float32Array.from({length:size}, (_,i) => {
        const angle = 2*Math.PI*hz*i/rate;
        const pluck = Math.sin(angle) + .52*Math.sin(2*angle+.1) + .21*Math.sin(3*angle);
        return .01 + pluck * .16 * Math.exp(-2*i/rate);
      });
      const heard = detect(data);
      assert.ok(heard, `No pitch for ${midi} at ${rate}`);
      const error = Math.abs(centsFrom(heard,midi)-offset);
      assert.ok(error < 6, `${error} cents at MIDI ${midi}, rate ${rate}`);
      maximum = Math.max(maximum,error);
      count++;
    }
  }
  console.log(`${count} pitch probes. Worst deviation ${maximum.toFixed(2)} cents.`);
});

test('Reject silence, steady DC, malformed input, low level noise and unpitched bursts', () => {
  const {size,detect} = makeDetector(48000);
  const a = new Float32Array(size);
  assert.equal(detect(a),null);
  assert.equal(detect(a.fill(.5)),null);
  assert.equal(detect(a.fill(NaN)),null);
  assert.equal(detect(a.subarray(0,20)),null);
  assert.equal(detect(a.map((_,i)=>Math.sin(i*.05)*.0001)),null);
  let seed = 63;
  assert.equal(detect(a.map(()=>((seed = Math.imul(1664525,seed)+1013904223>>>0)/2**32)-.5)),null);
});

test('Feedback waits for stability and uses actual register, with a 15 cent tolerance', () => {
  const smooth = pitchTracker();
  assert.equal(smooth(440),null);
  assert.equal(smooth(442),null);
  assert.equal(smooth(441),441);
  assert.equal(smooth(220),null);
  assert.equal(smooth(null),null);
  assert.equal(smooth(220),null);
  assert.equal(comparePitch(220,69).cents,-1200);
  assert.equal(comparePitch(hzFor(69.15),69).result,'match');
  assert.equal(comparePitch(hzFor(69.16),69).result,'high');
  assert.equal(comparePitch(hzFor(68.84),69).result,'low');
});

test('Instrument checks retain string identity, chord tones, rests, capo and selection without writing the project', async () => {
  const read = async f=>importProject(await readFile('docs/examples/'+f+'.json','utf8'));
  const bass = await read('bass-C');
  bass.selectedId=bass.events[2].id;
  const before=structuredClone(bass);
  const [pattern,open]=noteLists(bass);
  assert.equal(pattern.start,1);
  assert.deepEqual(pattern.notes.map(n=>[n.name,n.place,n.step]),[['C2','String 4 · fret 8',1],['C2','String 3 · fret 3',3]]);
  assert.equal(open.notes.length,4);
  assert.deepEqual(bass,before);
  const guitar=await read('guitar-F');
  assert.equal(noteLists(guitar,{min:3,max:4})[0].notes.length,6);
  assert.equal(noteLists(guitar,{min:2,max:2}).length,1);
  const [lesson]=noteLists(guitar,null,{midi:60,stringId:'s3'});
  assert.equal(lesson.notes[0].place,'String 3 · fret 5');
  guitar.events=[]; guitar.selectedId=null; guitar.settings.capo=2;
  const [atCapo]=noteLists(guitar);
  assert.equal(atCapo.notes[0].midi,66);
  assert.match(atCapo.notes[0].place,/capo 2/);
});
