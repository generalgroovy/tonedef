import { clone } from './model.js';
import { pretty, spellPitch } from './theory.js';

function makeWorker() {
  return new Worker(new URL('./generation-worker.js', import.meta.url), { type: 'module' });
}

function choicesLabel({ project, choices }) {
  const { notesPerString, stringIds } = choices, s = project.settings;
  const strings = stringIds.map(id => pretty(spellPitch(s['open' + id.slice(1)], s)));
  return (notesPerString ? notesPerString + ' per string' : 'Free string changes') + ' · ' + strings.join(', ');
}

function successMessage(mode, data, original) {
  if (mode === 'practice' && data.choices?.rank) return `Pattern ${data.choices.rank} of ${data.choices.total}. Press Play to hear it.`;
  if (mode === 'practice') return 'Pattern ready. Press Play to hear it.';
  if (mode === 'variation') return 'New variation. Constraints and locked events kept.';
  if (mode === 'randomize') {
    const count = data.changed.length;
    return `Changed ${count} setting${count === 1 ? '' : 's'}${original.randomPattern ? ' and regenerated the pattern' : ''}.`;
  }
  return 'Pattern generated from the saved seed.';
}

// Only the current request can finish, and only against the project it saw.
// Keep the worker, snapshot and transient feedback outside the editable music.
export function createGeneration({ project, commit, refresh, notify, createWorker = makeWorker }) {
  let pending = null, result = null, error = null;
  function cancel() {
    const previous = pending;
    pending = null;
    previous?.terminate();
  }
  function state() {
    const snapshot = (result || error) && JSON.stringify(project());
    return {
      busy: !!pending,
      resultText: result && result.snapshot === snapshot ? result.text : '',
      errorText: error && error.snapshot === snapshot ? error.text : '',
    };
  }
  function run(mode, restoreFocus = () => {}, ladderAction) {
    cancel();
    error = null;
    const original = project(), baseline = JSON.stringify(original);
    const candidate = clone(original);
    if (mode === 'variation') candidate.settings.seed = candidate.settings.seed % 2147483646 + 1;
    function done(message, failed = false) {
      if (failed && mode === 'practice') error = { snapshot: baseline, text: message };
      refresh();
      notify(message, failed);
      restoreFocus();
    }
    function finish(request, data) {
      if (request !== pending) return;
      cancel();
      if (JSON.stringify(project()) !== baseline) {
        done('Project changed while generating. The generated result was discarded.');
        return;
      }
      if (!data?.ok) {
        done(data?.error || 'Could not make a pattern. Your music is unchanged. Try again.', true);
        return;
      }
      try {
        const snapshot = JSON.stringify(data.project);
        if (mode === 'randomize' && snapshot === baseline) {
          done('Nothing changed. Enable a randomization checkbox or pattern content to explore a variation.');
          return;
        }
        if (mode === 'practice' && data.choices) result = data.choices.rank ? null : { snapshot, text: choicesLabel(data) };
        commit(data.project, successMessage(mode, data, original));
        restoreFocus();
      } catch (problem) {
        done(problem.message, true);
      }
    }
    try {
      const request = pending = createWorker();
      request.onmessage = ({ data }) => finish(request, data);
      request.onmessageerror = request.onerror = () => finish(request);
      request.postMessage({ mode: mode === 'variation' ? 'generate' : mode, project: candidate, ladderAction });
    } catch {
      cancel();
      done('Pattern generation could not start. Your music is unchanged. Try again.', true);
      return;
    }
    refresh();
  }
  return { run, cancel, state, get busy() { return !!pending; } };
}
