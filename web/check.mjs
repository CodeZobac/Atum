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
  const initial = await stats();
  const verify = (s) => {
    assert.equal(s.views, initial.views);
    assert.equal(s.draws, s.count ? 1 : 0);
    assert.equal(s.count, s.sources + s.reflections);
    assert.equal(s.sources, s.walls + s.backs + s.cutoffs + s.limits);
  };
  const angled = (s) => {
    verify(s);
    assert.equal(s.count, 2);
    assert.equal(s.sources, 1);
    assert.equal(s.walls, 1);
    assert.deepEqual(s.intensities, [1, Math.fround(0.9)]);
    assert.equal(s.endpoint.length, 3);
    s.endpoint.forEach((x, i) => assert(Math.abs(x - [3, 0, 0.5][i]) < 1e-4));
  };
  angled(initial);
  const change = async (action) => {
    const old = await stats();
    await action();
    await page.waitForFunction(
      (n) =>
        JSON.parse(document.querySelector("canvas").dataset.stats)
          .calculations > n,
      old.calculations,
    );
    const s = await stats();
    verify(s);
    return s;
  };
  const preset = (name) =>
    change(() => page.getByRole("button", { name }).click());
  const miss = await preset("Clear miss");
  assert.equal(miss.count, 1);
  assert(Math.abs(miss.endpoint[2] + 0.1) < 1e-4);
  const pair = await preset("Opposing mirrors");
  assert.equal(pair.count, 14);
  assert.equal(pair.cutoffs, 1);
  assert(Math.abs(pair.intensities.at(-1) - 0.8 ** 13) < 1e-5);
  await page.locator("#dz").fill("0");
  await page.locator("[role=alert]").waitFor();
  assert.equal((await stats()).draws, 0);
  assert.equal((await stats()).count, 0);
  angled(await preset("Reset"));
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  const setCount = async (n) => {
    await page.locator("#count").fill(String(n));
    await page.waitForFunction(
      (n) =>
        JSON.parse(document.querySelector("canvas").dataset.stats).sources ===
        n,
      n,
      { timeout: 15000 },
    );
    const s = await stats();
    assert.equal(s.draws, n ? 1 : 0);
    verify(s);
    console.log(n, s.count, s.draws);
  };
  await setCount(0);
  const blank = await canvas.screenshot();
  await setCount(2000);
  assert(!blank.equals(await canvas.screenshot()));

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
  const f = (await stats()).frames;
  await page.setViewportSize({ width: 1200, height: 780 });
  await page.waitForFunction(
    (n) =>
      JSON.parse(document.querySelector("canvas").dataset.stats).frames > n,
    f,
  );
  assert.equal((await stats()).calculations, pre.calculations);
  await page.setViewportSize({ width: 1280, height: 800 });
  console.log(
    await canvas.evaluate((c) => {
      const gl = c.getContext("webgl2");
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    }),
  );
  if (process.argv.includes("--bench"))
    for (const worst of [false, true]) {
      if (worst) {
        await preset("Opposing mirrors");
        await change(() => page.locator("#rho").selectOption("1"));
        await setCount(2000);
        assert.equal((await stats()).count, 34000);
      }

      console.log(
        await page.evaluate(async (worst) => {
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
            for (const [id, value] of worst
              ? [["z", (intervals.length % 20) / 100]]
              : [
                  ["dx", Math.sin((t - t0) / 650)],
                  ["x", Math.cos((t - t0) / 980) * 0.7],
                ]) {
              const el = document.getElementById(id);
              input.call(el, String(value));
              el.dispatchEvent(new Event("input", { bubbles: true }));
            }
            const next = await tick();
            if (worst && read().count !== 34000) throw Error("Not at capacity");
            intervals.push(next - t);
            t = next;
          }
          await tick();
          const end = read();
          intervals.sort((a, b) => a - b);
          return {
            worst,
            meanTrace:
              (end.totalTraceMs - start.totalTraceMs) /
              (end.calculations - start.calculations),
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
        }, worst),
      );
      verify(await stats());
    }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
