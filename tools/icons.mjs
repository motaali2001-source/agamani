// Draws the app icons and the share picture from the same flower the apps use. Usage: node tools/icons.mjs PLAYWRIGHT_DIR
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(path.resolve(process.argv[2] || ".") + "/"),
  { chromium } = require("playwright");
const root = path.resolve(import.meta.dirname, "../web/public"),
  PETAL =
    "M0-5.2C-5.4-9.6-6.6-17.4-2.4-23.4c1-1.4 2.2-1.5 2.9-.1.6 1.2 1.7 1 2.6-.2 5.2 5.6 4.4 14-3.1 18.5Z";
const flower = (petal, heart, size) =>
  `<g transform="translate(256 256) scale(${size})">${Array.from({ length: 6 }, (_, i) => `<path d="${PETAL}" transform="rotate(${i * 60})" fill="${petal}"/>`).join("")}<circle r="4.6" fill="${heart}"/></g>`;
const icon = (bg, petal, heart, { round = 112, size = 8 } = {}) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${round}" fill="${bg}"/>${flower(petal, heart, size)}</svg>`;
const APPS = {
  customer: ["#0a1128", "#f4602c", "#ecd6a6"],
  restaurant: ["#d63c0f", "#ffffff", "#0a1128"],
  rider: ["#14713a", "#ffffff", "#ecd6a6"],
  admin: ["#ecd6a6", "#0a1128", "#d63c0f"]
};

fs.writeFileSync(path.join(root, "icons/icon.svg"), icon(...APPS.customer));
const browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox"] });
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
  await shoot(icon(...colours, { round: 0, size: 6.4 }), 512, 512, `icons/${app}-maskable.png`); // Android trims this one to its own shape
  await shoot(
    icon(...colours, { round: 0, size: 7.4 }),
    180,
    180,
    app === "customer" ? "icons/apple.png" : `icons/${app}-apple.png`
  );
}
await shoot(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${flower("#fff", "#fff", 9)}</svg>`,
  96,
  96,
  "icons/badge.png"
);
const photo = `data:image/webp;base64,${fs.readFileSync(path.join(root, "food/hero-thali.webp")).toString("base64")}`,
  font = `data:font/woff2;base64,${fs.readFileSync(path.resolve(import.meta.dirname, "../node_modules/@fontsource-variable/anek-latin/files/anek-latin-latin-wdth-normal.woff2")).toString("base64")}`;
await shoot(
  `<style>@font-face{font-family:A;src:url(${font});font-weight:100 800;font-stretch:75% 125%}body{width:1200px;height:630px;background:#0a1128 url(${photo}) right -56px center/1200px;font-family:A;color:#fff;position:relative}body::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,#0a1128 12%,rgb(10 17 40/.6) 44%,transparent 60%)}div{position:absolute;z-index:1;left:70px;top:150px}h1{font-size:100px;font-weight:720;font-stretch:122%;letter-spacing:-.03em;line-height:1}p{font-size:34px;color:#ecd6a6;margin-top:22px;max-width:500px;line-height:1.25}div svg{width:96px;height:96px;margin:0 0 18px -8px}</style><div><svg viewBox="0 0 512 512">${flower("#f4602c", "#ecd6a6", 9)}</svg><h1>Agamani</h1><p>Food from kitchens near you, tracked to your door.</p></div>`,
  1200,
  630,
  "og.jpg",
  { type: "jpeg", quality: 82, omitBackground: false }
);
await browser.close();
