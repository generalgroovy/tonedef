import assert from 'node:assert/strict';
import path from 'node:path';

export async function accessChecks(browser, origin, { output } = {}) {
  const page = await browser.newPage({ viewport: { width: 320, height: 740 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const saved = () => page.evaluate(() => localStorage.getItem('tonedef.current.v2'));
  const toggle = async () => {
    await page.locator('#simple-menu > summary').click();
    await page.locator('#large-print').click();
    assert.equal(await page.locator('#simple-menu > summary').evaluate(n => n === document.activeElement), true);
  };
  const fit = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  try {
    await page.goto(origin + '/tonedef/');
    assert.deepEqual(errors, []);
    const first = page.locator('#learn-find');
    const before = await saved();
    const box = await first.boundingBox();
    assert.ok(box && box.height >= 44 && box.y + box.height <= 740 - 58, JSON.stringify(box));
    await first.press('Enter');
    const target = page.locator('.learn-target');
    assert.equal(await target.count(), 1);
    assert.ok(await target.evaluate(n => n === document.activeElement && n.tabIndex === 0 &&
      n.getBoundingClientRect().top > 90 && n.getBoundingClientRect().bottom < innerHeight - 55));
    assert.match(await page.locator('#learning-feedback').innerText(), /String \d+, (open string|fret \d+)/);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Enter');
    assert.equal(await target.count(), 0);
    await toggle();
    await page.reload();
    assert.equal(await page.locator('#large-print').getAttribute('aria-pressed'), 'true');
    assert.ok(await fit());
    await first.click();
    assert.ok((await target.boundingBox()).height >= 54);
    if (output) await page.screenshot({path: path.join(output, '320-large-frets.png')});
    if (process.env.TONEDEF_AXE_PATH) {
      await page.addScriptTag({path: process.env.TONEDEF_AXE_PATH});
      const violations = await page.evaluate(async () => (await window.axe.run(document, {
        runOnly: {type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},
      })).violations.map(v => [v.id,v.nodes.map(n => [n.target,n.failureSummary])]));
      assert.deepEqual(violations, [], 'Larger Learn layout');
    }
    await page.locator('#workspace-practice').click();
    assert.ok(await fit());
    assert.equal(await saved(), before, 'Learning and reading options leave the project untouched');
    await toggle();
    assert.ok(await page.locator('body').evaluate(n => !n.classList.contains('large-print')));

    // Every new chord changes the color reference. Check the original DOM
    // nodes, the model's selection and the keyboard entry point across a loop.
    await page.setViewportSize({width:1280, height:840});
    await page.evaluate(async () => {
      const {example} = await import('./src/model.js');
      const p = example();
      Object.assign(p.settings, {tempo:120, loop:true, colorReference:'chord'});
      p.events.forEach(e => e.duration = 96);
      localStorage.setItem('tonedef.current.v2', JSON.stringify(p));
    });
    await page.reload();
    await page.locator('#practice-count-in').uncheck();
    await page.locator('#score-summary').click();
    await page.locator('#score-length').waitFor();
    await page.evaluate(() => {
      const board = document.querySelector('#fretboard');
      const buttons = [...board.querySelectorAll('.fret')];
      const events = JSON.parse(localStorage.getItem('tonedef.current.v2')).events;
      const stats = window.boardStats = {ids:[], problems:[]};
      window.observer = new MutationObserver(() => {
        const id = document.querySelector('.playing')?.dataset.event;
        if (!id || id === stats.ids.at(-1)) return;
        const event = events.find(e => e.id === id);
        stats.ids.push(id);
        if (document.querySelector('.score-playing')?.dataset.scoreId !== id) stats.problems.push('staff out of sync');
        const wanted = new Set(event.notes.map(n => n.stringId + ':' + n.fret));
        if (!board.isConnected || buttons.some(n => !n.isConnected)) stats.problems.push('replaced');
        if (buttons.some(n => !n.disabled || wanted.has(n.dataset.pos) !== n.classList.contains('selected') ||
          String(wanted.has(n.dataset.pos)) !== n.getAttribute('aria-pressed'))) stats.problems.push('wrong note state');
      });
      window.observer.observe(document.querySelector('#app'), {subtree:true, attributes:true, attributeFilter:['class']});
    });
    await page.locator('#playButton').click();
    await page.waitForFunction(() => window.boardStats.ids.length >= 5, undefined, {timeout: 18000});
    await page.keyboard.press('Escape');
    const stats = await page.evaluate(() => { window.observer.disconnect(); return window.boardStats; });
    assert.ok(new Set(stats.ids).size >= 3);
    assert.deepEqual(stats.problems, []);
    assert.equal(await page.locator('.score-playing').count(), 0);
    assert.equal(await page.locator('.fret:disabled').count(), 0);
    assert.equal(await page.locator('.fret[tabindex="0"]').count(), 1);
    assert.deepEqual(errors, []);
    return ['First note by keyboard','Larger text and frets at 320px','Stable fret buttons and selected notes across chord changes'];
  } finally { await page.close(); }
}
