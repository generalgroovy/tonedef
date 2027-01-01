import { clone, midiOf, positionChoices, validateProject } from "./model.js";
import { validatePassage } from "./focused-practice.js";
import { fitsHand, handLimits } from "./hand.js";

const stringIndex = note => Number(note.stringId.slice(1));

// Use the same physical limits as practice generation. Existing music can be
// chromatic or outside the generation pitch range, so only filter positions.
function positionsByPitch({ settings, practice }) {
  const positions = positionChoices({ ...settings, inKey: false, lowPitch: 0, highPitch: 127 });
  const byPitch = new Map();
  for (const { midi, stringId, fret } of positions) {
    if (practice && !practice.stringIds.includes(stringId)) continue;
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
function alternatives(event, original, settings, byPitch, limits) {
  const voices = event.notes.map((note, index) => ({
    index, note, positions: byPitch.get(midiOf(note, settings)) ?? [],
  })).sort((a, b) => stringIndex(a.note) - stringIndex(b.note));
  const placed = [];
  const shapes = new Map([[key(original), original]]);
  function place(depth, firstString, changed) {
    if (depth === voices.length) {
      if (!changed) return;
      const candidate = shape(placed, settings.capo);
      if (candidate.span > settings.maxSpan) return;
      const id = key(candidate), old = shapes.get(id);
      // Identical centers have identical travel costs to every neighbor.
      if ((!old || candidate.effort < old.effort ||
          (candidate.effort === old.effort && changed < old.changed)) &&
          fitsHand(placed, settings.capo, limits))
        shapes.set(id, { ...candidate, notes: placed.slice(), changed });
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
