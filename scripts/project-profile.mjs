// node scripts/project-profile.mjs [older-checkout-or-dist]
// Report timing distributions without imposing a machine-specific cutoff.
// All projects, self-checks and storage are synthetic and stay in memory.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const current = 'tonedef.current.v2', backup = 'tonedef.backup.v2';
const trials = 60, warmup = 12, checks = 20;
const candidates = process.argv[2] ? [process.argv[2], '.'] : ['.'];
const { defaultProject, emptyEvent, createNote } = await import('../src/model.js');
const project = defaultProject();
project.settings.stringCount = 12;
project.events = Array.from({ length: 128 }, (_, step) => ({
  ...emptyEvent('chord', 96),
  notes: Array.from({ length: 12 }, (_, i) => createNote('s' + i, (step + i) % 12)),
}));
project.selectedId = project.events[0].id;
const original = JSON.stringify(project);
const archive = JSON.stringify({ format: 'tonedef.history.v1', sessions: Array.from({ length: checks }, (_, i) => ({
  version: 1, elapsedSeconds: 30, finishedAt: i, startTempo: 75, note: '', project,
  attempts: [{ tempo: 75, rating: 'retry' }], range: { min: 1, max: 128 },
})) });

async function prepare(root) {
  const load = name => import(pathToFileURL(resolve(root, 'src', name + '.js')));
  const { History, editPosition } = await load('model');
  const { createProjectStorage } = await load('project-storage');
  const { practiceJournal } = await load('practice-journal');
  const memory = new Map([[current, original]]);
  const storage = createProjectStorage(() => ({
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
  }));
  const history = new History(storage.restore().project);
  const samples = {};
  function measure(label, active, operation) {
    const start = performance.now();
    const result = operation();
    if (active) (samples[label] ??= []).push(performance.now() - start);
    return result;
  }
  return {
    edit(i) {
      const before = memory.get(current), active = i >= warmup;
      measure('editAndSave', active, () => {
        history.commit(editPosition(history.project, 's0', 16 + i % 2));
        storage.save(history.project);
      });
      const edited = memory.get(current);
      assert.notEqual(edited, before);
      assert.equal(memory.get(backup), before);
      measure('undoAndSave', active, () => { history.undo(); storage.save(history.project); });
      assert.equal(memory.get(current), before);
      assert.equal(memory.get(backup), edited);
      measure('redoAndSave', active, () => { history.redo(); storage.save(history.project); });
      assert.equal(memory.get(current), edited);
      assert.equal(memory.get(backup), before);
    },
    restore(i) {
      const sessions = measure('decodeArchive', i > 0, () => practiceJournal.readArchive(archive));
      assert.equal(sessions.length, checks);
      assert.deepEqual(sessions.at(-1).project, project);
    },
    report() {
      const timings = {};
      for (const [label, values] of Object.entries(samples)) {
        values.sort((a, b) => a - b);
        const mid = Math.floor(values.length / 2);
        const median = (values[mid] + values[Math.floor((values.length - 1) / 2)]) / 2;
        timings[label] = { samples: values.length, medianMs: +median.toFixed(2),
          p95Ms: +values[Math.ceil(.95 * values.length) - 1].toFixed(2) };
      }
      return { root, timings };
    },
  };
}

const runs = await Promise.all(candidates.map(prepare));
// Alternate the order to share short bursts of system load across builds.
for (let i = 0; i < warmup + trials; i++) for (const run of runs.reverse()) run.edit(i);
for (let i = 0; i < 8; i++) for (const run of runs.reverse()) run.restore(i);
console.log(JSON.stringify({ node: process.version, projectBytes: Buffer.byteLength(original),
  archiveBytes: Buffer.byteLength(archive), checks, results: runs.map(run => run.report()) }, null, 2));
