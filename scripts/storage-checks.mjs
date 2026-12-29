import assert from "node:assert/strict";

// Keep storage faults, delayed files and downloads isolated from other suites.
export async function storageChecks(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  const openProjects = async () => {
    const projects = page.locator('[data-action="projects"]');
    if (!await projects.isVisible()) await page.locator("#simple-menu > summary").click();
    await projects.click();
    await page.locator("#save-name").waitFor();
  };
  const download = async selector => {
    const waiting = page.waitForEvent("download");
    await page.locator(selector).click();
    const chunks = [];
    for await (const chunk of await (await waiting).createReadStream()) chunks.push(chunk);
    return Buffer.concat(chunks).toString("utf8");
  };
  const library = () => page.evaluate(() => localStorage.getItem("tonedef.library.v2"));
  const current = () => page.evaluate(() => localStorage.getItem("tonedef.current.v2"));
  const file = (name, project) => ({ name, mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)) });
  try {
    await page.goto(origin + "/tonedef/");
    const original = await page.evaluate(async () => {
      const { example } = await import("./src/model.js");
      const p = example("bass");
      localStorage.setItem("tonedef.current.v2", "{");
      localStorage.setItem("tonedef.backup.v2", JSON.stringify(p));
      localStorage.setItem("tonedef.library.v2", JSON.stringify([null, p]));
      return p;
    });
    await page.reload();
    await openProjects();
    assert.equal(await current(), "{", "Recovery does not alter damaged storage");
    assert.equal(await page.locator('[data-action="save-library"]').isDisabled(), true);
    assert.equal(await download('[data-action="recover-library"]'), await library());
    assert.deepEqual(JSON.parse(await download('[data-export-copy="1"]')), original);
    assert.deepEqual(JSON.parse(await download('#modal [data-action="export-json"]')), original);

    await page.evaluate(p => {
      const entries = Array.from({ length: 20 }, (_, i) => ({ ...p, title: i ? String(i) : "x".repeat(120) }));
      localStorage.setItem("tonedef.library.v2", JSON.stringify(entries));
      localStorage.setItem("tonedef.current.v2", JSON.stringify(p));
    }, original);
    await page.reload();
    await openProjects();
    const full = await library();
    assert.equal(await page.locator('[data-action="save-library"]').isDisabled(), true);
    assert.ok(await page.locator("#modal").evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    page.once("dialog", dialog => dialog.dismiss());
    await page.locator('[data-delete-copy="0"]').click();
    assert.equal(await library(), full);
    page.once("dialog", dialog => dialog.accept());
    await page.locator('[data-delete-copy="0"]').click();
    assert.equal(JSON.parse(await library()).length, 19);
    assert.deepEqual(JSON.parse(await current()), original);
    assert.equal(await page.locator('[data-action="save-library"]').isEnabled(), true);

    // Controlled file reads avoid timing-dependent races on fast machines.
    await page.evaluate(() => {
      const read = File.prototype.text;
      File.prototype.text = function () {
        if (this.name !== "slow.json") return read.call(this);
        return new Promise(resolve => {
          window.completeRead = async () => resolve(await read.call(this));
        });
      };
    });
    const slow = file("slow.json", { ...original, title: "Discard this" });
    await page.locator("#import-file").setInputFiles(slow);
    await page.locator('[data-action="close-modal"]').click();
    await page.evaluate(() => window.completeRead());
    await openProjects();
    assert.deepEqual(JSON.parse(await current()), original, "Closed dialogs discard late reads");
    await page.locator("#import-file").setInputFiles(slow);
    await page.locator("#import-file").setInputFiles(file("bad.json", null));
    await page.waitForSelector('#dialog-feedback[role="alert"]');
    await page.evaluate(() => window.completeRead());
    await page.waitForSelector('#dialog-feedback[role="alert"]');
    assert.deepEqual(JSON.parse(await current()), original, "A new file invalidates earlier reads");

    await page.evaluate(() => {
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === "tonedef.current.v2") throw new DOMException("Full", "QuotaExceededError");
        return write.call(this, key, value);
      };
      window.allowWrites = () => { Storage.prototype.setItem = write; };
    });
    const imported = { ...original, title: "Keep this" };
    await page.locator("#import-file").setInputFiles(file("good.json", imported));
    await page.locator("#unsaved-project").waitFor();
    assert.deepEqual(JSON.parse(await current()), original);
    assert.deepEqual(JSON.parse(await download('#unsaved-project [data-action="export-json"]')), imported);
    await page.evaluate(() => window.allowWrites());
    await page.locator('[data-action="retry-save"]').click();
    assert.equal(await page.locator("#unsaved-project").count(), 0);
    assert.deepEqual(JSON.parse(await current()), imported);
    assert.deepEqual(errors, []);
    return ["damaged saves and library recovery", "explicit copy removal", "late import cancellation", "quota failure, export and retry"];
  } finally {
    await context.close();
  }
}
