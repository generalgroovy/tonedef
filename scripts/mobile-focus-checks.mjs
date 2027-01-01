import assert from 'node:assert/strict';

export async function mobileFocusChecks(browser,origin) {
  const page=await browser.newPage({viewport:{width:320,height:568},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('crash',()=>errors.push('Page closed unexpectedly'));
  try {
    await page.goto(origin+'/tonedef/');
    await page.locator('#workspace-practice').click();
    for(const [width,height] of [[320,568],[640,320]]) {
      await page.setViewportSize({width,height});
      await page.locator('#simple-menu > summary').focus();
      await page.keyboard.press('Enter');
      const hidden=[];
      for(let i=0;i<30;i++) {
        await page.keyboard.press('Tab');
        const result=await page.evaluate(async()=>{
          await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          const el=document.activeElement, rect=el.getBoundingClientRect();
          const hit=document.elementFromPoint(rect.x+rect.width/2, rect.y+rect.height/2);
          return el.contains(hit) ? '' : el.id||el.tagName+' '+el.textContent.slice(0,30);
        });
        if (result) hidden.push(result);
      }
      assert.deepEqual(hidden,[],width+'px Tab stops behind navigation');
      assert.equal(await page.locator('#simple-menu').evaluate(menu=>menu.open),false);
    }
    await page.setViewportSize({width:320,height:680});
    await page.locator('#simple-event-0').tap();
    const menu=page.locator('#simple-menu > summary');
    for (let i=0;i<2;i++) {
      await menu.tap();
      await page.locator('#large-print').tap();
      assert.equal(await page.locator('#check-note').isVisible(),false);
      await menu.tap();
      await page.locator('#check-note').tap();
      await page.locator('#check-target').waitFor();
      await page.keyboard.press('Escape');
      assert.ok(await menu.evaluate(n=>document.activeElement===n));
    }
    assert.deepEqual(errors,[]);
    return ['Tab through portrait and landscape','Reopen More after changing text size','Dialog focus restoration'];
  } finally {await page.close();}
}
