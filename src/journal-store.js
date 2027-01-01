// Separate databases allow an older ToneDef tab to keep using its existing
// self-check store. No upgrade or shared read/modify/write of a library blob.
function transact(database, table, mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(database, 1);
    let blocked = false;
    open.onblocked = () => {
      blocked = true;
      reject(Error('Close other ToneDef tabs, then try again.'));
    };
    open.onupgradeneeded = () => {
      open.result.createObjectStore(table, { keyPath: 'id', autoIncrement: true });
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (blocked) return;
        const tx = db.transaction(table, mode);
        let value, failure;
        // A successful request can still be rolled back by a later write.
        tx.oncomplete = () => resolve(value);
        tx.onabort = () => reject(failure || tx.error || Error('Save cancelled. Please try again.'));
        const abort = error => {
          failure = error;
          tx.abort();
        };
        try {
          run(tx.objectStore(table), result => { value = result; }, abort);
        } catch (error) {
          abort(error);
        }
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

// Database keys belong to one browser. Compare the actual record, ignoring
// key order in JSON objects while retaining event, note and attempt order.
function recordKey({ id, ...entry }) {
  return JSON.stringify(entry, (_, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
    : value);
}

export function createJournalStore({ database, table, format, limit, maxBytes, check, decode = check,
  key = recordKey, fullMessage }) {
  const write = run => transact(database, table, 'readwrite', run);

  function readArchive(text) {
    if (new TextEncoder().encode(text).length > maxBytes) throw Error('This file is too large.');
    let parsed;
    try { parsed = JSON.parse(text); }
    catch { throw Error('Could not read the file. Choose a ToneDef JSON backup.'); }
    const items = parsed?.[table];
    if (parsed?.format !== format || !Array.isArray(items) || items.length > limit)
      throw Error('Wrong backup type or version. Choose the matching ToneDef export.');
    if (items.length === 0) throw Error('This backup is empty.');
    return items.map((item, index) => {
      try {
        const { id, ...entry } = decode(item);
        return entry;
      } catch {
        throw Error(`Item ${index + 1} could not be read. Nothing was added.`);
      }
    });
  }

  function preview(existing, incoming) {
    if (!Array.isArray(incoming) || !incoming.length || incoming.length > limit)
      throw Error('Choose a valid backup.');
    const seen = new Set(), additions = [];
    for (const row of existing) {
      // Unreadable local records still occupy a slot and remain exportable.
      try { seen.add(key(check(row))); } catch {}
    }
    for (const row of incoming) {
      const itemKey = key(check(row));
      if (seen.has(itemKey)) continue;
      seen.add(itemKey);
      const { id, ...entry } = row;
      additions.push(entry);
    }
    if (existing.length + additions.length > limit) throw Error(fullMessage);
    return { additions, duplicates: incoming.length - additions.length };
  }

  return {
    maxBytes, readArchive, preview,
    archive: rows => JSON.stringify({ format, [table]: rows }),
    list() {
      return transact(database, table, 'readonly', (store, done) => {
        const all = store.getAll();
        all.onsuccess = () => done(all.result.reverse().sort((a,b) => b.finishedAt - a.finishedAt));
      });
    },
    save(entry) {
      const snapshot = structuredClone(check(entry));
      delete snapshot.id;
      return write((store, done, abort) => {
        const count = store.count();
        count.onsuccess = () => {
          if (count.result >= limit) return abort(Error(fullMessage));
          const add = store.add(snapshot);
          add.onsuccess = () => done(add.result);
        };
      });
    },
    // Only the records shown as new may be added. If another tab saved one
    // meanwhile, skip it. Recheck capacity and add everything in one transaction.
    merge(incoming) {
      const rows = structuredClone(incoming);
      return write((store, done, abort) => {
        const all = store.getAll();
        all.onsuccess = () => {
          try {
            const { additions } = preview(all.result, rows);
            for (const entry of additions) store.add(entry);
            done(additions.length);
          } catch (error) {
            abort(error);
          }
        };
      });
    },
    remove(ids) {
      // Clear only the entries the user saw. Preserve newer saves in other tabs.
      if (!ids.every(id => Number.isSafeInteger(id) && id > 0)) throw Error('Unknown entry.');
      return write(store => {
        for (const id of ids) store.delete(id);
      });
    },
    // Retire the reviewed row and give any remaining questions a fresh ID so
    // a stale delete/clear cannot remove a newer set in another tab.
    saveUnique(remaining, priorId = null) {
      if (priorId !== null && (!Number.isSafeInteger(priorId) || priorId <= 0)) throw Error('Unknown entry.');
      const next = remaining && structuredClone(check(remaining));
      if (next) delete next.id;
      return write((store, done, abort) => {
        const all = store.getAll();
        all.onsuccess = () => {
          if (priorId !== null) {
            if (!all.result.some(row => row.id === priorId))
              return abort(Error('This set changed in another tab. Reopen Saved questions.'));
            store.delete(priorId);
          }
          if (!next) return done({ entry: null });
          const wanted = key(next);
          for (const row of all.result) {
            if (row.id === priorId) continue;
            try {
              if (key(check(row)) === wanted) return done({ entry: row, duplicate: true });
            } catch {}
          }
          if (priorId === null && all.result.length >= limit) return abort(Error(fullMessage));
          const add = store.add(next);
          add.onsuccess = () => done({ entry: { ...next, id: add.result } });
        };
      });
    },
  };
}
