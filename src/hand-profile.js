import { handLimits, heldSpan } from './hand.js';
import { isBassTuning } from './timbre.js';

// Capture only the four guide preferences. Never persist a chord, project ID
// or calibration example. Access to localStorage itself can throw.
const family = settings => isBassTuning(settings) ? 'bass' : 'guitar';
const key = settings => `tonedef.hand.${family(settings)}.v1`;
const measure = (value, min, max) => typeof value === 'number' &&
  value >= min && value <= max && Number.isInteger(value * 10);

function profile(value) {
  if (!value || !measure(value.scale, 200, 1500) || !measure(value.maxWidth, 1, 300) ||
      typeof value.compact !== 'boolean' || typeof value.noBarres !== 'boolean') return null;
  const { scale, maxWidth, compact, noBarres } = value;
  return { scale, maxWidth, compact, noBarres };
}

function defaults(settings) {
  const { scale, maxWidth } = handLimits(settings);
  return { scale, maxWidth, compact: false, noBarres: false };
}

export function readHandProfile(settings, storage) {
  try {
    const saved = (storage ?? globalThis.localStorage).getItem(key(settings));
    if (saved) return profile(JSON.parse(saved)) ?? defaults(settings);
  } catch { /* Continue with a temporary preview. */ }
  return defaults(settings);
}

export function saveHandProfile(settings, value, storage) {
  try {
    const store = storage ?? globalThis.localStorage;
    if (value === null) store.removeItem(key(settings));
    else {
      const checked = profile(value);
      if (!checked) return false;
      store.setItem(key(settings), JSON.stringify(checked));
    }
    return true;
  } catch { return false; }
}

// The smallest tenth of a millimetre that still includes the example.
// One scale length estimates distance along the neck only.
export function exampleReach(notes, settings, scale) {
  const span = heldSpan(notes, settings.capo, scale);
  if (!span?.gaps || span.gaps > 4) return null;
  const width = Math.ceil(span.width * 10) / 10;
  return measure(width, 1, 300) ? { low: span.low, high: span.high, width } : null;
}

export function profileControls(settings) {
  return `<details id="hand-options">
    <summary>Reach &amp; barres</summary>
    <label><input id="hand-compact" type="checkbox"> Shorter reach (72 mm, 3 gaps)</label>
    <label><input id="hand-separate" type="checkbox"> No barres</label>
    <p id="hand-estimate"></p>
    <div class="hand-measures">
      <label>Scale length (mm)<input type="number" inputmode="decimal" id="hand-scale" min="200" max="1500" step="0.1" required></label>
      <label>Reach limit (mm)<input type="number" inputmode="decimal" id="hand-reach" min="1" max="300" step="0.1" required></label>
    </div>
    <p>Use your instrument’s scale length or double the distance from the nut to the 12th fret wire. For reach, use two frets you already play together easily.</p>
    <button id="hand-use-span"></button>
    <p>Estimates cover spacing along the neck only. Choose what feels right for you.</p>
    <div class="button-row">
      <button id="hand-save">Remember for ${family(settings)}</button>
      <button id="hand-reset">Reset to defaults</button>
    </div>
    <p id="hand-status" role="status">Preview only until you save. Saved choices stay in this browser.</p>
  </details>`;
}

export function setupProfile($, settings, update) {
  const scale = $('#hand-scale'), reach = $('#hand-reach'), compact = $('#hand-compact');
  const separate = $('#hand-separate'), useSpan = $('#hand-use-span'), status = $('#hand-status');
  let regular, active, sample;
  function set(value) {
    regular = value.maxWidth;
    compact.checked = value.compact;
    separate.checked = value.noBarres;
    scale.value = value.scale;
    reach.value = value.compact ? 72 : regular;
    active = value;
  }
  set(readHandProfile(settings));

  function change() {
    const value = profile({ scale: scale.valueAsNumber, maxWidth: compact.checked ? regular : reach.valueAsNumber,
      compact: compact.checked, noBarres: separate.checked });
    if (!value) {
      const invalid = scale.validity.valid ? reach : scale;
      status.textContent = `Use ${invalid.min} to ${invalid.max} mm, with at most one decimal place. The previous values still apply.`;
      invalid.reportValidity();
      return false;
    }
    const changed = Object.keys(value).some(key => value[key] !== active[key]);
    regular = value.maxWidth;
    active = value;
    status.textContent = 'Previewing these choices. Remember them to use next time.';
    if (changed) update();
    return true;
  }
  compact.onchange = () => {
    reach.value = compact.checked ? 72 : regular;
    change();
  };
  scale.onchange = separate.onchange = change;
  reach.onchange = () => { compact.checked = false; change(); };
  useSpan.onclick = () => {
    if (!sample) return;
    reach.value = sample.width;
    compact.checked = false;
    change();
  };
  $('#hand-save').onclick = () => {
    if (change()) status.textContent = saveHandProfile(settings, active)
      ? `Saved for ${family(settings)} in this browser.`
      : 'Browser storage is unavailable. These choices work in this preview.';
  };
  $('#hand-reset').onclick = () => {
    set(defaults(settings));
    update();
    status.textContent = saveHandProfile(settings, null)
      ? `Restored the ${family(settings)} defaults in this browser.`
      : 'Using defaults for this preview. Browser storage is unavailable.';
  };
  return {
    limits: () => handLimits(settings, active),
    describe(notes, limits, width) {
      sample = exampleReach(notes, settings, limits.scale);
      useSpan.hidden = !sample;
      useSpan.textContent = sample ? `Use frets ${sample.low}–${sample.high} as my limit (${sample.width} mm)` : '';
      const spacing = width ? `These frets are about ${width} mm apart. ` : '';
      $('#hand-estimate').textContent = spacing +
        `Guide for ${family(settings)} · ${limits.scale} mm scale · up to ${limits.maxWidth} mm across ${limits.maxGaps} fret gaps.`;
    },
  };
}
