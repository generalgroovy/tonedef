import assert from 'node:assert/strict';
import path from 'node:path';

export async function notationChecks(browser, origin, { output, width = 390 } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const click = selector => page.locator(selector).click();
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('tonedef.current.v2')));
  const score = () => page.locator('#pattern-notation');
  const fit = async () => assert.ok(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth + 1 &&
    document.querySelector('#pattern-notation').scrollWidth <= document.querySelector('#pattern-notation').clientWidth + 1));
  try {
    await page.goto(origin + '/tonedef/');
    await page.locator('#workspace-practice').waitFor();
    assert.equal(await score().count(), 0, 'Learn stays focused on the lesson');
    const original = await page.evaluate(async () => {
      const { example } = await import('./src/model.js');
      const p = example('bass');
      p.events[0].duration = 96;
      p.events[1].locked = true;
      p.selectedId = p.events[0].id;
      localStorage.setItem('tonedef.current.v2', JSON.stringify(p));
      localStorage.setItem('tonedef.workspace.mode.v3', 'practice');
      return p;
    });
    await page.reload();
    await click('#practice-passage > summary');
    await click('#passage-selected');
    assert.equal(await score().getAttribute('open'), null);
    await click('#pattern-notation > summary');
    await page.locator('#score-length').waitFor();
    assert.match(await score().innerText(), /Bass clef/);
    await click('#score-tab');
    assert.equal(await page.locator('#score-tab').getAttribute('aria-pressed'), 'true');
    const note = original.events[0].notes[0];
    const string = original.settings.stringCount - Number(note.stringId.slice(1));
    const tab = page.locator(`[data-tab-step="1"][data-tab-string="${string}"] text`).first();
    assert.equal(await tab.textContent(), String(note.fret));
    assert.equal(await tab.evaluate(n => Number(n.getAttribute('x'))),
      await page.locator('[data-staff-step="1"]').first().evaluate(n => n.transform.baseVal.getItem(0).matrix.e));
    assert.match(await page.locator('#score-step-0').getAttribute('aria-label'), /String \d+, fret \d+/);
    await page.evaluate(() => { window.scoreSvg = document.querySelector('.score-sheet > svg'); });
    assert.deepEqual(await saved(), original);
    await fit();
    await page.locator('#score-step-0').press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'score-step-1');
    await page.keyboard.press('Enter');
    assert.equal((await saved()).selectedId, original.events[1].id);
    assert.equal(await page.evaluate(() => window.scoreSvg === document.querySelector('.score-sheet > svg')), true);
    assert.equal(await page.locator('#score-step-1').getAttribute('aria-pressed'), 'true');
    assert.match(await page.locator('#score-edit').innerText(), /Step 2/);
    assert.equal(await page.locator('#score-length').isDisabled(), true);
    assert.equal(await page.locator('#score-three').isDisabled(), true);
    await click('#score-step-0');
    await page.locator('#score-length').selectOption('72');
    assert.equal((await saved()).events[0].duration, 72);
    await click('[data-action="undo"]');
    assert.equal((await saved()).events[0].duration, 96);
    await click('#score-three');
    const split = await saved();
    assert.deepEqual(split.events.slice(0, 3).map(e => e.duration), [32, 32, 32]);
    assert.deepEqual(split.events[3], original.events[1]);
    assert.equal(await page.locator('#passage-max').inputValue(), '3');
    assert.equal(await page.locator('#score-tab').getAttribute('aria-pressed'), 'true');
    await click('#score-print');
    assert.equal(await page.locator('#score-print-range').inputValue(), 'passage');
    await fit();
    if (output) await page.locator('#score-music').screenshot({ path: path.join(output, width + '-bass-notation.png') });
    if (process.env.TONEDEF_AXE_PATH) {
      await page.addScriptTag({ path: process.env.TONEDEF_AXE_PATH });
      const violations = await page.evaluate(async () => {
        const { violations } = await window.axe.run(document.querySelector('#pattern-notation'),
          { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa'] } });
        return violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])]);
      });
      assert.deepEqual(violations, [], 'axe notation');
    }
    // Test the button through both native print lifecycle events, without
    // opening an OS dialog in the accessibility and portability runs.
    await page.evaluate(() => { window.print = () => window.dispatchEvent(new Event('beforeprint')); });
    await click('#score-print-run');
    const printed = page.locator('#score-printout');
    assert.equal(await printed.locator('[data-staff-step]').count(), 3);
    assert.equal(await printed.locator('[data-tab-step]').count(), 3);
    await page.emulateMedia({ media: 'print' });
    assert.ok(await printed.isVisible());
    assert.equal(await page.locator('#app').isVisible(), false);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await page.emulateMedia({ media: 'screen' });
    assert.equal(await printed.count(), 0);
    await page.locator('#score-print-range').selectOption('step');
    await page.locator('#score-print-tab').uncheck();
    await click('#score-print-run');
    assert.equal(await printed.locator('[data-staff-step]').count(), 1);
    assert.equal(await printed.locator('[data-tab-step]').count(), 0);
    assert.match(await printed.textContent(), /3:2/);
    await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
    await page.locator('#score-print-range').selectOption('all');
    await page.locator('#score-print-tab').check();
    if (browser.browserType().name() === 'chromium') {
      await page.evaluate(() => window.addEventListener('beforeprint', () => {
        const parts = [...document.querySelectorAll('#score-printout [data-staff-step]')];
        window.printedSteps = [...new Set(parts.map(p => Number(p.dataset.staffStep)))];
      }, { once: true }));
      const pdf = await page.pdf({ format: 'A4', path: output ? path.join(output, width + '-bass-score.pdf') : undefined });
      assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
      assert.deepEqual(await page.evaluate(() => window.printedSteps), split.events.map((_, i) => i + 1));
      assert.equal(await printed.count(), 0);
    }
    assert.deepEqual(await saved(), split);
    await click('#score-rest');
    assert.equal((await saved()).events[1].kind, 'rest');
    await click('[data-action="undo"]');
    assert.deepEqual(await saved(), split);
    await click('#recall > summary');
    await page.locator('#recall-hidden').check();
    await click('#recall-start');
    assert.equal(await score().isVisible(), false, 'A hidden challenge cannot reveal the score');
    await page.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
    assert.equal(await printed.count(), 0, 'Hidden answers are also excluded from print');
    await page.reload();
    await click('[data-workspace-mode="overview"]');
    await click('#pattern-notation > summary');
    await page.locator('#score-length').waitFor();
    await fit();
    assert.deepEqual(await saved(), split);
    assert.deepEqual(errors, []);
    return ['synchronized staff and tab, kept steps and keyboard selection', 'duration, triplet split, passage adjustment and rest Undo', 'passage, step and full score printing', 'hidden hints, reload and Studio'];
  } finally {
    await page.close();
  }
}
