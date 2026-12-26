# Agamani

Food delivery for one town: a customer app, a restaurant app, a rider app and an owner's panel, on one small server.

| Address       | Who it is for                                                              |
| ------------- | -------------------------------------------------------------------------- |
| `/`           | Customers: browse, order, pay, follow the rider live, rate                 |
| `/restaurant` | Restaurants: ringing orders, tickets, menu, stock, sales, payouts, offers  |
| `/rider`      | Riders: offers, map, pickup code, delivery PIN, cash, earnings             |
| `/admin`      | You: live map, orders, refunds, approvals, payouts, reports, every setting |

Each one installs on a phone from the browser menu ("Add to Home screen") with its own icon.

## Two ways it runs

**As a demo**, until a database is connected and `ADMIN_PASSWORD` is set. The whole server runs inside the visitor's browser with sample restaurants and practice customers, so anyone can try all four apps. Nothing is stored on a server and no real order can happen.

**For real**, once both are there. The same code runs on the server and creates its own tables on the first visit. Nothing needs to be rebuilt or imported.

## Going live

1. **Connect a database.** Vercel → your project → Storage → create a Postgres database (Neon) and connect it. This adds `DATABASE_URL`.
2. **Set `ADMIN_PASSWORD`** in Vercel → Settings → Environment Variables. Choose a long one; it opens `/admin`.
3. **Sign-in codes, when you're ready.** Until then customers sign in with just their email address, so anyone who types an address can open that account. Add `SMTP_USER` and `SMTP_PASS` for email, or an SMS key (see `.env.example`), then switch on **Customers confirm their email with a code** in Settings → Signing in. Restaurants and riders always use their number and password.
4. **Redeploy**, then open `/admin`. The **Settings** page lists what is still missing.
5. **Fill in your business details**: legal name, address, support phone and your own FSSAI licence. They are printed on bills and policies.
6. **Add or approve real restaurants and riders.** Every restaurant needs a 14-digit FSSAI number.
7. **Online payment** (optional): add the Razorpay keys, then create a webhook in Razorpay for `https://your-site/api/pay/hook` with the events `payment.captured` and `order.paid`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`.
8. Press **Go live** in Settings. The sample restaurants and every test order are removed.

Until then the samples stay open at any hour, except two that keep shop hours to show what a closed restaurant looks like. When a new version changes the samples, a site still in preview gets the new ones by itself; any you renamed are left alone.

Before the first real order, ask a chartered accountant about GST and an adviser about the FSSAI licence for a delivery platform. The tax rates are in Settings and are charged only once your GSTIN is filled in. The policy pages are a careful starting point, not legal advice.

## Working on the code

```bash
npm install
npm run dev        # everything on http://localhost:5173, with data kept in memory
npm test           # the rules, the order engine, sign-in, privacy, payments and the web layer
npm run test:apps  # builds the site, then uses all four apps in Chrome
npm run check      # lint, tests and build together
```

To try the demo locally, run `npm run build` and then `VERCEL=1 npm start`. To run the order tests on a real database, set `WORLD_DB` to an empty Postgres you can throw away.

### Where things are

```
lib/core     The rules: bills, opening hours, arrival times, order steps, rider matching, search, meal picking
lib/app      What each person can do, and the timers. Knows nothing about Vercel or browsers
lib/store    The data: one description of the tables, kept in Postgres or in memory
lib/node     The outside world: web requests, email, SMS, notifications, photos, maps, Razorpay
api          The single Vercel function
web/src      The four apps, what they share, and the in-browser demo
             customer has one file per screen, each with its own styles. Cards, dishes, filters and rows
             are shared between screens; store.jsx holds the cart, the address and who is signed in
tests        Unit tests, and browser tests that act like real people
tools        Makes the icons and prepares the photos
```

### How an order moves

`placed → preparing → ready → picked up → at the door → delivered`

- The server prices every cart from the stored menu. A total sent by a browser is only compared, never trusted.
- A kitchen has seven minutes to answer. If it doesn't, the order is cancelled and refunded, and after three in a row the kitchen is paused.
- A rider is looked for shortly before the food is ready. The nearest free one is asked first, then a wider circle.
- The restaurant tells the rider a pickup code, and the customer tells the rider a delivery PIN. The rider's app never receives either.
- Every step locks its row, so two riders can't take one order and one coupon can't be used twice.
- There is no server that is always on. Open apps nudge the timers along every few seconds, and a daily job covers quiet days.

## Good to know

- **Riders must keep the app open.** A website can't share a phone's location while the screen is off or another app is in front. A Play Store version with background location would need a small native wrapper.
- **Phone numbers aren't masked.** The customer and the rider see each other's number while the order is on its way, and not afterwards.
- **Maps** use OpenStreetMap services that are free for light use: Photon suggests addresses as people type, Nominatim names the spot under a dropped pin (its rules allow one request a second and no search-as-you-type), and OpenStreetMap's own tiles stand in on phones that can't draw the street map. For busy days, set `PLACE_SEARCH_URL` to your own Photon, `GEOCODER_URL` to a paid search service, and change the routing address in `web/src/shared/map.jsx`.
- **Size.** Menus are held in memory for a few seconds at a time, which suits a town with a few hundred restaurants.
- **`npm audit`** warns about MapLibre 4, which draws the streets. The hole is in the credit line MapLibre can show; here that part is switched off (`attributionControl: false` in `gl-layer.js`) and the site only runs its own scripts, so it can't be reached. Moving to a newer MapLibre means testing the maps on real phones again.
- **The name and icons** are drawn from `web/src/shared/mark.js`. After changing it, run `node tools/icons.mjs` and raise `KEPT` in `web/public/sw.js`, so phones fetch the new ones.
- **Photos** are kept in the database until Vercel Blob is connected. Connect it once there are more than a few dozen.

Photo credits are on `/credits`.
