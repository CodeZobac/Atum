import assert from "node:assert/strict";
import fs from "node:fs/promises";
async function expand(page, name) {
  const summary = page
    .locator(".fold>summary")
    .filter({ hasText: name })
    .first();
  if (!(await summary.evaluate((s) => s.parentElement.open)))
    await summary.click();
}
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
    page.locator("input[type=file]").setInputFiles({
      name: "atum.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(obj)),
    });
  await click("Quadro");
  await page.getByText("Projeto e ficheiros").click();
  await click("Abrir exemplo");
  await ready();
  await frame();
  const initial = await stats();
  assert(initial.hits > 200 && initial.diagnostics[7] > 0);
  await save("front");
  await click("Inclinar");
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
  await page.getByText("Medidas e posição").click();
  await input("Base mm").waitFor();
  assert(await button("Prisma Mini").isEnabled());
  await click("#1 Espelho");
  await page.getByText("Medidas e posição").click();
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
  assert.notEqual(await input("Yaw °").inputValue(), "0");
  await click("Mover");
  await click("Desfazer");
  await ready();
  await field("X mm", -200);
  await ready();
  assert(
    Math.abs(
      Number(await x()) - (110 * Math.cos((25 * Math.PI) / 180) + 0.05),
    ) < 0.001,
  );
  assert.equal(await page.getByRole("alert").count(), 0);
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
  await page.getByText("Simulação avançada").click();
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
  await expand(page, "Projeto e ficheiros");
  await click("← Laboratório");
  await page.locator("canvas[data-stats]").waitFor();
}

export async function palette(page) {
  const ready = () => page.locator(".workshop .primary:enabled").waitFor();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await ready();
  await expand(page, "Dimensões da moldura");
  for (const [label, n] of [
    ["Largura (mm)", 800],
    ["Altura (mm)", 500],
  ]) {
    const box = page.getByLabel(label, { exact: true });
    await box.fill(String(n));
    await box.press("Enter");
    await ready();
  }
  await click("Frente");
  await page.getByRole("button", { name: /Escaleno/ }).click();
  const tile = page.getByLabel("Prisma Clássico");
  const drop = (x, y) =>
    tile.dragTo(page.locator("canvas"), { targetPosition: { x, y } });
  await drop(5, 200);
  await ready();
  assert(await tile.isEnabled());
  await click("Desfazer");
  await ready();
  await drop(365, 400);
  await ready();
  assert(await tile.isEnabled());
  await page.getByRole("button", { name: /Retângulo/ }).click();
  await ready();
  await click("F2 Mais dispersão");
  await ready();
  await click("Ver luz");
  await ready();
  const depth = page.getByLabel("Profundidade (mm)");
  await depth.fill("10");
  await depth.press("Enter");
  await ready();
  assert.equal(await page.locator(".clearance").count(), 0);
  await click("Desfazer");
  await ready();
  assert.equal(await depth.inputValue(), "60");
  const calculations = () =>
    page
      .locator("canvas")
      .evaluate((c) => JSON.parse(c.dataset.stats).calculations);
  const before = await calculations();
  await click("Resultado");
  await click("Ver sala");
  await click("Moldura");
  assert.equal(await calculations(), before);
  await click("Ficha");
  const event = page.waitForEvent("download");
  await click("Guardar JSON");
  const frame = JSON.parse(await fs.readFile(await (await event).path()));
  assert.equal(frame.width, 0.8);
  assert.equal(frame.height, 0.5);
  assert.equal(frame.pieces.length, 1);
  const [part] = frame.pieces;
  assert.equal(part.material, "F2");
  assert.equal(part.profile, 1);
  assert.deepEqual(frame.frame, { rim: 0.022, depth: 0.06 });
  assert.equal(part.width, 0.05);
  assert.equal(part.height, 0.1);
  assert(Math.abs(part.position[0] + (100 * 0.844) / 830) < 0.001);
  assert.equal(frame.light.beams, false);
  await click("← Editar");
  await expand(page, "Na moldura");
  await click("Remover");
  await ready();
  await click("Prisma Mini");
  await ready();
  await click("Desfazer");
  await ready();
  assert(await tile.isEnabled());
  await expand(page, "Projeto e ficheiros");
  await click("← Laboratório");
  await page.locator("canvas[data-stats]").waitFor();
}

// Run on the initial, empty frame before exercising the lab.
export async function solarDay(page) {
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const ready = () => page.locator(".workshop .primary:enabled").waitFor();
  await ready();
  await expand(page, "Projeto e ficheiros");
  await click("Tríptico · Lisboa");
  await ready();
  await click("Dia solar");
  await click("Analisar o dia inteiro");
  await page.getByText("Reproduzir dia", { exact: true }).waitFor();
  assert.equal(await page.locator(".sunTrack i").count(), 288);
  await page.locator(".event").filter({ hasText: "Teto" }).click();
  await ready();
  assert.equal(await page.getByLabel("Hora local").inputValue(), "12:05");
  await click("Reproduzir dia");
  await page.waitForFunction(() =>
    document.querySelector("input[type=time]").value.startsWith("00:"),
  );
  await click("Pausa");
  await ready();
  await click("Continuar");
  await click("Pausa");
  await ready();
  await click("Voltar à edição");
  await click("Ficha");
  assert.equal(await page.locator("tbody tr").count(), 5);
  const event = page.waitForEvent("download");
  await click("Guardar JSON");
  const file = await (await event).path();
  await click("← Editar");
  await page.locator("input[type=file]").setInputFiles(file);
  await ready();
  assert.equal(await page.locator(".parts button").count(), 5);
  await page.reload();
  await ready();
}

export async function led(page) {
  const ready = () => page.locator(".workshop .primary:enabled").waitFor();
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  const read = () =>
    page.locator("canvas").evaluate((c) => JSON.parse(c.dataset.stats));
  const gap = page.getByLabel("LED–lente (mm)", { exact: true });
  await ready();
  await expand(page, "Luz ·");
  assert.equal(await gap.inputValue(), "30");
  await click("Prisma Clássico");
  await ready();
  assert((await read()).diagnostics[7] > 0);
  await gap.fill("60");
  await gap.press("Enter");
  await ready();
  await page.getByText(/foco a 60 mm/).waitFor();
  await click("Colimar");
  await ready();
  await expand(page, "Luz ·");
  assert.equal(await gap.inputValue(), "30");
  await click("← Direita");
  await ready();
  await click("Solar");
  await ready();
  assert((await read()).sun);
  await click("LED");
  await ready();
  assert.equal((await read()).sun, null);
  await click("Ficha");
  await page.getByText(/Fonte LED · lente convexa/).waitFor();
  await page.reload();
  await ready();
}
export async function frameLimits(page) {
  const ready = async () => {
    await page.locator(".primary:enabled").waitFor();
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
  };
  const click = async (name) => {
    await page.getByRole("button", { name, exact: true }).click();
    await ready();
  };
  const drag = async (x, y, dx, dy) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
    await ready();
  };
  const stats = () =>
    page.locator("canvas").evaluate((c) => JSON.parse(c.dataset.stats));
  await ready();
  await click("Frente");
  await click("+ Espelho");
  await click("Rodar");
  await drag(465, 400, 45, 0);
  await page.getByText("Medidas e posição").click();
  const val = async (label) =>
    Number(await page.getByLabel(label, { exact: true }).inputValue());
  assert(Math.abs(await val("Yaw °")) > 10);
  await click("Cima");
  await click("Mover");
  await drag(465, 400, 300, 260);
  assert((await val("X mm")) > 400);
  await drag(100, 400, 70, -65);
  assert.equal(await page.getByLabel("Do aro (mm)").count(), 0);
  assert((await val("Y do centro (mm)")) > 20);
  await expand(page, "Luz ·");
  await click("+ LED");
  assert.equal((await stats()).energy[0], 2);
  await page.getByRole("button", { name: "Ficha", exact: true }).click();
  assert(
    (await page.locator(".at-sheet").innerText()).includes("#2 · Esquerda"),
  );
  await click("← Editar");
  await click("Remover LED");
  assert.equal((await stats()).energy[0], 1);
  await click("Desfazer");
  assert.equal((await stats()).energy[0], 2);
  await click("Remover LED");
  await click("Remover LED");
  assert.equal((await stats()).energy[0], 0);
  await click("+ Módulo LED");
  assert.equal((await stats()).energy[0], 1);
  await page.reload();
  await ready();
}
export async function aimLED(page) {
  const ready = async () => {
    await page.locator(".workshop .primary:enabled").waitFor();
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
  };
  const click = async (name) => {
    await page.getByRole("button", { name, exact: true }).click();
    await ready();
  };
  const field = (name) => page.getByLabel(name, { exact: true });
  const angle = async () => Number(await field("No plano °").inputValue());
  const stats = () =>
    page.locator("canvas").evaluate((c) => JSON.parse(c.dataset.stats));
  await ready();
  await click("Frente");
  await field("Prisma Clássico").dragTo(page.locator("canvas"), {
    targetPosition: { x: 450, y: 264 },
  });
  await ready();
  assert.equal((await stats()).diagnostics[7], 0);
  await click("Apontar LED 1");
  await page.mouse.click(450, 264);
  await ready();
  assert((await angle()) > 10);
  assert((await stats()).diagnostics[7] > 0);
  await click("Desfazer");
  assert.equal(await angle(), 0);
  await click("Refazer");
  assert((await angle()) > 10);
  await field("+ Espelho").dragTo(page.locator("canvas"), {
    targetPosition: { x: 500, y: 540 },
  });
  await ready();
  await click("Apontar LED 1");
  await page.mouse.click(500, 540);
  await ready();
  assert((await angle()) < -10);
  await expand(page, "Luz ·");
  await click("Escolher alvo");
  await page.keyboard.press("Escape");
  await page.locator(".aimPrompt").waitFor({ state: "hidden" });
  const tilt = field("Inclinação °");
  await tilt.fill("12");
  await tilt.press("Enter");
  await ready();
  assert.equal(await tilt.inputValue(), "12");
  await click("Repor ângulos");
  assert.equal(await angle(), 0);
  assert.equal(await tilt.inputValue(), "0");
  await page.reload();
  await ready();
}
export async function lockLED(page) {
  const ready = async () => {
    await page.locator(".workshop .primary:enabled").waitFor();
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
  };
  const click = async (name) => {
    await page.getByRole("button", { name, exact: true }).click();
    await ready();
  };
  const select = page.getByLabel("Seguir alvo");
  const drag = async (x, y, u, v) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(u, v, { steps: 6 });
    await page.mouse.up();
    await ready();
  };
  const hit = async () => {
    assert(
      (
        await page
          .locator("canvas")
          .evaluate((c) => JSON.parse(c.dataset.stats))
      ).diagnostics[7] > 0,
    );
  };
  await ready();
  await click("Frente");
  await click("Prisma Clássico");
  await expand(page, "Luz ·");
  await click("Fixar em #1");
  assert.equal(await select.inputValue(), "1");
  await drag(465, 400, 490, 275);
  await hit();
  const read = () => page.getByText(/A seguir #1/).innerText();
  const first = await read();
  await drag(100, 395, 165, 480);
  await hit();
  assert.notEqual(await read(), first);
  await click("Desfazer");
  assert.equal(await read(), first);
  await click("Libertar #1");
  assert.equal(await select.inputValue(), "");
  await click("Fixar alvo");
  await page.mouse.click(490, 275);
  await ready();
  assert.equal(await select.inputValue(), "1");
  await page.mouse.click(490, 275);
  await ready();
  await expand(page, "Na moldura");
  await click("Remover");
  assert.equal(await select.inputValue(), "");
  await click("Desfazer");
  assert.equal(await select.inputValue(), "1");
  await hit();
  await page.reload();
  await ready();
}
export async function mirrorPath(page) {
  const ready = async () => {
    await page.locator(".workshop .primary:enabled").waitFor();
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
  };
  const click = async (name) => {
    await page.getByRole("button", { name, exact: true }).click();
    await ready();
  };
  const stats = () =>
    page.locator("canvas").evaluate((c) => JSON.parse(c.dataset.stats));
  await ready();
  await click("Frente");
  const points = [
    [295, 285],
    [530, 503],
    [697, 297],
  ];
  for (const [x, y] of points) {
    await page
      .getByLabel("+ Espelho", { exact: true })
      .dragTo(page.locator("canvas"), { targetPosition: { x, y } });
    await ready();
  }
  await click("Criar percurso");
  for (const [i, [x, y]] of points.entries()) {
    await page.mouse.click(x, y);
    await ready();
    const s = await stats();
    console.log("path", i + 1, s.reflections, s.energy[6]);
    assert.equal(s.reflections, s.sources * (i + 1));
    assert(Math.abs(s.energy[6] - 0.9 ** (i + 1)) < 0.0001);
  }
  await click("Concluir percurso");
  await expand(page, "Luz ·");
  await click("Retirar último");
  assert(Math.abs((await stats()).energy[6] - 0.81) < 0.0001);
  await click("Desfazer");
  assert(Math.abs((await stats()).energy[6] - 0.729) < 0.0001);
  await page.reload();
  await ready();
}
export async function woodRails(page) {
  const ready = async () => {
    await page.locator(".workshop .primary:enabled").waitFor();
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
  };
  const click = async (name) => {
    await page.getByRole("button", { name, exact: true }).click();
    await ready();
  };
  const selected = async (name) =>
    assert.equal(
      await page
        .getByRole("button", { name, exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
  const drag = async (x, y, u, v) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(u, v, { steps: 8 });
    await page.mouse.up();
    await ready();
  };
  await ready();
  await click("Frente");
  await drag(100, 400, 465, 400);
  await expand(page, "Luz ·");
  await selected("Esquerda →");
  await drag(100, 400, 465, 136);
  await selected("Topo");
  await expand(page, "Luz ·");
  await click("Base");
  await selected("Base");
  await click("← Direita");
  await selected("← Direita");
  await click("Desfazer");
  await selected("Base");
  await page.reload();
  await ready();
}
export async function rainbowAssembly(page) {
  const ready = async () => {
    await page.locator(".workshop .primary:enabled").waitFor();
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r())),
        ),
    );
  };
  const click = async (name) => {
    await page.getByRole("button", { name, exact: true }).click();
    await ready();
  };
  const stats = () =>
    page.locator("canvas").evaluate((c) => JSON.parse(c.dataset.stats));
  await ready();
  const { fileURLToPath } = await import("node:url");
  const { readFile } = await import("node:fs/promises");
  const open = async (file) => {
    await page.locator("input[type=file]").setInputFiles(file);
    await page.locator(".solve:enabled").waitFor();
    await ready();
  };
  const save = async () => {
    await page.getByRole("button", { name: "Ficha", exact: true }).click();
    const d = page.waitForEvent("download");
    await page.getByText("Guardar JSON", { exact: true }).click();
    const file = await (await d).path();
    await click("← Editar");
    return { file, data: JSON.parse(await readFile(file, "utf8")) };
  };
  await open(
    fileURLToPath(new URL("../docs/dispersion-study.json", import.meta.url)),
  );
  const initial = await save();
  await click("Sala");
  await page.mouse.move(465, 400);
  await page.mouse.down();
  await page.mouse.move(513, 431, { steps: 3 });
  await page.mouse.up();
  await ready();
  assert(Number(await page.getByLabel("Da esquerda (cm)").inputValue()) > 300);
  await click("Centrar");
  await click("Moldura");
  await click("Desenhar no painel");
  await page.mouse.move(275, 245);
  await page.mouse.down();
  await page.mouse.move(520, 290);
  await page.mouse.up();
  await page.getByText(/Segmento pedido/).waitFor();
  await page.keyboard.press("Escape");
  await click("Maximizar arco-íris");
  await page.getByLabel("Superfície", { exact: true }).selectOption("1");
  await page.getByLabel("Precisão", { exact: true }).selectOption("fine");
  const box = await page.locator(".targetMap svg").boundingBox(),
    cx = box.x + box.width / 2,
    cy = box.y + box.height / 2;
  await page.mouse.move(cx + 0.28 * box.height, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 0.36 * box.height, cy);
  await page.mouse.up();
  await click("Encontrar soluções");
  await page.locator(".variant").first().waitFor({ timeout: 90000 });
  assert((await page.locator(".variant").count()) <= 3);
  await click("Aplicar solução");
  const next = await save();
  assert.equal(next.data.design.goal.face, 1);
  assert.equal(next.data.design.goal.quality, "fine");
  assert(next.data.design.goal.line);
  assert.equal((await stats()).sources, 400);
  assert.equal(next.data.pieces[2].width, initial.data.pieces[2].width);
  assert(next.data.design.span > 0);
  await click("Action");
  const dialog = page.getByRole("dialog");
  assert((await dialog.innerText()).includes("X 48,000"));
  const d = page.waitForEvent("download");
  await page.getByText("Descarregar PDF").click();
  const pdf = await readFile(await (await d).path());
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
  const tile = page.waitForEvent("download");
  await page.getByText("Molde 1:1 · PDF").click();
  const { PDFDocument } = await import("pdf-lib");
  const sheets = await PDFDocument.load(
    await readFile(await (await tile).path()),
  );
  assert.equal(sheets.getPageCount(), 8);
  await page.keyboard.press("Escape");
  await click("Desfazer");
  assert.equal((await save()).data.design, undefined);
  await page.reload();
  await ready();
  await open(next.file);
  assert.deepEqual((await save()).data.design, next.data.design);
  await click("Ver projeção");
  await page.getByText("Voltar à edição", { exact: true }).waitFor();
  await page.reload();
  await ready();
}
