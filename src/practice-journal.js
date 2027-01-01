import { clone, readParsedProject, validateProject } from './model.js';
import { createJournalStore } from './journal-store.js';
import { projectJSON } from './project-storage.js';
import { passageEvents, validatePassage } from './focused-practice.js';
import { practiceIdentity } from './practice-coach.js';

export const SESSION_LIMIT = 100;
export const NOTE_LIMIT = 240;
const validTempo = n => Number.isInteger(n) && n >= 30 && n <= 240;

// Self-checks live outside project v2. Keep ordered attempts so switching tempo
// cannot silently mark a faster passage as resolved after a slower clean pass.
export function checkSession(entry) {
  const project = validateProject(entry?.project);
  projectJSON(project);
  return checkDetails(entry);
}

function checkDetails(entry) {
  if (entry?.version !== 1 || (entry.id !== undefined && (!Number.isSafeInteger(entry.id) || entry.id <= 0)) ||
      !Number.isSafeInteger(entry.finishedAt) ||
      !Number.isFinite(new Date(entry.finishedAt).getTime()) ||
      !Number.isSafeInteger(entry.elapsedSeconds) || entry.elapsedSeconds < 0 ||
      !validTempo(entry.startTempo) || typeof entry.note !== 'string' || entry.note.length > NOTE_LIMIT ||
      !Array.isArray(entry.attempts) || !entry.attempts.length ||
      !Array.from(entry.attempts).every(a => validTempo(a?.tempo) && ['clean', 'retry'].includes(a.rating)))
    throw Error('This self-check has incomplete or unsupported data.');
  const { project } = entry;
  const passage = validatePassage(entry.range, project.events.length);
  if (!passageEvents(project, passage).some(e => e.notes.length))
    throw Error('Choose a passage with at least one note.');
  return entry;
}

export function finishSession(project, range, session, elapsedSeconds, note, finishedAt = Date.now()) {
  if (!session.active || !session.attempts.length) throw Error('Rate a pass before saving.');
  return checkSession({
    version: 1, finishedAt, elapsedSeconds, startTempo: session.startTempo,
    attempts: clone(session.attempts), note: note.trim(), project: clone(project), range: { ...range },
  });
}

// Newest records first. Compare actual music, not the title or generated IDs.
// Within one passage and tempo, only the last rating can request a review.
export function reviewIdentity({ project, range }) {
  return practiceIdentity({ ...project, events: passageEvents(project, range) }, range.min - 1);
}
export function reviewTargets(entries, identity = reviewIdentity) {
  const seen = new Map(), targets = [];
  for (const entry of [...entries].sort((a,b) => b.finishedAt - a.finishedAt)) {
    const music = identity(entry);
    let tempos = seen.get(music);
    if (!tempos) seen.set(music, tempos = new Set());
    for (let i = entry.attempts.length - 1; i >= 0; i--) {
      const { tempo, rating } = entry.attempts[i];
      if (tempos.has(tempo)) continue;
      tempos.add(tempo);
      if (rating === 'retry') targets.push({ entry, tempo });
    }
  }
  return targets;
}

export function resumeSession(entry, tempo = entry.attempts.at(-1).tempo) {
  checkSession(entry);
  if (!entry.attempts.some(a => a.tempo === tempo)) throw Error('This tempo was never rated.');
  const project = clone(entry.project), range = clone(entry.range);
  project.settings.tempo = tempo;
  project.selectedId = project.events[range.min - 1].id;
  return { project, range };
}

// Accept the original 1.15 archive. Reuse normal project migration and
// validation before allowing a snapshot back into the app.
export const practiceJournal = createJournalStore({
  database: 'tonedef.practice', table: 'sessions', format: 'tonedef.history.v1',
  limit: SESSION_LIMIT, maxBytes: 64_000_000, check: checkSession,
  group: row => JSON.stringify([row.finishedAt, row.note, row.elapsedSeconds, row.project.title,
    row.project.selectedId, row.range.min, row.range.max, row.attempts.length]),
  fullMessage: 'History is full. Export and delete an older self-check, then try again.',
  decode(entry) {
    const { id, version, finishedAt, elapsedSeconds, startTempo, attempts, range, note } = entry;
    // V2 migration only adds defaults. Legacy V1 can replace fields, so
    // enforce its size limit before migration too. Serialize once after
    // migration and keep the exact JSON representation, including any
    // extension numbers that overflowed to Infinity while decoding.
    if (entry.project?.version === 1) projectJSON(entry.project);
    const project = JSON.parse(projectJSON(readParsedProject(entry.project)));
    return checkDetails({
      id, version, finishedAt, elapsedSeconds, startTempo, note, project,
      attempts: attempts.map(({ rating, tempo }) => ({ rating, tempo })),
      range: { min: range.min, max: range.max },
    });
  },
});
