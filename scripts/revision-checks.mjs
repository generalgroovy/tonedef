import assert from 'node:assert/strict';
import path from 'node:path';

// All uploads, failures and downloads belong to a disposable browser context.
export async function revisionChecks(browser, origin, { output } = {}) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const tap = selector => page.locator(selector).tap();
  const saved = () => page.evaluate(() => localStorage.getItem('tonedef.current.v2'));
  const close = () => tap('.modal-close');
  const readFile = async id => {
    const waiting = page.waitForEvent('download');
    await tap('#' + id + '-export');
    const file = await waiting;
    assert.equal(file.suggestedFilename(), 'tonedef-' + id + '.json');
    const chunks = [];
    for await (const chunk of await file.createReadStream()) chunks.push(chunk);
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  };
  const upload = (id, object) => page.locator('#' + id + '-file').setInputFiles({
    name: 'tonedef-' + id + '.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(object)),
  });
  const inspect = async name => {
    assert.ok(await page.locator('#modal').evaluate(node => node.scrollWidth <= node.clientWidth + 1), name);
    if (output) await page.screenshot({ path: path.join(output, name + '.png') });
    if (process.env.TONEDEF_AXE_PATH) {
      if (!await page.evaluate(() => !!window.axe)) await page.addScriptTag({ path: process.env.TONEDEF_AXE_PATH });
      const results = await page.evaluate(async () => {
        const { violations } = await window.axe.run(document, { runOnly: { type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
        return violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])]);
      });
      assert.deepEqual(results, [], name);
    }
  };
  const empty = text => page.getByText(text, { exact: false }).waitFor();
  try {
    await page.goto(origin + '/tonedef/');
    await tap('#workspace-practice');
    await tap('#practice-coach > summary');
    await tap('#coach-start');
    await tap('#coach-retry');
    await tap('#coach-finish');
    await page.locator('#session-note').fill('Easy hands');
    await tap('#session-save');
    await page.locator('#modal').waitFor({ state: 'hidden' });
    await tap('#coach-history');
    const archive = await readFile('history');
    const original = await saved();
    const [item] = archive.sessions;
    await upload('history', archive);
    await empty('already here');
    assert.ok(await page.locator('#history-confirm').isHidden());
    const mixed = { ...archive, sessions: [item, { ...item, note: 'Second check' }, { ...item, note: 'Third check' }] };
    await upload('history', { ...mixed, sessions: [...mixed.sessions, { ...item, project: null }] });
    await empty('Item 4 could not be read');
    assert.equal((await readFile('history')).sessions.length, 1);
    await upload('history', mixed);
    await page.locator('#history-confirm').waitFor();
    await inspect('history-preview');
    assert.match(await page.locator('.archive-preview').innerText(), /Add 2 new entries/);
    await tap('#history-cancel');
    await upload('history', mixed);
    await page.locator('#history-confirm').waitFor();
    // Reject the second insert after the first succeeds. Neither may survive.
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add;
      let writes = 0;
      IDBObjectStore.prototype.add = function (...args) {
        const request = add.apply(this, args);
        if (++writes === 2) {
          IDBObjectStore.prototype.add = add;
          request.addEventListener('success', () => this.transaction.abort());
        }
        return request;
      };
    });
    await tap('#history-confirm');
    await empty('Save cancelled');
    assert.equal(await page.evaluate(async () => (await (await import('./src/practice-journal.js')).practiceJournal.list()).length), 1);
    // Another writer may have added one of the proposed records since preview.
    await page.evaluate(async incoming => (await import('./src/practice-journal.js')).practiceJournal.save(incoming), mixed.sessions[1]);
    await tap('#history-confirm');
    await empty('Added 1 entry');
    assert.equal(await page.locator('.session-card').count(), 3);
    assert.deepEqual(new Set((await readFile('history')).sessions.map(s => s.note)), new Set(mixed.sessions.map(s => s.note)));
    assert.equal(await saved(), original);
    await close();
    await tap('#coach-history');
    await page.locator('#history-restore').waitFor();
    // Late file reads must not replace the next dialog.
    await page.evaluate(() => {
      const read = File.prototype.text;
      File.prototype.text = function () {
        File.prototype.text = read;
        return new Promise(resolve => { window.completeRead = () => resolve('broken'); });
      };
    });
    await upload('history', archive);
    await close();
    await tap('#coach-history');
    await page.locator('#history-export').waitFor();
    await page.evaluate(() => window.completeRead());
    assert.ok(await page.locator('.archive-preview').isHidden());
    await close();

    await page.evaluate(async () => {
      const p = (await import('./src/model.js')).defaultProject();
      Object.assign(p.settings, { fretMax: 1, keyMask: (1 << 4) | (1 << 5) });
      localStorage.setItem('tonedef.current.v2', JSON.stringify(p));
      localStorage.setItem('tonedef.workspace.mode.v3', 'learn');
    });
    await page.reload();
    await tap('#recall > summary');
    await page.locator('#recall-string').selectOption('s0');
    await tap('#recall-start');
    async function hint() {
      await tap('#recall-hint');
      await tap('.recall-answer');
      await tap('#recall-next');
    }
    await hint();
    await hint();
    await tap('#recall-save');
    await empty('Saved in this browser');
    await page.reload();
    await tap('#recall > summary');
    const currentProject = await saved();
    await tap('#recall-saved');
    await page.locator('[data-start-set]').waitFor();
    await inspect('saved-questions');
    const questions = await readFile('questions');
    assert.equal(questions.sets[0].questions.length, 2);
    assert.equal(questions.sets[0].string, 6);
    assert.equal(questions.sets[0].project, undefined);
    page.once('dialog', d => d.accept());
    await tap('#questions-clear');
    await empty('No saved questions yet');
    await upload('questions', archive);
    await empty('Wrong backup type');
    await upload('questions', questions);
    await tap('#questions-confirm');
    await empty('Added 1 entry');
    await tap('[data-start-set]');
    assert.match(await page.locator('.recall-score').innerText(), /Saved.*String 6/);
    const first = questions.sets[0].questions[0].midi;
    await tap('[data-pos="s0:' + (first - 40) + '"]');
    await tap('#recall-next');
    await hint();
    assert.match(await page.locator('#recall-save').innerText(), /Remove 1 solved/);
    await tap('#recall-save');
    await empty('Only the tricky');
    await tap('#recall-stop');
    await tap('#recall-saved');
    const remaining = await readFile('questions');
    assert.deepEqual(remaining.sets[0].questions, [questions.sets[0].questions[1]]);
    await tap('[data-start-set]');
    await tap('[data-pos="s0:' + (remaining.sets[0].questions[0].midi - 40) + '"]');
    await tap('#recall-next');
    await tap('#recall-save');
    await empty('All done.');
    await tap('#recall-stop');
    await tap('#recall-saved');
    await empty('No saved questions yet');
    // Older pages and filtered rows must keep their original keys. Exports
    // cover the entire list even when the search matches only one record.
    const sets = Array.from({ length: 12 }, (_, i) => ({
      ...questions.sets[0], finishedAt: i + 1, string: i === 1 ? 2 : 6,
      questions: [{ midi: 40 + i * 12 % 84 + Math.floor(i / 7) }],
    }));
    await upload('questions', { ...questions, sets });
    await tap('#questions-confirm');
    await empty('Added 12 entries');
    assert.equal(await page.locator('.session-card').count(), 5);
    await tap('#questions-entries [data-next]');
    await page.locator('[data-start-set="5"]').waitFor();
    await inspect('questions-page');
    await page.locator('#questions-entries input').fill('string 2');
    await page.locator('[data-remove-set="10"]').waitFor();
    assert.equal((await readFile('questions')).sets.length, sets.length);
    page.once('dialog', d => d.accept());
    await tap('[data-remove-set="10"]');
    await empty('Questions removed.');
    await empty('No matches');
    assert.equal((await readFile('questions')).sets.some(s => s.string === 2), false);
    await close();
    await tap('#workspace-practice');
    if (!await page.locator('#coach-history').isVisible()) await tap('#practice-coach > summary');
    await tap('#coach-history');
    await page.locator('#history-export').waitFor();
    const checks = Array.from({ length: 14 }, (_, i) => ({
      ...item, finishedAt: i + 1, note: `Old note ${i}`,
      attempts: [{ tempo: 42 + i, rating: 'retry' }],
    }));
    await upload('history', { ...archive, sessions: checks });
    await tap('#history-confirm');
    await empty('Added 14 entries');
    assert.equal(await page.locator('.session-card').count(), 5);
    await tap('.review-card summary');
    await page.locator('#history-revisits [data-next]').waitFor();
    assert.equal(await page.locator('[data-review]').count(), 5);
    await tap('#history-revisits [data-next]');
    await page.locator('[data-review="6"]').waitFor();
    await tap('.review-card summary');
    await tap('#history-entries [data-more]');
    await page.locator('[data-resume="5"]').waitFor();
    await inspect('history-page');
    await page.locator('#history-entries input').fill('OLD NOTE 0');
    await page.locator('[data-resume="16"]').waitFor();
    assert.equal((await readFile('history')).sessions.length, 17);
    page.once('dialog', d => d.accept());
    await tap('[data-remove]');
    await empty('Self-check removed.');
    await empty('No matches');
    const after = await readFile('history');
    assert.equal(after.sessions.length, 16);
    assert.equal(after.sessions.some(s => s.note === 'Old note 0'), false);
    assert.equal(await saved(), currentProject);
    assert.deepEqual(errors, []);
    return ['history preview, duplicate detection, invalid record, cancellation and rollback',
      'concurrent recheck, stale file read and unchanged open project',
      'saved string challenges, reload, separate archive restore and first-try retirement',
      'bounded pages, search, complete exports and correct filtered deletes in both archives'];
  } finally {
    await page.close();
  }
}
