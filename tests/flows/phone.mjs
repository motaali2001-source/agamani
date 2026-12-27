import assert from "node:assert/strict";
import { chromium } from "playwright-core";
// A phone for the browser tests: a real Chrome that keeps every error it logs. SHOTS=folder saves a picture of every step.

export const PHONE = { width: 390, height: 844 };
export const launch = () =>
  chromium.launch({
    channel: process.env.CHROME_PATH ? undefined : "chrome",
    executablePath: process.env.CHROME_PATH,
    args: ["--no-sandbox"]
  });

/** Opens one app in a fresh browser. Streets and routes come from other sites, so they are left out.
 *  Most tests start past the welcome screen, as if Skip had been pressed; `fresh` starts on it. */
export async function openApp(
  browser,
  base,
  path,
  { size = PHONE, name = path.split("/")[1] || "customer", at, fresh = false } = {}
) {
  const small = size.width < 700,
    context = await browser.newContext({
      viewport: size,
      isMobile: small,
      hasTouch: small,
      deviceScaleFactor: small ? 2 : 1,
      locale: "en-IN",
      timezoneId: "Asia/Kolkata",
      geolocation: { latitude: 22.399, longitude: 87.746 },
      permissions: ["geolocation"]
    }),
    page = await context.newPage(),
    errors = [];
  page.setDefaultTimeout(20000);
  page.on("pageerror", e => errors.push(e.message));
  page.on("console", m => {
    const known = /503|401|ERR_FAILED|Failed to fetch/.test(m.text()); // no database, not signed in yet, or the blocked map
    if (m.type() === "error" && !known) errors.push(m.text());
  });
  await context.route(
    url => !url.href.startsWith(base),
    route => route.abort()
  );
  if (!fresh)
    await context.addInitScript(() => {
      try {
        localStorage.getItem("ag-met") ?? localStorage.setItem("ag-met", "true");
      } catch {} // a page without storage of its own
    });
  if (at) await context.clock.setSystemTime(at); // the phone's clock starts there and then runs as usual
  await page.goto(base + path);
  // A panel that has just closed takes a step back in the browser's history, which would cancel a visit begun in that moment.
  const visit = page.goto.bind(page);
  page.goto = async (...to) => {
    await closed(page, 1500).catch(() => {}); // one that stays open is left behind
    return visit(...to);
  };
  let n = 0;
  return {
    page,
    async shot(step) {
      if (!process.env.SHOTS) return;
      await page.waitForTimeout(650); // let the movement finish
      await page.screenshot({ path: `${process.env.SHOTS}/${name}-${n++}-${step}.png` });
    },
    /** No screen may be wider than the phone. */
    async fits() {
      const [need, have] = await page.evaluate(() => [
        document.documentElement.scrollWidth,
        window.innerWidth
      ]);
      assert.ok(need <= have, `${page.url()} is ${need}px wide on a ${have}px screen`);
    },
    async close() {
      assert.deepEqual(errors, [], "the browser logged errors");
      await context.close();
    }
  };
}
/** Where something is once it has stopped moving. */
async function settled(locator) {
  for (let last = ""; ;) {
    const box = await locator.boundingBox();
    if (box && JSON.stringify(box) === last) return box;
    last = JSON.stringify(box);
    await locator.page().waitForTimeout(120);
  }
}
/** Every panel has closed, and the browser has taken its step back over them. */
export const closed = (page, timeout = 20000) =>
  page.waitForFunction(() => !document.querySelector(".sheet-wrap") && !history.state?.layer, null, {
    timeout
  });

/** Drags a slide-to-confirm handle all the way across. */
export async function slide(page) {
  await page.locator(".sheet-wrap").waitFor({ state: "detached" }); // a closing panel would catch the finger
  const track = await settled(page.locator(".slide")),
    knob = await settled(page.locator(".slide-knob")),
    y = knob.y + knob.height / 2;
  await page.mouse.move(knob.x + 20, y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(knob.x + 20 + ((track.width - 60) * i) / 8, y);
  await page.mouse.up();
}
/** Slides to say "I'm here", and confirms when the phone's location says otherwise. */
export async function arrive(page) {
  await slide(page);
  const sure = page.locator(".sheet-foot .btn-main");
  const asked = await sure.waitFor({ timeout: 1500 }).then(
    () => true,
    () => false
  );
  if (asked) await sure.click();
}
/** The photo a rider takes before each day's work. Browsers in the tests have no camera, so they use a practice one or a file. */
export async function dutyPhoto(page, file) {
  if (file) await page.locator('input[type="file"]').setInputFiles(file);
  else await page.getByRole("button", { name: "Use a practice photo" }).click();
  await page.getByRole("button", { name: "Use this photo" }).click();
}
/** After a failure, a picture of every screen that is still open says more than the error does. */
export async function lastLook(browser) {
  if (!process.env.SHOTS || !browser) return;
  const pages = browser.contexts().flatMap(c => c.pages());
  for (const [i, page] of pages.entries())
    await page.screenshot({ path: `${process.env.SHOTS}/left-open-${i}.png` }).catch(() => {});
}
