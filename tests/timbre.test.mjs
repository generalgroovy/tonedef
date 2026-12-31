import test from 'node:test';
import assert from 'node:assert/strict';
import { instrument, isBassTuning, pluck } from '../src/timbre.js';
import { Player, playbackPlan } from '../src/audio.js';
import { createNote, defaultProject, emptyEvent, PRESETS } from '../src/model.js';

test('Plucked voice follows the physical tuning, including extended guitars and alternate bass tunings', () => {
  const { settings } = defaultProject();
  for (const [name, tuning] of Object.entries(PRESETS)) {
    settings.stringCount = tuning.length;
    tuning.forEach((value, i) => { settings['open' + i] = value; });
    settings.capo = 12;
    settings.enabled0 = false;
    assert.equal(instrument(settings), name.startsWith('Bass') ? 'bass' : 'guitar', name);
  }
  Object.assign(settings, { stringCount: 4, open0: 43, open1: 26, open2: 38, open3: 33 });
  assert.equal(isBassTuning(settings), true);
  for (const waveform of ['triangle', 'sine']) {
    settings.waveform = waveform;
    assert.equal(instrument(settings), waveform);
  }
});

test('Plucks share only their wavetable within a context and keep ramps ordered for short and held notes', () => {
  const ramp = () => ({
    events: [],
    setValueAtTime(...event) { this.events.push(event); },
    linearRampToValueAtTime(...event) { this.events.push(event); },
    exponentialRampToValueAtTime(...event) { this.events.push(event); },
  });
  const ctx = {
    sampleRate: 44100,
    createPeriodicWave: (real, imag) => ({ real, imag }),
    createBiquadFilter: () => ({ frequency: ramp(), Q: {} }),
  };
  const osc = { frequency: { value: 440 }, setPeriodicWave(wave) { this.wave = wave; } };
  const waves = new Set(), filters = new Set();
  for (const wave of ['bass', 'guitar']) {
    for (const stroke of ['up', 'down', 'fingers']) {
      for (const duration of [0.0003, 0.04, 0.65, 20]) {
        const gain = ramp();
        const filter = pluck(ctx, osc, gain, { wave, stroke, duration, volume: 0.132, start: 1, held: duration === 20 });
        waves.add(osc.wave);
        filters.add(filter);
        for (const param of [gain, filter.frequency]) {
          let previous = 1;
          for (const [value, at] of param.events) {
            assert.ok(Number.isFinite(value) && value > 0);
            assert.ok(at >= previous && at < 1 + duration);
            previous = at;
          }
        }
        assert.ok(gain.events[0][0] > gain.events.at(-1)[0]);
      }
    }
  }
  assert.equal(waves.size, 4, 'Pick and fingers for each instrument');
  assert.equal(filters.size, 24, 'A filter per pluck');
  pluck({ ...ctx }, osc, ramp(), { wave: 'bass', stroke: 'up', duration: 1, volume: 0.1, start: 0 });
  assert.ok(!waves.has(osc.wave), 'Never attach a wavetable from another context');
});

test('Every attack and click fits inside its turn even for a 12-string one-tick import', async t => {
  t.mock.method(globalThis, 'setInterval', () => 1);
  t.mock.method(globalThis, 'clearInterval', () => {});
  const player = new Player(), project = defaultProject();
  player.context = { state: 'running', currentTime: 0 };
  const scheduled = [];
  player.voice = (midi, start, duration, volume, wave, held, stroke) =>
    scheduled.push({ start, duration, wave, stroke, volume });
  Object.assign(project.settings, { stringCount: 12, tempo: 240, metronome: true });
  const event = emptyEvent('chord', 1);
  project.events = [event];
  for (let i = 0; i < 12; i++) {
    project.settings['open' + i] = 52;
    event.notes.push(createNote('s' + i, 0));
  }
  for (const stroke of ['up', 'down', 'fingers']) {
    scheduled.length = 0;
    event.picking = stroke;
    const plan = playbackPlan(project, { response: true });
    assert.equal(new Set(plan.events[0].notes.map(n => n.stringId)).size, 12);
    await player.playPlan(plan, project.settings);
    const strings = scheduled.filter(v => v.wave === 'guitar');
    assert.equal(strings.length, 12);
    assert.ok(strings.every(v => v.stroke === stroke));
    assert.equal(new Set(strings.map(v => v.start)).size, stroke === 'fingers' ? 1 : 12);
    const clicks = scheduled.filter(v => v.wave === 'sine');
    assert.equal(clicks.length, 2);
    for (const voice of [...strings, clicks[0]]) {
      assert.ok(voice.duration > 0 && voice.start + voice.duration <= player.origin + plan.passDuration + 1e-10);
    }
    assert.ok(clicks[1].start + clicks[1].duration <= player.origin + plan.duration + 1e-10);
    player.stop();
  }
});
