import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { arrive, closed, dutyPhoto, lastLook, launch, openApp, slide } from "./phone.mjs";
import { startServer } from "./server.mjs";
// The first day of business on the real server: four people, four browsers, one order. Data is kept in memory,
// or in Postgres when DATABASE_URL points at a throwaway database.

Object.assign(process.env, { ADMIN_PASSWORD: "owner password", OTP_TEST_MODE: "1" });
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
const open = (path, name) => openApp(browser, site.base, path, { name: `live-${name}` });
/** The new password, shown once. */
const secret = async page => {
  await page.locator(".new-pass dd").last().waitFor();
  const [phone, password] = await page.locator(".new-pass dd").allInnerTexts();
  await page.getByRole("button", { name: "Done" }).click();
  await closed(page);
  return { phone, password };
};
const signIn = async (page, { phone, password }) => {
  await page.getByRole("button", { name: "Sign in" }).first().click();
  await page.getByLabel("Mobile number").fill(phone);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.locator('.sheet button[type="submit"]').click();
};

test("the welcome screen promises only what this site has switched on", async () => {
  const { page, close } = await openApp(browser, site.base, "/", { name: "live-welcome", fresh: true });
  await page.locator(".welcome").waitFor();
  const titles = await page.locator(".w-slide h2").allInnerTexts();
  assert.ok(titles.includes("Pay cash at your door."), "there are no Razorpay keys here");
  assert.equal(await page.getByText("Continue with Google").count(), 0, "and none for Google");
  await close();
});

test("a real kitchen, a real rider and a first order on the live server", async () => {
  // The owner signs in, adds a kitchen and a rider, and passes on their passwords.
  const owner = await open("/admin", "owner");
  await owner.page.getByLabel("Password").fill("wrong");
  await owner.page.getByRole("button", { name: "Sign in" }).click();
  await owner.page.getByText("That password isn't right.").waitFor();
  await owner.page.getByLabel("Password").fill("owner password");
  await owner.page.getByRole("button", { name: "Sign in" }).click();
  await owner.page.locator(".tabs button", { hasText: "Restaurants" }).click();
  await owner.page.getByRole("button", { name: "Add", exact: true }).click();
  await owner.page.getByLabel("Restaurant name").fill("Ma Tara Kitchen");
  await owner.page.getByLabel("Owner", { exact: true }).fill("Bela Jana");
  await owner.page.getByLabel("Mobile", { exact: true }).fill("9700000001");
  await owner.page.getByLabel("FSSAI number").fill("12345678901234");
  await owner.page.getByLabel("Area", { exact: true }).fill("Station Road");
  await owner.shot("add-kitchen");
  await owner.page.getByRole("button", { name: "Add restaurant" }).click();
  const kitchenKey = await secret(owner.page);
  await owner.page.locator(".tabs button", { hasText: "Riders" }).click();
  await owner.page.getByRole("button", { name: "Add", exact: true }).click();
  await owner.page.getByLabel("Full name").fill("Sona Roy");
  await owner.page.getByLabel("Mobile", { exact: true }).fill("9600000001");
  await owner.page.locator(".chip", { hasText: "Bicycle" }).click();
  await owner.page.getByText("I have seen their papers myself").click();
  await owner.page.getByRole("button", { name: "Add rider" }).click();
  const riderKey = await secret(owner.page);

  // The kitchen signs in and puts a dish on its menu, with a photo.
  const kitchen = await open("/restaurant", "kitchen");
  await kitchen.shot("welcome");
  await signIn(kitchen.page, kitchenKey);
  await kitchen.page.locator(".tabs button", { hasText: "Menu" }).click();
  await kitchen.page.getByRole("button", { name: "Add your first dish" }).click();
  await kitchen.page.locator('input[type="file"]').setInputFiles("web/public/food/kosha-mangsho.webp");
  await kitchen.page.locator('.photo-pick img[src^="/api/photo/"]').waitFor();
  await kitchen.page.getByLabel("Dish name").fill("Kosha Mangsho");
  await kitchen.page.getByRole("radio", { name: "Non-veg" }).click();
  await kitchen.page.getByLabel("Price", { exact: true }).fill("289");
  await kitchen.shot("dish");
  await kitchen.page.getByRole("button", { name: "Save dish" }).click();
  await kitchen.page.locator(".dish-row", { hasText: "Kosha Mangsho" }).waitFor();
  await kitchen.page.locator(".tabs button", { hasText: "Shop" }).click();
  await kitchen.page.getByText("Opening hours").click();
  await kitchen.shot("hours");
  await kitchen.page.evaluate(() =>
    fetch("/api/shop/profile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hours: Array(7).fill([[0, 1440]]) }) // open at any hour the tests run
    })
  );
  await kitchen.page.goto(`${site.base}/restaurant`);

  // A customer finds the new dish, signs in with a code and orders it.
  const customer = await open("/search", "customer");
  await customer.page.locator('input[type="search"]').fill("kosa mangso");
  await customer.page.getByText("Ma Tara Kitchen").first().click();
  await customer.page.locator(".dish .add-btn").first().click();
  await customer.page.locator(".cart-bar").click();
  await customer.page.locator(".checkout-pay .btn").click();
  await customer.page.locator(".sign input").fill("9830012345");
  await customer.page.locator(".sign .btn").first().click();
  const code = (await customer.page.locator(".sign .strip b").innerText()).replace(/\D/g, "");
  await customer.page.locator(".code input").fill(code);
  await customer.page.locator('.sign input[autocomplete="name"]').fill("Rina Sen");
  await customer.page.locator(".sign .btn").first().click();
  await customer.page.getByLabel("House, floor, building").fill("Flat 3B, Lake View");
  await customer.page.getByRole("button", { name: "Save and deliver here" }).click();
  await customer.shot("cart");
  await customer.page.locator(".checkout-pay .btn:not([disabled])").click();
  await customer.page.waitForURL(/\/order\//);
  await customer.page.goto(`${site.base}/orders`); // while the kitchen hasn't answered yet
  await customer.page.getByRole("button", { name: "Track order" }).click();
  await customer.page.waitForURL(/\/order\//);

  // The rider goes on duty; the kitchen's phone rings and it accepts.
  const rider = await open("/rider", "rider");
  await signIn(rider.page, riderKey);
  await rider.page.locator(".slide-knob").waitFor();
  await slide(rider.page);
  await dutyPhoto(rider.page, "web/public/food/idli.webp");
  await rider.page.getByText("Looking for orders").waitFor();
  for (let i = 0; i < 2; i++) await kitchen.page.getByRole("button", { name: "Five minutes less" }).click(); // soon, so a rider is looked for at once
  await kitchen.page.getByRole("button", { name: "Accept order" }).click();
  await customer.page.locator(".status").getByText("Your food is being cooked").waitFor();

  // The rider takes it, shows up, and needs the code from the kitchen's ticket.
  await rider.page.locator(".ask-acts .btn").last().click({ timeout: 60000 });
  await rider.page.locator(".trip").waitFor();
  await rider.shot("trip");
  await arrive(rider.page);
  await kitchen.page.getByRole("button", { name: "Food is packed" }).click();
  await kitchen.page.locator(".lanes button", { hasText: "Packed" }).click();
  const pickup = (await kitchen.page.locator(".ticket-code strong").innerText()).replace(/\D/g, "");
  await kitchen.shot("packed");
  await rider.page.locator(".trip-info.go").waitFor();
  await rider.page.locator(".code input").fill(pickup);
  await rider.page.getByText("Now take it to").waitFor();

  // At the door the customer reads out the PIN and pays cash.
  await customer.page.locator(".pin-card").waitFor();
  await customer.shot("on-the-way");
  await arrive(rider.page);
  const pin = (await customer.page.locator(".pin-card strong").innerText()).replace(/\D/g, "");
  assert.match(pin, /^\d{4}$/);
  await rider.page.locator(".cash-box button").first().click();
  await rider.page.locator(".code input").fill(pin);
  await slide(rider.page);
  await rider.page
    .getByText(/earned/)
    .first()
    .waitFor();
  await rider.shot("earned");

  // The customer rates it, and the owner sees the order, the cash and what is due.
  await customer.page.locator(".sheet").getByRole("radio", { name: "5 stars" }).first().click();
  await customer.page.getByRole("button", { name: "Send rating" }).click();
  await owner.page.locator(".tabs button", { hasText: "Orders" }).click();
  await owner.page.locator(".order-row", { hasText: "Ma Tara Kitchen" }).click();
  await owner.page.getByText("Delivered").first().waitFor();
  await owner.shot("order");
  await owner.page.goto(`${site.base}/admin/money`);
  await owner.page.locator(".pay-row", { hasText: "Ma Tara Kitchen" }).waitFor();
  await owner.shot("payout");
  // One message from the owner reaches every kitchen, and the panel knows who did what.
  await owner.page.goto(`${site.base}/admin/grow?tab=messages`);
  await owner.page.getByRole("radio", { name: "Restaurants" }).click();
  await owner.page.getByLabel("Title").fill("Payouts on Monday");
  await owner.page.getByLabel("Message", { exact: true }).fill("Add your UPI ID before then.");
  await owner.page.getByRole("button", { name: "Send", exact: true }).click();
  await owner.page.getByRole("button", { name: "Send now" }).click();
  await closed(owner.page);
  await kitchen.page.goto(`${site.base}/restaurant`);
  await kitchen.page.locator(".news", { hasText: "Payouts on Monday" }).waitFor();
  await kitchen.shot("news");
  await owner.page.goto(`${site.base}/admin/activity`);
  await owner.page
    .getByText(/rider added/i)
    .first()
    .waitFor();
  await owner.shot("activity");
  await owner.page.goto(`${site.base}/admin/reviews`);
  await owner.page.locator(".review", { hasText: "Ma Tara Kitchen" }).waitFor();
  for (const who of [owner, kitchen, customer, rider]) await who.close();
});
