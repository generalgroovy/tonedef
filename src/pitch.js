// Estimate a single steady fundamental. The cumulative mean normalized
// difference follows de Cheveigné & Kawahara (YIN). Reject noisy windows
// instead of selecting the closest available note or using the target.
export const MIN_HZ = 25, MAX_HZ = 2800;
export const hzFor = midi => 440 * 2 ** ((midi - 69) / 12);
export const centsFrom = (hz, midi) => 1200 * Math.log2(hz / hzFor(midi));

export function makeDetector(rate) {
  // Retain at least three periods of the lowest supported note. Average
  // adjacent samples before decimating so high sample rates stay affordable.
  const stride = Math.max(1, Math.floor(rate / 22000));
  const reduced = rate / stride;
  const maxLag = Math.ceil(reduced / MIN_HZ) + 2;
  const size = 2 ** Math.ceil(Math.log2(3 * maxLag * stride));
  const wave = new Float32Array(3 * maxLag);
  const delta = new Float64Array(maxLag + 1);
  function detect(input) {
    if (input.length < wave.length * stride) return null;
    let offset = input.length - wave.length * stride, power = 0, mean = 0;
    for (let i=0; i<wave.length; i++) {
      let sample = 0;
      for (let n=0; n<stride; n++) sample += input[offset++];
      wave[i] = sample /= stride;
      power += sample * sample;
      mean += sample;
    }
    const variance = power / wave.length - (mean / wave.length) ** 2;
    if (!Number.isFinite(variance) || variance < 0.003 ** 2) return null;

    let sum = 0, previous = 1;
    const window = maxLag * 2;
    for (let lag=1; lag<=maxLag; lag++) {
      let d = 0;
      for (let i=0; i<window; i++) {
        const diff = wave[i] - wave[i+lag];
        d += diff * diff;
      }
      delta[lag] = d;
      sum += d;
      const normalized = sum ? d * lag / sum : 1;
      if (lag >= 3 && previous < .14 && normalized >= previous) {
        // Refine the chosen period on the unnormalized curve to avoid
        // pushing high pitches sharp. Never search ahead for a lower octave.
        const a = delta[lag-2], b = delta[lag-1], c = delta[lag];
        const bend = a + c - 2*b;
        const shift = bend > 0 ? Math.max(-.5, Math.min(.5, (a-c)/(2*bend))) : 0;
        const hz = reduced / (lag-1+shift);
        return hz >= MIN_HZ && hz <= MAX_HZ ? hz : null;
      }
      previous = normalized;
    }
    return null;
  }
  return { size, detect };
}

// Require a consistent pitch for several frames. A single loud attack or a
// fleeting match while changing strings must never advance a player.
export function pitchTracker() {
  let readings = [];
  return hz => {
    if (!Number.isFinite(hz) || hz < MIN_HZ || hz > MAX_HZ) {
      readings = [];
      return null;
    }
    if (readings.some(f => Math.abs(1200 * Math.log2(f / hz)) > 22)) readings = [];
    readings.push(hz);
    if (readings.length < 3) return null;
    if (readings.length > 3) readings.shift();
    return [...readings].sort((a,b) => a-b)[1];
  };
}

export function comparePitch(hz, target) {
  const cents = Math.round(centsFrom(hz, target));
  return { cents, midi: Math.round(69 + 12 * Math.log2(hz / 440)),
    result: Math.abs(cents) <= 15 ? 'match' : cents < 0 ? 'low' : 'high' };
}
