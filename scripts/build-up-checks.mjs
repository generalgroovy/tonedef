import assert from 'node:assert/strict';
import path from 'node:path';

export async function buildUpChecks(browser,origin,{output}={}) {
  const page=await browser.newPage({viewport:{width:320,height:780},hasTouch:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tonedef.current.v2')));
  const click=selector=>page.locator(selector).click();
  const select=(name,value)=>page.locator('#ladder-'+name).selectOption(String(value));
  const generate=async (id,rank,total)=>{
    await click('#'+id);
    await page.waitForFunction(([rank,total])=>{
      const progress=document.querySelector('.build-up progress');
      return document.querySelector('#practice-new:enabled') && progress?.value===rank && progress.max===total;
    },[rank,total],{timeout:10000});
    return saved();
  };
  const notes=p=>p.events.map(e=>e.notes.map(n=>[n.stringId,n.fret]));
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  try {
    await page.goto(origin+'/tonedef/');
    await click('#workspace-practice');
    await page.locator('#setting-tempo').fill('70');
    await page.locator('#setting-tempo').press('Tab');
    const before=await saved();
    assert.equal(before.settings.tempo,70);
    await page.locator('#build-up').tap();
    assert.equal(await page.locator('#ladder-level').inputValue(),'1');
    assert.match(await page.locator('.build-preview').innerText(),/2 possible patterns/);
    const ready=await saved();
    assert.deepEqual(ready.events,before.events);
    const first=await generate('practice-new',1,2);
    const second=await generate('practice-new',2,2);
    assert.deepEqual(notes(first),notes(second).reverse());
    assert.deepEqual((await generate('ladder-back',1,2)).events,first.events);
    const levelTwo=await generate('ladder-harder',1,6);
    assert.notDeepEqual(notes(levelTwo),notes(first));
    assert.equal(levelTwo.settings.tempo,before.settings.tempo);
    await click('[data-action="undo"]');
    assert.deepEqual(await saved(),first);
    await click('#simple-menu > summary');
    await click('[data-action="redo"]');
    assert.deepEqual(await saved(),levelTwo);
    await page.reload();
    await page.locator('.build-up progress').waitFor();
    assert.equal(await page.locator('#ladder-level').inputValue(),'2');
    if(output) await page.screenshot({path:path.join(output,'level-two.png')});
    await click('#practice-coach > summary');
    await click('#coach-start');
    for(let i=0;i<3;i++)await click('#coach-clean');
    assert.deepEqual(await saved(),levelTwo,'Feedback only offers progression');
    await generate('coach-harder',1,24);
    await page.locator('#coach-finish').waitFor();
    await click('#ladder-options > summary');
    await select('kind','rise');
    assert.match(await page.locator('.build-preview').innerText(),/4 possible patterns/);
    await select('kind','return');
    await select('size',4);
    await page.locator('#ladder-rank').fill('108');
    const last=await generate('ladder-go',108,108);
    assert.deepEqual(last.settings,before.settings);
    await fit();
    if (output) await page.locator('#ladder-options').screenshot({path:path.join(output,'custom-level.png')});
    if (process.env.TONEDEF_AXE_PATH) {
      await page.addScriptTag({path:process.env.TONEDEF_AXE_PATH});
      const issues=await page.evaluate(async ()=>(await window.axe.run(document,{
        runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},
      })).violations.map(v=>[v.id,v.nodes.map(n=>[n.target,n.failureSummary])]));
      assert.deepEqual(issues,[]);
    }
    await click('#recall > summary');
    await page.locator('#recall-hidden').check();
    await click('#recall-start');
    assert.ok(await page.locator('.build-preview').isHidden());
    assert.ok(await page.locator('#ladder-options').isHidden());
    await click('#recall-stop');
    assert.ok(await page.locator('.build-preview').isVisible());
    await click('#simple-event-3');
    await click('[data-action="lock-event"]');
    const kept=await saved();
    await select('level',1);
    assert.match(await page.locator('#practice-error').innerText(),/Step 4 is kept/);
    assert.ok(await page.locator('#practice-new').isDisabled());
    assert.deepEqual((await saved()).events,kept.events);
    await click('#leave-build-up');
    assert.deepEqual((await saved()).practice,before.practice);
    assert.deepEqual((await saved()).events,kept.events);
    await fit();
    assert.deepEqual(errors,[]);
    return ['Next, back, new pitch, level, Undo and reload', 'Voluntary progression after three clean passes',
      'Combinations and returns, direct rank', 'Kept step, atomic failure, regular settings restored'];
  } finally {await page.close();}
}
