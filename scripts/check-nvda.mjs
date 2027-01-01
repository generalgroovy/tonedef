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
const browser = await chromium.launch({ headless:false, args:['--force-renderer-accessibility'] });
try {
  const page = await browser.newPage({ viewport:{width:1280, height:800} });
  await page.goto('http://127.0.0.1:4173/tonedef/');
  await page.locator('#learn-find').waitFor();
  await nvda.start();
  try {
    await page.bringToFront();
    async function listen(selector, expected) {
      const cursor = (await nvda.spokenPhraseLog()).length;
      await page.locator(selector).focus();
      for (let i=0; i<40; i++) {
        await pause(250);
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
  } finally { await nvda.stop(); }
} finally { await browser.close(); }
