import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
  ],
});
try {
  const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(process.argv[2] ?? "http://localhost:4173");
  const canvas = page.locator("canvas");
  const stats = () => canvas.evaluate((c) => JSON.parse(c.dataset.stats));
  await page
    .waitForFunction(
      () =>
        document.querySelector("canvas")?.dataset.stats ||
        document.querySelector("[role=alert]"),
      null,
      { timeout: 15000 },
    )
    .catch(() => console.log(errors));
  assert.equal(
    await page.locator("[role=alert]").count(),
    0,
    await page.locator("body").innerText(),
  );
  console.log(browser.version(), await stats());
  const setCount = async (n) => {
    await page.locator("#count").fill(String(n));
    await page.waitForFunction(
      (n) =>
        JSON.parse(document.querySelector("canvas").dataset.stats).count === n,
      n,
      { timeout: 4000 },
    );
    const s = await stats();
    assert.equal(s.draws, n ? 1 : 0);
    console.log(s);
  };
  await setCount(0);
  const blank = await canvas.screenshot();
  await setCount(2000);
  assert(!blank.equals(await canvas.screenshot()));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await setCount(1);
  assert(!blank.equals(await canvas.screenshot()));
  await setCount(0);
  assert(blank.equals(await canvas.screenshot()));
  await setCount(2000);
  const pre = await stats();
  await page.mouse.move(350, 300);
  await page.mouse.down();
  await page.mouse.move(490, 330, { steps: 8 });
  await page.mouse.up();
  await page.waitForFunction(
    (f) =>
      JSON.parse(document.querySelector("canvas").dataset.stats).frames > f,
    pre.frames,
  );
  assert.equal((await stats()).calculations, pre.calculations);
  if (process.argv.includes("--bench"))
    console.log(
      await page.evaluate(async () => {
        const read = () =>
            JSON.parse(document.querySelector("canvas").dataset.stats),
          start = read(),
          intervals = [];
        const input = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        ).set;
        const tick = () => new Promise((r) => requestAnimationFrame(r));
        let t = await tick(),
          t0 = t;
        while (t - t0 < 30000) {
          for (const [id, value] of [
            ["dx", Math.sin((t - t0) / 650)],
            ["x", Math.cos((t - t0) / 980) * 0.7],
          ]) {
            const el = document.getElementById(id);
            input.call(el, String(value));
            el.dispatchEvent(new Event("input", { bubbles: true }));
          }
          const next = await tick();
          intervals.push(next - t);
          t = next;
        }
        await tick();
        const end = read();
        intervals.sort((a, b) => a - b);
        return {
          duration: t - t0,
          frames: intervals.length,
          mean: (t - t0) / intervals.length,
          median: intervals[Math.floor(intervals.length / 2)],
          p95: intervals[Math.floor(intervals.length * 0.95)],
          max: intervals.at(-1),
          calculations: end.calculations - start.calculations,
          rebindings: end.views - start.views,
          end,
        };
      }),
    );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
