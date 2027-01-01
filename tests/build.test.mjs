import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

test('build includes only intended runtime files, preserves unknown output and rejects stale artifacts', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tonedef-build-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, 'src'));
  const modules = (await readdir('src')).filter(file => file.endsWith('.js')).map(file => 'src/' + file);
  const files = ['index.html', 'favicon.svg', 'compact.css', 'styles.css', 'workspace.css',
    'hand.css', 'notation.css', 'revision.css', 'note-check.css', ...modules].sort();
  for (const file of [...files, 'src/scratch.txt', 'src/private-experiment.js'])
    await writeFile(path.join(dir, file), 'fixture');
  await writeFile(path.join(dir, 'package.json'), '{"version":"test"}');
  const build = () => execFileSync(process.execPath, [path.resolve('scripts/build.mjs')], { cwd: dir, stdio: 'pipe' });
  build();
  const output = path.join(dir, 'dist');
  const manifest = JSON.parse(await readFile(path.join(output, 'build.json')));
  assert.deepEqual(manifest.files, files);
  assert.deepEqual((await readdir(path.join(output, 'src'))).sort(), modules.map(file => file.slice(4)).sort());
  assert.equal(manifest.sourceRevision, 'local-uncommitted');
  const stale = path.join(output, 'old.js');
  await writeFile(stale, 'keep');
  assert.throws(build, /Unexpected output/);
  assert.equal(await readFile(stale, 'utf8'), 'keep');
});
