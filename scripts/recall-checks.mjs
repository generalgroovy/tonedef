import assert from 'node:assert/strict';

export async function recallChecks(browser, origin) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const saved = () => page.evaluate(() => localStorage.getItem('tonedef.current.v2'));
  const focus = () => page.evaluate(() => document.activeElement.id);
  const tap = selector => page.locator(selector).tap();
  const score = () => page.locator('.recall-score').innerText();
  try {
    await page.goto(origin + '/tonedef/');
    // The only E on string 6 in this window is the open string.
    await page.evaluate(async () => {
      const {defaultProject} = await import('./src/model.js');
      const p = defaultProject();
      Object.assign(p.settings, { fretMax: 1, keyMask: 1 << 4 });
      localStorage.setItem('tonedef.current.v2', JSON.stringify(p));
    });
    await page.reload();
    const before = await saved();
    await tap('#recall > summary');
    await page.locator('#recall-string').selectOption('s0');
    await page.locator('#recall-hidden').check();
    await tap('#recall-start');
    assert.equal(await focus(), 'recall-hear');
    assert.match(await score(), /String 6/);
    const visible = await page.evaluate(() => {
      const rect = selector => document.querySelector(selector).getBoundingClientRect();
      return rect('#recall-stage').top >= rect('.topbar').bottom &&
        rect('.board-scroll').bottom <= rect('.workspace-jumps').top;
    });
    assert.ok(visible, 'The question and neck are on screen together');
    assert.equal(await page.locator('.string-label strong').first().isVisible(), false);
    assert.equal(await page.locator('#recall-string option:checked').innerText(), 'String 6');
    await tap('[data-pos="s5:0"]');
    assert.equal(await page.locator('#recall-next').isDisabled(), true, 'Same note on another string does not count');
    await tap('[data-pos="s0:0"]');
    assert.match(await score(), /1 solved · 0 first try/);
    await tap('#recall-next');
    await tap('#recall-review');
    await tap('#recall-hint');
    assert.equal(await page.locator('.recall-answer').getAttribute('data-pos'), 's0:0');
    assert.match(await page.locator('#recall-feedback').innerText(), /string 6, fret 0/);
    await page.keyboard.press('Enter');
    assert.match(await score(), /1 solved · 0 first try/);
    await tap('#recall-next');
    assert.equal(await focus(), 'recall-review');
    await tap('#recall-review');
    assert.equal(await page.locator('.recall-answer').count(), 0);
    await tap('[data-pos="s0:0"]');
    assert.match(await score(), /1 solved · 1 first try/);
    await tap('#recall-next');
    assert.equal(await page.locator('#recall-review').count(), 0);
    await tap('#recall-stop');
    assert.equal(await focus(), 'recall-start');
    assert.equal(await saved(), before);

    await page.evaluate(() => localStorage.removeItem('tonedef.current.v2'));
    await page.reload();
    await tap('#workspace-practice');
    await tap('#practice-passage > summary');
    await page.locator('#passage-min').fill('2');
    await page.locator('#passage-min').press('Tab');
    await page.locator('#passage-max').fill('3');
    await page.locator('#passage-max').press('Tab');
    await tap('#recall > summary');
    await page.locator('#recall-kind').selectOption('melody');
    const original = await saved();
    await tap('#recall-start');
    assert.match(await page.locator('.recall-prompt').innerText(), /note 1 of 2 · step 2/);
    await tap('#playButton');
    await page.waitForSelector('#playButton[aria-pressed="true"]');
    await tap('#recall-hint');
    assert.equal(await page.locator('#playButton').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('.recall-answer').isEnabled(), true);
    await tap('[data-pos="s2:2"]');
    await tap('[data-pos="s2:0"]');
    await tap('#recall-next');
    await tap('[data-pos="s2:2"]');
    await tap('#recall-next');
    await tap('#recall-review');
    assert.match(await page.locator('.recall-prompt').innerText(), /note 1 of 1 · step 2/);
    await tap('#recall-stop');
    assert.equal(await saved(), original);
    assert.deepEqual(errors, []);
    return ['String-specific matching', 'Visible mobile prompt and fretboard', 'Hint, keyboard and first-try scoring',
      'Isolated review of missed passage pitches', 'Unchanged autosave'];
  } finally {
    await page.close();
  }
}
