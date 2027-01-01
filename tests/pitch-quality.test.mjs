import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { makeDetector } from '../src/pitch.js';

test('990 controlled signals include overtone-dominant and noisy inputs at three sample rates',()=>{
  const results=execFileSync(process.execPath,['scripts/pitch-profile.mjs'],{encoding:'utf8'}).trim().split(/\r?\n/);
  assert.equal(results.length,5);
  for (const result of results) {
    const report=JSON.parse(result.slice(result.indexOf('{')));
    assert.equal(report.samples,198);
    assert.equal(report.within10,198,result);
  }
});

test('quiet input is distinct from loud unclear sound even when neither has a pitch',()=>{
  const detector=makeDetector(48000);
  const buffer=new Float32Array(detector.size);
  assert.equal(detector.detect(buffer),null);
  assert.equal(detector.signal,'quiet');
  let seed=315;
  for(let i=0;i<buffer.length;i++) buffer[i]=((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648-1)*.6;
  assert.equal(detector.detect(buffer),null);
  assert.equal(detector.signal,'unclear');
  for(let i=0;i<buffer.length;i++)buffer[i]=.15*Math.sin(i*2*Math.PI*110/48000);
  assert.ok(detector.detect(buffer));
  assert.equal(detector.signal,'pitch');
  assert.equal(detector.detect(buffer.fill(0)),null);
  assert.equal(detector.signal,'quiet');
});
