import { defaultProject, importProject, tabExport } from "./model.js";
import { MAX_COPIES, MAX_PROJECT_BYTES, projectJSON } from "./project-storage.js";
import { practiceCard } from "./practice.js";
import { midiExport } from "./midi.js";
import { download, esc } from "./ui.js";

const $ = selector => document.querySelector(selector);

// Each dialog owns the exact library snapshot its row indices refer to.
export function createProjects({ project, projectStorage, commit, openModal, notify, attempt }) {
  let librarySnapshot;
  function projectsModal(name = project().title) {
    librarySnapshot = projectStorage.library();
    const { copies, problem, raw } = librarySnapshot;
    const full = copies.length >= MAX_COPIES;
    const rows = copies.map((copy, index) => {
      if (!copy) return '<p>Unreadable copy</p>';
      const title = esc(copy.title || "Untitled");
      return `<div class="saved-copy">
        <button data-load-project="${index}" aria-label="Open ${title}">${title} <small>${copy.events.length} events</small></button>
        <button data-export-copy="${index}" aria-label="Export ${title} as JSON">Export</button>
        ${problem ? "" : `<button data-delete-copy="${index}" aria-label="Delete ${title}">Delete</button>`}
      </div>`;
    });
    openModal(
      `<h2>Your projects</h2>
      <label class="preset-field">Name for saved copy<input id="save-name" maxlength="120" value="${esc(name)}"></label>
      <p>Copies stay in this browser. Export JSON to keep an editable backup.</p>
      ${problem ? `<p role="alert">${esc(problem)}</p>${raw != null ? '<button data-action="recover-library">Download original library data</button>' : ""}` : ""}
      ${full && !problem ? `<p role="status">All ${MAX_COPIES} spaces are full. Export and delete a copy to make space.</p>` : ""}
      <div class="button-row">
        <button class="primary" data-action="save-library" ${problem || full ? "disabled" : ""}>Save named copy</button>
        <button data-action="new-project">New blank project</button>
        <button data-action="export-json">Export JSON</button>
        <button data-action="import-project">Import JSON</button>
        <input id="import-file" type="file" accept=".json,application/json" hidden>
      </div>
      <h3>Use the pattern elsewhere</h3>
      <div class="button-row">
        <button data-action="export-midi" ${project().events.some(e => e.notes.length) ? "" : "disabled"}>Export MIDI</button>
        <button data-action="export-tab">Export tab</button>
        <button data-action="export-practice">Export practice card</button>
      </div>
      <p>MIDI plays the whole pattern once at its current tempo, without a count-in.</p>
      <div class="saved-projects">
        ${rows.length ? `<h3>Open a saved copy · ${rows.length} / ${MAX_COPIES}</h3>` : ""}
        ${rows.join("") || (problem ? "" : "<p>No named copies saved yet.</p>")}
      </div>`,
    );
    $(".saved-projects").before($("#dialog-feedback"));
    $("#save-name").focus();
  }

  let importRevision = 0;
  async function readImport(input, file) {
    const revision = ++importRevision;
    input.value = "";
    if (file.size > MAX_PROJECT_BYTES) {
      notify("Project file exceeds 500 KB.", true);
      return;
    }
    // Closing Projects, picking another file or rendering a changed project
    // invalidates both late results and late errors from the old picker.
    const current = () => revision === importRevision && input.isConnected && input.closest("dialog[open]");
    notify("Reading project…");
    let text;
    try {
      text = await file.text();
    } catch {
      if (current()) notify("Could not read this file. Choose it again or try another JSON backup.", true);
      return;
    }
    if (!current()) return;
    attempt(() => {
      try {
        commit(importProject(text), "Project imported.");
      } catch (error) {
        if (error instanceof SyntaxError)
          throw Error("This file is not valid JSON. Choose a ToneDef JSON backup and try again.");
        throw error;
      }
    });
  }

  document.addEventListener("change", ({ target }) => {
    if (target.id === "import-file" && target.files[0]) readImport(target, target.files[0]);
  });

  return function handleProjectAction(target) {
    if (target.dataset.loadProject !== undefined) {
      commit(librarySnapshot.copies[Number(target.dataset.loadProject)], "Project loaded.");
      return true;
    }
    if (target.dataset.exportCopy !== undefined) {
      const copy = librarySnapshot.copies[Number(target.dataset.exportCopy)];
      download("tonedef-copy.json", projectJSON(copy, true), "application/json");
      return true;
    }
    if (target.dataset.deleteCopy !== undefined) {
      const index = Number(target.dataset.deleteCopy);
      const title = librarySnapshot.copies[index].title || "Untitled";
      if (window.confirm(`Delete the saved copy “${title}”? This cannot be undone. Your open project will stay unchanged.`)) {
        projectStorage.deleteCopy(librarySnapshot, index);
        projectsModal($("#save-name").value);
        notify("Saved copy deleted.");
      }
      return true;
    }
    const action = target.dataset.action;
    if (action === "projects") projectsModal();
    else if (action === "import-project") $("#import-file").click();
    else if (action === "new-project")
      commit(
        defaultProject(),
        "New blank project. Undo returns to your previous work.",
      );
    else if (action === "save-library") {
      projectStorage.addCopy(librarySnapshot, { ...project(), title: $("#save-name").value });
      projectsModal();
      notify("Named copy saved on this device.");
    } else if (action === "recover-library") {
      download("tonedef-library-recovery.txt", librarySnapshot.raw, "text/plain");
    } else if (action === "export-json")
      download(
        "tonedef-project.json",
        projectJSON(project(), true),
        "application/json",
      );
    else if (action === "export-tab")
      download("tonedef-pattern.txt", tabExport(project()), "text/plain");
    else if (action === "export-practice")
      download("tonedef-practice.md", practiceCard(project()), "text/markdown");
    else if (action === "export-midi")
      download("tonedef-pattern.mid", midiExport(project()), "audio/midi");
    else return false;
    return true;
  };
}
