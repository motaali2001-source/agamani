# Agamani

Food delivery for one town: a customer app, a restaurant app, a rider app and an owner's panel, on one small server.

| Address       | Who it is for                                                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `/`           | Customers: browse, order for themselves or someone else, pay, follow the rider live, write to the kitchen, rate                     |
| `/restaurant` | Restaurants: ringing orders, pause and busy timers, auto-accept, menu tools, offers, staff sign-ins, sales, payouts                 |
| `/rider`      | Riders: papers and safety test, a photo before each day's work, offers, map, pickup code, delivery PIN, cash, earnings              |
| `/admin`      | You and your team: today, orders, restaurants, riders, papers to check, customers, money, growth, reports, help, settings, activity |

Each one installs on a phone from the browser menu ("Add to Home screen") with its own icon.

## Two ways it runs

**As a demo**, until a database is connected and `ADMIN_PASSWORD` is set. The whole server runs inside the visitor's browser with sample restaurants and practice customers, so anyone can try all four apps. Nothing is stored on a server and no real order can happen.

**For real**, once both are there. The same code runs on the server and creates its own tables on the first visit. Nothing needs to be rebuilt or imported.

## Going live

1. **Connect a database.** Vercel → your project → Storage → create a Postgres database (Neon) and connect it. This adds `DATABASE_URL`.
2. **Set `ADMIN_PASSWORD`** in Vercel → Settings → Environment Variables. Choose a long one; it opens `/admin`.
3. **Ways to sign in, when you're ready.** Until then customers sign in with just their email address, so anyone who types an address can open that account. Each of these adds a button to the welcome screen by itself:
   - _Mobile number with a code:_ add a 2Factor or MSG91 key (see `.env.example`).
   - _Google:_ in Google Cloud Console → Google Auth Platform, create a **Web application** client. Under **Authorized redirect URIs** add `https://your-site/api/auth/google/back`, once for every address the site opens on. Put its ID and secret in `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
   - _Email with a code:_ add `SMTP_USER` and `SMTP_PASS`, then switch on **Customers confirm their email with a code** in Settings → Signing in.

   Restaurants and riders always use their number and password.

4. **Redeploy**, then open `/admin`. The **Settings** page lists what is still missing.
5. **Fill in your business details**: legal name, address, support phone and your own FSSAI licence. They are printed on bills and policies.
6. **Add or approve real restaurants and riders.** Every restaurant needs a 14-digit FSSAI number.
7. **Online payment** (optional): add the Razorpay keys, then create a webhook in Razorpay for `https://your-site/api/pay/hook` with the events `payment.captured` and `order.paid`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`.
8. Press **Go live** in Settings. The sample restaurants and every test order are removed.

Until then the samples stay open at any hour, except two that keep shop hours to show what a closed restaurant looks like. When a new version changes the samples, a site still in preview gets the new ones by itself; any you renamed are left alone.

Before the first real order, ask a chartered accountant about GST and an adviser about the FSSAI licence for a delivery platform. The tax rates are in Settings and are charged only once your GSTIN is filled in. The policy pages are a careful starting point, not legal advice.

## Putting a new version live

Vercel takes the code from GitHub once the two are connected: Vercel → agamani → Settings → Git → GitHub, then this repository. From then on, whatever is merged into `main` goes live by itself in a minute or two.

On Vercel's free plan, a private repository goes live only when the newest commit is by the owner of the Vercel account. So press **Merge** on a pull request yourself, signed in to GitHub with the account you connected, instead of letting a tool push to `main`.

If something looks wrong afterwards, open Deployments in Vercel and roll back to the one before. Database changes are additions only, so the version before keeps working with the same data.

## Checking riders and restaurants

- A new rider sends a face photo, an identity proof and, for a motor vehicle, the licence, RC and insurance, all taken inside the app. They add their details and pass a five-question safety test. Each paper is approved or sent back one at a time under **Papers to check**, and the account can be approved only when nothing is missing.
- Before each day's work the rider takes a new photo in a pose the app picks. Someone on your team can compare it with the approved face, and stop the rider if it isn't them.
- When a licence or insurance runs out, the rider is told in advance and then can't go on duty until the new one is approved.
- Riders you approved before this existed get a week to send their papers. If you have seen someone's papers yourself, **Seen myself** on their page records your name instead.
- Restaurants send a photo of their FSSAI certificate the same way.
- What is asked for is set under Settings → **Checking riders**.

The pictures are kept apart from food photos, are never public, and open only for the person who sent them and the people who check papers. Every opening of someone else's paper goes through the server, and a full Aadhaar number is never asked for.

## Your team

Under **Team** in the panel you add people with their own email and password. A role decides which parts they can open: support, onboarding, finance, marketing, manager, or your own mix. Support can give refunds only up to a limit you set. Everything important is written down under **Activity** with who did it. The owner's password stays yours.

Restaurants do the same under **Staff**: a manager who can do everything except payouts, bank details and staff, or someone in the kitchen who only sees orders and switches dishes on and off.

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
lib/core     The rules: bills, opening hours, arrival times, order steps, rider matching, papers, who may do what
lib/app      What each person can do, and the timers. Knows nothing about Vercel or browsers
             admin, restaurant and rider each have a folder with one file per department
lib/store    The data: one description of the tables, kept in Postgres or in memory
lib/node     The outside world: web requests, email, SMS, notifications, photos, maps, Razorpay
api          The single Vercel function
web/src      The four apps, what they share, and the in-browser demo
             Each app has one file per screen; store.jsx in each holds what the screens share.
             shared/base.css is the look of all four, shared/partner.css of the three working apps
tests        Unit tests, and browser tests that act like real people
tools        Draws the logo and icons, makes the font, and prepares the photos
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
- **The logo** is a cooking pot on wheels, and the name in Baloo Da 2 ExtraBold letters. Both live as shapes in `web/src/shared/mark.js`, written by `tools/mark.py`. `node tools/icons.mjs` turns them into the app icons, the picture for shared links and the name for emails. Phones keep icons for a week, so give changed icons new file names, and raise `KEPT` in `web/public/sw.js`.
- **The typeface** is Anek Latin, cut down to one 34 KB file by `tools/font.py` from the npm package `@fontsource-variable/anek-latin`. Its licence sits next to it.
- **Photos** are kept in the database until Vercel Blob is connected. Connect it once there are more than a few dozen.

Photo credits are on `/credits`.
