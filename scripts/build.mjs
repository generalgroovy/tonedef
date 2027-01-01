import { mkdir, writeFile, readFile, readdir, lstat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import path from "node:path";
// Every published byte must be intentional. Never recursively copy a source
// directory containing local experiments or package an old file left in dist.
const modules = [
  "analysis-context", "app", "archive-view", "audio", "build-up", "build-up-view", "check-note", "combinations", "exercises", "expression", "fingering", "fingering-view", "focused-practice",
  "fretboard", "generation", "generation-worker", "generator", "hand", "hand-profile", "help", "interval-view", "journal-store", "layout", "learning",
  "midi", "model", "notation", "note-input", "note-state", "pitch", "practice-coach", "practice-history", "practice-journal", "practice-options", "practice-ranges",
  "practice-view", "practice", "print-score", "project-storage", "projects", "range-controls", "recall-round",
  "recall", "review-sets", "score", "staff", "theory", "timbre", "ui", "workspace",
];
const files = [
  "index.html", "styles.css", "compact.css", "workspace.css", "notation.css", "hand.css", "revision.css", "note-check.css", "favicon.svg",
  ...modules.map(name => "src/" + name + ".js"),
].sort();
await mkdir("dist", { recursive: true });
const allowed = new Set([...files, "build.json", ".nojekyll"]);
if (!(await lstat("src")).isDirectory() || !(await lstat("dist")).isDirectory())
  throw Error("Build input and output directories must be real directories.");
for (const dir of ["", "src/"]) {
  if (dir) await mkdir("dist/src", { recursive: true });
  for (const entry of await readdir("dist/" + dir, { withFileTypes: true })) {
    if (!dir && entry.name === "src" && entry.isDirectory()) continue;
    if (!entry.isFile() || !allowed.has(dir + entry.name))
      throw Error("Unexpected output. Move dist/" + dir + entry.name + " outside dist and rebuild.");
  }
}
const hash = createHash("sha256");
for (const file of files) {
  if (!(await lstat(file)).isFile()) throw Error("Expected a regular file at " + file);
  const bytes = await readFile(file);
  await writeFile("dist/" + file, bytes);
  hash.update(file + "\0");
  hash.update(bytes);
}
await writeFile("dist/.nojekyll", "");
let revision = "local-uncommitted";
try {
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
  if (path.resolve(root).toLowerCase() === process.cwd().toLowerCase() &&
      !execFileSync("git", ["status", "--porcelain", "--untracked-files=all", "--", ...files, "package.json", "scripts/build.mjs"], { encoding: "utf8" }).trim())
    revision = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
} catch {}
const manifest = {
  version: JSON.parse(await readFile('package.json', 'utf8')).version,
  sourceRevision: revision,
  contentSha256: hash.digest("hex"),
  files,
};
await writeFile("dist/build.json", JSON.stringify(manifest, null, 2));
console.log(
  "Built self-contained static app in dist/; relative asset URLs. Content SHA-256: " +
    manifest.contentSha256,
);
