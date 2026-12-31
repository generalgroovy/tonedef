import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultProject, emptyEvent, importProject, SCHEMA } from '../src/model.js';
import { RHYTHM_PATTERNS } from '../src/exercises.js';
import { generate, randomize } from '../src/generator.js';
import { practiceControls } from '../src/practice-view.js';

const cycles = [
  ['swing', [64, 32]],
  ['gallop', [48, 24, 24]],
  ['reverse-gallop', [24, 24, 48]],
  ['tresillo', [144, 144, 96]],
];

test('the rhythm catalogue matches the schema and Practice shows the selected rhythm', () => {
  assert.deepEqual(RHYTHM_PATTERNS.map(pattern => pattern.id), SCHEMA.rhythmPattern.options);
  const p = defaultProject();
  for (const { id, label, description } of RHYTHM_PATTERNS) {
    p.settings.rhythmPattern = id;
    const html = practiceControls(p, {
      field: key => `<input id="setting-${key}">`, keyFields: '', recipes: '', ranges: '',
    });
    assert.equal(html.includes('setting-duration'), id === 'steady');
    assert.equal(html.includes(`Active rules · ${label}`), id !== 'steady');
    assert.equal(html.includes(description), id !== 'steady');
  }
});

test('swing, gallops and 3 + 3 + 2 repeat across all pattern types and round-trip with kept rests', () => {
  for (const [rhythmPattern, cycle] of cycles) {
    for (const generationType of SCHEMA.generationType.options) {
      const p = defaultProject();
      Object.assign(p.settings, { rhythmPattern, generationType, eventCount: 7, duration: 288 });
      const expected = Array.from({ length: 7 }, (_, i) => cycle[i % cycle.length]);
      const first = generate(p);
      assert.deepEqual(first.events.map(step => step.duration), expected);
      first.events[1] = { ...emptyEvent('rest', 17), locked: true };
      const loaded = importProject(JSON.stringify(first));
      assert.deepEqual(loaded, first);
      const next = generate(loaded);
      expected[1] = 17;
      assert.deepEqual(next.events[1], first.events[1]);
      assert.deepEqual(next.events.map(step => step.duration), expected);
      assert.equal(next.settings.duration, 288);
    }
  }
});

test('opt-in rhythm randomization reaches every choice and leaves the written pattern alone when fixed', () => {
  const p = generate(defaultProject());
  p.randomPattern = false;
  for (const key of Object.keys(p.randomize)) p.randomize[key] = key === 'rhythmPattern';
  const seen = new Set();
  for (let seed = 1; seed <= 128 && seen.size < RHYTHM_PATTERNS.length; seed++) {
    p.settings.seed = seed;
    const { project, changed } = randomize(p);
    seen.add(project.settings.rhythmPattern);
    assert.deepEqual(project.events, p.events);
    assert.ok(changed.every(key => key === 'rhythmPattern'));
  }
  assert.deepEqual(seen, new Set(SCHEMA.rhythmPattern.options));
});
