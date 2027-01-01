import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, defaultProject } from '../src/model.js';
import { createGeneration } from '../src/generation.js';

function setup(makeWorker) {
  const calls = [], workers = [], current = defaultProject();
  const controller = createGeneration({
    project: () => current,
    commit: (next, message) => { calls.push(['commit', message]); Object.assign(current, next); },
    refresh: () => calls.push(['refresh']),
    notify: (message, error) => calls.push(['notify', message, error]),
    createWorker: makeWorker || (() => {
      const w = {
        terminate() { this.stopped = true; },
        postMessage(input) { this.input = input; },
        reply(data) { this.onmessage({ data }); },
      };
      workers.push(w);
      return w;
    }),
  });
  return { calls, workers, current, controller };
}

test('Replacement, cancellation and repeated late responses cannot consume the next generation', () => {
  const { calls, workers, current, controller } = setup();
  const baseline = clone(current);
  controller.run('generate');
  controller.run('variation');
  const [a, b] = workers;
  assert.ok(a.stopped);
  assert.equal(b.input.mode, 'generate');
  assert.equal(b.input.project.settings.seed, current.settings.seed + 1);
  a.reply({ ok:true, project:b.input.project });
  a.onerror();
  assert.ok(controller.busy);
  controller.cancel();
  b.reply({ ok:true, project:b.input.project });
  assert.ok(b.stopped);
  assert.deepEqual(current, baseline);
  assert.equal(calls.some(([type]) => type === 'commit'), false);
  assert.equal(controller.busy, false);
});

test('User edits beat a pending generation, including when restoring focus', () => {
  const { calls, workers, current, controller } = setup();
  let focus = 0;
  controller.run('practice', () => focus++);
  current.title = 'New work';
  workers[0].reply({ ok:true, project:workers[0].input.project });
  assert.match(calls.at(-1)[1], /discarded/);
  assert.equal(current.title, 'New work');
  assert.equal(focus, 1);
  assert.equal(controller.busy, false);
});

test('Errors and results appear only with their matching music, and message decoding failures are recoverable', () => {
  const { controller, workers, current, calls } = setup();
  controller.run('practice');
  workers[0].onmessageerror();
  assert.match(controller.state().errorText, /Try again/);
  assert.ok(workers[0].stopped);
  controller.run('practice');
  workers[1].reply({ ok:true, project:workers[1].input.project, choices:{ notesPerString:2, stringIds:['s0','s1'] } });
  assert.match(controller.state().resultText,/2 per string/);
  assert.equal(controller.state().errorText,'');
  assert.equal(calls.filter(([type])=>type==='commit').length,1);
  current.settings.tempo++;
  assert.equal(controller.state().resultText,'');
});

test('A disabled worker API or postMessage failure cannot leave controls busy', () => {
  const fail = () => { throw Error('unavailable'); };
  for (const createWorker of [fail, () => ({postMessage:fail,terminate(){}})]) {
    const {controller, calls} = setup(createWorker);
    controller.run('practice');
    assert.equal(controller.busy,false);
    assert.ok(controller.state().errorText);
    assert.equal(calls.at(-1)[2],true);
  }
});
