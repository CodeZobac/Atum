import assert from "node:assert/strict";
import fs from "node:fs/promises";
export async function editor(page) {
  const button = (name) => page.getByRole("button", { name, exact: true }),
    click = (name) => button(name).click(),
    input = (name) => page.getByLabel(name, { exact: true });
  const ready = () =>
    page.waitForFunction(
      () => document.querySelector(".workshop .primary")?.disabled === false,
    );
  const frame = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  const stats = () =>
    page.locator("canvas").evaluate((c) => JSON.parse(c.dataset.stats));
  const field = async (label, value) => {
    await input(label).fill(String(value));
    await input(label).press("Enter");
  };
  const save = async (name) => {
    if (process.env.EDITOR_DIR)
      await page.screenshot({ path: `${process.env.EDITOR_DIR}/${name}.png` });
  };
  const pdf = async (name) => {
    const data = await page.pdf({
      preferCSSPageSize: true,
      printBackground: true,
    });
    assert(data.length > 5000);
    if (process.env.EDITOR_DIR)
      await fs.writeFile(`${process.env.EDITOR_DIR}/${name}.pdf`, data);
  };
  const open = async (obj) =>
    page
      .locator("input[type=file]")
      .setInputFiles({
        name: "atum.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(obj)),
      });
  await click("Quadro");
  await ready();
  await frame();
  const initial = await stats();
  assert(initial.hits > 200 && initial.diagnostics[7] > 0);
  await save("front");
  await click("3D");
  await frame();
  await save("inspection");
  await click("Frente");
  await frame();
  assert.equal((await stats()).calculations, initial.calculations);
  await click("Ficha");
  await pdf("oficina");
  const event = page.waitForEvent("download");
  await click("Guardar JSON");
  const data = await fs.readFile(await (await event).path());
  const example = JSON.parse(data);
  if (process.env.EDITOR_DIR)
    await fs.writeFile(`${process.env.EDITOR_DIR}/oficina.json`, data);
  await click("← Editar");
  await frame();
  await page.mouse.click(555, 475);
  await input("Lado mm").waitFor();
  assert(await button("+ Prisma").isDisabled());
  await click("#1 Espelho");
  await frame();
  const drag = async (x, y, dx, dy, cancel = false) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    const start = Date.now();
    await page.mouse.move(x + dx, y + dy, { steps: 2 });
    await frame();
    assert(await button("Ficha").isDisabled(), "no preview on drag");
    const t = Date.now();
    if (cancel) await page.keyboard.press("Escape");
    await page.mouse.up();
    await ready();
    await frame();
    console.log(
      "GESTURE",
      (await stats()).sources,
      t - start,
      Date.now() - t,
      (await stats()).traceMs,
    );
  };
  const x = () => input("X mm").inputValue();
  await drag(341, 476, -18, 0, true);
  assert.equal(await x(), "420");
  await drag(341, 476, -20, 0);
  const moved = await x();
  assert.notEqual(moved, "420");
  await click("Desfazer");
  await ready();
  assert.equal(await x(), "420");
  await click("Refazer");
  await ready();
  assert.equal(await x(), moved);
  await click("Desfazer");
  await ready();
  await click("Rodar");
  await frame();
  await drag(383, 434, -24, -10);
  assert.notEqual(await input("Roll °").inputValue(), "0");
  await click("Mover");
  await click("Desfazer");
  await ready();
  await field("X mm", -200);
  await page.getByRole("alert").waitFor();
  assert(await button("Ficha").isDisabled());
  await click("Repor");
  assert.equal(await x(), "420");
  await field("X mm", 200);
  await ready();
  assert.equal(await x(), "200");
  await input("Minutos").fill("780");
  await ready();
  assert.notDeepEqual((await stats()).energy, initial.energy);
  assert.equal(await x(), "200");
  await input("Minutos").fill("0");
  await ready();
  assert.equal((await stats()).hits, 0);
  await open({ ...example, pieces: [example.pieces[0], example.pieces[0]] });
  await page.getByRole("alert").waitFor();
  assert.equal(await x(), "200");
  await click("Repor");
  await open(example);
  await ready();
  assert.deepEqual((await stats()).energy, initial.energy);
  assert.equal((await stats()).hits, initial.hits);
  await field("Raios", 2000);
  await ready();
  await frame();
  await drag(341, 476, -20, 0);
  assert.equal((await stats()).sources, 2000);
  await open({ ...example, pieces: [example.pieces[0]] });
  await ready();
  await click("Ficha");
  await pdf("one");
  await click("← Editar");
  for (let i = 0; i < 4; i++) {
    await click("+ Espelho");
    await ready();
  }
  await click("Ficha");
  assert.equal(await page.locator("tbody tr").count(), 5);
  await pdf("multi");
  await click("← Editar");
  await click("← Laboratório");
  await page.locator("canvas[data-stats]").waitFor();
}
