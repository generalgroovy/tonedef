import assert from 'node:assert/strict';

export async function historyChecks(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const tap = selector => page.locator(selector).tap();
  try {
    await page.goto(origin + '/tonedef/');
    await tap('#workspace-practice');
    await tap('#practice-coach > summary');
    await tap('#coach-start');
    await tap('#coach-retry');
    await tap('#coach-finish');
    await page.locator('#session-note').fill('Stay relaxed');
    // Simulate cancellation after the request itself succeeds. Resolving on
    // request.onsuccess would drop the draft because the write is rolled back.
    await page.evaluate(() => {
      const add = IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add = function (...args) {
        IDBObjectStore.prototype.add = add;
        const request = add.apply(this, args);
        request.addEventListener('success', () => this.transaction.abort());
        return request;
      };
    });
    await tap('#session-save');
    await page.locator('#dialog-feedback[role="alert"]').waitFor();
    assert.equal(await page.locator('#session-note').inputValue(), 'Stay relaxed');
    assert.ok(await page.locator('#session-export').isVisible());
    const waiting = page.waitForEvent('download');
    await tap('#session-export');
    assert.equal((await waiting).suggestedFilename(), 'tonedef-history.json');
    await tap('#session-save');
    await page.locator('#modal').waitFor({ state: 'hidden' });
    await tap('#coach-history');
    await page.locator('#history-review').waitFor();
    assert.equal(await page.locator('.session-card').count(), 1);
    // A second same-origin client writes after the first tab rendered the list.
    const other = await context.newPage();
    await other.goto(origin + '/tonedef/');
    await other.evaluate(async () => {
      const { practiceJournal } = await import('./src/practice-journal.js');
      const [old] = await practiceJournal.list();
      await practiceJournal.save({ ...old, note: 'Second tab' });
    });
    await other.close();
    page.once('dialog', d => d.accept());
    await tap('#history-clear');
    await page.locator('.session-card .session-note').filter({ hasText: 'Second tab' }).waitFor();
    assert.equal(await page.locator('.session-card').count(), 1);
    page.once('dialog', d => d.dismiss());
    await tap('[data-remove]');
    assert.equal(await page.locator('.session-card').count(), 1);
    page.once('dialog', d => d.accept());
    await tap('[data-remove]');
    await page.getByText('No saved self-checks', { exact: false }).waitFor();
    await tap('.modal-close');
    await page.evaluate(() => {
      Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Denied', 'SecurityError'); } });
    });
    await tap('#coach-history');
    await page.getByText('Allow site storage', { exact: false }).waitFor();
    await tap('.modal-close');
    await tap('#coach-start');
    assert.ok(await page.locator('#coach-clean').isVisible());
    assert.deepEqual(errors, []);
    return ['history transaction abort, draft export and retry', 'clear protects a newer tab, delete confirmation',
      'blocked history leaves in-memory coaching available'];
  } finally {
    await context.close();
  }
}
