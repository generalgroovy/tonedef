import assert from 'node:assert/strict';

// Two identical sessions can have very different timing on a busy laptop.
// Gate on work avoided and correct selection, report timings for comparison.
export async function selectionProfile(browser, origin, { baseline = false, iterations = 10 } = {}) {
  const page = await browser.newPage({ viewport: { width:1280, height:840 }, reducedMotion:'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.goto(origin+'/tonedef/');
    await page.evaluate(async () => {
      const {defaultProject, emptyEvent, createNote, validateProject} = await import('./src/model.js');
      const p = defaultProject();
      Object.assign(p.settings, {stringCount:12, fretCount:36, fretMax:36, colorReference:'chord'});
      p.events = Array.from({length:128}, (_,i) => ({
        ...emptyEvent('chord',96), locked:i%2===1,
        notes:Array.from({length:12},(_,j) => createNote('s'+j,(i+j)%12)),
      }));
      p.selectedId = p.events[0].id;
      localStorage.setItem('tonedef.current.v2', JSON.stringify(validateProject(p)));
      localStorage.setItem('tonedef.workspace.mode.v3','practice');
    });
    await page.reload();
    await page.locator('#practice-stage').waitFor();
    assert.equal(await page.locator('.fret').count(),444);
    const result = await page.evaluate(async iterations => {
      const times = [];
      const next = () => new Promise(resolve => requestAnimationFrame(resolve));
      const saved = () => JSON.parse(localStorage.getItem('tonedef.current.v2'));
      const original = saved();
      let rebuilt = 0;
      for (let i=1;i<=iterations;i++) {
        const index = i === iterations ? 127 : i;
        await next();
        const board = document.querySelector('#fretboard');
        const t = performance.now();
        document.getElementById('simple-event-'+index).click();
        document.getElementById('fretboard').getBoundingClientRect();
        times.push(performance.now()-t);
        if (!board.isConnected) rebuilt++;
        const step = original.events[index];
        const shown = [...document.querySelectorAll('.fret.selected')].map(n=>n.dataset.pos);
        if (saved().selectedId !== step.id || document.querySelector('.event-card.active')?.dataset.event !== step.id ||
          document.querySelector('[data-action="lock-event"]').getAttribute('aria-pressed') !== String(step.locked) ||
          shown.length !== 12 || !step.notes.every(n=>shown.includes(n.stringId+':'+n.fret)) ||
          document.getElementById('practice-stage').dataset.guideIndex !== String(index)) throw Error('Selection mismatch '+index);
      }
      times.sort((a,b)=>a-b);
      return { iterations, rebuilt, medianMs: +((times[Math.floor((iterations-1)/2)]+times[Math.floor(iterations/2)])/2).toFixed(2),
        maxMs:+times.at(-1).toFixed(2), buttons:document.querySelectorAll('.fret').length,
        sameNotes:JSON.stringify(saved().events)===JSON.stringify(original.events) };
    }, iterations);
    assert.ok(result.sameNotes);
    if (!baseline) {
      assert.equal(result.rebuilt,0);
      await page.locator('#score-summary').click();
      await page.locator('#score-tab').click();
      const svg = await page.locator('#score-music svg').last().elementHandle();
      await page.locator('#simple-event-1').click();
      assert.equal(await svg.evaluate(el=>el.isConnected),true, 'Keep the open staff and tab on selection');
      assert.equal(await page.locator('.score-step[aria-pressed="true"]').getAttribute('id'),'score-step-1');
      assert.equal(await page.locator('#score-print-range option[value="step"]').textContent(),'Selected step 2');
      const [far, back] = await page.evaluate(async () => {
        const {followScore} = await import('./src/notation.js');
        const track = document.querySelector('#score-music');
        followScore(document.querySelector('#score-step-127').dataset.scoreId);
        const end = track.scrollLeft;
        followScore(null);
        return [end, track.scrollLeft];
      });
      assert.ok(far > back + 100, 'Stopping returns to the selected step with tab on');
      const edits = await page.evaluate(async () => {
        const board = document.querySelector('#fretboard');
        const times = [];
        const before = localStorage.getItem('tonedef.current.v2');
        for (let i=0;i<6;i++) {
          await new Promise(resolve=>requestAnimationFrame(resolve));
          const start=performance.now();
          document.querySelector(i%2 ? '[data-action="undo"]' : '[data-action="lock-event"]').click();
          document.body.getBoundingClientRect();
          times.push(performance.now()-start);
          if (!board.isConnected || document.querySelector('#score-length').disabled !== (i%2===1))
            throw Error('Board or score out of sync after edit '+i);
        }
        if (before!==localStorage.getItem('tonedef.current.v2')) throw Error('Undo changed the project');
        times.sort((a,b)=>a-b);
        return +((times[2]+times[3])/2).toFixed(2);
      });
      assert.ok(await svg.evaluate(el=>el.isConnected), 'Keep original staff during edits and Undo');
      result.editUndoMedianMs=edits;
    }
    assert.deepEqual(errors,[]);
    return result;
  } finally { await page.close(); }
}
