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
  let signal = 'quiet';
  const window = maxLag * 2;
  function difference(lag) {
    let d = 0;
    for (let i=0; i<window; i++) {
      const diff = wave[i] - wave[i+lag];
      d += diff * diff;
    }
    return d;
  }
  function refine(center,a,b,c) {
    const bend = a+c-2*b;
    return center + (bend>0 ? Math.max(-.5, Math.min(.5,(a-c)/(2*bend))) : 0);
  }
  function near(period) {
    const k = Math.round(period);
    return refine(k,difference(k-1),difference(k),difference(k+1));
  }
  // Score at a fractional period. Integer-only comparisons can mistakenly
  // halve a high note whose true period sits between two sample offsets.
  function residual(period) {
    const k = Math.floor(period), fraction = period-k;
    let d = 0;
    for (let i=0;i<window;i++) {
      const delay = wave[i+k] + fraction*(wave[i+k+1]-wave[i+k]);
      d += (wave[i]-delay)**2;
    }
    return d/window;
  }
  function detect(input) {
    signal = 'quiet';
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
    signal = 'unclear';
    let sum = 0, previous = 1;
    for (let lag=1; lag<=maxLag; lag++) {
      const d = difference(lag);
      delta[lag] = d;
      sum += d;
      const normalized = sum ? d * lag / sum : 1;
      if (lag >= 3 && previous < .14 && normalized >= previous) {
        // A loud second or third harmonic can create a false first dip.
        // Prefer a longer period only when it fits substantially better.
        let first = refine(lag-1,delta[lag-2],delta[lag-1],delta[lag]);
        if (first > 96 && previous > .012) {
          // Noisy bass can show a shallow ripple just before the true dip.
          // Compare a short neighbourhood before choosing a whole cycle.
          let center=lag-1, best=delta[center];
          for(let k=lag+1;k<=Math.min(maxLag-1,first*1.065);k++) {
            const error=difference(k);
            if(error<best) { best=error;center=k; }
          }
          first=near(center);
        }
        let period = first;
        const initial = residual(first);
        // Short periods have larger interpolation errors. Raise the bar
        // there to protect high notes. A dip at two thirds of a period
        // needs ×1.5, the other early dips need ×2 or ×3.
        if (initial > (first<16 ? .11 : .04)*variance) {
          for (const n of [1.5,2,3]) {
            if (n*first > maxLag-2) break;
            const candidate = near(n*first);
            if (residual(candidate) < .35*initial) { period=candidate; break; }
          }
        }
        // Measuring several cycles reduces the effect of sample spacing
        // and small errors in noisy attacks. Never use the expected note.
        const cycles = Math.min(5,Math.floor((maxLag-2)/period));
        if (cycles>1) period = near(period*cycles)/cycles;
        const hz = reduced/period;
        if (hz < MIN_HZ || hz > MAX_HZ) return null;
        signal = 'pitch';
        return hz;
      }
      previous = normalized;
    }
    return null;
  }
  return { size, detect, get signal() { return signal; } };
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
