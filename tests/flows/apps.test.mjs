import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PHONE, arrive, lastLook, launch, openApp, slide } from "./phone.mjs";
import { startServer } from "./server.mjs";
// Uses the built site the way people do: orders food, cooks it, rides it over and checks the owner's panel.
// Without a database the site runs its own demo, so nothing has to be set up.

process.env.VERCEL = "1";
let site, browser;
before(async () => {
  site = await startServer();
  browser = await launch();
});
after(async () => {
  await lastLook(browser);
  await browser?.close();
  await site?.stop();
});
// The demo runs in the phone, on the phone's clock. 1 pm in India today keeps every sample kitchen open, whenever the tests run.
const IST = 330 * 60000,
  DAY = 86400000,
  LUNCH = Math.floor((Date.now() + IST) / DAY) * DAY - IST + 13 * 3600000;
const open = (path, options) => openApp(browser, site.base, path, { at: LUNCH, ...options });
const digits = text => text.replace(/\D/g, "");
/** What the demo has stored for the order this rider is carrying. */
const carried = page =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith("ag-demo-data"));
    const o = JSON.parse(localStorage.getItem(key)).orders.find(
      x => x.did === "d_me" && x.status !== "delivered"
    );
    return { pickup: o.data.pickup, pin: o.data.pin };
  });

test("a customer finds food, orders it, follows it home and rates it", async () => {
  const { page, shot, fits, close } = await open("/");
  await page.getByRole("heading", { name: /deliver to/ }).waitFor();
  await shot("home");
  await fits();
  await page.locator(".seek-main").click();
  await page.locator('input[type="search"]').fill("biriyani"); // spelt the way people type it
  await page.getByText("Biryani").first().waitFor();
  await shot("search");
  await page.goto(`${site.base}/r/handi-mahal`);
  await page.locator(".dish").nth(1).locator(".add-btn").click();
  await shot("dish");
  await page.locator(".item-foot .btn").click();
  await page.locator(".cart-bar").click();
  await page.locator(".tip .chip").nth(1).click();
  await shot("cart");
  await fits();
  await page.locator(".checkout-pay .btn").click();
  await page.locator(".sign input").fill("9830012345");
  await page.locator(".sign .btn").first().click();
  await page.locator(".code input").fill(digits(await page.locator(".sign .strip b").innerText()));
  await page.locator('.sign input[autocomplete="name"]').fill("Rina Sen");
  await page.locator(".sign .btn").first().click();
  await page.getByLabel("House, floor, building").fill("Flat 3B, Lake View");
  await shot("address");
  await page.getByRole("button", { name: "Save and deliver here" }).click();
  await page.locator(".checkout-pay .btn:not([disabled])").click();
  await page.waitForURL(/\/order\//);
  await shot("placed");
  for (const step of [/cook/i, /way|door/i])
    await page.locator(".status").getByText(step).first().waitFor({ timeout: 90000 });
  await shot("on-the-way");
  await fits();
  await page.getByText("Delivered").first().waitFor({ timeout: 150000 }); // the demo needs about 90 seconds
  await page.getByRole("radio", { name: "5 stars" }).first().click();
  await shot("rating");
  await close();
});

test("a restaurant takes an order, cooks it and looks after its menu", async () => {
  const { page, shot, fits, close } = await open("/restaurant");
  await page.getByText("Switch app").click();
  await page.locator(".dock-acts .btn").first().click();
  await page.locator(".incoming").waitFor();
  await shot("incoming");
  await page.locator(".accept").click();
  await page.getByRole("button", { name: "Food is packed" }).first().waitFor();
  await shot("ticket");
  await fits();
  await page.getByRole("button", { name: "Food is packed" }).first().click();
  for (const tab of ["Menu", "Numbers", "Shop"]) {
    await page.locator(".tabs button", { hasText: tab }).click();
    await page.waitForTimeout(700);
    await shot(tab.toLowerCase());
    await fits();
  }
  await page.locator(".tabs button", { hasText: "Menu" }).click();
  await page.locator(".stock-row > button").first().click();
  const name = page.getByLabel("Dish name");
  await name.fill("Test Dish");
  await shot("edit");
  await page.getByRole("button", { name: "Save dish" }).click();
  await page.locator(".stock-row", { hasText: "Test Dish" }).waitFor();
  await close();
});

test("a rider collects an order with the code and hands it over with the PIN", async () => {
  const { page, shot, fits, close } = await open("/rider"),
    ride = () => page.waitForTimeout(17000); // the demo's scooter needs a moment to get there
  await shot("off-duty");
  await slide(page);
  await page.locator(".ask").waitFor({ timeout: 60000 });
  await shot("offer");
  await page.locator(".ask-acts .btn-main").click();
  await page.locator(".trip").waitFor();
  await shot("to-shop");
  await ride();
  await arrive(page);
  const { pickup, pin } = await carried(page);
  await page.locator(".trip-info.go").waitFor({ timeout: 60000 }); // the kitchen has packed it
  await page.locator(".code input").fill("0000" === pickup ? "1111" : "0000");
  await page.getByText("That isn't the code").waitFor();
  await page.locator(".code input").fill(pickup);
  await page.getByText("Now take it to").waitFor();
  await shot("to-door");
  await ride();
  await arrive(page);
  await page.locator(".cash-box button").first().click();
  await page.locator(".code input").fill(pin);
  await shot("at-door");
  await slide(page);
  await page.locator(".trip").waitFor({ state: "detached" });
  await shot("done");
  await page.goto(`${site.base}/rider/money`);
  await page.waitForTimeout(800);
  await shot("money");
  await fits();
  await close();
});

for (const size of [PHONE, { width: 1360, height: 860 }])
  test(`the owner's panel works at ${size.width}px`, async () => {
    const { page, shot, fits, close } = await open("/admin", { size }),
      places = [
        "",
        "orders",
        "restaurants",
        "riders",
        "money",
        "reports",
        "customers",
        "offers",
        "help",
        "reviews",
        "settings"
      ];
    for (const place of places) {
      await page.goto(`${site.base}/admin/${place}`);
      await page.locator("main h1").waitFor();
      await page.waitForTimeout(500);
      await shot(`${size.width}-${place || "live"}`);
      await fits();
    }
    await page.goto(`${site.base}/admin/orders`);
    await page.locator(".order-row").first().click();
    await page.locator(".detail").waitFor();
    await shot(`${size.width}-order`);
    await close();
  });

test("every page fits every screen, from a small phone to a desk", async () => {
  const pages = [
    "/",
    "/r/shiuli-rannaghar",
    "/search",
    "/cart",
    "/offers",
    "/plus",
    "/decide",
    "/restaurant/menu",
    "/rider/money"
  ].concat(["/terms", "/privacy", "/refunds", "/credits", "/delete-account", "/no-such-page"]);
  for (const width of [320, 768, 1440]) {
    const { page, shot, fits, close } = await open("/", { size: { width, height: 800 } });
    for (const path of pages) {
      assert.equal((await page.goto(site.base + path)).status(), 200, path);
      await page.waitForTimeout(350);
      await shot(`${width}${path.replaceAll("/", "-")}`);
      await fits();
    }
    await close();
  }
});
test("the phone's back button closes panels first, then leaves the screen", async () => {
  const { page, close } = await open("/"),
    back = async () => {
      await page.evaluate(() => history.back());
      await page.waitForTimeout(700);
    },
    panels = () => page.locator(".sheet-wrap").count(),
    where = () => new URL(page.url()).pathname;
  await page.locator(".place-card a, .place-card button").first().click();
  await page.waitForURL(/\/r\//);
  const place = where();
  await page.locator(".dish-photo").first().click();
  await page.locator(".item-foot").waitFor();
  await back();
  assert.deepEqual([await panels(), where()], [0, place], "the first press closes the dish");
  await back();
  assert.deepEqual([await panels(), where()], [0, "/"], "the next press goes home");
  await page.getByRole("button", { name: "Sort", exact: true }).click();
  await page.locator(".sheet").waitFor();
  await page.locator(".sheet-close").click();
  await page.waitForTimeout(700);
  await page.locator(".where").click();
  await page.locator(".sheet").waitFor();
  await back();
  assert.deepEqual([await panels(), where()], [0, "/"], "closing by hand leaves nothing behind");
  await close();
});
test("addresses that belong to nothing say so", async () => {
  const lost = await fetch(`${site.base}/restaurants`);
  assert.equal(lost.status, 404);
  assert.match(await lost.text(), /That page isn't here/);
});
