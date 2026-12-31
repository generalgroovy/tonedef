import { clone, validateProject } from './model.js';
import { projectJSON } from './project-storage.js';
import { passageEvents, validatePassage } from './focused-practice.js';
import { practiceIdentity } from './practice-coach.js';

export const SESSION_LIMIT = 100;
export const NOTE_LIMIT = 240;
const validTempo = n => Number.isInteger(n) && n >= 30 && n <= 240;

// Self-checks live outside project v2. Keep ordered attempts so switching tempo
// cannot silently mark a faster passage as resolved after a slower clean pass.
export function checkSession(entry) {
  if (entry?.version !== 1 || (entry.id !== undefined && (!Number.isSafeInteger(entry.id) || entry.id <= 0)) ||
      !Number.isSafeInteger(entry.finishedAt) ||
      !Number.isFinite(new Date(entry.finishedAt).getTime()) ||
      !Number.isSafeInteger(entry.elapsedSeconds) || entry.elapsedSeconds < 0 ||
      !validTempo(entry.startTempo) || typeof entry.note !== 'string' || entry.note.length > NOTE_LIMIT ||
      !Array.isArray(entry.attempts) || !entry.attempts.length ||
      !Array.from(entry.attempts).every(a => validTempo(a?.tempo) && ['clean', 'retry'].includes(a.rating)))
    throw Error('This self-check has incomplete or unsupported data.');
  const project = validateProject(entry.project);
  projectJSON(project);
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
export function reviewTargets(entries) {
  const seen = new Map(), targets = [];
  for (const entry of [...entries].sort((a,b) => b.finishedAt - a.finishedAt)) {
    const { project, range } = entry;
    const music = practiceIdentity({ ...project, events: passageEvents(project, range) }, range.min - 1);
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
  const { project, range } = clone(entry);
  project.settings.tempo = tempo;
  project.selectedId = project.events[range.min - 1].id;
  return { project, range };
}

const STORE = 'sessions';

// Open on demand. A request can succeed and the enclosing transaction still
// abort (for example on quota exhaustion). Only oncomplete confirms a write.
function transact(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('tonedef.practice', 1);
    let blocked = false;
    open.onblocked = () => {
      blocked = true;
      reject(Error('Close other ToneDef tabs, then try again.'));
    };
    open.onupgradeneeded = () => {
      open.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (blocked) return;
        const tx = db.transaction(STORE, mode);
        let value, failure;
        tx.oncomplete = () => resolve(value);
        tx.onabort = () => reject(failure || tx.error || Error('History change cancelled.'));
        run(tx.objectStore(STORE), result => { value = result; }, error => {
          failure = error;
          tx.abort();
        });
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

export const practiceJournal = {
  list() {
    return transact('readonly', (store, done) => {
      const all = store.getAll();
      all.onsuccess = () => done(all.result.reverse().sort((a,b) => b.finishedAt - a.finishedAt));
    });
  },
  save(entry) {
    const snapshot = clone(checkSession(entry));
    delete snapshot.id;
    return transact('readwrite', (store, done, abort) => {
      const count = store.count();
      count.onsuccess = () => {
        if (count.result >= SESSION_LIMIT) {
          abort(Error('History is full. Export and delete an older self-check, then try again.'));
          return;
        }
        const add = store.add(snapshot);
        add.onsuccess = () => done(add.result);
      };
    });
  },
  remove(ids) {
    // Deleting a displayed set must never erase a newer save from another tab.
    if (!ids.every(Number.isSafeInteger)) throw Error('Unknown history entry.');
    return transact('readwrite', store => {
      for (const id of ids) store.delete(id);
    });
  },
};
