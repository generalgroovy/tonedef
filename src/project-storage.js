import { importProject, validateProject } from "./model.js";

const CURRENT = "tonedef.current.v2";
const BACKUP = "tonedef.backup.v2";
const LIBRARY = "tonedef.library.v2";
export const MAX_COPIES = 20;
export const MAX_PROJECT_BYTES = 500000;

function readProject(text) {
  try {
    return importProject(text);
  } catch {
    return null;
  }
}

// Keep even a nearly full imported backup within the file picker's byte limit.
export function projectJSON(project, pretty = false) {
  const text = JSON.stringify(project, null, pretty ? 2 : 0);
  // UTF-8 needs at most three bytes per UTF-16 code unit. Only allocate a
  // second buffer when the encoded size could actually cross the limit.
  if (text.length * 3 <= MAX_PROJECT_BYTES ||
      (text.length <= MAX_PROJECT_BYTES && new TextEncoder().encode(text).length <= MAX_PROJECT_BYTES)) return text;
  if (pretty) return projectJSON(project);
  throw Error("Project exceeds 500 KB. Shorten it before saving or exporting.");
}

// Even reading window.localStorage may throw when storage access is disabled.
export function createProjectStorage(storage = () => window.localStorage) {
  let lastCurrent = null;
  let currentValid = false, verifiedPrevious = null;
  function restore(firstSteps, example) {
    lastCurrent = null;
    currentValid = false;
    verifiedPrevious = null;
    try {
      lastCurrent = storage().getItem(CURRENT);
      if (lastCurrent === null) return { project: firstSteps() };
      const current = readProject(lastCurrent);
      if (current) {
        currentValid = true;
        return { project: current };
      }
      const backup = readProject(storage().getItem(BACKUP));
      return {
        project: backup ?? example(),
        notice: (backup ? "Recovered the last good save." : "Opened an example.") +
          " Your damaged autosave is unchanged until you edit.",
      };
    } catch {
      return { project: firstSteps(), notice: "Browser storage is unavailable. Export JSON to keep your work." };
    }
  }

  function save(project) {
    const text = projectJSON(project);
    const store = storage();
    const previous = store.getItem(CURRENT);
    if (previous !== lastCurrent)
      throw Error("Another save is on this device. Export this project before reloading.");
    if (previous === text && currentValid) return;
    // Validate the actual serialized bytes before replacing any working
    // save. Immediate Undo and Redo can reuse the previous verified text.
    // Never trust project object identity, since a draft can be edited.
    if (text !== verifiedPrevious) importProject(text);
    // Give the current edit priority under quota pressure. A failed write
    // leaves both the previous project and its recovery copy unchanged.
    store.setItem(CURRENT, text);
    lastCurrent = text;
    verifiedPrevious = currentValid ? previous : null;
    currentValid = true;
    if (verifiedPrevious !== null) {
      try { store.setItem(BACKUP, previous); } catch {}
    }
  }

  function library() {
    let raw;
    try {
      raw = storage().getItem(LIBRARY);
    } catch {
      return { copies: [], problem: "Browser storage is unavailable. Export JSON to keep your work." };
    }
    try {
      const entries = JSON.parse(raw ?? "[]");
      // Even a small broken file can contain thousands of invalid entries.
      // Keep the dialog responsive and offer the original bytes for recovery.
      if (!Array.isArray(entries) || entries.length > MAX_COPIES) throw Error();
      const copies = entries.map(entry => readProject(JSON.stringify(entry)));
      const problem = copies.includes(null)
        ? "Some copies could not be read. You can still open intact copies. The list is read-only."
        : "";
      return { raw, entries, copies, problem };
    } catch {
      return { raw, copies: [], problem: "Saved copies could not be read. The original data is untouched." };
    }
  }

  // Use the snapshot the user saw. Re-reading by array index could delete
  // the wrong copy if a second tab has since saved or removed a project.
  function updateLibrary(snapshot, entries) {
    if (snapshot.problem) throw Error(snapshot.problem);
    const store = storage();
    if (store.getItem(LIBRARY) !== snapshot.raw)
      throw Error("Saved copies changed. Reopen Projects to refresh the list.");
    try {
      store.setItem(LIBRARY, JSON.stringify(entries));
    } catch {
      throw Error("Could not update saved copies. Check browser storage or export JSON.");
    }
  }

  function addCopy(snapshot, project) {
    if (snapshot.copies.length >= MAX_COPIES)
      throw Error("Saved copies are full. Export and delete a copy to make space.");
    validateProject(project);
    projectJSON(project);
    updateLibrary(snapshot, [project, ...(snapshot.entries ?? [])]);
  }

  function deleteCopy(snapshot, index) {
    if (!snapshot.copies[index]) throw Error("Choose a saved copy to delete.");
    updateLibrary(snapshot, snapshot.entries.filter((_, i) => i !== index));
  }

  return { restore, save, library, addCopy, deleteCopy };
}
