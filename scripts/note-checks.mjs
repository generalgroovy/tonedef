import assert from 'node:assert/strict';
import path from 'node:path';

// The microphone stub is installed before navigation in this context alone.
// The browser creates the stream from a local oscillator, never a real device.
export async function noteChecks(browser, origin, {output} = {}) {
  const page = await browser.newPage({ viewport:{width:320,height:740}, hasTouch:true, reducedMotion:'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const click = selector => page.locator(selector).click();
  const saved = () => page.evaluate(() => localStorage.getItem('tonedef.current.v2'));
  const close = async () => {
    await page.keyboard.press('Escape');
    await page.locator('#modal').waitFor({state:'hidden'});
    await page.waitForFunction(()=>window.inputs.every(track=>track.readyState==='ended'));
  };
  try {
    await page.addInitScript(() => {
      window.inputs = [];
      window.requestMode = 'deny';
      window.requests = 0;
      const mediaDevices = navigator.mediaDevices || {};
      Object.defineProperty(navigator,'mediaDevices',{value:mediaDevices});
      Object.defineProperty(mediaDevices,'getUserMedia',{value:async options=>{
        if (!options.audio || options.video) throw Error('Expected only sound');
        window.requests++;
        if (window.requestMode === 'deny') throw new DOMException('Denied','NotAllowedError');
        const ctx = window.probe ??= new AudioContext();
        await ctx.resume();
        const dest = ctx.createMediaStreamDestination();
        const tone = window.tone = ctx.createOscillator();
        tone.frequency.value = 261.625565;
        const gain = window.probeGain = ctx.createGain();
        tone.connect(gain); gain.connect(dest);
        tone.start();
        const track = dest.stream.getAudioTracks()[0];
        window.inputs.push(track);
        track.addEventListener('ended',()=>tone.stop(),{once:true});
        if (window.requestMode === 'late') await new Promise(resolve=>window.grant=resolve);
        return dest.stream;
      }});
    });
    await page.goto(origin+'/tonedef/');
    const before = await saved();
    await click('#learn-find');
    await click('#try-lesson');
    assert.match(await page.locator('#check-target').innerText(),/C4[\s\S]*String 2 · fret 1/);
    await click('#check-play');
    assert.equal(await page.evaluate(()=>window.requests),0);
    await click('#check-mic');
    await page.locator('#check-result').filter({hasText:'permission was not granted'}).waitFor();
    await page.evaluate(()=>window.requestMode='late');
    await click('#check-mic');
    await page.waitForFunction(()=>!!window.grant);
    await click('.modal-close');
    await page.locator('#modal').waitFor({state:'hidden'});
    await page.evaluate(()=>window.grant());
    await page.waitForFunction(()=>window.inputs[0].readyState==='ended');
    await page.evaluate(()=>window.requestMode='ok');
    await click('#try-lesson');
    await click('#check-mic');
    await page.locator('#note-check[data-pitch="match"]').waitFor();
    assert.ok(await page.locator('#modal').evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    if (output) await page.screenshot({path:path.join(output,'320-live-pitch.png')});
    if (process.env.TONEDEF_AXE_PATH) {
      await page.addScriptTag({path:process.env.TONEDEF_AXE_PATH});
      const issues=await page.evaluate(async ()=>(await window.axe.run(document,{
        runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},
      })).violations.map(v=>[v.id,v.nodes.map(n=>[n.target,n.failureSummary])]));
      assert.deepEqual(issues,[]);
    }
    await page.evaluate(()=>window.tone.frequency.value=130.813);
    await page.locator('#note-check[data-pitch="low"]').waitFor();
    await page.locator('#check-result').filter({hasText:'One octave away'}).waitFor();
    await page.evaluate(()=>window.tone.frequency.value=329.628);
    await page.locator('#note-check[data-pitch="high"]').waitFor();
    await page.evaluate(()=>window.probeGain.gain.value=0);
    await page.locator('#check-result').filter({hasText:'Very quiet'}).waitFor();
    await click('#check-play');
    assert.equal(await page.evaluate(()=>window.inputs.at(-1).readyState),'ended');
    await click('#check-mic');
    await page.locator('#note-check[data-mode="on"]').waitFor();
    await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
    assert.equal(await page.evaluate(()=>window.inputs.at(-1).readyState),'ended');
    await close();
    await click('#workspace-practice');
    await click('#practice-passage > summary');
    await click('#check-step');
    await page.locator('#check-list').selectOption({label:'Open strings'});
    assert.match(await page.locator('#check-target').innerText(),/E4[\s\S]*String 1 · open/);
    await click('#check-mic');
    await page.locator('#check-follow').check();
    await page.evaluate(()=>window.tone.frequency.value=329.628);
    await page.waitForFunction(()=>document.querySelector('#check-index').value==='1');
    assert.match(await page.locator('#check-target').innerText(),/B3/);
    await page.locator('#check-prev').focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'check-index');
    assert.equal(await page.locator('#check-index').inputValue(),'0');
    await close();
    assert.equal(await saved(),before);
    await page.evaluate(()=>window.probe.close());
    assert.deepEqual(errors,[]);
    return ['Local synthetic pitch, register and hands-free step','Denied and delayed consent','Microphone stop on hear, escape and pagehide','Unchanged project'];
  } finally { await page.close(); }
}
