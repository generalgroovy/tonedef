import { stringsOf, midiOf } from './model.js';
import { mod } from './theory.js';

export const RECALL_INTERVALS = [
  'a unison', 'a minor second', 'a major second', 'a minor third',
  'a major third', 'a perfect fourth', 'a tritone', 'a perfect fifth',
  'a minor sixth', 'a major sixth', 'a minor seventh', 'a major seventh',
];

export function judgeRecall(target, midi) {
  return Number.isInteger(midi) && (target.exact ? target.midi === midi : mod(target.midi) === mod(midi));
}

// Capo is the effective open string even if it is outside the numbered window.
// Keep physical positions so a hint and a scored answer use identical rules.
export function recallPositions(s, stringId = '') {
  const strings = stringsOf(s).filter(string =>
    string.enabled && (!stringId || string.id === stringId));
  const frets = [s.capo];
  for (let fret = Math.max(s.capo + 1, s.fretMin); fret <= s.fretMax; fret++) frets.push(fret);
  return strings.flatMap(string => frets.map(fret =>
    ({ stringId: string.id, fret, midi: string.open + fret })));
}

export function recallTargets(project, kind, { stringId = '', range = null } = {}) {
  const s = project.settings;
  const positions = recallPositions(s, kind === 'melody' ? '' : stringId);
  const playable = target => ({ ...target, positions: positions.filter(pos => judgeRecall(target, pos.midi)) });

  if (kind === 'melody') {
    const start = range ? range.min - 1 : 0;
    const steps = project.events.slice(start, range?.max)
      .map((event, index) => ({ event, step: start + index + 1 }))
      .filter(({ event }) => event.notes.length);
    if (!steps.length || steps.some(({ event }) => event.notes.length !== 1))
      return { targets: [], reason: 'Choose a single-note pattern or passage with at least one sounding note.' };
    const targets = steps.map(({ event, step }) => playable({
      midi: midiOf(event.notes[0], s), exact: true, step,
    }));
    if (targets.some(target => !target.positions.length))
      return { targets: [], reason: 'Some pitches are outside the visible, enabled strings. Widen the fret window or enable more strings in Instrument.' };
    return { targets, reason: '' };
  }
  const pcs = [...new Set(positions.map(pos => mod(pos.midi)))]
    .filter(pc => s.keyMask & (1 << pc))
    .sort((a, b) => mod(a - s.tonic) - mod(b - s.tonic));
  const targets = pcs.map(pc => {
    const interval = mod(pc - s.tonic);
    const midi = kind === 'intervals' ? 60 + s.tonic + interval : positions.find(pos => mod(pos.midi) === pc).midi;
    return playable({ midi, exact: false, interval });
  });
  return { targets, reason: targets.length ? '' : 'No scale notes in this range. Try another string or widen the fret window in Instrument.' };
}

export function newRound(targets, review = false) {
  return { targets, review, index: 0, solved: 0, missed: [], tried: false, correct: false };
}

// Keep repeated pitches as separate steps. Reviewing the misses must preserve
// the order and original step numbers of a melody, including repeated notes.
export function recordAttempt(round, matches) {
  if (round.correct) return round;
  if (!matches) return { ...round, tried: true };
  const missed = round.tried ? [...round.missed, round.targets[round.index]] : round.missed;
  return { ...round, correct: true, solved: round.solved + 1, missed };
}

export function advanceRound(round) {
  if (!round.correct || round.solved === round.targets.length) return round;
  return { ...round, index: round.index + 1, tried: false, correct: false };
}
