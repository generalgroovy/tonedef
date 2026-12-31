// Render isolated notes through the shipped Web Audio graph without playing
// through the speakers. These measurements do not judge realism by ear.
export async function soundChecks(browser, origin) {
  const page = await browser.newPage();
  try {
    await page.goto(origin + '/tonedef/');
    return await page.evaluate(async () => {
      const { Player } = await import('./src/audio.js');
      const { defaultSettings, PRESETS } = await import('./src/model.js');
      const rate = 48000;
      const check = (ok, message) => { if (!ok) throw Error(message); };
      async function render(schedule, changes = []) {
        const player = new Player();
        const ctx = player.context = new OfflineAudioContext(1, rate, rate);
        // Only startRendering can unlock an offline context.
        player.ready = async () => {};
        await schedule(player);
        const edits = changes.map(([time, edit]) => ctx.suspend(time).then(() => {
          edit(player, ctx.currentTime);
          return ctx.resume();
        }));
        const [buffer] = await Promise.all([ctx.startRendering(), ...edits]);
        check(player.voices.size === 0, 'Voices outlived their rendered audio');
        const data = buffer.getChannelData(0);
        check(data.every(Number.isFinite), 'Non-finite audio sample');
        return data;
      }
      const peak = data => data.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
      function rms(data, from, to) {
        const segment = data.subarray(Math.round(from * rate), Math.round(to * rate));
        return Math.sqrt(segment.reduce((sum, x) => sum + x * x, 0) / segment.length);
      }
      // Project a Hann-windowed slice onto one frequency. This avoids
      // requiring the note to span a whole number of periods.
      function amplitude(data, hz, from, to) {
        const first = Math.round(from * rate), size = Math.round((to - from) * rate);
        let x = 0, y = 0;
        for (let i = 0; i < size; i++) {
          const s = data[first + i] * (1 - Math.cos(2 * Math.PI * i / size));
          const angle = 2 * Math.PI * i * hz / rate;
          x += s * Math.cos(angle);
          y += s * Math.sin(angle);
        }
        return 2 * Math.hypot(x, y) / size;
      }
      function pitchError(data, midi, from = 0.3, to = 0.56) {
        const hz = 440 * 2 ** ((midi - 69) / 12);
        // Estimate the peak with a parabola through three local samples.
        const at = f => amplitude(data, f, from, to);
        const left = at(hz - 1), mid = at(hz), right = at(hz + 1);
        check(mid > 0.005 && mid > left && mid > right && mid > at(2 * hz), 'Missing fundamental at MIDI ' + midi);
        const offset = (right - left) / (2 * (2 * mid - left - right));
        return Math.abs(1200 * Math.log2((hz + offset) / hz));
      }

      const guitar = { ...defaultSettings(), volume: 60 };
      const tuning = PRESETS['Bass · 5 strings'];
      const bass = { ...guitar, stringCount: tuning.length };
      tuning.forEach((midi, i) => { bass['open' + i] = midi; });
      const play = (midi, settings) => render(p => p.audition([midi], settings));
      const picked = await play(52, guitar);
      const low = await play(23, bass), high = await play(100, guitar);
      const errors = [pitchError(low, 23), pitchError(picked, 52), pitchError(high, 100)];
      for (const data of [low, picked, high]) {
        const early = rms(data, 0.03, 0.12), late = rms(data, 0.48, 0.57);
        check(early > late && late > 0.004, 'Missing attack or sustain');
        check(peak(data.subarray(0, rate * 0.019)) === 0 && peak(data.subarray(rate * 0.671)) === 0,
          'Audition leaked outside its note');
      }
      const fourth = (data, from = 0.04, to = 0.1) =>
        amplitude(data, 4 * 164.814, from, to) / amplitude(data, 164.814, from, to);
      const pickRatio = fourth(picked), bassRatio = fourth(await play(52, bass));
      const fingers = { ...guitar, picking: 'fingers' };
      const fingered = await play(52, fingers);
      const fingerRatio = fourth(fingered);
      check(pickRatio > 1.5 * Math.max(bassRatio, fingerRatio) && fourth(picked, 0.3, 0.4) < pickRatio,
        'Expected distinct picks, finger plucks and bass, with fading upper harmonics');
      const half = await play(52, { ...guitar, volume: 30 });
      check(Math.abs(peak(half) / peak(picked) - 0.5) < 0.001, 'Volume scaling');
      check(peak(await play(52, { ...guitar, volume: 0 })) === 0, 'Mute leaked audio');
      const unison = await render(p => p.audition(Array(12).fill(52), fingers));
      const unisonPeak = peak(unison);
      check(unisonPeak < 1 && Math.abs(unisonPeak / peak(fingered) - Math.sqrt(12)) < 0.001,
        'Twelve simultaneous strings should stay distinct and below clipping');

      let voice;
      const slide = await render(async p => { voice = await p.hold(40, guitar); },
        [[0.12, () => voice.pitch(64.5)], [0.61, () => voice.release()]]);
      errors.push(pitchError(slide, 64.5));
      check(peak(slide.subarray(rate * 0.8)) === 0, 'Held release left a tail');
      check(Math.max(...errors) < 2, 'Pitch error in cents ' + errors.join(', '));

      let cut;
      const stopped = await render(p => {
        p.voice(52, 0, 0.6, 0.132);
        p.voice(52, 0.4, 0.4, 0.132);
      }, [[0.125, (p, time) => { cut = time; p.stop(); }]]);
      check(rms(stopped, cut, cut + 0.004) > 0.0001 && peak(stopped.subarray(Math.round((cut + 0.01) * rate))) === 0,
        'Stop must fade the current note and cancel queued attacks');
      return [
        'Offline audio · 48 kHz, MIDI 23 / 52 / 100 and slide to 64.5, maximum measured pitch error ' +
          Math.max(...errors).toFixed(2) + ' cents',
        'Fourth / first harmonic · guitar ' + pickRatio.toFixed(2) + ', fingerstyle ' + fingerRatio.toFixed(2) +
          ', bass ' + bassRatio.toFixed(2),
        'Twelve-string unison peak ' + unisonPeak.toFixed(2) + ' · verified decay, half volume, mute, held release, stop fade, queued cancellation and voice cleanup',
      ];
    });
  } finally {
    await page.close();
  }
}
