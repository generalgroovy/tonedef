import { checkSession, finishSession, reviewIdentity, practiceJournal, resumeSession, reviewTargets, NOTE_LIMIT, SESSION_LIMIT } from './practice-journal.js';
import { passageLabel } from './focused-practice.js';
import { projectJSON } from './project-storage.js';
import { download, esc } from './ui.js';
import { backupTools, browseArchive, connectBackup } from './archive-view.js';

const title = entry => esc(entry.project.title || 'Untitled');
const scope = entry => passageLabel(entry.range, entry.project.events.length);
const elapsed = seconds => `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
const formatDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const searchText = entry => `${entry.project.title || 'Untitled'} ${entry.note} ${scope(entry)}`;
function results({ attempts }) {
  const clean = attempts.filter(a => a.rating === 'clean').length;
  return `${clean} clean · ${attempts.length - clean} marked “Needs work”`;
}
function archive(entries) {
  download('tonedef-history.json', practiceJournal.archive(entries), 'application/json');
}
function failure(error) {
  return error.name === 'Error' ? error.message : 'Practice history is unavailable or full in this browser.';
}

function sessionCard(entry, index) {
  const label = `${title(entry)} · ${scope(entry)}`;
  const stamp = formatDate.format(entry.finishedAt);
  return `<article class="session-card">
    <h3>${label}</h3>
    <p>${esc(stamp)} · ${elapsed(entry.elapsedSeconds)} elapsed<br>
      ${results(entry)} · last at ${entry.attempts.at(-1).tempo} bpm</p>
    ${entry.note ? `<p class="session-note">${esc(entry.note)}</p>` : ''}
    <div class="button-row">
      <button data-resume="${index}" aria-label="Reopen ${label} from ${esc(stamp)}">Reopen</button>
      <button data-backup="${index}" aria-label="Project JSON for ${label} from ${esc(stamp)}">Project JSON</button>
      <button data-remove="${entry.id}" aria-label="Delete ${label} from ${esc(stamp)}">Delete</button>
    </div>
  </article>`;
}

function reviewCard(targets) {
  if (!targets.length) return '';
  const { entry, tempo } = targets[0];
  return `<section class="review-card">
    <h3>Revisit next</h3>
    <p><strong>${title(entry)} · ${scope(entry)}</strong><br>
      Your last rating at ${tempo} bpm was “Needs work”.</p>
    ${entry.note ? `<p class="session-note">${esc(entry.note)}</p>` : ''}
    <button class="primary" id="history-review">Review at ${tempo} bpm</button>
    ${targets.length > 1 ? `<details><summary>More to revisit (${targets.length - 1})</summary>
      <div id="history-revisits"></div>
    </details>` : ''}
  </section>`;
}

export function createPracticeHistory({ openModal, notify, resume }) {
  function finish(draft, saved) {
    const { project, range, session, elapsedSeconds, finishedAt } = draft;
    const modal = openModal(`<h2>Save self-check</h2>
      <div class="practice-history">
        <h3>${title(draft)} · ${scope(draft)}</h3>
        <p>${results(session)} · last at ${session.attempts.at(-1).tempo} bpm<br>
          ${elapsed(elapsedSeconds)} from start to last rating, including breaks.</p>
        <label>What to work on next (optional)
          <input id="session-note" maxlength="${NOTE_LIMIT}" autocomplete="off" placeholder="e.g. Relax on the string change">
        </label>
        <p>The full pattern, passage, ratings and note stay in this browser. Clearing site data removes them.</p>
        <div class="button-row">
          <button id="session-save" class="primary">Save to history</button>
          <button data-action="close-modal">Keep practising</button>
          <button id="session-export" hidden>Export check</button>
        </div>
      </div>`);
    const button = modal.querySelector('#session-save'), note = modal.querySelector('#session-note');
    const backup = modal.querySelector('#session-export');
    const current = () => button.isConnected && modal.open;
    const entry = () => finishSession(project, range, session, elapsedSeconds, note.value, finishedAt);
    backup.onclick = () => {
      try { archive([entry()]); }
      catch (error) { notify(failure(error), true); }
    };
    button.onclick = async () => {
      button.disabled = note.disabled = true;
      try {
        await practiceJournal.save(entry());
      } catch (error) {
        if (!current()) return;
        note.disabled = button.disabled = false;
        backup.hidden = false;
        notify(failure(error) + ' Your check is still here. Retry or export it.', true);
        button.focus();
        return;
      }
      if (current()) modal.close();
      saved();
      if (!document.querySelector('dialog[open]')) notify('Self-check saved. Open Practice history to revisit it.');
    };
    button.focus();
  }

  async function history(message = '', state = {}) {
    const modal = openModal(`<h2>Practice history</h2><div class="practice-history" aria-busy="true">
      <p role="status">Reading this browser’s history…</p></div>`);
    const body = modal.querySelector('.practice-history');
    const current = () => body.isConnected && modal.open;
    const identities = new Map(), progress = body.querySelector('[role=status]');
    let list;
    try {
      list = await practiceJournal.list({ current, inspect(entry, count) {
        try {
          identities.set(entry, reviewIdentity(checkSession(entry)));
        } catch { /* Preserve unreadable rows for export. */ }
        if (count % 20 === 0) progress.textContent = `Reading history… ${count} checks`;
      } });
    } catch (error) {
      if (current()) {
        body.removeAttribute('aria-busy');
        body.textContent = failure(error) + ' Allow site storage and try again. Self-checks still work without saving.';
      }
      return;
    }
    if (!current()) return;
    body.removeAttribute('aria-busy');
    const entries = list.filter(entry => identities.has(entry));
    const targets = reviewTargets(entries, entry => identities.get(entry));
    identities.clear();
    const passes = entries.reduce((sum, entry) => sum + entry.attempts.length, 0);
    const tools = backupTools('history', 'history', list.length);
    body.innerHTML = !list.length ? `
      <p>No saved self-checks yet. Start a self-check, rate a pass, then choose Finish &amp; save.</p>
      ${tools}` : `
      ${message ? `<p class="archive-success" role="status">${esc(message)}</p>` : ''}
      <p>${list.length} / ${SESSION_LIMIT} saved · ${passes} self-rated ${passes===1?'pass':'passes'} · this browser</p>
      ${reviewCard(targets)}
      <p>Reopening loads the saved pattern and passage. Undo restores your current project.</p>
      ${tools}
      ${entries.length === list.length ? '' : '<p role="alert">Some entries are unreadable. Export history to recover their original data.</p>'}
      <div id="history-entries"></div>
      <button data-action="close-modal">Done</button>`;

    if (entries.length) browseArchive(body.querySelector('#history-entries'), {
      entries, card: sessionCard, label: 'Find a title or note', search: searchText, state,
    });
    const revisits = body.querySelector('#history-revisits');
    if (revisits) revisits.parentElement.addEventListener('toggle', () => {
      browseArchive(revisits, {
        entries: targets.slice(1), label: 'Find a title or tempo',
        search: ({ entry, tempo }) => `${searchText(entry)} ${tempo} bpm`,
        card: ({ entry, tempo }, i) => `<button data-review="${i + 1}">${title(entry)} · ${scope(entry)} · ${tempo} bpm</button>`,
      });
    }, { once: true });

    connectBackup({
      id: 'history', body, store: practiceJournal, list, current, refresh: history,
      describe: first => `First check · ${first.project.title || 'Untitled'} · ${formatDate.format(first.finishedAt)}.`,
    });

    body.onclick = async event => {
      const button = event.target.closest('button');
      if (!button || !current() || body.hasAttribute('aria-busy')) return;
      const { review, resume: index, backup, remove } = button.dataset;
      try {
        if (backup !== undefined) return download('tonedef-project.json', projectJSON(entries[backup].project, true), 'application/json');
        if (button.id === 'history-review' || review !== undefined) {
          const { entry, tempo } = targets[review ?? 0];
          return resume(resumeSession(entry, tempo));
        }
        if (index !== undefined) return resume(resumeSession(entries[index]));
        const all = button.id === 'history-clear';
        if (!all && remove === undefined) return;
        if (!window.confirm(all ? `Delete all ${list.length} self-checks across every page, including saved notes and patterns? Your open project and named copies will stay unchanged.` : 'Delete this saved self-check? Your open project will stay unchanged.')) return;
        body.setAttribute('aria-busy', 'true');
        await practiceJournal.remove(all ? list.map(e => e.id) : [Number(remove)]);
        if (current()) history(all ? '' : 'Self-check removed.', all ? {} : state);
      } catch (error) {
        if (!current()) return;
        body.removeAttribute('aria-busy');
        notify(failure(error), true);
      }
    };
  }
  return { finish, history };
}
