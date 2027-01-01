// Run only on a disposable Windows desktop. Never reconfigure a player's NVDA.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

if (process.platform !== 'win32' || process.env.GITHUB_ACTIONS !== 'true')
  throw new Error('Use the dedicated Windows workflow to test NVDA.');
const require = createRequire(path.join(process.env.TONEDEF_SCREEN_TOOLS, 'package.json'));
const { chromium } = require('playwright');
const { nvda } = require('@guidepup/guidepup');
await nvda.start();
try {
  const browser = await chromium.launch({ headless:false, args:['--force-renderer-accessibility'] });
  try {
    const page = await browser.newPage({ viewport:{width:1280, height:800} });
    await page.goto('http://127.0.0.1:4173/tonedef/');
    await page.locator('#learn-find').waitFor();
    await page.bringToFront();
    await page.locator('#workspace-learn').click();
    // Allow the reader to attach to the new document. Ask NVDA to report
    // real keyboard focus. Passive Playwright focus need not generate speech.
    await pause(900);
    async function listen(selector, expected) {
      const cursor = (await nvda.spokenPhraseLog()).length;
      const target = page.locator(selector);
      await target.focus();
      assert.ok(await target.evaluate(n => n === document.activeElement));
      for (let attempt=0; attempt<3; attempt++) {
        await pause(350);
        await nvda.perform(nvda.keyboardCommands.reportCurrentFocus);
        const recent = (await nvda.spokenPhraseLog()).slice(cursor).join(' ');
        if (expected.test(recent)) {
          console.log('PASS NVDA', selector, recent.slice(-220));
          return;
        }
      }
      assert.fail('Missing announcement for ' + selector + ' in ' + JSON.stringify((await nvda.spokenPhraseLog()).slice(-8)));
    }
    await listen('#workspace-practice', /practice/i);
    await listen('#learn-find', /find .*on the neck/i);
    await listen('.fret[tabindex="0"]', /string.*fret/i);
    await page.locator('#workspace-practice').click();
    await page.locator('#practice-passage > summary').click();
    await listen('#practice-fingering', /fingers/i);
    await listen('#pattern-notation > summary', /sheet music/i);
  } finally { await browser.close(); }
} finally { await nvda.stop(); }
