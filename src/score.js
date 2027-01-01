import { playbackPlan } from './audio.js';
import { clone, emptyEvent, MAX_EVENTS, namedNotes, PPQ, stringNumber, stringsOf, uid, validateProject } from './model.js';
import { pretty, spellPitch } from './theory.js';
import { isBassTuning } from './timbre.js';

// White space on the staff is for legibility. Event ticks are always the
// source of timing, including imported lengths and a partially filled bar.
export const LENGTHS = [
  [384, 'Whole · 4'], [288, 'Dotted half · 3'], [192, 'Half · 2'],
  [144, 'Dotted quarter · 1½'], [96, 'Quarter · 1'], [72, 'Dotted eighth · ¾'],
  [64, 'Triplet quarter · ⅔'], [48, 'Eighth · ½'], [36, 'Dotted sixteenth · ⅜'],
  [32, 'Triplet eighth · ⅓'], [24, 'Sixteenth · ¼'], [16, 'Triplet sixteenth · ⅙'],
  [12, 'Thirty-second · ⅛'],
];

// Each symbol has a base denominator and optionally a dot or a 3:2 tuplet.
// A remaining fraction too small to spell is marked in ticks, never rounded.
const symbols = [1, 2, 4, 8, 16, 32, 64].flatMap(base => {
  const ticks = 4 * PPQ / base;
  return [{ base, ticks }, { base, ticks: ticks * 1.5, dotted: true },
    { base, ticks: ticks * 2 / 3, triplet: true }];
}).sort((a, b) => b.ticks - a.ticks);

// Minimum-cost exact decomposition for one bar. Prefer ordinary binary
// values over isolated triplets when e.g. a quarter plus a sixteenth works.
const spells = [{ cost: 0, parts: [] }];
function spellDuration(ticks) {
  while (spells.length <= ticks) {
    const n = spells.length;
    let best = { cost: Infinity, parts: [{ ticks: n, custom: true }] };
    for (const symbol of symbols) {
      if (symbol.ticks > n) continue;
      const tail = spells[n - symbol.ticks];
      const cost = tail.cost + 1 + (symbol.triplet ? 2 : 0);
      if (cost < best.cost) best = { cost, parts: [symbol, ...tail.parts] };
    }
    spells.push(best);
  }
  return spells[ticks].parts;
}

function pitch(note, bass) {
  const name = pretty(note.name);
  const [, letter, signs, octave] = /^([A-G])([♯♭]*)(-?\d+)$/.exec(name);
  // Guitar and bass sound one octave below written pitch. One position is
  // a staff line or space. The bottom lines are written E4 and G2.
  const written = (Number(octave) + 1) * 7 + 'CDEFGAB'.indexOf(letter);
  return { name, signs, position: written - (bass ? 18 : 30) };
}

function groupTriplets(parts) {
  for (let i = 0; i < parts.length; i++) {
    const first = parts[i];
    if (!first.triplet) continue;
    // Close the shortest complete 3:2 group, including swing (2 + 1)
    // and subdivided beats (1 + 1 + ½ + ½). Never span a barline.
    let ticks = 0;
    first.group = 1;
    for (let j = i; j < Math.min(i + 4, parts.length); j++) {
      const p = parts[j];
      if (!p.triplet || p.bar !== first.bar) break;
      ticks += p.ticks;
      if (!Number.isInteger(Math.log2(ticks / 3))) continue;
      first.group = j - i + 1;
      i = j;
      break;
    }
  }
}

function barFragment(ticks, beatTicks, barTicks, position) {
  // Reveal the strong third beat when a syncopated step in 4/4 starts and
  // ends between pulses. Keep a single tuplet intact when possible.
  if (barTicks === 4 * PPQ && beatTicks === PPQ && position % 6 === 0 && ticks % 6 === 0 &&
      position % PPQ && (position + ticks) % PPQ) {
    const toMiddle = 2 * PPQ - position % barTicks;
    if (toMiddle > 0 && ticks > toMiddle && !symbols.some(s => s.triplet && s.ticks === ticks))
      return toMiddle;
  }
  // In 6/8, 9/8 and 12/8 expose dotted-quarter beats with ties instead
  // of hiding the second pulse inside a half note. Preserve complete
  // dotted values and single triplets that fit within the bar.
  if (beatTicks !== PPQ * 1.5) return ticks;
  const remaining = beatTicks - position % beatTicks;
  if (ticks <= remaining) return ticks;
  if (ticks % beatTicks === 0 && remaining === beatTicks && symbols.some(s => s.ticks === ticks)) return ticks;
  if (symbols.some(s => s.triplet && s.ticks === ticks)) return ticks;
  return remaining;
}

export function scorePlan(project) {
  const { beatTicks, barTicks, events: played } = playbackPlan(project);
  const bass = isBassTuning(project.settings), parts = [];
  const strings = stringsOf(project.settings).reverse().map(s => ({
    number: stringNumber(project.settings, s.id), name: pretty(spellPitch(s.open, project.settings)),
  }));
  let tick = 0;
  const events = project.events.map((event, index) => {
    const pitches = namedNotes(event, project.settings).map(note => pitch(note, bass));
    // Read the original string IDs. Pitch alone cannot distinguish two
    // unison strings, an alternate tuning or a capo.
    const positions = event.notes.map((n, i) => ({ string: stringNumber(project.settings, n.stringId), fret: n.fret, name: pitches[i].name }))
      .sort((a,b) => a.string - b.string);
    const tab = positions.map(({ string, fret }) => ({ string, fret }));
    const start = tick, end = start + event.duration, fragments = [];
    while (tick < end) {
      const room = barTicks - tick % barTicks;
      const fragment = barFragment(Math.min(end - tick, room), beatTicks, barTicks, tick);
      for (const symbol of spellDuration(fragment)) {
        const part = { ...symbol, start: tick, bar: Math.floor(tick / barTicks) + 1, index, pitches,
          tieIn: pitches.length > 0 && tick > start, tieOut: pitches.length > 0 && tick + symbol.ticks < end };
        fragments.push(part);
        parts.push(part);
        tick += symbol.ticks;
      }
    }
    return { id: event.id, index, start, bar: fragments[0].bar, pulse: 1 + Math.floor(start % barTicks / beatTicks),
      offset: start % barTicks % beatTicks, duration: event.duration, locked: event.locked,
      pitches, tab, tabNames: positions.map(n => n.name), stroke: played[index].stroke, fragments };
  });
  groupTriplets(parts);
  return { events, parts, strings, bass, capo: project.settings.capo, meter: project.settings.meter, barTicks, beatTicks, ticks: tick };
}

// Describe the same pulse the metronome uses. Unfamiliar subdivisions
// retain their exact timing instead of being rounded to a nearby fraction.
const fractions = [
  [1,2,'half a pulse'], [1,3,'one third of a pulse'], [2,3,'two thirds of a pulse'],
  [1,4,'a quarter of a pulse'], [3,4,'three quarters of a pulse'],
  [1,6,'one sixth of a pulse'], [1,8,'one eighth of a pulse'], [3,8,'three eighths of a pulse'],
];

function pulseLength(ticks, beat) {
  const whole = Math.floor(ticks / beat), remainder = ticks % beat;
  const full = whole + (whole === 1 ? ' pulse' : ' pulses');
  if (!remainder) return full;
  const part = fractions.find(([n,d]) => remainder * d === beat * n);
  if (!part) return ticks + (ticks === 1 ? ' tick' : ' ticks') + ` (${beat} per pulse)`;
  return whole ? full + ' and ' + part[2] : part[2];
}

function spokenPitch(name) {
  return name.replace(/♯+|♭+/g, signs => {
    const sign = signs[0] === '♯' ? 'sharp' : 'flat';
    const count = ['', '', 'double ', 'triple ', 'quadruple '][signs.length];
    return count == null ? ' ' + signs.length + ' ' + sign + 's' : ' ' + count + sign;
  }).replace(/(-?\d+)$/, ' $1');
}

export function pulseGuide(plan) {
  const unit = plan.beatTicks === PPQ ? 'a quarter note' : plan.beatTicks === PPQ / 2 ? 'an eighth note' : 'a dotted quarter note';
  return `Each click marks one pulse. In ${plan.meter}, that lasts ${unit}.`;
}

export function stepWords(event, plan) {
  const { bar, pulse, offset, duration, stroke, tab, tabNames } = event;
  const when = `Bar ${bar}, pulse ${pulse}` + (offset ? ' + ' + pulseLength(offset, plan.beatTicks) : '');
  const length = pulseLength(duration, plan.beatTicks);
  if (!tab.length) return { when, action: 'Rest', positions: [], timing: 'Stay silent for ' + length };
  const actions = tab.length > 1
    ? { up: 'Strum up', down: 'Strum down', fingers: 'Pluck together', free: 'Play a chord' }
    : { up: 'Upstroke', down: 'Downstroke', fingers: 'Pluck', free: 'Play' };
  const positions = tab.map(({string, fret}, i) => {
    const where = fret !== plan.capo ? 'fret ' + fret : plan.capo ? 'open at capo ' + fret : 'open';
    return `String ${string}, ${where} (${spokenPitch(tabNames[i])})`;
  });
  if (stroke === 'down') positions.reverse();
  return { when, action: actions[stroke], positions, timing: 'Hold for ' + length };
}

export function rhythmEdit(project, action, ticks, range) {
  const next = clone(project);
  const index = next.events.findIndex(e => e.id === next.selectedId);
  const event = next.events[index];
  if (!event) throw Error('Choose a step on the staff first.');
  if (event.locked) throw Error('Release this step before changing its rhythm.');
  if (action === 'length') {
    if (!LENGTHS.some(([n]) => n === ticks)) throw Error('Choose a note length.');
    event.duration = ticks;
  } else if (action === 'rest') {
    next.events.splice(index + 1, 0, emptyEvent('rest', event.duration));
  } else if (action === 'two' || action === 'three') {
    const count = action === 'two' ? 2 : 3;
    if (event.duration % count) throw Error('This length cannot be divided evenly.');
    event.duration /= count;
    const copies = Array.from({ length: count - 1 }, () => {
      const copy = clone(event);
      copy.id = uid();
      for (const note of copy.notes) note.id = uid();
      return copy;
    });
    next.events.splice(index + 1, 0, ...copies);
  } else throw Error('Unknown rhythm change.');
  if (next.events.length > MAX_EVENTS) throw Error('The pattern can hold up to 128 steps.');
  // Keep the passage on the same music when a step splits, including edits
  // before the current range. An inserted rest belongs to its preceding step.
  const added = next.events.length - project.events.length;
  const scope = range && {
    min: range.min + (index + 1 < range.min ? added : 0),
    max: range.max + (index + 1 <= range.max ? added : 0),
  };
  return { project: validateProject(next), range: scope };
}
