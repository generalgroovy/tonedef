import assert from 'node:assert/strict';
import path from 'node:path';

export async function touchChecks(browser, origin, {output} = {}) {
  const page = await browser.newPage({viewport:{width:1280,height:840},hasTouch:true, reducedMotion:'reduce'});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const saved = () => page.evaluate(() => localStorage.getItem('tonedef.current.v2'));
  const tap = id => page.locator(id).tap();
  try {
    await page.addInitScript(() => {
      window.audioInstances = [];
      window.AudioContext = class extends window.AudioContext {
        constructor(...args) { super(...args); window.audioInstances.push(this); }
      };
    });
    await page.goto(origin+'/tonedef/');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    assert.ok(await page.evaluate(()=>document.activeElement?.classList.contains('fret')), 'Skip goes straight to playable keys');
    await tap('#workspace-practice');
    const before = await saved();
    const points = [];
    for (const [i,pos] of ['s5:1','s4:1','s3:2','s2:3'].entries()) {
      const r=await page.locator(`.fret[data-pos="${pos}"]`).boundingBox();
      points.push({x:r.x+r.width/2, y:r.y+r.height/2, id:i+1});
    }
    const session = await page.context().newCDPSession(page);
    const input = (type,touchPoints) => session.send('Input.dispatchTouchEvent',{type,touchPoints});
    const playing = () => page.locator('.fret.sounding').count();
    await input('touchStart',points);
    assert.equal(await playing(),4);
    if (output) await page.screenshot({path:path.join(output,'touch-chord.png')});
    await input('touchMove',points.map((p,i)=> i ? p : {...p,x:p.x+92}));
    await page.waitForFunction(()=>!document.querySelector('[data-pos="s5:1"]').classList.contains('sounding'));
    assert.equal(await playing(),4);
    await input('touchCancel',[]);
    assert.equal(await playing(),0);
    assert.equal(await saved(),before);
    await tap('#practice-count-in');
    await tap('#playButton');
    await page.locator('.event-card.playing').first().waitFor();
    await page.evaluate(async () => { await Promise.all(window.audioInstances.map(ctx=>ctx.suspend())); });
    await page.waitForFunction(()=>document.querySelector('#playButton').getAttribute('aria-pressed')==='false');
    assert.equal(await page.locator('.fret:disabled').count(),0);
    await tap('#playButton');
    await page.locator('.event-card.playing').first().waitFor();
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    assert.equal(await page.locator('#playButton').getAttribute('aria-pressed'),'false');
    assert.equal(await page.locator('.fret:disabled').count(),0);
    await page.setViewportSize({width:390,height:760});
    await tap('#simple-menu > summary');
    await tap('#swipe-neck');
    await page.reload();
    assert.equal(await page.locator('#swipe-neck').getAttribute('aria-pressed'),'true');
    await tap('#jump-fretboard');
    await page.locator('.fret').first().evaluate(n=>n.scrollIntoView({block:'center', inline:'nearest'}));
    const r = await page.locator('[data-pos="s4:4"]').boundingBox();
    const start = {id:1,x:r.x+r.width/2,y:r.y+r.height/2};
    await input('touchStart',[start]);
    for (let i=1;i<=6;i++) await input('touchMove',[{...start,x:start.x-i*24}]);
    await input('touchEnd',[]);
    await page.waitForFunction(()=>document.querySelector('.board-scroll').scrollLeft>40);
    assert.equal(await playing(),0);
    await page.locator('[data-pos="s3:3"]').tap();
    assert.match(await page.locator('#expression-readout').innerText(),/A♯|B♭/);
    await tap('#simple-menu > summary');
    await tap('#swipe-neck');
    await tap('#recall > summary');
    await page.locator('#recall-hidden').check();
    await tap('#recall-start');
    assert.equal(await page.locator('#check-step').isVisible(),false);
    assert.ok(await page.locator('.fret').evaluateAll(nodes=>nodes.every(n=>/^string \d+, fret \d+$/.test(n.getAttribute('aria-label')))));
    assert.deepEqual(errors,[]);
    return ['Four independent touches and cancel','Audio interrupt, restart and pagehide','Swipe and tap preference','Masked answers'];
  } finally { await page.close(); }
}
