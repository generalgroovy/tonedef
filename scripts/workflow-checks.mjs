import assert from 'node:assert/strict';

/** Separate browser context so saved settings and keyboard focus stay isolated. */
export async function workflowChecks(browser, origin) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const focus = () => page.evaluate(() => document.activeElement.id);
  const playState = playing => page.waitForFunction(value =>
    document.getElementById('playButton')?.getAttribute('aria-pressed') === String(value), playing);
  const checkLabels = async selector => {
    const mismatches = await page.locator(selector).evaluateAll(buttons => buttons
      .filter(button => !button.getAttribute('aria-label')?.includes(button.innerText.replace(/\s+/g, ' ').trim()))
      .map(button => button.id || button.dataset.pos));
    assert.deepEqual(mismatches, [], 'Spoken names include the visible note and caption');
  };
  try {
    await page.goto(origin + '/tonedef/');
    await page.locator('#setting-tonic').selectOption('1');
    for (const topic of ['notes','steps','scales','intervals','chords','modes']) {
      await page.locator('#learn-topic-' + topic).click();
      await checkLabels('.learning-pitch');
    }

    await page.locator('#workspace-practice').click();
    const saved = () => page.evaluate(() => localStorage.getItem('tonedef.current.v2'));
    const original = await saved();
    await page.evaluate(() => window.scrollTo(0, 0));
    assert.ok((await page.locator('.board-scroll').boundingBox()).y > 844);
    await page.locator('#playButton').tap();
    await playState(true);
    const position = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      return {
        neck: box('.board-scroll').top, header: box('.topbar').bottom,
        beat: box('.practice-pulse').bottom, jumps: box('.workspace-jumps').top, scroll: scrollY,
      };
    });
    assert.ok(position.neck >= position.header && position.beat <= position.jumps,
      'Starting Practice from Choices reveals the neck and live cue between the fixed bars');
    await page.keyboard.press('Escape');
    await page.locator('#playButton').tap();
    await playState(true);
    assert.equal(await page.evaluate(() => scrollY), position.scroll, 'A visible neck stays put');
    await page.keyboard.press('Escape');

    const hear = page.locator('#step-hear');
    await hear.focus();
    await page.keyboard.press('Enter');
    await playState(true);
    await page.keyboard.press('Escape');
    await playState(false);
    assert.equal(await focus(), 'step-hear', 'Escape returns focus to Hear');
    await page.keyboard.press('Enter');
    await playState(true);
    await playState(false);
    assert.equal(await focus(), 'step-hear', 'Finishing a preview returns focus to Hear');
    await page.keyboard.press('Enter');
    await playState(true);
    await page.locator('#playButton').focus();
    await page.keyboard.press('Escape');
    assert.equal(await focus(), 'playButton', 'A preview cannot steal focus back');
    assert.equal(await saved(), original, 'Playback and preview preserve the pattern');

    await page.evaluate(async () => {
      const {defaultProject} = await import('./src/model.js');
      const p = defaultProject();
      Object.assign(p.settings, {leftHanded:true, capo:2, fretMin:5, fretMax:19, enabled4:false});
      localStorage.setItem('tonedef.current.v2', JSON.stringify(p));
    });
    await page.reload();
    await page.locator('.fret[tabindex="0"]').focus();
    await page.evaluate(() => window.scrollTo(0, 0));
    for (const [key, expected] of [['Home','s5:2'],['ArrowLeft','s5:5'],['ArrowDown','s4:5'],
      ['End','s4:19'],['ArrowRight','s4:18'],['ArrowUp','s5:18']]) {
      await page.keyboard.press(key);
      const target = await page.evaluate(() => {
        const fret = document.activeElement, box = fret.getBoundingClientRect();
        return {
          pos: fret.dataset.pos, left: box.left, right: box.right, top: box.top, bottom: box.bottom,
          header: document.querySelector('.topbar').getBoundingClientRect().bottom,
          nav: document.querySelector('.workspace-jumps').getBoundingClientRect().top,
          label: fret.closest('.string-row').querySelector('.string-label').getBoundingClientRect().right,
          edge: fret.closest('.board-scroll').getBoundingClientRect().right,
        };
      });
      assert.equal(target.pos, expected, 'Left-handed navigation across the capo gap and excluded strings');
      assert.ok(target.left >= target.label - 1 && target.right <= target.edge + 1,
        'The focused fret clears pinned string labels and the edge of the neck');
      assert.ok(target.top >= target.header && target.bottom <= target.nav,
        'The focused fret also clears the sticky header and jump bar');
      assert.equal(await page.locator('.fret[tabindex="0"]').count(), 1);
    }
    await page.locator('#workspace-overview').click();
    await checkLabels('.fret, [data-wheel]');
    assert.deepEqual(errors, []);
    return ['Visible note and caption in accessible names', 'Mobile practice start and stable replay',
      'Hear preview keyboard focus and cancellation', 'Left-handed fret navigation around a capo'];
  } finally {
    await page.close();
  }
}
