// Use the full tuning so a capo, high fret or slide never switches the
// instrument. Extended-range guitars also have a low string but reach higher.
export function isBassTuning(settings) {
  const open = Array.from({ length: settings.stringCount }, (_, i) => settings["open" + i]);
  return Math.min(...open) <= 30 && Math.max(...open) <= 52;
}

export function instrument(settings) {
  if (settings.waveform !== "guitar") return settings.waveform;
  return isBassTuning(settings) ? "bass" : "guitar";
}

const strings = {
  guitar: { position: 0.125, attack: 0.002, cutoff: 28, sustainCutoff: 3.1, decay: 0.24, body: 0.62, tail: 1.15 },
  bass:   { position: 0.205, attack: 0.005, cutoff: 15, sustainCutoff: 2.2, decay: 0.17, body: 0.77, tail: 1.65 },
};

const waveCache = new WeakMap();
function stringWave(ctx, wave, fingers) {
  // At most four normalized wavetables per context. A pluck further from
  // the bridge suppresses upper harmonics. The fractional rolloff models
  // a brighter pickup than ideal triangular string displacement (1/h²).
  let waves = waveCache.get(ctx);
  if (!waves) {
    waves = new Map();
    waveCache.set(ctx, waves);
  }
  const key = fingers ? wave + "-fingers" : wave;
  if (!waves.has(key)) {
    const position = strings[wave].position + (fingers ? 0.055 : 0);
    const imag = new Float32Array(33);
    for (let h = 1; h < imag.length; h++)
      imag[h] = Math.sin(Math.PI * h * position) / h ** (fingers ? 1.7 : 1.5);
    waves.set(key, ctx.createPeriodicWave(new Float32Array(imag.length), imag));
  }
  return waves.get(key);
}

export function pluck(ctx, osc, envelope, { wave, stroke, start, duration, volume, held }) {
  const shape = strings[wave];
  const fingers = stroke === "fingers";
  osc.setPeriodicWave(stringWave(ctx, wave, fingers));
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 0.35;
  const cutoff = multiple => Math.min(ctx.sampleRate * 0.45, osc.frequency.value * multiple);
  filter.frequency.setValueAtTime(cutoff(shape.cutoff), start);
  filter.frequency.exponentialRampToValueAtTime(
    cutoff(shape.sustainCutoff), start + Math.min(shape.decay, duration * 0.8));

  // Keep the transient independent of tempo. The body then rings down
  // more slowly, with enough sustain to hear long bends on a held fret.
  const attack = Math.min(shape.attack * (fingers ? 1.5 : 1), duration * 0.2);
  const transient = Math.min(0.09, duration * 0.45);
  const release = duration - Math.min(0.09, duration * 0.3);
  const body = volume * shape.body;
  const tail = Math.max(held ? 0.16 : 0.04, Math.exp(-(release - transient) / shape.tail));
  envelope.linearRampToValueAtTime(volume, start + attack);
  envelope.exponentialRampToValueAtTime(body, start + transient);
  envelope.exponentialRampToValueAtTime(body * tail, start + release);
  return filter;
}
