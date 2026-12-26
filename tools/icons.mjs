// Draws the app icons and the share picture from the mark the apps use. Usage: CHROME_PATH=/usr/bin/google-chrome node tools/icons.mjs
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { LETTER, WORD } from "../web/src/shared/mark.js";

const root = path.resolve(import.meta.dirname, "../web/public");
/** size: how much of the tile the letter's own box fills. Android trims maskable icons, so theirs is smaller. */
const icon = (tile, letter, { round = 22, size = 1 } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="${round}" fill="${tile}"/><path transform="translate(50 50) scale(${size}) translate(-50 -50)" fill="${letter}" d="${LETTER.path}"/></svg>`;
const APPS = {
  customer: ["#c8102e", "#fff"],
  restaurant: ["#1b1b1f", "#fff"],
  rider: ["#14713a", "#fff"],
  admin: ["#fff", "#c8102e"]
};

fs.writeFileSync(path.join(root, "icons/icon.svg"), icon(...APPS.customer));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  channel: process.env.CHROME_PATH ? undefined : "chrome",
  args: ["--no-sandbox"]
});
const shoot = async (html, w, h, file, opts = {}) => {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${html}`);
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(root, file), omitBackground: true, ...opts });
  await page.close();
};
for (const [app, colours] of Object.entries(APPS)) {
  await shoot(icon(...colours), 192, 192, `icons/${app}-192.png`);
  await shoot(icon(...colours), 512, 512, `icons/${app}-512.png`);
  await shoot(icon(...colours, { round: 0, size: 0.82 }), 512, 512, `icons/${app}-maskable.png`);
  const apple = app === "customer" ? "icons/apple.png" : `icons/${app}-apple.png`;
  await shoot(icon(...colours, { round: 0, size: 0.94 }), 180, 180, apple);
}
await shoot(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="14 14 72 72"><path fill="#fff" d="${LETTER.path}"/></svg>`,
  96,
  96,
  "icons/badge.png"
);
const font = `data:font/woff2;base64,${fs.readFileSync(path.join(root, "fonts/anek.woff2")).toString("base64")}`;
const photo = `data:image/webp;base64,${fs.readFileSync(path.join(root, "food/tall/brass-thali.webp")).toString("base64")}`;
await shoot(
  `<style>@font-face{font-family:Anek;src:url(${font});font-weight:400 800}body{width:1200px;height:630px;background:#c8102e;color:#fff;font-family:Anek,sans-serif;position:relative;overflow:hidden}i{position:absolute;inset:0 0 0 500px;background:url(${photo}) center/cover;clip-path:ellipse(82% 108% at 88% 50%)}div{position:absolute;left:72px;top:206px}div svg{width:400px;height:auto}p{font-size:40px;margin-top:26px;width:440px;line-height:1.2;font-weight:600}</style><i></i><div><svg viewBox="${WORD.box}"><path fill="#fff" d="${WORD.path}"/></svg><p>Food from restaurants near you, delivered hot.</p></div>`,
  1200,
  630,
  "og.jpg",
  { type: "jpeg", quality: 84, omitBackground: false }
);
await browser.close();
