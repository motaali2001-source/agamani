// Draws the app icons, the name for pages and emails, and the share picture, from the shapes in mark.js.
// Usage: CHROME_PATH=/usr/bin/google-chrome node tools/icons.mjs
// Phones keep these files for a week. After changing the drawing, give the files new names, or people go on seeing the old one.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { BRAND, POT, brandShape, potShape } from "../web/src/shared/mark.js";

const root = path.resolve(import.meta.dirname, "../web/public"),
  RED = "#c8102e";
/** size: how much of the tile the pot fills. Android trims maskable icons to a circle, so theirs is smaller. */
const icon = (tile, fill, { round = 23, size = 0.86 } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="${round}" fill="${tile}"/><g transform="translate(50 50) scale(${size}) translate(-45.6 -51.2)">${potShape({ fill })}</g></svg>`;
/** One look for each app: red for customers, dark for restaurants, green for riders, white for the panel. */
const LOOKS = {
  pot: [RED, "#fff"],
  "pot-ink": ["#1b1b1f", "#fff"],
  "pot-leaf": ["#14713a", "#fff"],
  "pot-plain": ["#fff", RED]
};
const brand = (fill, size = "") =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${BRAND.box}"${size}>${brandShape({ fill })}</svg>`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  channel: process.env.CHROME_PATH ? undefined : "chrome",
  args: ["--no-sandbox"]
});
const shoot = async (html, w, h, file, opts = {}) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<style>*{margin:0}body>svg{display:block;width:100vw;height:100vh}</style>${html}`);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(root, file), omitBackground: true, ...opts });
  await page.close();
};
for (const [name, [tile, fill]] of Object.entries(LOOKS)) {
  fs.writeFileSync(path.join(root, `icons/${name}.svg`), icon(tile, fill));
  await shoot(icon(tile, fill), 192, 192, `icons/${name}-192.png`);
  await shoot(icon(tile, fill), 512, 512, `icons/${name}-512.png`);
  await shoot(icon(tile, fill, { round: 0, size: 0.68 }), 512, 512, `icons/${name}-maskable.png`);
  await shoot(icon(tile, fill, { round: 0, size: 0.8 }), 180, 180, `icons/${name}-apple.png`);
}
await shoot(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${POT.box}">${potShape({ wheel: "#fff" })}</svg>`,
  96,
  96,
  "icons/pot-badge.png"
);
fs.writeFileSync(path.join(root, "icons/agamani.svg"), brand(RED, ' width="505" height="100"'));
await shoot(brand(RED), 606, 120, "icons/agamani.png"); // for emails, which can't show drawings
// The demo's stand-in for a payment code. It looks like one, and leads nowhere.
{
  const N = 25,
    corner = (x, y) =>
      [
        [0, 0],
        [N - 7, 0],
        [0, N - 7]
      ].some(([a, b]) => x >= a - 1 && x <= a + 7 && y >= b - 1 && y <= b + 7),
    middle = (x, y) => Math.abs(x - 12) < 5 && Math.abs(y - 12) < 5,
    eye = (x, y) => `<path d="M${x} ${y}h7v7h-7zm1 1v5h5v-5zm1 1h3v3h-3z" fill-rule="evenodd"/>`;
  let seed = 7,
    dots = "";
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      seed = (seed * 16807) % 2147483647;
      if (seed % 100 < 48 && !corner(x, y) && !middle(x, y)) dots += `M${x} ${y}h1v1h-1z`;
    }
  fs.writeFileSync(
    path.join(root, "icons/demo-qr.svg"),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 29 29"><rect x="-2" y="-2" width="29" height="29" fill="#fff"/><g fill="#1b1b1f">${eye(0, 0)}${eye(N - 7, 0)}${eye(0, N - 7)}<path d="${dots}"/></g><g transform="translate(12.5 12.5) scale(.088) translate(-45.6 -51.2)">${potShape({ fill: RED })}</g></svg>`
  );
}
const font = `data:font/woff2;base64,${fs.readFileSync(path.join(root, "fonts/anek.woff2")).toString("base64")}`;
const photo = `data:image/webp;base64,${fs.readFileSync(path.join(root, "food/tall/brass-thali.webp")).toString("base64")}`;
await shoot(
  `<style>@font-face{font-family:Anek;src:url(${font});font-weight:400 800}body{width:1200px;height:630px;background:${RED};color:#fff;font-family:Anek,sans-serif;position:relative;overflow:hidden}i{position:absolute;inset:0 0 0 640px;background:url(${photo}) center/cover;clip-path:ellipse(82% 108% at 88% 50%)}div{position:absolute;left:64px;top:196px}div svg{display:block;width:528px;height:auto}p{font-size:42px;margin:34px 0 0 6px;width:500px;line-height:1.2;font-weight:600}</style><i></i><div>${brand("#fff")}<p>Food from restaurants near you, delivered hot.</p></div>`,
  1200,
  630,
  "share.jpg",
  { type: "jpeg", quality: 84, omitBackground: false }
);
await browser.close();
