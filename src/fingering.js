import { clone, midiOf, positionChoices, stringNumber, validateProject } from "./model.js";
import { validatePassage } from "./focused-practice.js";
import { fitsHand, handLimits, heldSpan } from "./hand.js";

const stringIndex = note => Number(note.stringId.slice(1));

// Use the same physical limits as practice generation. Existing music can be
// chromatic or outside the generation pitch range, so only filter positions.
function positionsByPitch({ settings, practice }, all = false) {
  const positions = positionChoices({ ...settings, inKey: false, lowPitch: 0, highPitch: 127 }, all);
  const byPitch = new Map();
  for (const { midi, stringId, fret } of positions) {
    if (!all && practice && !practice.stringIds.includes(stringId)) continue;
    if (!byPitch.has(midi)) byPitch.set(midi, []);
    const position = { stringId, fret };
    byPitch.get(midi).push({ string: stringIndex(position), position });
  }
  return byPitch;
}

// Keep doubled centers to represent half-frets and half-strings exactly.
// Charge four points per fret of stretch, two per skipped string. Effective
// opens sound under the picking hand but require no fretting-hand position.
function shape(notes, capo) {
  let low = Infinity, high = -Infinity, first = Infinity, last = -Infinity;
  for (const note of notes) {
    const index = stringIndex(note);
    first = Math.min(first, index);
    last = Math.max(last, index);
    if (note.fret === capo) continue;
    low = Math.min(low, note.fret);
    high = Math.max(high, note.fret);
  }
  const span = low === Infinity ? 0 : high - low;
  return {
    fret: low === Infinity ? null : low + high,
    string: first + last,
    span,
    effort: 4 * span + 2 * (last - first + 1 - notes.length),
  };
}

// A strum must keep its pitch order even with re-entrant tunings and unisons.
// Once the strings are chosen, each pitch fixes exactly one fret. This bounds
// the search to C(12,6) = 924 voicings per step instead of 12! permutations.
function visitPositions(event, settings, byPitch, visit) {
  const voices = event.notes.map((note, index) => ({
    index, note, positions: byPitch.get(midiOf(note, settings)) ?? [],
  })).sort((a, b) => stringIndex(a.note) - stringIndex(b.note));
  const placed = [];
  function place(depth, firstString, changed) {
    if (depth === voices.length) {
      if (changed) visit(placed, changed);
      return;
    }
    const { note, index, positions } = voices[depth];
    const lastString = settings.stringCount - (voices.length - depth);
    for (const { string, position } of positions) {
      if (string < firstString || string > lastString) continue;
      placed[index] = position;
      place(depth + 1, string + 1, changed + Number(note.stringId !== position.stringId));
    }
  }
  place(0, 0, 0);
}

function alternatives(event, original, settings, byPitch, limits) {
  const shapes = new Map([[key(original), original]]);
  visitPositions(event, settings, byPitch, (placed, changed) => {
    const candidate = shape(placed, settings.capo);
    if (candidate.span > settings.maxSpan) return;
    const id = key(candidate), old = shapes.get(id);
    // Identical centers have identical travel costs to every neighbor.
    if ((!old || candidate.effort < old.effort ||
        (candidate.effort === old.effort && changed < old.changed)) &&
        fitsHand(placed, settings.capo, limits))
      shapes.set(id, { ...candidate, notes: placed.slice(), changed });
  });
  return [...shapes.values()];
}

// Include travel into and out of the selected steps. Rests have no position,
// and open-only events leave the previous fret center in effect.
function boundary(project, index, direction) {
  const result = { fret: null, string: null, effort: 0 };
  for (let i = index; project.events[i]; i += direction) {
    const { notes } = project.events[i];
    if (!notes.length) continue;
    const position = shape(notes, project.settings.capo);
    result.string ??= position.string;
    result.fret ??= position.fret;
    if (result.fret !== null) break;
  }
  return result;
}

// String centers run from 0 to 22 on a twelve-string instrument. Reserve
// the zero fret row for unknown hand position (effective opens).
const key = ({ fret, string }) => (fret ?? 0) * 24 + string;
const distance = (a, b) => a === null || b === null ? 0 : Math.abs(a - b);
function cost(prev, next) {
  const across = distance(prev.string, next.string), along = distance(prev.fret, next.fret);
  // Two points per string or fret. Beyond a four-fret hand position (three
  // fret intervals), charge double for the extra travel along the neck.
  return prev.score + next.effort + across + along + Math.max(0, along - 6);
}

// If there is no eligible change, examine real same-pitch placements on
// the unrestricted instrument. Explain one example with the fewest failed
// checks. Different placements may be blocked for entirely different reasons.
function blockedExample(project, event, limits) {
  const { settings: s, practice } = project;
  let best;
  visitPositions(event, s, positionsByPitch(project, true), (notes, changed) => {
    const issues = new Set();
    let travel = 0;
    for (const [index, note] of notes.entries()) {
      const { stringId, fret } = note, previous = event.notes[index];
      const i = stringIndex(note), string = stringNumber(s, i);
      travel += Math.abs(i - stringIndex(previous)) + Math.abs(fret - previous.fret);
      const range = s.practiceRanges[i];
      if (!s['enabled' + i]) issues.add(`String ${string} is switched off.`);
      if (practice && !practice.stringIds.includes(stringId))
        issues.add(`String ${string} is outside your practice strings.`);
      if (fret < range.min || fret > range.max)
        issues.add(`Fret ${fret} is outside string ${string}’s practice range of ${range.min}–${range.max}.`);
      if (fret === s.capo) {
        if (!s.allowOpen) issues.add(`String ${string} would need to sound open. Open strings are off.`);
      } else if (fret < s.fretMin || fret > s.fretMax) {
        issues.add(`String ${string} needs fret ${fret}, outside the visible frets ${s.fretMin}–${s.fretMax}.`);
      }
    }
    const span = heldSpan(notes, s.capo, limits.scale);
    if (span?.gaps > s.maxSpan)
      issues.add(`This shape spans ${span.gaps} fret gaps. Your practice limit is ${s.maxSpan}.`);
    const reach = reachWarning(span, limits);
    if (reach) issues.add(reach);
    else if (!fitsHand(notes, s.capo, limits)) {
      issues.add(limits.noBarres && fitsHand(notes, s.capo, { ...limits, noBarres: false })
        ? 'This shape needs a barre. No barres is on.'
        : 'No four-finger shape fits this position in the guide.');
    }
    if (!best || issues.size < best.issues.size ||
        (issues.size === best.issues.size && (changed < best.changed || (changed === best.changed && travel < best.travel))))
      best = { issues, changed, travel };
  });
  return best?.issues.size ? `One possible move is blocked. ${[...best.issues].join(' ')}` :
    'No other position keeps these pitches in the same string order on this instrument.';
}

export function reachWarning(span, limits) {
  if (!span) return '';
  const reasons = [];
  if (span.width > limits.maxWidth)
    reasons.push(`The gap is about ${Math.ceil(span.width * 10) / 10} mm, above the ${limits.maxWidth} mm limit.`);
  if (span.gaps > limits.maxGaps)
    reasons.push(`This shape spans ${span.gaps} fret gaps. The guide allows ${limits.maxGaps}.`);
  return reasons.length ? `Frets ${span.low}–${span.high} are too far apart for this guide. ${reasons.join(' ')}` : '';
}

// This is an explicit choice, independent of automatic passage suggestions.
// Keep ties, higher scores and equal-center fingerings. Only materialize the
// chosen project, so 924 placements never need 924 copies of the passage.
export function stepOptions(project, step, limits = handLimits(project.settings)) {
  validateProject(project);
  validatePassage({ min: step, max: step }, project.events.length);
  const event = project.events[step - 1], { settings } = project;
  if (!event.notes.length) return { count: 0, reason: 'A rest has no strings to move.' };
  if (event.locked) return { count: 0, reason: `Step ${step} is locked. Unlock it to move its notes.` };

  const left = { ...boundary(project, step - 2, -1), score: 0 };
  const right = boundary(project, step, 1);
  function score(position) {
    return cost({ ...position, fret: position.fret ?? left.fret, score: cost(left, position) }, right);
  }
  const before = score(shape(event.notes, settings.capo));
  const options = [];
  visitPositions(event, settings, positionsByPitch(project), (notes, changed) => {
    const candidate = shape(notes, settings.capo);
    if (candidate.span <= settings.maxSpan && fitsHand(notes, settings.capo, limits)) {
      const width = candidate.span ? heldSpan(notes, settings.capo, limits.scale).width : 0;
      options.push({ notes: notes.slice(), after: score(candidate), changed, width });
    }
  });
  if (!options.length) return { count: 0, reason: blockedExample(project, event, limits) };
  const movement = (a, b) => a.after - b.after || a.changed - b.changed;
  options.sort(movement);
  // A shorter stretch can mean more travel. Offer both orders without
  // changing the automatic optimizer or cloning the project for every grip.
  let byWidth;
  return {
    count: options.length,
    differentWidths: options.some(option => option.width !== options[0].width),
    at(index, shortestFirst = false) {
      if (!Number.isInteger(index) || !options[index]) throw RangeError('Choose an available position.');
      if (shortestFirst) byWidth ??= options.slice().sort((a, b) => a.width - b.width || movement(a, b));
      const { notes, after } = (shortestFirst ? byWidth : options)[index];
      const next = clone(project);
      next.events[step - 1].notes.forEach((note, i) => Object.assign(note, notes[i]));
      return { project: validateProject(next), before, after };
    },
  };
}

function unchanged(reason, before = 0) {
  return { project: null, reason, before, after: before, changedNotes: 0, changedSteps: 0, changes: [] };
}

/**
 * Minimize a movement heuristic over a 1-based inclusive passage. The score
 * estimates position changes and stretch. New voicings must also fit the
 * same reach and four-finger rules used in the step-by-step hand guide.
 * Existing shapes always stay available, even outside current practice limits.
 * Only a strict improvement returns a new project for preview or acceptance.
 */
export function suggestFingering(project, range, limits) {
  validateProject(project);
  limits ??= handLimits(project.settings);
  const { min, max } = validatePassage(range, project.events.length);
  const events = project.events.slice(min - 1, max);
  if (!events.some(event => event.notes.length))
    return unchanged("Choose a passage with sounding notes.");
  if (!events.some(event => event.notes.length && !event.locked))
    return unchanged("Unlock a sounding step to try another fingering.");

  const byPitch = positionsByPitch(project), cache = new Map();
  const left = boundary(project, min - 2, -1), right = boundary(project, max, 1);
  let saved = { ...left, score: 0, changed: 0 };
  let paths = [saved];
  for (const [index, event] of events.entries()) {
    if (!event.notes.length) continue;
    const original = { ...shape(event.notes, project.settings.capo), changed: 0 };
    saved = { fret: original.fret ?? saved.fret, string: original.string, score: cost(saved, original) };

    // Repeated voicings share physical options, never event or note IDs.
    let choices = [original];
    if (!event.locked) {
      const signature = event.notes.map(n => n.stringId + ":" + n.fret).join("/");
      if (!cache.has(signature)) cache.set(signature, alternatives(event, original, project.settings, byPitch, limits));
      choices = cache.get(signature);
    }

    // Dynamic programming. Future cost depends only on the two centers.
    // Keep the cheapest path to each pair, breaking ties by fewer edits.
    const next = new Map();
    for (const choice of choices) {
      for (const prev of paths) {
        const fret = choice.fret ?? prev.fret, string = choice.string;
        const id = key({ fret, string }), best = next.get(id);
        const score = cost(prev, choice), changed = prev.changed + choice.changed;
        if (!best || score < best.score || (score === best.score && changed < best.changed))
          next.set(id, { fret, string, score, changed, prev, choice, step: min + index });
      }
    }
    paths = [...next.values()];
  }

  const before = cost(saved, right);
  let best = paths[0];
  for (const path of paths) {
    const diff = cost(path, right) - cost(best, right);
    if (diff < 0 || (diff === 0 && path.changed < best.changed)) best = path;
  }
  const after = cost(best, right);
  if (before === 0) return unchanged("This passage already has a movement score of zero.");
  if (after >= before)
    return unchanged("No lower movement score found within these string and fret limits.", before);

  const candidate = clone(project), changes = [];
  let changedSteps = 0;
  for (let path = best; path.choice; path = path.prev) {
    if (!path.choice.changed) continue;
    changedSteps++;
    const { step, choice } = path;
    candidate.events[step - 1].notes.forEach((note, i) => {
      if (note.stringId === choice.notes[i].stringId) return;
      const from = { stringId: note.stringId, fret: note.fret }, to = { ...choice.notes[i] };
      changes.push({ step, from, to });
      Object.assign(note, to);
    });
  }
  changes.sort((a, b) => a.step - b.step || stringIndex(a.from) - stringIndex(b.from));
  return { project: validateProject(candidate), reason: "", before, after,
    changedNotes: changes.length, changedSteps, changes };
}
