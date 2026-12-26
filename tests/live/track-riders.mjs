// Watches the owner's live map on a demo (preview) build: sends a test order, then samples where
// the rider pins sit on screen. Shop and home pins stay put; a moving rider pin means live tracking works.
// Usage: SHARE=<share link> node track-riders.mjs <base-url>
import { chromium } from "playwright-core";

const base = process.argv[2];
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome",
  args: ["--enable-unsafe-swiftshader"]
});
const page = await (await browser.newContext({ viewport: { width: 1280, height: 860 } })).newPage();
// Kitchens and robot riders keep real hours, so pin the phone clock to lunchtime in Panskura.
await page.clock.setSystemTime(new Date("2026-12-27T13:00:00+05:30"));
const errors = [];
page.on("pageerror", e => errors.push(e.message.slice(0, 140)));
if (process.env.SHARE) await page.goto(process.env.SHARE, { waitUntil: "domcontentloaded" });
await page.goto(base + "/admin", { waitUntil: "domcontentloaded" });
await page.locator(".live-map .map").waitFor({ timeout: 25000 });
await page.waitForFunction(
  () => !document.querySelector(".live-map .map")?.classList.contains("is-wait"),
  null,
  { timeout: 25000 }
);
console.log("map:", await page.locator(".live-map .map").getAttribute("class"));
await page.locator("button.dock").click();
await page.getByRole("button", { name: "Send a test order" }).click();
await page.waitForTimeout(1500);
const pins = () =>
  page.evaluate(() =>
    [...document.querySelectorAll(".live-map .pin")].map(p => {
      const r = p.getBoundingClientRect();
      return `${p.className.replace("pin ", "")}@${Math.round(r.x)},${Math.round(r.y)}`;
    })
  );
let last = "";
for (let i = 0; i < 12; i++) {
  const now = (await pins()).join(" ");
  console.log(`t+${i * 3}s`, now === last ? "(same)" : now);
  last = now;
  await page.waitForTimeout(3000);
}
console.log(
  "orders:",
  (
    await page
      .locator(".live-list")
      .innerText()
      .catch(() => "")
  )
    .replace(/\s+/g, " ")
    .slice(0, 200)
);
console.log("errors:", errors.length, errors.slice(0, 3).join(" || "));
await browser.close();
