import assert from 'node:assert/strict';
import path from 'node:path';

export async function handChecks(browser, origin, { output } = {}) {
  const page = await browser.newPage({ viewport: { width: 320, height: 800 }, reducedMotion: 'reduce', hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const tap = selector => page.locator(selector).tap();
  const guidance = () => page.locator('#hand-instructions').innerText();
  try {
    await page.goto(origin + '/tonedef/');
    const saved = await page.evaluate(async () => {
      const { defaultProject, emptyEvent, createNote } = await import('./src/model.js');
      const p = defaultProject();
      p.settings.leftHanded = true;
      p.events = [[1,3,3,2,1,1], [null,null,3,2,1,1], [1,4], [null,0], null].map(frets => ({
        ...emptyEvent(frets ? 'chord' : 'rest', 96), locked: true,
        notes: (frets || []).flatMap((f,i) => f === null ? [] : [createNote('s' + i, f)]),
      }));
      p.selectedId = p.events[0].id;
      localStorage.setItem('tonedef.current.v2', JSON.stringify(p));
      localStorage.setItem('tonedef.workspace.mode.v3', 'practice');
      localStorage.setItem('tonedef.large-print.v1', 'on');
      return JSON.stringify(p);
    });
    await page.reload();
    assert.deepEqual(errors, [], 'Practice must load before opening the guide');
    await tap('#practice-passage > summary');
    await tap('#practice-fingering');
    assert.match(await guidance(), /Barre strings 6 to 1 · fret 1/);
    assert.deepEqual(await page.locator('.hand-axis').allTextContents(), ['Fret', '3', '2', '1']);
    assert.equal(await page.locator('.hand-dot').count(), 6);
    assert.equal(await page.locator('#fingering-apply').count(), 0, 'Kept steps are read-only');
    assert.ok(await page.locator('#modal').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    if (output) await page.screenshot({path: path.join(output, '320-hand-guide.png')});
    if (process.env.TONEDEF_AXE_PATH) {
      await page.addScriptTag({path: process.env.TONEDEF_AXE_PATH});
      const violations = await page.evaluate(async () => {
        const { violations } = await window.axe.run(document, { runOnly: {type:'tag',
          values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']} });
        return violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])]);
      });
      assert.deepEqual(violations, [], 'Finger guide accessibility');
    }
    await tap('#hand-options summary');
    await tap('#hand-separate');
    assert.match(await guidance(), /four separate fingers/);
    await page.locator('#hand-next').press('Enter');
    assert.equal(await page.locator('.hand-list li').count(), 4);
    assert.equal(await page.locator('.hand-bar').count(), 0);
    await tap('#hand-separate');
    assert.match(await guidance(), /Barre strings 2 to 1/);
    await tap('#hand-next');
    assert.equal(await page.locator('.hand-list li').count(), 2);
    await tap('#hand-compact');
    assert.match(await guidance(), /too far apart/);
    await page.locator('#hand-step').selectOption('4');
    assert.match(await guidance(), /Play string 5 open/);
    await tap('#hand-next');
    assert.match(await guidance(), /Rest/);
    await page.keyboard.press('Escape');
    await page.locator('#modal').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => localStorage.getItem('tonedef.current.v2')), saved);
    assert.deepEqual(errors, []);
    return ['narrow mirrored diagram and fretting instructions', 'barres and shorter reach',
      'locked music, keyboard, touch, open string and rest'];
  } finally {
    await page.close();
  }
}
