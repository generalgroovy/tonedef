import { pathToFileURL } from 'node:url';
import { practiceWorkflowChecks } from './practice-workflow-checks.mjs';
import { notationChecks } from './notation-checks.mjs';
import { handChecks } from './hand-checks.mjs';
import { buildUpChecks } from './build-up-checks.mjs';

const tools = process.env.TONEDEF_PLAYWRIGHT_PATH;
const { firefox, webkit } = await import(tools ? pathToFileURL(tools).href : 'playwright');
const origin = 'http://127.0.0.1:' + (process.env.TONEDEF_PORT || 4173);
for (const engine of [firefox, webkit]) {
  const browser = await engine.launch({ headless: true });
  try {
    console.log('Checking', engine.name(), browser.version());
    const results = await practiceWorkflowChecks(browser, origin, { width: 1280 });
    const score = await notationChecks(browser, origin, { width: 1280 });
    const fingers = await handChecks(browser, origin);
    const levels = await buildUpChecks(browser, origin);
    console.log('PASS', engine.name(), [...results, ...score, ...fingers,...levels]);
  } finally {
    await browser.close();
  }
}
