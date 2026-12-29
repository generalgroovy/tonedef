import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

// Read-only check against the canonical Pages deployment. Trust only the
// local file list and compare the bytes actually served over HTTPS.
const site = new URL("https://generalgroovy.github.io/tonedef/");
const manifest = JSON.parse(await readFile("dist/build.json", "utf8"));
const revision = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
assert.equal(manifest.sourceRevision, revision, "Build a clean copy of the commit being verified first.");

async function fetchFile(file) {
  const url = new URL(file, site);
  url.searchParams.set("rev", revision);
  const response = await fetch(url, { signal: AbortSignal.timeout(30000), redirect: "error" });
  assert.equal(response.status, 200, file + " returned HTTP " + response.status);
  return Buffer.from(await response.arrayBuffer());
}

const remote = JSON.parse(await fetchFile("build.json"));
assert.deepEqual(remote, manifest, "The deployed manifest differs from this build.");
const hash = createHash("sha256");
for (let start = 0; start < manifest.files.length; start += 6) {
  const batch = manifest.files.slice(start, start + 6);
  const bytes = await Promise.all(batch.map(fetchFile));
  for (const [index, file] of batch.entries()) {
    assert.ok(bytes[index].equals(await readFile("dist/" + file)), "Different bytes at " + file);
    hash.update(file + "\0");
    hash.update(bytes[index]);
  }
}
assert.equal(hash.digest("hex"), manifest.contentSha256);
console.log(JSON.stringify({ url: site.href, revision, filesVerified: manifest.files.length,
  contentSha256: manifest.contentSha256, verifiedAt: new Date().toISOString() }, null, 2));
