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

// Keep a consistent IndexedDB snapshot while giving the browser a task
// boundary between groups of full project snapshots. Do not retain earlier
// groups when a caller only needs to check for duplicates.
function scan(store, visit, complete, abort, current = () => true) {
  const batch = 4;
  function read(range) {
    const request = store.getAll(range, batch);
    request.onsuccess = () => {
      try {
        if (!current()) return;
        const rows = request.result;
        for (const row of rows) visit(row);
        if (rows.length === batch) read(IDBKeyRange.lowerBound(rows.at(-1).id, true));
        else complete();
      } catch (error) {
        abort(error);
      }
    };
  }
  read();
}

// Database keys belong to one browser. Most sessions have distinct finish
// times. Only compare full records in the same group, retaining event and
// note order even if a JSON editor has reordered object properties.
function sameRecord({ id: aId, ...a }, { id: bId, ...b }) {
  return sameJSON(a, b);
}
function sameJSON(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (!sameJSON(a[i], b[i])) return false;
    return true;
  }
  if (Array.isArray(b)) return false;
  for (const k of Object.keys(a)) {
    if (a[k] !== undefined && (!Object.hasOwn(b, k) || !sameJSON(a[k], b[k]))) return false;
  }
  for (const k of Object.keys(b)) {
    if (b[k] !== undefined && (!Object.hasOwn(a, k) || a[k] === undefined)) return false;
  }
  return true;
}

function nextTask() {
  return globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0));
}

export function createJournalStore({ database, table, format, limit, maxBytes, check, decode = check,
  key, group = key ?? (() => ''), fullMessage }) {
  const write = run => transact(database, table, 'readwrite', run);

  function parseArchive(text) {
    // At most three UTF-8 bytes per UTF-16 code unit. Avoid allocating a
    // second full copy for ordinary backups while enforcing the byte limit.
    if (text.length > maxBytes || (text.length * 3 > maxBytes && new TextEncoder().encode(text).length > maxBytes))
      throw Error('This file is too large.');
    let parsed;
    try { parsed = JSON.parse(text); }
    catch { throw Error('Could not read the file. Choose a ToneDef JSON backup.'); }
    const items = parsed?.[table];
    if (parsed?.format !== format || !Array.isArray(items) || items.length > limit)
      throw Error('Wrong backup type or version. Choose the matching ToneDef export.');
    if (items.length === 0) throw Error('This backup is empty.');
    return items;
  }
  function decodeItem(item, index) {
    try {
      const { id, ...entry } = decode(item);
      return entry;
    } catch {
      throw Error(`Item ${index + 1} could not be read. Nothing was added.`);
    }
  }

  // A custom key (question sets) already expresses complete identity.
  // The cheap session key only selects candidates for exact comparison.
  function collector() {
    const groups = new Map(), additions = new Set();
    let total = 0, count = 0;
    const match = (row, matches) => key ? matches[0] : matches.find(other => sameRecord(row, other));
    return {
      incoming(row) {
        total++;
        const k = group(row), matches = groups.get(k);
        if (!matches) groups.set(k, [row]);
        else if (match(row, matches)) return;
        else matches.push(row);
        additions.add(row);
      },
      existing(row) {
        // Damaged records still occupy a slot and remain exportable.
        count++;
        try {
          const matches = groups.get(group(row));
          if (matches) additions.delete(match(check(row), matches));
        } catch {}
      },
      finish() {
        if (count + additions.size > limit) throw Error(fullMessage);
        return { additions: [...additions], duplicates: total - additions.size };
      },
    };
  }

  function checkedRows(incoming) {
    if (!Array.isArray(incoming) || !incoming.length || incoming.length > limit)
      throw Error('Choose a valid backup.');
    return incoming.map(row => {
      const { id, ...entry } = check(row);
      return entry;
    });
  }

  // Only previewed additions may be written. Recheck capacity and duplicates
  // against the latest records and keep all insert batches in ONE transaction.
  function mergeRows(rows) {
    return write((store, done, abort) => {
      const result = collector();
      rows.forEach(result.incoming);
      scan(store, result.existing, () => {
        const { additions } = result.finish();
        let index = 0;
        function insert() {
          try {
            const end = Math.min(index + 4, additions.length);
            let last;
            while (index < end) last = store.add(additions[index++]);
            if (index < additions.length) last.onsuccess = insert;
            else done(additions.length);
          } catch (error) {
            abort(error);
          }
        }
        insert();
      }, abort);
    });
  }

  return {
    maxBytes,
    readArchive: text => parseArchive(text).map(decodeItem),
    preview(existing, incoming) {
      const result = collector();
      checkedRows(incoming).forEach(result.incoming);
      existing.forEach(result.existing);
      return result.finish();
    },
    async previewFile(existing, text, current, progress) {
      const items = parseArchive(text), result = collector();
      for (let i = 0; i < existing.length + items.length; i++) {
        if (i && i % 4 === 0) {
          progress(i, existing.length + items.length);
          await nextTask();
          if (!current()) return;
        }
        if (i < items.length) {
          result.incoming(decodeItem(items[i], i));
          items[i] = null; // Release the pre-migration snapshot.
        }
        else result.existing(existing[i - items.length]);
      }
      // Only expose a copy of the first row for the description. The
      // validated rows remain private so confirmation can reuse them.
      const { additions, duplicates } = result.finish();
      return {
        count: additions.length, duplicates, first: structuredClone(additions[0]),
        commit: () => mergeRows(additions),
      };
    },
    archive: rows => JSON.stringify({ format, [table]: rows }),
    list({ current, inspect } = {}) {
      return transact(database, table, 'readonly', (store, done, abort) => {
        const all = [];
        scan(store, row => {
          all.push(row);
          inspect?.(row, all.length);
        }, () => done(all.reverse().sort((a,b) => b.finishedAt - a.finishedAt)), abort, current);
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
    merge(incoming) {
      return mergeRows(structuredClone(checkedRows(incoming)));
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
