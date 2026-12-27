import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { PHONE, arrive, closed, dutyPhoto, lastLook, launch, openApp, slide } from "./phone.mjs";
import { startServer } from "./server.mjs";
import { SAFETY } from "../../lib/core/papers.js";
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
  await page.getByRole("heading", { name: /delivering to you/i }).waitFor();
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
  await page.locator(".saving .btn-main").click(); // the best coupon, one tap away
  await page.getByText(/You saved ₹/).waitFor();
  await page.locator(".tip .chip").nth(1).click();
  await page.locator(".delivery button").last().click(); // it is for somebody else
  await page.getByLabel("Their name").fill("Mita Sen");
  await page.getByLabel("Their mobile number").fill("9830055555");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".delivery").getByText("For Mita Sen").waitFor();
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
  await page.getByRole("button", { name: "Send it to Mita" }).waitFor(); // the PIN goes to whoever opens the door
  await page.locator(".just-placed").waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Message Handi Mahal" }).click();
  await page.getByRole("button", { name: "Less spicy, please" }).click();
  await page.locator(".chat .me", { hasText: "Less spicy, please" }).waitFor();
  await shot("chat");
  await page.locator(".sheet-close").click();
  for (const step of [/cook/i, /way|door/i])
    await page.locator(".status").getByText(step).first().waitFor({ timeout: 90000 });
  await shot("on-the-way");
  await fits();
  await page.getByRole("heading", { name: "Delivered" }).waitFor({ timeout: 150000 }); // the demo needs about 90 seconds
  await page.locator(".sheet").getByRole("radio", { name: "5 stars" }).first().click();
  await shot("rating");
  await page.getByRole("button", { name: "Send rating" }).click();
  await closed(page);
  // The same meal again, from the list of past orders and from the home screen.
  await page.goto(`${site.base}/orders`);
  await page.locator(".past-rated").waitFor();
  await shot("orders");
  await page.locator(".past").getByRole("button", { name: "Reorder" }).click();
  await page.waitForURL(/\/cart/);
  await page.locator(".line", { hasText: "Mutton Biryani" }).waitFor();
  await page.goto(site.base);
  await page.locator(".again", { hasText: "Handi Mahal" }).waitFor();
  await close();
});

test("the first visit opens on a welcome: swipe, sign in or skip, and logging out comes back to it", async () => {
  const { page, shot, fits, close } = await open("/", { fresh: true, name: "welcome" }),
    welcome = page.locator(".welcome"),
    banners = page.locator(".w-slide:not([aria-hidden])");
  await welcome.waitFor();
  assert.equal(await page.locator(".tabs").count(), 0, "nothing else is on the screen");
  await shot("first");
  await fits();
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    await page.waitForFunction(() => document.querySelectorAll(".w-slide:not([aria-hidden])").length === 1);
    seen.add(await banners.locator("h2").innerText());
    await page.locator(".w-rail").evaluate((el, i) => el.scrollTo({ left: (i + 1) * el.clientWidth }), i);
    await page.waitForTimeout(500);
  }
  assert.ok(seen.size >= 4, `different banners: ${[...seen]}`);
  assert.ok([...seen].includes("Pay by UPI, card or cash."), "the ways to pay that are switched on here");
  // By email and back to a number, without losing the way.
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.getByLabel("Email address").waitFor();
  await page.getByRole("button", { name: "Continue with mobile number" }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click(); // nothing typed yet: the cursor goes to the box
  assert.equal(await page.evaluate(() => document.activeElement.type), "tel");
  await page.getByLabel("Mobile number").fill("98300 12345");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.locator(".code input").fill(digits(await page.locator(".w-panel .strip b").innerText()));
  await page.getByLabel("Your name").fill("Rina Sen");
  await shot("name");
  await page.getByRole("button", { name: "Start ordering" }).click();
  await page.getByRole("heading", { name: /delivering to you/i }).waitFor();
  assert.equal(await page.locator(".tabs .tab").count(), 4, "everything is there after signing in");
  await page.reload();
  await page.getByRole("heading", { name: /delivering to you/i }).waitFor(); // and stays there
  await page.goto(`${site.base}/account`);
  await page.getByText("Log out", { exact: true }).first().click();
  await page.locator(".sheet-foot .btn-main").click();
  await welcome.waitFor();
  await page.getByRole("button", { name: "Skip" }).click();
  await page.getByRole("heading", { name: /delivering to you/i }).waitFor();
  await page.reload();
  await page.getByRole("heading", { name: /delivering to you/i }).waitFor(); // Skip is remembered
  await close();
  const shared = await open("/r/handi-mahal", { fresh: true, name: "shared-link" });
  await shared.page.locator(".dish").first().waitFor(); // a link from a friend opens the menu, not the welcome
  await shared.close();
});

test("the home list turns to one food, to a price, and back", async () => {
  const { page, shot, close } = await open("/");
  await page.locator(".food", { hasText: "Pizza" }).click();
  await page.getByRole("heading", { name: /for pizza/i }).waitFor();
  assert.match(await page.locator(".place-card figcaption").first().innerText(), /pizza/i);
  await shot("pizza");
  await page.evaluate(() => history.back());
  await page.getByRole("heading", { name: /delivering to you/i }).waitFor();
  await page.getByRole("button", { name: "Rating 4.0+" }).click();
  await page.locator(".place-card").first().waitFor();
  await page.locator(".tabs a", { hasText: "Under ₹250" }).click();
  await page.locator(".place-dishes .dish-card").first().waitFor();
  await shot("under");
  await page.locator('.dish-card .add-btn[aria-label^="Add "]').first().click(); // one without options goes straight in
  await page.locator(".cart-bar").waitFor();
  await page.goto(`${site.base}/offers`);
  await page.getByRole("button", { name: "Use this offer" }).first().click();
  await page.waitForURL(/\/cart/);
  await close();
});
test("prices stay hidden while guests choose, and show in the cart", async () => {
  const { page, shot, close } = await open("/r/roshni-dhaba"),
    menu = () => page.locator(".menu-list").innerText();
  await page.locator(".dish").first().waitFor();
  assert.match(await menu(), /₹/);
  await page.getByRole("button", { name: "More", exact: true }).click();
  await page.getByText("Hide prices for guests").click();
  await closed(page);
  assert.doesNotMatch(await menu(), /₹/);
  await shot("no-prices");
  await page.locator('.dish .add-btn[aria-label^="Add "]').first().click();
  assert.doesNotMatch(await page.locator(".cart-bar").innerText(), /₹/);
  await page.locator(".cart-bar").click();
  assert.match(await page.locator(".line").first().innerText(), /₹/);
  await close();
});

test("every dish can be added, also on a small phone and with many choices", async () => {
  const { page, close } = await open("/r/handi-mahal", { size: { width: 360, height: 640 } }),
    out = [];
  await page.locator(".dish").first().waitFor();
  for (let i = 0; i < (await page.locator(".dish .add-btn:not([disabled])").count()); i++) {
    await page.locator(".dish .add-btn:not([disabled])").nth(i).click();
    const add = page.locator(".item-foot .btn");
    if (
      !(await add.waitFor({ timeout: 1200 }).then(
        () => true,
        () => false
      ))
    )
      continue; // a plain dish goes straight in
    await page.waitForTimeout(450); // the panel has slid up
    const { y, height } = await add.boundingBox();
    if (y + height > 640) out.push(await page.locator(".item-sheet h2").first().innerText());
    await page.keyboard.press("Escape");
    await closed(page);
  }
  assert.deepEqual(out, [], "the Add button is off the screen");
  await close();
});

test("a dish with choices can be repeated, and a menu says what is made when", async () => {
  const { page, shot, close } = await open("/r/handi-mahal"),
    dish = page.locator(".dish", { hasText: "Mutton Biryani" }).first();
  await dish.locator(".add-btn").click();
  await page.locator(".sizes label", { hasText: "Family" }).click();
  await page.locator(".item-foot .btn").click();
  await dish.locator(".stepper button").last().click();
  await page.getByText("Family (serves 4)").last().waitFor();
  await shot("repeat");
  await page.getByRole("button", { name: "Repeat last" }).click();
  await page.locator(".cart-bar", { hasText: "2 items" }).waitFor();
  await page.goto(`${site.base}/r/green-leaf-kitchen`); // at one o'clock, breakfast is over
  const morning = page.locator(".dish", { hasText: "Served 7 am to 12 pm" }).first();
  await morning.locator(".sold", { hasText: "Not now" }).waitFor();
  await shot("served");
  await close();
});

test("a restaurant takes an order, cooks it and looks after its menu", async () => {
  const { page, shot, fits, close } = await open("/restaurant");
  await page.getByText("Switch app").click();
  await page.locator(".dock-acts .btn").first().click();
  await page.locator(".incoming").waitFor();
  await shot("incoming");
  await page.getByRole("button", { name: "Accept order" }).click();
  await page.getByRole("button", { name: "Food is packed" }).first().waitFor();
  await shot("ticket");
  await fits();
  await page.getByRole("button", { name: "Food is packed" }).first().click();
  for (const tab of ["Menu", "Grow", "Money", "Shop"]) {
    await page.locator(".tabs button", { hasText: tab }).click();
    await page.waitForTimeout(700);
    await shot(tab.toLowerCase());
    await fits();
  }
  await page.locator(".tabs button", { hasText: "Menu" }).click();
  await page.locator(".dish-row > button").first().click();
  await page.getByLabel("Dish name").fill("Test Dish");
  await shot("edit");
  await page.getByRole("button", { name: "Save dish" }).click();
  await page.locator(".dish-row", { hasText: "Test Dish" }).waitFor();
  await close();
});
test("a restaurant pauses, adds a list of dishes and changes many prices at once", async () => {
  const { page, shot, close } = await open("/restaurant");
  await page.locator(".tile", { hasText: "Pause" }).click();
  await page.getByRole("button", { name: /30 minutes/ }).click();
  await page.locator(".tile", { hasText: "Open again" }).waitFor();
  await shot("paused");
  await page.locator(".tile", { hasText: "Open again" }).click();
  await page.locator(".tile", { hasText: "Pause" }).waitFor();
  await page.goto(`${site.base}/restaurant/menu`);
  await page.locator(".tile", { hasText: "Add a list" }).click();
  await page.locator(".sheet textarea").fill("Winter\nNolen gur payesh 90\nPatishapta, 60, Winter, egg");
  await page.getByRole("button", { name: "Check 2 dishes" }).click();
  await shot("list");
  await page.getByRole("button", { name: "Add 2 dishes" }).click();
  await closed(page);
  await page.locator(".dish-row", { hasText: "Nolen gur payesh" }).waitFor();
  const price = async () =>
    Number(digits(await page.locator(".dish-row", { hasText: "Nolen gur payesh" }).innerText()));
  assert.equal(await price(), 90);
  await page.locator(".tile", { hasText: "Choose many" }).click();
  await page.locator(".dish-row button", { hasText: "Nolen gur payesh" }).click();
  await page.getByRole("button", { name: "Change price" }).click();
  await shot("many");
  await page.locator(".sheet-foot .btn").last().click();
  await closed(page);
  assert.notEqual(await price(), 90);
  await close();
});

test("a rider collects an order with the code and hands it over with the PIN", async () => {
  const { page, shot, fits, close } = await open("/rider"),
    ride = () => page.waitForTimeout(17000); // the demo's scooter needs a moment to get there
  await shot("off-duty");
  await slide(page);
  await dutyPhoto(page); // a new photo before each day's work
  await page.locator(".ask").waitFor({ timeout: 60000 });
  await shot("offer");
  await page.locator(".ask-acts .btn").last().click();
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

test("a new rider sends papers, the owner checks each one, and only then can they ride", async () => {
  const { page, shot, close } = await open("/rider"),
    wait = () => closed(page);
  // Sign out of the practice rider, and join as somebody new.
  await page.evaluate(() => localStorage.setItem("ag-demo-jar", JSON.stringify({ ag_rider: "nobody" })));
  await page.reload();
  await page.getByRole("button", { name: "Start riding" }).click();
  await page.getByLabel("Full name, as on your ID").fill("Nitai Das");
  await page.getByLabel("Mobile number").fill("9830011223");
  await page.getByLabel("Choose a password").fill("longenough1");
  await page.locator(".chip", { hasText: "Bicycle" }).click();
  await page.locator(".agree input").check();
  await page.getByRole("button", { name: "Make my account" }).click();
  await shot("steps");
  const picture = async side => {
    await page.locator(".side", { hasText: side }).click();
    await page.getByRole("button", { name: "Use a practice photo" }).click();
    await page.getByRole("button", { name: "Use this photo" }).click();
    await page.locator(".side.has", { hasText: side }).waitFor();
  };
  await page.locator(".row", { hasText: "Your photo" }).click();
  await picture("Your face");
  await page.getByRole("button", { name: "Send to be checked" }).click();
  await wait();
  await page.locator(".row", { hasText: "Identity proof" }).click();
  await page.locator(".sheet .chip", { hasText: "Voter ID" }).click();
  await picture("Front");
  await picture("Back");
  await page.getByLabel("Last four characters of the number").fill("4F2K");
  await shot("identity");
  await page.getByRole("button", { name: "Send to be checked" }).click();
  await wait();
  await page.locator(".row", { hasText: "Your details" }).click();
  await page.getByLabel("Date of birth").fill("1999-04-12");
  await page.getByLabel("Home address").fill("12 Library Road, Panskura");
  await page.getByLabel("Someone we can call if you need help").fill("Gour Das");
  await page.getByLabel("Their mobile number").fill("9830044556");
  await page.locator(".sheet-foot .btn").last().click();
  await wait();
  await page.locator(".row", { hasText: "Safety test" }).click();
  await page.getByRole("button", { name: "Start the test" }).click();
  for (const { options, right } of SAFETY) {
    await page.getByRole("radio", { name: options[right] }).click();
    await page.locator(".sheet-foot .btn-main").click();
  }
  await wait();
  await shot("sent");
  // The owner's panel: approving is only possible once every paper has been.
  await page.goto(`${site.base}/admin/checks`);
  await page.locator(".person-row", { hasText: "Nitai Das" }).click();
  await page.locator(".tile", { hasText: "Approve" }).waitFor();
  assert.ok(await page.locator(".tile", { hasText: "Approve" }).isDisabled(), "papers come first");
  await shot("checks");
  for (let left = 2; left; left--) {
    await page.locator(".paper .btn-leaf").first().click();
    await page.waitForFunction(n => document.querySelectorAll(".paper .btn-leaf").length < n, left);
  }
  await page.locator(".tile", { hasText: "Approve" }).click();
  const sure = page.locator(".sheet-foot .btn-main");
  if (await sure.isVisible().catch(() => false)) await sure.click();
  await page.locator(".tag", { hasText: "Approved" }).first().waitFor();
  await shot("approved");
  await page.goto(`${site.base}/rider`);
  await page.getByText("Ready to ride?").waitFor();
  await close();
});

for (const size of [PHONE, { width: 1360, height: 860 }])
  test(`the owner's panel works at ${size.width}px`, async () => {
    const { page, shot, fits, close } = await open("/admin", { size }),
      places = [
        "",
        "orders",
        "restaurants",
        "restaurants/r_handi",
        "riders",
        "riders/d_new",
        "checks",
        "customers",
        "customers/u_1",
        "money",
        "grow",
        "reports",
        "help",
        "reviews",
        "settings",
        "team",
        "activity"
      ];
    for (const place of places) {
      await page.goto(`${site.base}/admin/${place}`);
      await page.locator("main h1").first().waitFor();
      await page.waitForTimeout(700);
      await shot(`${size.width}-${place.replace("/", "-") || "today"}`);
      await fits();
    }
    await page.goto(`${site.base}/admin/orders`);
    await page.locator(".order-row").first().click();
    await page.locator(".sheet").getByText("Delivered").first().waitFor();
    await shot(`${size.width}-order`);
    await close();
  });

test("a team member signs in and sees only their part of the panel", async () => {
  const { page, shot, close } = await open("/admin/team");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByLabel("Name").fill("Mou Pal");
  await page.getByLabel("Email").fill("mou@example.com");
  await page.getByRole("radio", { name: /Support/ }).click();
  await page.getByRole("button", { name: "Add and make a password" }).click();
  await page.locator(".new-pass dd").last().waitFor();
  const [email, password] = await page.locator(".new-pass dd").allInnerTexts();
  await shot("password");
  const made = page.locator(".sheet-wrap", { has: page.locator(".new-pass") }); // the form may still be sliding away
  await made.locator(".sheet-foot .btn").click();
  await closed(page);
  await page.goto(`${site.base}/admin/settings`);
  await page.locator(".row", { hasText: "Sign out" }).click();
  const sure = page.locator(".sheet-foot .btn-main");
  if (await sure.isVisible().catch(() => false)) await sure.click();
  await page.getByRole("radio", { name: "Team" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.locator(".tabs button", { hasText: "More" }).click();
  await shot("support");
  const parts = await page.locator(".sheet").innerText();
  assert.match(parts, /Customers/);
  assert.match(parts, /Help/);
  for (const hidden of ["Money", "Team", "Riders", "Growth"]) assert.doesNotMatch(parts, new RegExp(hidden));
  await close();
});

test("every page fits every screen, from a small phone to a desk", async () => {
  const pages = [
    "/",
    "/r/the-thali-company",
    "/search",
    "/under",
    "/c/quick",
    "/orders",
    "/account",
    "/cart",
    "/offers",
    "/plus",
    "/decide",
    "/updates",
    "/restaurant",
    "/restaurant/menu",
    "/restaurant/shop",
    "/rider",
    "/rider/money",
    "/admin"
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
  await page.getByRole("button", { name: "Filters", exact: true }).click();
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

test("the owner stops every order from the first page, starts them again, and a setup step opens its settings", async () => {
  const { page, shot, close } = await open("/admin"),
    taking = page.getByRole("switch", { name: "Taking orders" });
  await taking.click();
  await page.getByRole("button", { name: "Stop orders" }).click();
  await page.getByText("Orders are stopped").waitFor();
  await closed(page);
  await shot("stopped");
  await taking.click();
  await page.getByText("Open for orders").waitFor();
  await page.goto(`${site.base}/admin/settings`);
  await page
    .locator(".go-live li", { hasText: "Support phone" })
    .getByRole("button", { name: "Fill in" })
    .click();
  await page.getByLabel("Support phone").fill("9800000000");
  await page.locator(".save-bar").getByRole("button", { name: "Save" }).click();
  await page.locator(".go-live li", { hasText: "Support phone" }).waitFor({ state: "detached" });
  await shot("one-step-done");
  await close();
});
