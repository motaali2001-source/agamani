// Checks the delivery-pin map on a deployed build, in Chrome and in Safari's engine (WebKit).
// Usage: node pick-map.mjs <base-url> [chromium,webkit]
// Prints text only: whether streets were drawn, pixel variety of the map, and what dragging did.
import { chromium, webkit, devices } from "playwright-core";
import { PNG } from "pngjs";

const base = process.argv[2];
const engines = (process.argv[3] || "chromium,webkit").split(",");

// A blank map is one or two flat colours. A drawn street map has many.
function look(buf) {
  const p = PNG.sync.read(buf);
  const counts = new Map();
  let n = 0,
    s = 0,
    s2 = 0;
  for (let i = 0; i < p.data.length; i += 12) {
    const r = p.data[i],
      g = p.data[i + 1],
      b = p.data[i + 2];
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    counts.set(k, (counts.get(k) || 0) + 1);
    const l = 0.3 * r + 0.59 * g + 0.11 * b;
    s += l;
    s2 += l * l;
    n++;
  }
  const m = s / n;
  const hex = k =>
    "#" + [k >> 8, (k >> 4) & 15, k & 15].map(x => (x * 17).toString(16).padStart(2, "0")).join("");
  const top = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k, c]) => `${hex(k)}:${Math.round((100 * c) / n)}%`);
  return {
    size: `${p.width}x${p.height}`,
    colours: counts.size,
    sd: Math.round(Math.sqrt(Math.max(0, s2 / n - m * m))),
    top: top.join(" ")
  };
}

const flat = s =>
  String(s || "")
    .replace(/\s+/g, " ")
    .trim();

for (const name of engines) {
  const t0 = Date.now();
  const browser =
    name === "webkit"
      ? await webkit.launch()
      : await chromium.launch({
          executablePath: "/usr/bin/google-chrome",
          args: ["--enable-unsafe-swiftshader"]
        });
  const ctx = await browser.newContext({
    ...devices[name === "webkit" ? "iPhone 14" : "Pixel 7"],
    locale: "en-IN",
    timezoneId: "Asia/Kolkata"
  });
  const page = await ctx.newPage();
  const errors = [],
    bad = [],
    hits = { vector: 0, raster: 0 };
  page.on("console", m => m.type() === "error" && errors.push(m.text().slice(0, 140)));
  page.on("pageerror", e => errors.push("page: " + e.message.slice(0, 140)));
  page.on("response", r => {
    const u = r.url();
    if (u.includes("tiles.openfreemap.org")) hits.vector++;
    if (u.includes("tile.openstreetmap.org")) hits.raster++;
    if (r.status() >= 400) bad.push(`${r.status()} ${u.slice(0, 90)}`);
  });
  page.on("requestfailed", r => bad.push(`failed ${r.url().slice(0, 90)} ${r.failure()?.errorText || ""}`));
  try {
    // A protected preview needs its share link opened first; it sets the access cookie.
    if (process.env.SHARE)
      await page.goto(process.env.SHARE, { waitUntil: "domcontentloaded", timeout: 30000 });
    const res = await page.goto(base + "/", { waitUntil: "domcontentloaded", timeout: 30000 });
    console.log(name, "page", res.status());
    const title = page.getByText("Where should it go?");
    if (!(await title.isVisible().catch(() => false)))
      await page.locator("button.where").first().click({ timeout: 20000 });
    await page.waitForFunction(
      () => {
        const m = document.querySelector(".map.pick-map");
        return m && !m.classList.contains("is-wait");
      },
      null,
      { timeout: 25000 }
    );
    const t1 = Date.now();
    await page.waitForTimeout(3500);
    const box = page.locator(".map.pick-map");
    const mode = await box.getAttribute("class");
    const gl = await page.evaluate(() => {
      const c = document.querySelector(".leaflet-gl-layer canvas");
      return c ? `canvas ${c.width}x${c.height}` : "none";
    });
    const attr = await page
      .locator(".leaflet-control-attribution")
      .innerText()
      .catch(() => "none");
    console.log(name, "map ready in", t1 - t0, "ms | class:", mode, "| gl:", gl);
    console.log(name, "attribution:", flat(attr));
    console.log(name, "map pixels:", JSON.stringify(look(await box.screenshot())));
    console.log(name, "zoom buttons:", await page.locator(".map-zoom button").count());
    // Drag the map the way a finger would, then read the place card.
    const b = await box.boundingBox();
    const cx = b.x + b.width / 2,
      cy = b.y + b.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(cx - 8 * i, cy - 6 * i);
    await page.mouse.up();
    await page.waitForTimeout(2500);
    console.log(
      name,
      "after drag:",
      flat(
        await page
          .locator(".pick-place")
          .innerText()
          .catch(() => "")
      ).slice(0, 120)
    );
    console.log(
      name,
      "check:",
      flat(
        await page
          .locator(".pick-check")
          .innerText()
          .catch(() => "none")
      )
    );
    console.log(name, "class after drag:", await box.getAttribute("class"));
    console.log(name, "map pixels after drag:", JSON.stringify(look(await box.screenshot())));
    await page.screenshot({ path: `${name}-picker.png` });
  } catch (e) {
    console.log(name, "FAILED", e.message.split("\n")[0]);
    await page.screenshot({ path: `${name}-fail.png` }).catch(() => {});
    console.log(
      name,
      "body:",
      flat(
        await page
          .locator("body")
          .innerText()
          .catch(() => "")
      ).slice(0, 300)
    );
  }
  console.log(
    name,
    "tiles:",
    JSON.stringify(hits),
    "| errors:",
    errors.length,
    errors.slice(0, 4).join(" || ")
  );
  console.log(name, "bad requests:", bad.length, bad.slice(0, 5).join(" || "));
  await browser.close();
}
