// 本地验收，仅处理程序生成的图片。复制粘贴在独立的无界面 Chrome 内完成。
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const assert = require("node:assert/strict");
const { crc32 } = require("node:zlib");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const file = pathToFileURL(
  path.resolve(process.argv[2] || path.join(__dirname, "../index.html")),
).href;
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "zhigei-"));
const errors = [],
  requests = [];
let count = 0;
function check(value, label) {
  assert.ok(value, label);
  console.log(++count, label);
}
const W = 600,
  H = 400;
function fixture() {
  const image = new PNG({ width: W, height: H });
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const col =
        y < 150 ? [x % 251, 145, y, 255] : y > 255 ? [y % 241, x % 216, 70, 255] : [255, 0, 255, 255];
      image.data.set(x > 110 && x < 140 && y < 80 ? [250, 20, 0, 0] : col, (y * W + x) * 4);
    }
  const raw = PNG.sync.write(image),
    text = Buffer.from("Comment\0PRIVATE-CANARY-20261216"),
    extra = Buffer.alloc(text.length + 12);
  extra.writeUInt32BE(text.length);
  extra.write("tEXt", 4);
  text.copy(extra, 8);
  extra.writeUInt32BE(crc32(extra.subarray(4, -4)), extra.length - 4);
  return {
    name: "PRIVATE-FILE.png",
    mimeType: "image/png",
    buffer: Buffer.concat([raw.subarray(0, 33), extra, raw.subarray(33)]),
  };
}
const synthetic = fixture();
async function fresh(browser, width = 1440, height = 900, touch = false) {
  const context = await browser.newContext({
    offline: true,
    acceptDownloads: true,
    viewport: { width, height },
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: touch ? 2 : 1,
  });
  const page = await context.newPage();
  context.on("weberror", (e) => errors.push(e.error().message));
  context.on("request", (req) => {
    if (/^https?:/i.test(req.url())) requests.push(req.url());
  });
  page.setDefaultTimeout(5500);
  await page.goto(file);
  await page.locator("#copy:enabled").waitFor();
  return page;
}
async function save(p, filename) {
  const wait = p.waitForEvent("download");
  await p.click("#save");
  const d = await wait;
  assert.equal(d.suggestedFilename(), "只给.png");
  const where = path.join(folder, filename + ".png");
  await d.saveAs(where);
  return fs.readFileSync(where);
}
async function boxes(p) {
  return p.evaluate(() => active().boxes);
}
async function drag(p, from, to) {
  const rect = await p.locator("#sheet").boundingBox();
  const pos = ([x, y]) => [rect.x + (rect.width * x) / W, rect.y + (rect.height * y) / H];
  await p.mouse.move(...pos(from));
  await p.mouse.down();
  await p.mouse.move(...pos(to), { steps: 6 });
  await p.mouse.up();
}
function verifyPixels(data, rects, stack) {
  const png = PNG.sync.read(data),
    orig = PNG.sync.read(synthetic.buffer);
  const { width: w, height: h } = png;
  assert.equal(w, stack ? Math.max(...rects.map((r) => r.w)) : W);
  assert.equal(h, stack ? rects.reduce((n, r) => n + r.h, 0) : H);
  const expected = Buffer.alloc(w * h * 4, 255);
  let top = 0;
  for (const box of rects) {
    const dx = stack ? Math.floor((w - box.w) / 2) : box.x,
      dy = stack ? top : box.y;
    for (let y = 0; y < box.h; y++)
      for (let x = 0; x < box.w; x++) {
        const a = 4 * ((box.y + y) * W + box.x + x),
          b = 4 * ((dy + y) * w + dx + x);
        assert.ok(orig.data.readUInt32BE(a) !== 0xff00ffff, "选区误入紫色测试条");
        if (orig.data[a + 3]) orig.data.copy(expected, b, a, a + 4);
      }
    top += box.h;
  }
  check(
    png.data.equals(expected),
    `${stack ? "拼接" : "原位"}导出逐像素核对 ${w} × ${h}，包括白底和透明区域`,
  );
  check(
    !data.includes(Buffer.from("PRIVATE-")) &&
      !data.includes(Buffer.from("tEXt")) &&
      !data.includes(Buffer.from("eXIf")),
    "未保留原文件测试标记、文本或 EXIF 块",
  );
}
async function desktop(browser) {
  const p = await fresh(browser),
    click = (id) => p.locator("#" + id).click(),
    size = () => p.evaluate(() => [out.width, out.height].join("x"));
  await p.screenshot({ path: path.join(folder, "桌面.png") });
  check((await size()) === "1200x544", "接站人拼接票面和出口");
  const image = await save(p, "接站人");
  check(PNG.sync.read(image).height === 544, "示例图片可下载");
  await p.getByText("报销", { exact: true }).click();
  check((await size()) === "827x272", "另一分享对象独立内容");
  await save(p, "报销");
  await click("place");
  check((await size()) === "1200x900", "原位保留尺寸");
  await click("reset");
  check(await p.isDisabled("#save"), "没有选区禁止导出");
  await p.getByText("接站人", { exact: true }).click();
  check((await size()) === "1200x544" && (await p.isDisabled("#undo")), "切换对象不串排版或历史");
  await click("expand");
  check(await p.locator("#show[open] canvas").isVisible(), "单独展示结果");
  await click("actual");
  check(await p.locator("#large.actual").isVisible(), "预览原始大小");
  await p.keyboard.press("Escape");
  await click("add");
  await p.fill("#name", "家人");
  await click("confirmName");
  check((await p.isDisabled("#copy")) && (await p.locator(".person").count()) === 3, "新增空白对象");
  await p.keyboard.press("n");
  await p.keyboard.press("n");
  const x = (await boxes(p))[0].x;
  await p.keyboard.press("[");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Shift+ArrowRight");
  let list = await boxes(p);
  check(list[0].x === x + 1 && list[0].w === list[1].w + 1, "键盘新增、切换、移动和调整");
  await p.keyboard.press("Delete");
  await p.keyboard.press("Control+z");
  check((await boxes(p)).length === 2, "键盘移除与撤销");
  await p.keyboard.press("Control+Shift+z");
  check((await boxes(p)).length === 1, "键盘重做");
  await p.click(".edit");
  await p.fill("#name", "<示例>");
  await click("confirmName");
  check(await p.getByText("<示例>", { exact: true }).isVisible(), "自定义对象名按文本显示");
  await p.click(".edit");
  await click("deletePerson");
  await click("yes");
  check((await p.locator(".person").count()) === 2, "删除单个对象");
  await p.setInputFiles("#file", synthetic);
  await p.waitForFunction(() => source.width === 600);
  check(
    (await p.isDisabled("#save")) &&
      (await p.isDisabled("#copy")) &&
      (await p.isDisabled("#undo")) &&
      (await boxes(p)).length === 0,
    "真图不沿用示例选区",
  );
  await drag(p, [61, 29], [475, 126]);
  await drag(p, [411, 367], [203, 282]);
  list = await boxes(p);
  check(
    list.length === 2 && list[0].x >= 59 && list[0].x <= 63 && list[1].y >= 280 && list[1].y <= 284,
    "双向连续拖动框选",
  );
  const before = list[1];
  await drag(p, [300, 311], [275, 306]);
  list = await boxes(p);
  check(list[1].x < before.x && list[1].y < before.y, "拖动框内移动");
  const b = list[1];
  await drag(p, [b.x + b.w - 1, b.y + b.h - 1], [b.x + b.w + 22, b.y + b.h + 10]);
  list = await boxes(p);
  check(list[1].w > b.w + 15 && list[1].h > b.h + 5, "拖角扩大选区");
  await click("undo");
  check((await boxes(p))[1].w === b.w, "撤销一次连续拖动");
  await click("redo");
  assert.deepEqual(await boxes(p), list);
  const stack = await save(p, "合成");
  verifyPixels(stack, list, true);
  await click("place");
  verifyPixels(await save(p, "原位"), list, false);
  await click("stack");
  await click("more");
  await click("pan");
  const origin = (await p.locator("#sheet").boundingBox()).x;
  await drag(p, [300, 180], [254, 210]);
  check((await p.locator("#sheet").boundingBox()).x < origin, "放大后平移");
  await click("fit");
  await click("select");
  check((await save(p, "缩放后")).equals(stack), "缩放和平移不改变导出数据");
  await p.getByText("AI 助手", { exact: true }).click();
  check(await p.isDisabled("#copy"), "第二份没有默认选区");
  await p.getByText("朋友", { exact: true }).click();
  // 无显示服务的 headless 实例内，写入合成图后，在另一标签页粘贴核对。
  await click("copy");
  await p.getByText(/已复制预览图/).waitFor();
  const pasted = await p.context().newPage();
  pasted.setDefaultTimeout(5500);
  await pasted.goto(file);
  await pasted.keyboard.press("Control+v");
  await pasted.waitForFunction(() => !demo);
  const pastedPixels = await pasted.evaluate(() => source.toDataURL("image/png").split(",")[1]);
  check(
    PNG.sync.read(Buffer.from(pastedPixels, "base64")).data.equals(PNG.sync.read(stack).data),
    "无界面 Chrome 跨页复制粘贴与导出逐像素一致",
  );
  await pasted.close();
  await p.bringToFront();
  await p.evaluate(() => {
    window.itemBlob = null;
    Object.defineProperty(navigator, "clipboard", {
      value: {
        write: async (items) => {
          const blob = await items[0].getType("image/png");
          window.itemBlob = Array.from(new Uint8Array(await blob.arrayBuffer()));
        },
      },
      configurable: true,
    });
  });
  await click("copy");
  await p.waitForFunction(() => window.itemBlob);
  check(
    Buffer.from(await p.evaluate(() => window.itemBlob)).equals(stack),
    "传给剪贴板接口的 PNG 与导出一致",
  );
  await p.evaluate(() => {
    navigator.clipboard.write = () => Promise.reject(new Error("拒绝"));
  });
  await click("copy");
  await p.getByText(/未能复制/).waitFor();
  check(await p.isEnabled("#save"), "复制权限被拒时提醒原图风险并可下载");
  await p.setInputFiles("#file", synthetic);
  await p.locator("#confirm[open]").waitFor();
  await p.keyboard.press("Escape");
  check((await boxes(p)).length === 2, "换图取消保留工作");
  await p.setInputFiles("#file", synthetic);
  await click("yes");
  await p.waitForFunction(() => out.hidden);
  check(await p.isDisabled("#undo"), "换图确认清空工作");
  await p.setInputFiles("#file", { name: "损坏.png", mimeType: "image/png", buffer: Buffer.from("error") });
  await p.getByText(/图片打不开/).waitFor();
  check(await p.evaluate(() => source.width === 600), "损坏文件不替换当前原图");
  await click("wipe");
  await click("yes");
  check(
    await p.evaluate(
      () =>
        source.width === 1 &&
        out.width === 1 &&
        sheet.hidden &&
        people.every((p) => !p.history.length && !p.boxes.length),
    ),
    "清空释放原图、结果与选区历史",
  );
  for (const method of ["paste", "drop"]) {
    await p.evaluate(
      ({ method, b64 }) => {
        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
          dt = new DataTransfer();
        dt.items.add(new File([bytes], "样例.png", { type: "image/png" }));
        window.dispatchEvent(
          method === "paste"
            ? new ClipboardEvent(method, { clipboardData: dt })
            : new DragEvent(method, { dataTransfer: dt }),
        );
      },
      { method, b64: synthetic.buffer.toString("base64") },
    );
    await p.waitForFunction(() => source.width === 600);
    check(await p.isDisabled("#copy"), `${method} 事件导入仍默认全隐藏`);
    await click("wipe");
    await click("yes");
  }
  await click("example");
  check((await size()) === "1200x544", "清空后可重新体验样例");
  check(await p.evaluate(() => !localStorage.length && !sessionStorage.length), "无本地存储或会话存储条目");
  await p.context().close();
}
async function mobile(browser) {
  const p = await fresh(browser, 390, 844, true);
  await p.screenshot({ path: path.join(folder, "手机.png"), fullPage: true });
  await p.tap("#reset");
  const r = await p.locator("#sheet").boundingBox();
  const session = await p.context().newCDPSession(p);
  for (const [type, x, y] of [["touchStart", 0.1, 0.13], ["touchMove", 0.51, 0.38], ["touchEnd"]])
    await session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: x ? [{ x: r.x + r.width * x, y: r.y + r.height * y }] : [],
    });
  const selection = await boxes(p);
  check(selection.length === 1 && selection[0].w > 460 && selection[0].h > 200, "触屏框选");
  await p.tap("#jump");
  check(await p.locator("#show[open]").isVisible(), "手机直接看结果");
  await p.tap("#show [data-close]");
  const onDownload = p.waitForEvent("download");
  await p.tap("#save");
  const dl = await onDownload;
  const mobileFile = path.join(folder, "触摸保存.png");
  await dl.saveAs(mobileFile);
  check(PNG.sync.read(fs.readFileSync(mobileFile)).width === selection[0].w, "手机触摸保存并核对尺寸");
  check(await p.isEnabled("#copy"), "触屏导出控件可用");
  await p.context().close();
}
(async () => {
  console.log(folder);
  const browser = await chromium.launch({
    headless: true,
    args: ["--ozone-platform=headless"],
    env: { ...process.env, DISPLAY: "", WAYLAND_DISPLAY: "" },
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  });
  try {
    await desktop(browser);
    await mobile(browser);
    for (const [width, height] of [
      [320, 568],
      [375, 812],
      [667, 375],
      [820, 1180],
      [915, 768],
      [1024, 768],
      [1280, 720],
      [1440, 900],
      [1920, 1080],
    ]) {
      const p = await fresh(browser, width, height, width < 900);
      const fits = await p.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          [...document.querySelectorAll("main button,header button")].every((el) => {
            const b = el.getBoundingClientRect();
            return (
              !b.width ||
              (b.left >= 0 && b.right <= innerWidth && (innerWidth <= 900 || b.bottom <= innerHeight))
            );
          }),
      );
      check(fits, `布局 ${width} × ${height}`);
      await p.context().close();
    }
    check(!errors.length, "浏览器无未处理错误 " + errors.join(","));
    check(!requests.length, "离线全过程未观察到 HTTP(S) 请求");
    console.log("通过", count, "项");
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
