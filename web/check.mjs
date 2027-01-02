import {editor, palette, solarDay, led, frameLimits, aimLED, lockLED, mirrorPath, woodRails, rainbowAssembly} from "./editor-check.mjs";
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
      timezoneId: "America/New_York",
      viewport: { width: 1280, height: 800 },
    }),
    errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  // Grow the actual WASM instance from the harness, without a product test hook.
  await page.addInitScript(() => {
    for (const key of ["instantiate", "instantiateStreaming"]) {
      const original = WebAssembly[key];
      WebAssembly[key] = async function (...args) {
        const result = await original.apply(WebAssembly, args);
        const exports = (result.instance ?? result).exports;
        if (exports.engine_trace)
          window.growOptics = () => exports.memory.grow(1);
        return result;
      };
    }
  });
  await page.goto(process.argv[2] ?? "http://localhost:4173");
  await rainbowAssembly(page);
  await woodRails(page);
  await mirrorPath(page);
  await lockLED(page);
  await aimLED(page);
  await frameLimits(page);
  await led(page);
  await solarDay(page);
  await palette(page);
  const canvas = page.locator("canvas");
  const stats = () => canvas.evaluate((c) => JSON.parse(c.dataset.stats));
  await page
    .waitForFunction(
      () =>
        document.querySelector("canvas")?.dataset.stats ||
        document.querySelector("[role=alert]"),
      null,
      { timeout: 60000 },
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
    assert.equal(s.hitViews, initial.views);
    assert.equal(s.hits, s.walls);
    assert(s.hits <= s.count);
    assert(
      Math.abs(
        s.energy.slice(1).reduce((x, y) => x + y, 0) - s.diagnostics[0],
      ) < 1e-6,
    );
    assert(
      Math.abs(
        s.diagnostics.slice(0, 7).reduce((x, y) => x + y, 0) - s.energy[0],
      ) <
        1e-6 * Math.max(1, s.energy[0]),
    );
    if (s.sun && !s.sources) assert.equal(s.draws + s.hitDraws, 0);
    if (!s.sun || !s.grade) {
      assert.equal(s.draws, s.count ? 1 : 0);
      assert.equal(s.hitDraws, s.hits ? 1 : 0);
    }
    if (s.grade) {
      assert(s.count <= s.sources * 64);
      assert(
        Math.abs(
          s.diagnostics.slice(0, 7).reduce((a, b) => a + b, 0) - s.energy[0],
        ) <
          1e-6 * Math.max(1, s.sources),
      );
      return;
    }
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
  function spectrum(s) {
    verify(s);
    const d = s.diagnostics;
    assert.equal(d[7], 7);
    assert.equal(d[10], 0);
    assert.equal(d[9], 0);
    for (let j = 0; j < 7; j++) {
      assert(d[14 + 2 * j] > 0.1);
      if (j) assert(d[13 + 2 * j] < d[11 + 2 * j]);
    }
    return d[13] - d[25];
  }
  const k9 = spectrum(initial);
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
  const flint = await change(() => page.locator("#grade").selectOption("2"));
  assert(spectrum(flint) > k9);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await page.locator("#exposure").fill("3");
  await page.waitForFunction(
    (f) =>
      JSON.parse(document.querySelector("canvas").dataset.stats).frames > f,
    flint.frames,
  );
  assert.equal((await stats()).calculations, flint.calculations);
  await page.locator("#px").fill("3");
  await page.locator("[role=alert]").waitFor();
  assert.deepEqual((await stats()).diagnostics, flint.diagnostics);
  const tir = await preset("Internal reflection");
  assert(tir.diagnostics[9] >= 7 && tir.diagnostics[8] >= 7);
  console.log("TIR", tir);
  if (process.env.TIR) await page.screenshot({ path: process.env.TIR });
  const relay = await preset("Mirror → prism");
  assert.equal(relay.diagnostics[7], 7);
  assert(relay.diagnostics[2] > 0.09);
  assert.equal(spectrum(await preset("Reset")), k9);
  angled(await preset("Single mirror"));
  const miss = await preset("Clear miss");
  assert.equal(miss.count, 1);
  assert(Math.abs(miss.endpoint[2] + 0.1) < 1e-4);
  const pair = await preset("Opposing mirrors");
  assert.equal(pair.count, 14);
  assert.equal(pair.cutoffs, 1);
  assert(Math.abs(pair.intensities.at(-1) - 0.8 ** 13) < 1e-5);
  await page.locator("#dz").fill("0");
  await page.locator("[role=alert]").waitFor();
  assert.equal((await stats()).draws, 1);
  assert.equal((await stats()).count, pair.count);
  angled(await preset("Single mirror"));
  const setCount = async (n) => {
    await page.locator("#count").fill(String(n));
    await page.waitForFunction(
      (n) =>
        JSON.parse(document.querySelector("canvas").dataset.stats).sources ===
        n,
      n,
      { timeout: 60000 },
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
  await preset("White-light dispersion");
  for (const n of [0, 1, 200, 2000, 0]) {
    await setCount(n);
    const s = await stats();
    console.log("glass", n, s.count, s.traceMs, s.diagnostics.slice(0, 13));
    if (n) assert(s.count > n);
  }
  await page.evaluate(() => window.growOptics());
  initial.views++;
  assert.equal(spectrum(await preset("Reset")), k9);
  await setCount(0);
  if (process.argv.includes("--glass-bench")) {
    for (const n of [1, 2000]) {
      if (n === 2000) await preset("Internal reflection");
      await setCount(n);
      console.log(
        "bench",
        await page.evaluate(async () => {
          const read = () =>
              JSON.parse(document.querySelector("canvas").dataset.stats),
            start = read();
          const tick = () => new Promise((r) => requestAnimationFrame(r));
          const control = document.querySelector("#yaw"),
            input = Object.getOwnPropertyDescriptor(
              HTMLInputElement.prototype,
              "value",
            ).set;
          const t0 = await tick();
          let t = t0,
            i = 0;
          do {
            const prior = read();
            input.call(
              control,
              String((start.sources === 1 ? -38 : -65) - (i++ % 2 ? 0 : 1)),
            );
            control.dispatchEvent(new Event("input", { bubbles: true }));
            do {
              t = await tick();
              if (document.querySelector("[role=alert]"))
                throw Error(document.querySelector("[role=alert]").textContent);
            } while (read().calculations === prior.calculations);
          } while (t - t0 < 10000 || i % 2);
          const end = read();
          return {
            i,
            meanFrameMs: (t - t0) / i,
            meanTraceMs: (end.totalTraceMs - start.totalTraceMs) / i,
            end,
          };
        }),
      );
    }
  }
  const shot = async (name) => {
    if (process.env.SOLAR_SHOTS)
      await page.screenshot({ path: `${process.env.SOLAR_SHOTS}/${name}.png` });
  };
  const fill = (id, value) =>
    change(() => page.locator("#" + id).fill(String(value)));
  const display = async (action) => {
    const old = await stats();
    await action();
    await page.waitForFunction(
      (f) =>
        JSON.parse(document.querySelector("canvas").dataset.stats).frames > f,
      old.frames,
    );
    const s = await stats();
    assert.equal(s.calculations, old.calculations);
    return s;
  };
  const toggle = (id) => display(() => page.locator("#" + id).click());
  const bench = async (label, id, a, b) => {
    if (!process.argv.includes("--solar-bench")) return;
    for (const [beams, spots] of [
      [true, false],
      [false, true],
      [true, true],
    ]) {
      for (const [k, on] of [
        ["beams", beams],
        ["spots", spots],
      ])
        if (
          (await page.locator("#" + k).getAttribute("aria-pressed")) !==
          String(on)
        )
          await toggle(k);
      const result = await page.evaluate(
        async ({ id, a, b }) => {
          const read = () =>
              JSON.parse(document.querySelector("canvas").dataset.stats),
            tick = () => new Promise((r) => requestAnimationFrame(r));
          const el = document.getElementById(id),
            set = Object.getOwnPropertyDescriptor(
              HTMLInputElement.prototype,
              "value",
            ).set;
          const start = read(),
            t0 = await tick();
          let t = t0,
            i = 0;
          do {
            const prev = read();
            set.call(el, String(i++ % 2 ? a : b));
            el.dispatchEvent(new Event("input", { bubbles: true }));
            do {
              t = await tick();
              if (document.querySelector("[role=alert]"))
                throw Error("benchmark edit rejected");
            } while (read().calculations === prev.calculations);
          } while (i < 6 || i % 2 || t - t0 < 2200);
          const s = read();
          return {
            i,
            trace: (s.totalTraceMs - start.totalTraceMs) / i,
            frame: (t - t0) / i,
            legs: s.count,
            hits: s.hits,
            draws: s.draws,
            hitDraws: s.hitDraws,
            memory: s.memoryBytes,
            absorbed: s.diagnostics[2] / s.energy[0],
            omitted:
              s.diagnostics.slice(3, 7).reduce((a, b) => a + b, 0) /
              s.energy[0],
          };
        },
        { id, a, b },
      );
      assert.equal(result.draws, Number(beams));
      assert.equal(result.hitDraws, Number(spots && result.hits > 0));
      console.log("BENCH", label, JSON.stringify(result));
    }
  };
  const daylight = await preset("Solar");
  assert.equal(daylight.hits, 200);
  assert.equal(daylight.sun.instant, "2027-12-21T12:30:00.000Z");
  await shot("day");
  await bench("window", "wx", 0, 0.01);
  for (const n of [0, 1, 200, 2000, 0]) {
    const s = await fill("count", n);
    assert.equal(s.hits, n);
    assert.equal(s.sun.state, n ? "Daylight" : "Zero samples");
  }
  await preset("Window only");
  const night = await fill("time", "00:30");
  assert.equal(night.sun.state, "Night");
  assert.equal(night.hits + night.count, 0);
  assert.equal((await fill("time", "12:30")).hits, 200);
  assert.equal((await preset("+180°")).sun.state, "Sun behind window");
  await preset("Window only");
  await page.locator("#wx").fill("2.99");
  await page.locator("[role=alert]").waitFor();
  assert.deepEqual((await stats()).energy, daylight.energy);
  await toggle("spots");
  await toggle("spots");
  const m = await preset("Sun → mirror");
  assert(Math.abs(m.energy[6] / m.energy[0] - 0.9) < 1e-6);
  const k = await preset("Sun → prism");
  assert.equal(k.diagnostics[7], 1400);
  const f2 = await change(() => page.locator("#grade").selectOption("2"));
  assert(
    f2.diagnostics[13] - f2.diagnostics[25] >
      k.diagnostics[13] - k.diagnostics[25],
  );
  assert.equal((await toggle("beams")).draws, 0);
  assert.equal((await stats()).hitDraws, 1);
  await display(() => page.getByRole("button", { name: "Inspect" }).click());
  await shot("spectrum");
  const wallImage = () =>
    page.screenshot({ clip: { x: 10, y: 180, width: 940, height: 430 } });
  const lit = await wallImage();
  assert.equal((await toggle("spots")).hitDraws, 0);
  const dark = await wallImage();
  assert(!lit.equals(dark));
  await toggle("spots");
  await display(() => page.locator("#radius").fill("0.026"));
  await display(() => page.locator("#radius").fill("0.025"));
  const moved = await fill("time", "13:00");
  assert.notDeepEqual(moved.energy, f2.energy);
  console.log("MOVED", moved.sun, moved.energy, moved.diagnostics.slice(0, 13));
  await shot("later");
  await fill("time", "00:30");
  assert.equal((await stats()).hitDraws, 0);
  assert((await wallImage()).equals(dark));
  await shot("night");
  await preset("Reset");
  await preset("Sun → prism");
  await setCount(2000);
  await bench("solar-glass", "yaw", -128, -127);
  await preset("Manual");
  await preset("Internal reflection");
  await setCount(2000);
  await bench("stress", "yaw", -65, -66);
  await preset("Solar");
  await preset("Manual");
  const other = await browser.newPage({ timezoneId: "Asia/Tokyo" });
  await other.goto(page.url());
  await other.getByText("← Laboratório").click();
  await other.getByRole("button", { name: "Solar" }).click();
  await other.waitForFunction(
    () =>
      JSON.parse(document.querySelector("canvas").dataset.stats || "{}").sun,
  );
  assert.deepEqual(
    await other
      .locator("canvas")
      .evaluate((c) => JSON.parse(c.dataset.stats).sun),
    daylight.sun,
  );
  await other.close();
  await editor(page);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
