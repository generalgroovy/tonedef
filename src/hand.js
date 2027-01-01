import { isBassTuning } from './timbre.js';

// These are optional teaching constraints, not measurements of a player's hand.
// A high-position shape can fit even when the same number of low frets cannot.
export function handLimits(settings, { compact = false, noBarres = false, scale, maxWidth } = {}) {
  return {
    scale: scale ?? (isBassTuning(settings) ? 864 : 648),
    maxWidth: compact ? 72 : maxWidth ?? 105,
    maxGaps: compact ? 3 : 4,
    noBarres,
  };
}

// Physical distance between fret wires in 12-tone equal temperament.
export const fretDistance = (low, high, scale) =>
  scale * (2 ** (-low / 12) - 2 ** (-high / 12));

// A fret at the capo is an effective open and cannot extend the stretch.
export function heldSpan(notes, capo, scale) {
  const frets = notes.filter(n => n.fret > capo).map(n => n.fret);
  if (!frets.length) return null;
  const low = Math.min(...frets), high = Math.max(...frets);
  return { low, high, gaps: high - low, width: fretDistance(low, high, scale) };
}

const inReach = (low, high, limits) => high - low <= limits.maxGaps &&
  fretDistance(low, high, limits.scale) <= limits.maxWidth;
const index = note => Number(note.stringId.slice(1));

// Sort by fret, then across the neck from string 6 to 1 on a standard guitar.
// Try four fingers without crossing, once each. The index can cover a barre.
// A ring finger may also cover a short barre across two or three strings.
// Notes fretted higher can ring above a barre. Lower notes, including opens
// and effective opens at a capo, would be silenced and must interrupt it.
function* placements(notes, capo, limits) {
  const held = notes.filter(n => n.fret > capo).sort((a, b) => a.fret - b.fret || index(a) - index(b));
  const fingers = [];
  function* place(i, nextFinger) {
    if (i === held.length) {
      yield fingers.slice();
      return;
    }
    const first = held[i];
    for (let finger = nextFinger; finger <= 4; finger++) {
      if (!i && first.fret - finger < capo) break;
      const canBar = !limits.noBarres && (finger === 1 || finger === 3);
      for (let j = i; j < held.length && first.fret === held[j].fret; j++) {
        if (j > i) {
          if (!canBar || (finger === 3 && index(held[j]) - index(first) > 2)) break;
          if (notes.some(note => note.fret < first.fret &&
              index(note) > index(first) && index(note) < index(held[j]))) break;
        }
        fingers.push({ finger, fret: first.fret, strings: held.slice(i, j + 1).map(n => n.stringId) });
        yield* place(j + 1, finger + 1);
        fingers.pop();
      }
    }
  }
  yield* place(0, 1);
}

// The position optimizer can inspect many chords. Avoid building all hand
// configurations there, especially for melodies and small voicings.
export function fitsHand(notes, capo, limits) {
  if (notes.length < 2) return true;
  let low = Infinity, high = 0, count = 0;
  for (const note of notes) {
    if (note.fret === capo) continue;
    low = Math.min(low, note.fret);
    high = Math.max(high, note.fret);
    count++;
  }
  if (count < 2) return true;
  if (!inReach(low, high, limits)) return false;
  return count <= 4 || (!limits.noBarres && !placements(notes, capo, limits).next().done);
}

// A shared pitch alone is insufficient. A barre that starts or ends on
// another string needs repositioning even if one of its notes stays put.
// Interior strings can be fretted higher without moving the barre.
function contact({ fret, strings }) {
  return `${fret}:${strings[0]}-${strings.at(-1)}`;
}

function keptCount(before, after) {
  let count = 0;
  for (let f = 1; f <= 4; f++) if (after[f] && before[f] === after[f]) count++;
  return count;
}

// Only compare adjacent guide steps. A rest or an open-only step releases
// the previous grip, even if the hand stays near the same fret.
export function fingerChange(previous, next) {
  if (!previous?.fingers.length || previous.reason || !next || next.reason) return null;
  const keep = next.fingers.filter(b =>
    previous.fingers.some(a => a.finger === b.finger && contact(a) === contact(b))).map(b => b.finger);
  const old = previous.fingers.map(g => g.finger);
  const current = next.fingers.map(g => g.finger);
  return {
    keep,
    lift: old.filter(f => !current.includes(f)),
    move: current.filter(f => old.includes(f) && !keep.includes(f)),
    place: current.filter(f => !old.includes(f)),
  };
}

// A common three-on-one-fret grip places the index in the middle of
// three neighboring strings. This lets it stay put between open D and A.
// Only swap separate fingers on the same fret, never parts of a barre.
function* teachingPlacements(notes, capo, limits) {
  for (const fingers of placements(notes, capo, limits)) {
    yield { fingers, extra: 0 };
    if (fingers.length !== 3 || fingers[0].finger !== 1 || fingers[1].finger !== 2 ||
        fingers.some(g => g.strings.length !== 1 || g.fret !== fingers[0].fret)) continue;
    const [a, b, c] = fingers;
    const strings = fingers.map(g => Number(g.strings[0].slice(1)));
    if (strings[1] !== strings[0] + 1 || strings[2] !== strings[1] + 1) continue;
    yield { fingers: [{ ...a, strings: b.strings }, { ...b, strings: a.strings }, c], extra: 0.1 };
  }
}

function shapes(notes, capo, limits, shared) {
  const span = heldSpan(notes, capo, limits.scale);
  if (!span) return { fingers: [], width: 0 };
  const { low, high } = span;
  const width = Math.round(span.width);
  if (!inReach(low, high, limits)) return { fingers: [], width, reason: 'reach' };

  const choices = new Map();
  for (const { fingers, extra } of teachingPlacements(notes, capo, limits)) {
    // One finger per fret is a useful starting point. Penalize deviations
    // and prefer separate fingers when a barre would offer little benefit.
    const base = low - fingers[0].finger + 1;
    let cost = (fingers[0].finger - 1) * 0.1 + extra;
    for (const [i, { finger, fret, strings }] of fingers.entries()) {
      const gap = fret - base + 1 - finger;
      cost += gap > 0 ? gap * 1.4 : -gap;
      if (strings.length > 1) cost += 2.2 + 0.05 * strings.length;
      if (i && fingers[i - 1].fret === fret) {
        const across = Number(strings[0].slice(1)) - Number(fingers[i - 1].strings.at(-1).slice(1));
        cost += Math.max(0, across - 2);
      }
    }
    let anchor = base;
    while (!inReach(anchor, high, limits)) anchor++;
    // Two grips in the same position can retain different fingers. Only
    // distinguish contacts that could recur in either adjacent step.
    let key = String(anchor);
    const contacts = [];
    if (shared.size) for (const group of fingers) {
      if (!shared.has(group.strings[0]) || !shared.has(group.strings.at(-1))) continue;
      contacts[group.finger] = contact(group);
      key += `/${group.finger}:${contacts[group.finger]}`;
    }
    if (!choices.has(key) || cost < choices.get(key).cost)
      choices.set(key, { anchor, cost, fingers, contacts });
  }
  if (!choices.size) {
    // Only blame the no-barres preference when relaxing it actually helps.
    const barre = limits.noBarres && fitsHand(notes, capo, { ...limits, noBarres: false });
    return { fingers: [], width, reason: barre ? 'barre' : 'shape' };
  }
  return { width, choices };
}

// Choose a hand position for the whole line. A rest or an open note needs
// no new position. No action here mutates a note, the picking or the project.
export function handGuide(project, limits = handLimits(project.settings)) {
  const { capo } = project.settings;
  const guide = [], grips = new Map();
  let paths = [{ score: 0 }];
  for (const [i, event] of project.events.entries()) {
    const shared = new Set();
    for (const neighbor of [project.events[i - 1], project.events[i + 1]]) {
      if (!neighbor) continue;
      for (const n of event.notes) {
        if (n.fret > capo && neighbor.notes.some(m => m.stringId === n.stringId && m.fret === n.fret))
          shared.add(n.stringId);
      }
    }
    // Repeated chords often share all their options. The local cache
    // includes which contacts matter to neighboring steps and no note IDs.
    const signature = event.notes.map(n => `${n.stringId}/${n.fret}${shared.has(n.stringId) ? '*' : ''}`).join(',');
    if (!grips.has(signature)) grips.set(signature, shapes(event.notes, capo, limits, shared));
    const { choices, ...step } = grips.get(signature);
    guide.push(step);
    if (!choices) {
      step.fingers = [];
      continue;
    }
    const next = [];
    for (const { anchor, cost, fingers, contacts } of choices.values()) {
      let best;
      for (const previous of paths) {
        const shift = previous.anchor === undefined ? 0 : anchor - previous.anchor;
        // A modest preference for keeping a finger in place, capped
        // at 1.2 points and never carried across an intervening step.
        const kept = shared.size && previous.index === i - 1 ? keptCount(previous.contacts, contacts) : 0;
        const stability = kept ? 0.9 + 0.1 * (kept - 1) : 0;
        const score = previous.score + cost + (shift ? 0.5 + 0.35 * Math.abs(shift) : 0) - stability;
        if (!best || score < best.score) best = { previous, anchor, fingers, contacts, shift, score, step, index: i };
      }
      next.push(best);
    }
    paths = next;
  }
  let end = paths.reduce((best, path) => path.score < best.score ? path : best);
  for (; end.previous; end = end.previous) {
    end.step.fingers = end.fingers.map(g => ({ ...g, strings: g.strings.slice() }));
    end.step.shift = end.shift;
  }
  return guide;
}
