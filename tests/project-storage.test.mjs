import assert from "node:assert/strict";
import test from "node:test";
import { defaultProject, example, importProject } from "../src/model.js";
import { createProjectStorage, MAX_COPIES, projectJSON } from "../src/project-storage.js";

const current = "tonedef.current.v2";
const backup = "tonedef.backup.v2";
const library = "tonedef.library.v2";

function fixture(data = {}) {
  const blocked = new Set();
  const storage = createProjectStorage(() => ({
    getItem: key => data[key] ?? null,
    setItem(key, text) {
      if (blocked.has(key)) throw new DOMException("Full", "QuotaExceededError");
      data[key] = text;
    },
  }));
  return { data, storage, blocked };
}

test("A damaged autosave never becomes the backup, including after recovery", () => {
  const good = example("bass");
  const { storage, data } = fixture({ [current]: "{", [backup]: JSON.stringify(good) });
  const result = storage.restore(defaultProject, example);
  assert.deepEqual(result.project, good);
  assert.match(result.notice, /Recovered/);
  assert.equal(data[current], "{");
  storage.save({ ...good, title: "Now working" });
  assert.equal(JSON.parse(data[current]).title, "Now working");
  assert.deepEqual(JSON.parse(data[backup]), good);
  storage.save(good);
  assert.equal(JSON.parse(data[backup]).title, "Now working");
});

test("Storage access denial and two damaged saves still allow a session", () => {
  const unavailable = createProjectStorage(() => { throw new DOMException("Denied", "SecurityError"); });
  assert.match(unavailable.restore(defaultProject, example).notice, /unavailable/);
  assert.match(unavailable.library().problem, /unavailable/);
  assert.throws(() => unavailable.save(defaultProject()), /Denied/);
  const { data, storage } = fixture({ [current]: "", [backup]: "broken" });
  assert.match(storage.restore(defaultProject, example).notice, /example/);
  assert.deepEqual(data, { [current]: "", [backup]: "broken" });
});

test("An unsuccessful autosave can be retried and a stale tab cannot overwrite a newer save", () => {
  const { data, storage, blocked } = fixture();
  const { project } = storage.restore(defaultProject, example);
  blocked.add(current);
  assert.throws(() => storage.save(project), /Full/);
  assert.equal(data[current], undefined);
  blocked.clear();
  storage.save(project);
  assert.deepEqual(importProject(data[current]), project);
  data[backup] = JSON.stringify(example("bass"));
  const saved = { ...data };
  blocked.add(current);
  assert.throws(() => storage.save(example()), /Full/);
  assert.deepEqual(data, saved, "A failed edit cannot rotate the recovery copy");
  blocked.clear();
  const newer = JSON.stringify(example());
  data[current] = newer;
  assert.throws(() => storage.save(project), /Another save/);
  assert.equal(data[current], newer);
});

test("Unreadable library data stays untouched and intact copies remain accessible", () => {
  const good = example("bass");
  for (const raw of ["", "broken", "{}", JSON.stringify(Array(MAX_COPIES + 1)), JSON.stringify([null, good])]) {
    const { data, storage } = fixture({ [library]: raw });
    const list = storage.library();
    assert.ok(list.problem);
    if (list.copies.length) {
      assert.equal(list.copies[0], null);
      assert.deepEqual(list.copies[1], good);
      assert.throws(() => storage.deleteCopy(list, 1));
    }
    assert.throws(() => storage.addCopy(list, good));
    assert.equal(data[library], raw);
  }
});

test("The library never evicts older copies and rejects stale deletes", () => {
  const copies = Array.from({ length: MAX_COPIES }, (_, i) => ({ ...defaultProject(), title: String(i) }));
  const raw = JSON.stringify(copies);
  const { data, storage, blocked } = fixture({ [library]: raw });
  const full = storage.library();
  assert.throws(() => storage.addCopy(full, example()), /full/);
  assert.equal(data[library], raw);
  storage.deleteCopy(full, 1);
  assert.throws(() => storage.deleteCopy(full, 2), /changed/);
  const open = storage.library();
  assert.deepEqual(open.copies, copies.toSpliced(1, 1));
  blocked.add(library);
  assert.throws(() => storage.addCopy(open, example()), /Could not update/);
  assert.deepEqual(storage.library().copies, open.copies);
  blocked.clear();
  storage.addCopy(open, copies[1]);
  assert.deepEqual(storage.library().copies, [copies[1], ...open.copies]);
});

test("Backups close to the byte limit use compact JSON that can be imported", () => {
  const p = defaultProject();
  p.extra = "x".repeat(499900 - JSON.stringify(p).length);
  assert.ok(JSON.stringify(p, null, 2).length > 500000);
  assert.deepEqual(importProject(projectJSON(p, true)), p);
  p.extra += "é".repeat(60);
  assert.throws(() => projectJSON(p), /500 KB/);
});
