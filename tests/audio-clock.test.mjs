import test from 'node:test';
import assert from 'node:assert/strict';
import { Player, playbackPlan } from '../src/audio.js';
import { example } from '../src/model.js';

function clock(t) {
  let pump;
  t.mock.method(globalThis, 'setInterval', fn => { pump = fn; return 1; });
  t.mock.method(globalThis, 'clearInterval', () => {});
  const player = new Player(), voices = [];
  player.context = { state: 'running', currentTime: 0 };
  player.voice = (midi, start, duration, volume, wave) => voices.push({ midi, start, wave });
  return {
    player, voices,
    advance(time) { player.context.currentTime = time; pump(); },
  };
}

test('one count-in bar has exactly the specified number of clicks at every supported tempo', async t => {
  const { player, voices, advance } = clock(t);
  const p = example();
  p.events = p.events.slice(0, 1);
  Object.assign(p.settings, { metronome: false, loop: false, waveform: 'guitar' });
  for (const [meter, beats] of Object.entries({
    '2/4': 2, '3/4': 3, '4/4': 4, '5/4': 5, '6/8': 2, '7/8': 7, '9/8': 3, '12/8': 4,
  })) {
    for (let tempo = 30; tempo <= 240; tempo++) {
      Object.assign(p.settings, { meter, tempo });
      player.context.currentTime = 0;
      voices.length = 0;
      const plan = playbackPlan(p, { countIn: true });
      await player.playPlan(plan, p.settings);
      for (let now = 0.05; now < player.origin + 0.1; now += 0.05) advance(now);
      const clicks = voices.filter(v => v.wave === 'sine');
      assert.equal(clicks.length, beats, meter + ' at ' + tempo);
      assert.ok(clicks.every((v, i) => Math.abs(v.start - (0.07 + i * plan.countIn / beats)) < 1e-8));
      assert.equal(voices.filter(v => v.wave !== 'sine').length, p.events[0].notes.length);
    }
  }
});

test('after a long stall the transport drops stale attacks and resumes on the original clock', async t => {
  const { player, voices, advance } = clock(t);
  const p = example();
  p.events = p.events.slice(0, 1);
  p.events[0].duration = 96;
  Object.assign(p.settings, { tempo: 120, metronome: true, loop: true });
  await player.play(p);
  voices.length = 0;
  advance(20);
  assert.equal(voices.filter(v => v.wave === 'sine').length, 1);
  assert.equal(voices.length, 1 + p.events[0].notes.length);
  assert.ok(voices.every(v => v.start >= 20));
  assert.equal(voices.find(v => v.wave === 'sine').start, 20.07);
  voices.length = 0;
  advance(20.3);
  assert.equal(voices.length, 0);
  p.settings.loop = false;
  await player.play(p, { countIn: true });
  voices.length = 0;
  advance(90);
  assert.equal(voices.length, 0);
  assert.equal(player.running, false);
});

test('held notes ramp down once on browsers without cancelAndHoldAtTime', () => {
  const scheduled = [], stops = [];
  const envelope = {
    value: 0.075, linearRampToValueAtTime() {}, setValueAtTime() {},
    exponentialRampToValueAtTime(value, time) { scheduled.push([value, time]); },
    cancelScheduledValues(time) { scheduled.push(['cancel', time]); },
  };
  const player = new Player();
  player.context = {
    currentTime: 1,
    createGain: () => ({ gain: envelope, connect() {} }),
    createOscillator: () => ({ frequency: {}, start() {}, stop(time) { stops.push(time); }, connect(n) { return n; } }),
  };
  const held = player.voice(60, 1, 20, 0.1, 'triangle', true);
  player.context.currentTime = 2;
  held.release();
  held.release();
  assert.deepEqual(scheduled.slice(-2), [['cancel', 2], [0.0001, 2.14]]);
  assert.deepEqual(stops, [21.03, 2.16]);
});
