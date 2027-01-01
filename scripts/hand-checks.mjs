import assert from 'node:assert/strict';
import path from 'node:path';

export async function handChecks(browser, origin, { output } = {}) {
  const page = await browser.newPage({ viewport: { width: 320, height: 800 }, reducedMotion: 'reduce', hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const tap = selector => page.locator(selector).tap();
  const guidance = () => page.locator('#hand-instructions').innerText();
  async function checkView(name) {
    assert.ok(await page.locator('#modal').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    if (output) await page.screenshot({path: path.join(output, '320-hand-' + name + '.png')});
    if (!process.env.TONEDEF_AXE_PATH) return;
    if (!await page.evaluate(() => !!window.axe)) await page.addScriptTag({path: process.env.TONEDEF_AXE_PATH});
    const violations = await page.evaluate(async name => {
      const area = name === 'guide' ? document : document.querySelector('#modal');
      const { violations } = await window.axe.run(area, { runOnly: {type:'tag',
        values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']} });
      return violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])]);
    }, name);
    assert.deepEqual(violations, [], 'Finger guide accessibility · ' + name);
  }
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
    await checkView('guide');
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
    assert.match(await guidance(), /72 mm limit/);
    await page.locator('#hand-scale').fill('455');
    await page.locator('#hand-scale').press('Tab');
    assert.equal(await page.locator('.hand-list li').count(), 2);
    await tap('#hand-use-span');
    const calibrated = Number(await page.locator('#hand-reach').inputValue());
    assert.ok(calibrated > 68 && calibrated < 69);
    assert.equal(await page.locator('#hand-compact').isChecked(), false);
    await tap('#hand-save');
    assert.match(await page.locator('#hand-status').innerText(), /Saved for guitar/);
    await checkView('profile');
    await page.locator('#hand-step').selectOption('4');
    assert.match(await guidance(), /Play string 5 open/);
    await tap('#hand-next');
    assert.match(await guidance(), /Rest/);
    await page.keyboard.press('Escape');
    await page.locator('#modal').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => localStorage.getItem('tonedef.current.v2')), saved);
    await tap('#practice-fingering');
    await tap('#hand-options summary');
    assert.equal(await page.locator('#hand-scale').inputValue(), '455');
    assert.equal(Number(await page.locator('#hand-reach').inputValue()), calibrated);
    await page.locator('#hand-scale').fill('99');
    await tap('#hand-save');
    assert.match(await page.locator('#hand-status').innerText(), /previous values still apply/);
    assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('tonedef.hand.guitar.v1')).scale), 455);
    await page.locator('#hand-scale').fill('455');
    await tap('#hand-reset');
    assert.equal(await page.locator('#hand-scale').inputValue(), '648');
    assert.equal(await page.evaluate(() => localStorage.getItem('tonedef.hand.guitar.v1')), null);
    await page.keyboard.press('Escape');
    await page.locator('#modal').waitFor({ state: 'hidden' });

    const current = () => page.evaluate(() => JSON.parse(localStorage.getItem('tonedef.current.v2')));
    const original = await page.evaluate(async () => {
      const { defaultProject, emptyEvent, createNote } = await import('./src/model.js');
      const p = defaultProject();
      p.settings.fretMax = 24;
      p.events = Array.from({ length: 3 }, (_, i) => ({
        ...emptyEvent('chord', 96), locked: i !== 1, picking: 'down',
        notes: [createNote('s3', 3), createNote('s2', 3)],
      }));
      p.selectedId = p.events[1].id;
      localStorage.setItem('tonedef.current.v2', JSON.stringify(p));
      return p;
    });
    await page.reload();
    await tap('#practice-passage > summary');
    await tap('#passage-selected');
    await tap('#practice-fingering');
    assert.equal(await page.locator('#fingering-apply').count(), 0, 'No automatic change at zero cost');
    assert.equal(await page.locator('.hand-cue, .hand-stays').count(), 0,
      'The first step of a selection never assumes a hand position outside it');
    await tap('#hand-alternate');
    assert.match(await page.locator('#hand-one').innerText(), /More estimated movement/);
    assert.match(await guidance(), /fret 8/);
    await page.locator('#hand-option-next').press('Enter');
    assert.match(await guidance(), /fret 13/);
    assert.deepEqual(await current(), original);
    await checkView('alternative');
    await tap('#hand-apply-one');
    const expected = structuredClone(original);
    Object.assign(expected.events[1].notes[0], { stringId: 's1', fret: 13 });
    Object.assign(expected.events[1].notes[1], { stringId: 's0', fret: 13 });
    assert.deepEqual(await current(), expected);
    assert.equal(await page.locator('.outside-passage').count(), 2);
    await page.keyboard.press('Control+z');
    assert.deepEqual(await current(), original);
    assert.equal(await page.locator('.outside-passage').count(), 2);

    original.settings.fretMax = 4;
    await page.evaluate(p => localStorage.setItem('tonedef.current.v2', JSON.stringify(p)), original);
    await page.reload();
    await tap('#practice-passage > summary');
    await tap('#practice-fingering');
    await tap('#hand-blocked summary');
    assert.match(await page.locator('#hand-blocked').innerText(), /outside the visible frets 0–4/);
    assert.equal(await page.locator('#hand-apply-one').count(), 0);
    assert.deepEqual(await current(), original);

    const lesson = await page.evaluate(async () => {
      const { defaultProject, emptyEvent, createNote } = await import('./src/model.js');
      const p = defaultProject();
      const d = [null, null, 0, 2, 3, 2], a = [null, 0, 2, 2, 2, 0], single = [null, null, 1];
      p.events = [d, a, d, [], single, [null, 1, null, 6], single].map(frets => {
        const notes = frets.flatMap((f, i) => f === null ? [] : [createNote('s' + i, f)]);
        return { ...emptyEvent(notes.length > 1 ? 'chord' : notes.length ? 'melody' : 'rest', 96), notes };
      });
      p.selectedId = p.events[1].id;
      localStorage.setItem('tonedef.current.v2', JSON.stringify(p));
      return p;
    });
    await page.reload();
    await tap('#practice-passage > summary');
    await tap('#practice-fingering');
    assert.match(await guidance(), /Keep your index finger in place/);
    assert.deepEqual(await page.locator('.hand-dot.hand-stays').allTextContents(), ['1']);
    await page.locator('.hand-cue summary').press('Enter');
    assert.match(await guidance(), /Move your middle finger from string 1 at fret 2 to string 4 at fret 2/);
    await checkView('transition');
    await page.locator('#hand-step').selectOption('4');
    assert.match(await guidance(), /Release the fretted notes/);
    await tap('#hand-next');
    assert.equal(await page.locator('.hand-cue').count(), 0, 'No finger held through a rest');
    await tap('#hand-next');
    assert.match(await guidance(), /too far apart/);
    await tap('#hand-alternate');
    assert.equal(await page.locator('#hand-short-first').isChecked(), true);
    assert.match(await guidance(), /All pressed notes share fret 6/);
    await checkView('shortest');
    await tap('#hand-short-first');
    assert.match(await guidance(), /Fret spacing changes/);
    assert.match(await guidance(), /String 2 · fret 2/);
    assert.deepEqual(await current(), lesson);
    assert.deepEqual(errors, []);
    return ['narrow mirrored diagram and fretting instructions', 'barres and shorter reach',
      'locked music, keyboard, touch, open string and rest', 'calibration, explicit browser save and reset',
      'single-chord alternatives, passage, undo and a verified fret-window blocker',
      'shared fingers, exact changes, rests and sorting by fret spacing'];
  } finally {
    await page.close();
  }
}
