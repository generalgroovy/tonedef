import { MAX_EVENTS, SCHEMA, stringNumber } from './model.js';
import { mod, parseNote, pretty, tonicName } from './theory.js';
import { judgeRecall, recallPositions } from './recall-round.js';
import { createJournalStore } from './journal-store.js';
import { backupTools, browseArchive, connectBackup } from './archive-view.js';
import { esc } from './ui.js';

export const exercises = { notes: 'Find notes', intervals: 'Find intervals', ear: 'Match by ear', melody: 'Recall melody' };
const LIMIT = 100;
const whole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

function check(entry) {
  const invalid = () => { throw Error('This set of questions is incomplete or unreadable.'); };
  if (entry?.version !== 1 || typeof entry.kind !== 'string' || !Object.hasOwn(exercises, entry.kind) ||
      (entry.id !== undefined && !whole(entry.id, 1, Number.MAX_SAFE_INTEGER)) ||
      !whole(entry.finishedAt, 0, 8640000000000000) ||
      !whole(entry.string, 0, entry.kind === 'melody' ? 0 : 12)) invalid();
  const { tonic, keyMask, tonicSpelling, accidentals } = entry.key ?? {};
  if (!whole(tonic, 0, 11) || !whole(keyMask, 0, 4095) ||
      !SCHEMA.tonicSpelling.options.includes(tonicSpelling) ||
      (tonicSpelling !== 'auto' && parseNote(tonicSpelling)?.pc !== tonic) ||
      !SCHEMA.accidentals.options.includes(accidentals)) invalid();

  const melody = entry.kind === 'melody', questions = entry.questions;
  if (!Array.isArray(questions) || !whole(questions.length, 1, melody ? MAX_EVENTS : 12)) invalid();
  let lastStep = 0, seen = 0;
  for (const q of questions) {
    if (!whole(q?.midi, 0, 127)) invalid();
    if (melody) {
      if (!whole(q.step, lastStep + 1, MAX_EVENTS)) invalid();
      lastStep = q.step;
    } else {
      const bit = 1 << mod(q.midi);
      if (q.step !== undefined || !(keyMask & bit) || (seen & bit)) invalid();
      if (entry.kind === 'intervals' && !whole(q.midi, 60 + tonic, 71 + tonic)) invalid();
      seen |= bit;
    }
  }
  return entry;
}

function pack({ kind, key, string, questions, finishedAt }) {
  const { tonic, keyMask, tonicSpelling, accidentals } = key;
  return check({
    version: 1, kind, key: { tonic, keyMask, tonicSpelling, accidentals }, string, finishedAt,
    questions: questions.map(({ midi, step }) => kind === 'melody' ? { midi, step } : { midi }),
  });
}

// Keep only the questions and their spelling context. A review does not
// need the project title, other steps, ratings, or a stale fretboard layout.
export function makeReviewSet(kind, stringId, settings, missed, finishedAt = Date.now()) {
  return pack({
    kind, key: settings, questions: missed, finishedAt,
    string: stringId && kind !== 'melody' ? stringNumber(settings, stringId) : 0,
  });
}

export const questionStore = createJournalStore({
  database: 'tonedef.questions', table: 'sets', format: 'tonedef.questions.v1',
  limit: LIMIT, maxBytes: 2_000_000, check, decode: entry => pack(check(entry)),
  key: entry => JSON.stringify({ ...pack(entry), finishedAt: 0 }),
  fullMessage: 'Saved questions are full. Export and delete an older set to make space.',
});

export function reviewOnNeck(entry, settings) {
  check(entry);
  const stringId = entry.string ? 's' + (settings.stringCount - entry.string) : '';
  const positions = recallPositions(settings, stringId);
  if (!positions.length && entry.string)
    throw Error(`This set needs string ${entry.string}. Choose an instrument with that string enabled.`);
  const targets = entry.questions.map(question => {
    const target = { ...question, exact: entry.kind === 'melody' };
    if (!target.exact) target.interval = mod(target.midi - entry.key.tonic);
    target.positions = positions.filter(pos => judgeRecall(target, pos.midi));
    return target;
  });
  if (targets.some(t => !t.positions.length))
    throw Error('Some notes are out of reach. Check your tuning, capo and visible frets in Instrument.');
  if (entry.kind === 'ear' && settings.volume === 0)
    throw Error('Turn the sound on above the neck, then try this set again.');
  return { stringId, targets };
}

const formatDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
function describe(entry) {
  const when = formatDate.format(entry.finishedAt);
  return `${exercises[entry.kind]} · ${pretty(tonicName(entry.key))} home · ${when}`;
}

function scope(entry) {
  return entry.string ? 'String ' + entry.string : entry.kind === 'melody' ? 'Exact pitches' : 'Any enabled string';
}
function questionCard(entry, i) {
  const label = esc(describe(entry));
  const count = entry.questions.length;
  return `<article class="session-card">
    <h3>${label}</h3>
    <p>${count} ${count === 1 ? 'question' : 'questions'} · ${scope(entry)}</p>
    <div class="button-row">
      <button data-start-set="${i}" aria-label="Practise ${label}">Practise</button>
      <button data-remove-set="${i}" aria-label="Delete ${label}">Delete</button>
    </div>
  </article>`;
}

export async function savedQuestions(openModal, settings, start, message = '', state = {}) {
  const modal = openModal(`<h2>Saved questions</h2><div class="practice-history" aria-busy="true">
    <p role="status">Looking for saved questions…</p></div>`);
  const body = modal.querySelector('.practice-history');
  const current = () => body.isConnected && modal.open;
  const refresh = text => savedQuestions(openModal, settings, start, text);
  let list;
  try {
    list = await questionStore.list({ current });
  } catch {
    if (current()) {
      body.removeAttribute('aria-busy');
      body.textContent = 'Allow site storage to use saved questions. You can still practise without saving.';
    }
    return;
  }
  if (!current()) return;
  const valid = list.filter(entry => {
    try { check(entry); return true; } catch { return false; }
  });
  body.removeAttribute('aria-busy');
  body.innerHTML = `${message ? `<p class="archive-success" role="status">${esc(message)}</p>` : ''}
    <p>${list.length ? `${list.length} / ${LIMIT} sets in this browser. Practise on your current fretboard. Your pattern stays as it is.`
      : 'No saved questions yet. After a round, choose Save missed to practise tricky notes later.'}</p>
    ${backupTools('questions', 'questions', list.length)}
    ${valid.length !== list.length ? '<p role="alert">Some sets are unreadable. Export questions to keep the original data.</p>' : ''}
    <div id="questions-entries"></div>
    <button data-action="close-modal">Done</button>`;
  browseArchive(body.querySelector('#questions-entries'), {
    entries: valid, card: questionCard, label: 'Find an exercise or string', state,
    search: entry => `${describe(entry)} ${scope(entry)}`,
  });
  connectBackup({ id: 'questions', body, store: questionStore, list, current, refresh, describe: first => describe(first) + '.' });
  body.onclick = async event => {
    const button = event.target.closest('button');
    if (!button || !current() || body.hasAttribute('aria-busy')) return;
    const { startSet, removeSet } = button.dataset;
    const all = button.id === 'questions-clear';
    if (!all && startSet === undefined && removeSet === undefined) return;
    try {
      if (startSet !== undefined) {
        const entry = valid[startSet];
        const review = reviewOnNeck(entry, settings());
        modal.close();
        start(entry, review);
        return;
      }
      if (!window.confirm(all ? `Delete all ${list.length} saved sets across every page?` : 'Delete this set of questions?')) return;
      body.setAttribute('aria-busy', 'true');
      await questionStore.remove(all ? list.map(e => e.id) : [valid[removeSet].id]);
      if (current()) savedQuestions(openModal, settings, start, 'Questions removed.', all ? {} : state);
    } catch (error) {
      if (!current()) return;
      body.removeAttribute('aria-busy');
      const feedback = modal.querySelector('#dialog-feedback');
      feedback.hidden = false;
      feedback.setAttribute('role', 'alert');
      feedback.textContent = error.name === 'Error' ? error.message : 'Could not change saved questions. Please try again.';
      button.closest('.session-card')?.append(feedback);
      feedback.scrollIntoView({ block: 'nearest' });
    }
  };
}
