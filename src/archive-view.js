import { download } from './ui.js';

export function backupTools(id, label, hasEntries) {
  return `<div class="archive-tools">
    <div class="button-row">
      ${hasEntries ? `<button id="${id}-export">Export ${label}</button>` : ''}
      <button id="${id}-restore">Restore ${label}…</button>
      ${hasEntries ? `<button id="${id}-clear">Clear ${label}</button>` : ''}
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

export function connectBackup({ id, body, store, list, current, refresh, describe }) {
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
      const rows = store.readArchive(text);
      const { additions, duplicates } = store.preview(list, rows);
      if (!additions.length) return show('Everything in this backup is already here.');
      pending = additions;
      const count = additions.length;
      const skipped = duplicates ? ` Skipping ${duplicates} already included.` : '';
      show(`Add ${count} new ${count === 1 ? 'entry' : 'entries'}?${skipped} ${describe(additions)} Your current work stays as it is.`, true);
    } catch (error) {
      if (live()) show(error.name === 'Error' ? error.message : 'Could not open this file. Choose the backup again.');
    }
  };
  confirm.onclick = async () => {
    if (!current() || !pending || body.hasAttribute('aria-busy')) return;
    body.setAttribute('aria-busy', 'true');
    const additions = pending;
    pending = null;
    input.disabled = button('cancel').disabled = button('restore').disabled = true;
    show('Saving…');
    try {
      const count = await store.merge(additions);
      if (current()) refresh(count ? `Added ${count} ${count === 1 ? 'entry' : 'entries'}.` : 'Everything is already here.');
    } catch (error) {
      if (!current()) return;
      body.removeAttribute('aria-busy');
      input.disabled = button('cancel').disabled = button('restore').disabled = false;
      pending = additions;
      show((error.name === 'Error' ? error.message : 'Storage is full or unavailable.') + ' Nothing was added.', true);
    }
  };
}
