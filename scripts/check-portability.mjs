import { pathToFileURL } from 'node:url';
import { practiceWorkflowChecks } from './practice-workflow-checks.mjs';

const tools = process.env.TONEDEF_PLAYWRIGHT_PATH;
const { firefox, webkit } = await import(tools ? pathToFileURL(tools).href : 'playwright');
const origin = 'http://127.0.0.1:' + (process.env.TONEDEF_PORT || 4173);
for (const engine of [firefox, webkit]) {
  const browser = await engine.launch({ headless: true });
  try {
    console.log('Checking', engine.name(), browser.version());
    const results = await practiceWorkflowChecks(browser, origin, { width: 1280 });
    console.log('PASS', engine.name(), results);
  } finally {
    await browser.close();
  }
}
