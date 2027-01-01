import { download } from './ui.js';

const PAGE = 5;

// Keep original indexes for all actions, including a filtered last page.
export function archivePage(entries, search, { query = '', page = 0 } = {}) {
  const phrase = query.trim().toLocaleLowerCase();
  const matches = [];
  entries.forEach((entry, index) => {
    if (!phrase || search(entry).toLocaleLowerCase().includes(phrase)) matches.push(index);
  });
  const total = matches.length;
  const start = Math.min(page, Math.max(0, Math.ceil(total / PAGE) - 1)) * PAGE;
  const end = Math.min(start + PAGE, total);
  return { indexes: matches.slice(start, end), start, end, total };
}

export function browseArchive(container, { entries, card, label, search, state = {} }) {
  if (entries.length <= PAGE && !state.query) {
    container.innerHTML = entries.map(card).join('');
    return;
  }
  container.innerHTML = `<label>${label}
    <input type="search" autocomplete="off" maxlength="240">
    </label>
    <div class="archive-pages">
      <button type="button" data-previous>Previous</button>
      <span role="status" aria-atomic="true" tabindex="-1"></span>
      <button type="button" data-next>Next</button>
    </div>
    <div class="archive-results"></div>
    <button type="button" data-more>Next page</button>`;
  const filter = container.querySelector('input'), status = container.querySelector('[role=status]');
  const results = container.querySelector('.archive-results');
  const previous = container.querySelector('[data-previous]'), next = container.querySelector('[data-next]');
  const more = container.querySelector('[data-more]');
  filter.value = state.query || '';
  function display(page, focus) {
    state.query = filter.value;
    const { indexes, start, end, total } = archivePage(entries, search, { query: state.query, page });
    state.page = start / PAGE;
    previous.disabled = !start;
    next.disabled = more.hidden = end === total;
    status.textContent = total ? `${start + 1}–${end} of ${total}` : 'No matches. Try another word.';
    // Keep the dialog's error outlet available when a failed action moved it
    // next to a card that is now going off the page.
    const feedback = results.querySelector('#dialog-feedback');
    if (feedback) {
      feedback.hidden = true;
      container.after(feedback);
    }
    results.innerHTML = indexes.map(index => card(entries[index], index)).join('');
    if (focus) {
      status.focus({ preventScroll: true });
      status.parentElement.scrollIntoView({ block: 'start' });
    }
  }
  previous.onclick = () => display(state.page - 1, true);
  next.onclick = more.onclick = () => display(state.page + 1, true);
  filter.oninput = () => display(0, false);
  display(state.page || 0, false);
}

export function backupTools(id, label, hasEntries) {
  return `<div class="archive-tools">
    <div class="button-row">
      ${hasEntries ? `<button id="${id}-export">Export all ${label}</button>` : ''}
      <button id="${id}-restore">Restore ${label}…</button>
      ${hasEntries ? `<button id="${id}-clear">Clear all ${label}</button>` : ''}
    </div>
    <input id="${id}-file" type="file" accept=".json,application/json" hidden>
    <div class="archive-preview" hidden tabindex="-1">
      <p role="status"></p>
      <div class="button-row">
        <button id="${id}-confirm" class="primary">Add new entries</button>
        <button id="${id}-cancel">Cancel</button>
      </div>
    </div>
  </div>`;
}

// A closed native dialog keeps its children. Release the archived project
// snapshots and their event handlers when leaving a list.
function releaseList(event) {
  const dialog = event.currentTarget;
  if (!dialog.open) dialog.querySelector('.archive-tools')?.closest('.practice-history')?.remove();
}

export function connectBackup({ id, body, store, list, current, refresh, describe }) {
  body.closest('dialog').addEventListener('close', releaseList, { once: true });
  const button = action => body.querySelector('#' + id + '-' + action);
  const input = button('file'), preview = body.querySelector('.archive-preview');
  const status = preview.querySelector('[role="status"]'), confirm = button('confirm');
  let revision = 0, pending = null;

  if (list.length) {
    button('export').onclick = () => {
      if (current()) download(`tonedef-${id}.json`, store.archive(list), 'application/json');
    };
  }
  function show(message, ready = false) {
    preview.hidden = false;
    status.textContent = message;
    confirm.hidden = !ready;
    button('cancel').textContent = ready ? 'Cancel' : 'Back';
    preview.focus();
  }
  function cancel() {
    revision++;
    pending = null;
    preview.hidden = true;
    button('restore').focus();
  }
  button('cancel').onclick = cancel;
  button('restore').onclick = () => {
    if (!current() || body.hasAttribute('aria-busy')) return;
    cancel();
    input.click();
  };
  input.onchange = async () => {
    const file = input.files[0];
    input.value = '';
    if (!file || !current() || body.hasAttribute('aria-busy')) return;
    const token = ++revision;
    const live = () => token === revision && current() && !body.hasAttribute('aria-busy');
    pending = null;
    if (file.size > store.maxBytes) return show(`Choose a file up to ${store.maxBytes / 1e6} MB.`);
    show('Checking your backup…');
    try {
      const text = await file.text();
      if (!live()) return;
      let step = 0;
      const result = await store.previewFile(list, text, live, (index, total) => {
        const next = Math.floor(5 * index / total);
        if (next === step) return;
        step = next;
        status.textContent = `Checking your backup… ${step * 20}%`;
      });
      if (!live()) return;
      const { first, count, duplicates, commit } = result;
      if (!count) return show('Everything in this backup is already here.');
      pending = commit;
      const skipped = duplicates ? ` Skipping ${duplicates} already included.` : '';
      show(`Add ${count} new ${count === 1 ? 'entry' : 'entries'}?${skipped} ${describe(first)} Your current work stays as it is.`, true);
    } catch (error) {
      if (live()) show(error.name === 'Error' ? error.message : 'Could not open this file. Choose the backup again.');
    }
  };
  confirm.onclick = async () => {
    if (!current() || !pending || body.hasAttribute('aria-busy')) return;
    body.setAttribute('aria-busy', 'true');
    const commit = pending;
    pending = null;
    input.disabled = button('cancel').disabled = button('restore').disabled = true;
    show('Saving…');
    try {
      const count = await commit();
      if (current()) refresh(count ? `Added ${count} ${count === 1 ? 'entry' : 'entries'}.` : 'Everything is already here.');
    } catch (error) {
      if (!current()) return;
      body.removeAttribute('aria-busy');
      input.disabled = button('cancel').disabled = button('restore').disabled = false;
      pending = commit;
      show((error.name === 'Error' ? error.message : 'Storage is full or unavailable.') + ' Nothing was added.', true);
    }
  };
}
