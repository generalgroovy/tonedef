import assert from 'node:assert/strict';
import path from 'node:path';

async function download(page, selector) {
  const waiting = page.waitForEvent('download');
  await page.locator(selector).click();
  const file = await waiting;
  const bytes = [];
  for await (const chunk of await file.createReadStream()) bytes.push(chunk);
  return Buffer.concat(bytes);
}

// This flow also runs in Firefox and WebKit. All test music and storage are
// created in the disposable browser context, including on the public smoke run.
export async function practiceWorkflowChecks(browser, origin, { output, width = 390 } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
  const errors = [], checked = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url() + ' ' + r.status()); });
  const click = selector => page.locator(selector).click();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('tonedef.current.v2')));
  const inspect = async name => {
    const selector = await page.locator('dialog[open]').count() ? '#modal' : 'html';
    assert.ok(await page.locator(selector).evaluate(el => el.scrollWidth <= el.clientWidth + 1), name + ' overflow');
    if (output) await page.screenshot({ path: path.join(output, width + '-' + name + '.png') });
    if (process.env.TONEDEF_AXE_PATH) {
      if (!await page.evaluate(() => !!window.axe)) await page.addScriptTag({ path: process.env.TONEDEF_AXE_PATH });
      const violations = await page.evaluate(async () => {
        const { violations } = await window.axe.run(document, { runOnly: { type: 'tag',
          values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
        return violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])]);
      });
      assert.deepEqual(violations, [], 'axe ' + name);
    }
    checked.push(name);
  };
  try {
    await page.goto(origin + '/tonedef/');
    const original = await page.evaluate(async () => {
      const { defaultProject, emptyEvent, createNote } = await import('./src/model.js');
      const p = defaultProject();
      Object.assign(p.settings, { tempo: 80, generationType: 'melody', editorMode: 'melody', eventCount: 6 });
      p.events = [['s1', 3], ['s0', 8], ['s1', 3]].map(([string, fret]) => ({
        ...emptyEvent('melody', 96), notes: [createNote(string, fret)], picking: 'alternate',
      }));
      p.events[1].notes[0].spelling = 'B#2';
      p.selectedId = p.events[1].id;
      localStorage.setItem('tonedef.current.v2', JSON.stringify(p));
      localStorage.setItem('tonedef.workspace.mode.v3', 'practice');
      return p;
    });
    await page.reload();
    await click('#practice-passage > summary');
    await click('#passage-selected');
    await page.locator('#practice-fingering').press('Enter');
    await page.locator('#fingering-apply').waitFor();
    assert.match(await page.locator('#modal').innerText(), /32 → 0/);
    assert.match(await page.locator('.position-preview').innerText(), /B♯2/);
    assert.deepEqual(await saved(), original);
    await inspect('fingering');
    await page.keyboard.press('Escape');
    await page.locator('#modal').waitFor({ state: 'hidden' });
    assert.deepEqual(await saved(), original);
    await click('#practice-fingering');
    await click('#fingering-apply');
    const changed = await saved();
    assert.deepEqual(changed.events[1].notes[0], { ...original.events[1].notes[0], stringId: 's1', fret: 3 });
    assert.equal(await page.locator('.outside-passage').count(), 2);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await saved(), original);
    assert.equal(await page.locator('.outside-passage').count(), 2);
    await click('#practice-coach > summary');
    await click('#coach-start');
    await click('#coach-retry');
    await click('#coach-slower');
    await click('#coach-clean');
    await inspect('coach');
    const rated = await saved();
    await click('#passage-whole');
    await click('#coach-finish');
    const note = '<b>Return to string 6</b> ' + 'x'.repeat(100);
    await page.locator('#session-note').fill(note);
    await inspect('save-check');
    await click('#session-save');
    await page.locator('#modal').waitFor({ state: 'hidden' });
    assert.deepEqual(await saved(), rated, 'Saving does not edit the project');
    await page.reload();
    await click('#practice-coach > summary');
    await click('#coach-history');
    await page.locator('#history-review').waitFor();
    assert.equal(await page.locator('.session-card .session-note').innerText(), note);
    assert.match(await page.locator('#history-review').innerText(), /80 bpm/);
    await inspect('history');
    const archive = JSON.parse((await download(page, '#history-export')).toString());
    assert.equal(archive.sessions.length, 1);
    const [session] = archive.sessions;
    assert.deepEqual(session.range, { min: 2, max: 2 });
    assert.deepEqual(session.attempts, [{ rating: 'retry', tempo: 80 }, { rating: 'clean', tempo: 75 }]);
    assert.deepEqual(JSON.parse((await download(page, '[data-backup="0"]')).toString()), rated);
    await click('#history-review');
    assert.deepEqual(await saved(), original);
    assert.equal(await page.locator('.outside-passage').count(), 2);
    await click('#coach-start');
    await click('#coach-clean');
    await click('#coach-finish');
    await click('#session-save');
    await page.locator('#modal').waitFor({ state: 'hidden' });
    await click('#coach-history');
    await page.locator('.session-card').first().waitFor();
    assert.equal(await page.locator('.session-card').count(), 2);
    assert.equal(await page.locator('#history-review').count(), 0, 'Later clean at 80 retires the retry');
    page.once('dialog', d => d.accept());
    await click('#history-clear');
    await page.getByText('No saved self-checks', { exact: false }).waitFor();
    await click('.modal-close');
    await click('#practice-shape > summary');
    await click('#practice-more > summary');
    await page.locator('#setting-rhythmPattern').selectOption('swing');
    assert.match(await page.locator('#practice-more').innerText(), /1-trip-let/);
    await click('#practice-new');
    await page.waitForFunction(() => document.querySelector('#practice-new')?.disabled === false);
    assert.deepEqual((await saved()).events.map(e => e.duration), [64, 32, 64, 32, 64, 32]);
    if (!await page.locator('[data-action="projects"]').isVisible()) await click('#simple-menu > summary');
    await click('[data-action="projects"]');
    await inspect('projects');
    const bytes = await download(page, '[data-action="export-midi"]');
    assert.equal(bytes.toString('ascii', 0, 4), 'MThd');
    assert.equal(bytes.readUInt32BE(18), bytes.length - 22);
    assert.equal(bytes.includes('Return to string'), false);
    assert.deepEqual(errors, []);
    return ['preview, cancel, apply and Undo retain spelling and scope',
      'last rated snapshot, escaped note, reload, two tempos, targeted review and clear',
      'history and project downloads, swing worker and MIDI track length',
      (process.env.TONEDEF_AXE_PATH ? 'axe and overflow' : 'overflow') + ' · ' + checked.join(', ')];
  } finally {
    await page.close();
  }
}
