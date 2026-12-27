import { lazy, Suspense, useEffect } from "react";
import { BadgeIndianRupee, Bike, ReceiptText, UserRound } from "lucide-react";
import { isDemo } from "../shared/api.js";
import { endSplash, topColour } from "../shared/device.js";
import { useOnline } from "../shared/hooks.js";
import { Link, Router, match, useRouter } from "../shared/router.jsx";
import { Button, Empty, Failed, Guard, Loader, Messages, cx, useSay } from "../shared/ui.jsx";
import { AccountPage } from "./account.jsx";
import { CartBar, CartPage } from "./cart.jsx";
import { CollectionPage } from "./collection.jsx";
import { DecidePage } from "./decide.jsx";
import { HelpPage } from "./help.jsx";
import { Home } from "./home.jsx";
import { PlacesSheet } from "./location.jsx";
import { OffersPage, PlusPage, WalletPage } from "./offers.jsx";
import { LiveBar, OrderPage } from "./order.jsx";
import { OrdersPage } from "./orders.jsx";
import { PlacePage } from "./place.jsx";
import { SavedPage } from "./saved.jsx";
import { SearchPage } from "./search.jsx";
import { SignInSheet } from "./signin.jsx";
import { Store, useStore } from "./store.jsx";
import { TrackPage } from "./track.jsx";
import { UnderPage } from "./under.jsx";
import { UpdatesPage } from "./updates.jsx";
import { Welcome } from "./welcome.jsx";

const Dock = lazy(() => import("../demo/Dock.jsx"));
const PAGES = [
  ["/", Home],
  ["/search", SearchPage],
  ["/c/:id", CollectionPage],
  ["/under", UnderPage],
  ["/r/:slug", PlacePage],
  ["/cart", CartPage],
  ["/orders", OrdersPage],
  ["/order/:id", OrderPage],
  ["/t/:id/:token", TrackPage],
  ["/account", AccountPage],
  ["/updates", UpdatesPage],
  ["/saved", SavedPage],
  ["/favourites", SavedPage], // its address before
  ["/wallet", WalletPage],
  ["/offers", OffersPage],
  ["/plus", PlusPage],
  ["/help", HelpPage],
  ["/decide", DecidePage]
];

/** Screens that begin with solid red. */
const RED_TOP = /^\/(|search|under|account|plus|c\/.*)$/;
/** What to say when somebody comes back from Google without being signed in. */
const NO_LUCK = {
  failed: "Google couldn't sign you in. Try again, or use another way.",
  off: "Google sign-in isn't switched on yet. Please use another way.",
  hold: "This account is on hold. Please contact support."
};

function Screens() {
  const { path, go, query } = useRouter(),
    { boot, error, refresh, user, met, setMet } = useStore(),
    say = useSay(),
    online = useOnline(),
    welcome = !!boot && path === "/" && !met && !user?.name; // shared links still open straight away
  useEffect(() => {
    if (query.ref) {
      try {
        sessionStorage.setItem("ag-ref", query.ref);
      } catch {}
    }
  }, [query.ref]);
  useEffect(() => {
    if (!query.signin) return;
    if (NO_LUCK[query.signin]) say.fail(new Error(NO_LUCK[query.signin]));
    go(path, { replace: true });
  }, [query.signin]);
  const ready = !!(boot || error);
  useEffect(() => {
    if (ready) endSplash();
  }, [ready]);
  useEffect(() => {
    if (!/^\/(order|t)\//.test(path)) topColour(RED_TOP.test(path) ? "#c8102e" : "#ffffff"); // a live order sets its own
  }, [path]);
  if (!boot) return error ? <Failed error={error} retry={refresh} /> : <Loader />;
  let page = null;
  for (const [pattern, Page] of PAGES) {
    const params = match(pattern, path);
    if (params) {
      page = <Page key={path} {...params} />;
      break;
    }
  }
  return (
    <>
      {isDemo() && (
        <Suspense fallback={<div className="dock" />}>
          <Dock app="/" />
        </Suspense>
      )}
      {!online && (
        <p className="offline" role="status">
          You're offline. Showing what was loaded before.
        </p>
      )}
      {welcome ? (
        <Welcome onSkip={() => setMet(true)} />
      ) : (
        <>
          {page || (
            <main className="page">
              <Empty title="That page isn't here" text="The link may be old.">
                <Button onClick={() => go("/")}>Go to the start</Button>
              </Empty>
            </main>
          )}
          <LiveBar />
          <CartBar />
          <Tabs />
          <PlacesSheet />
          <SignInSheet />
        </>
      )}
    </>
  );
}
/** The four places people go most, always one tap away. */
const TABS = [
  ["/", "Delivery", Bike],
  ["/under", "Under ₹250", BadgeIndianRupee],
  ["/orders", "Orders", ReceiptText],
  ["/account", "Account", UserRound]
];
function Tabs() {
  const { path } = useRouter(),
    shown = TABS.some(([to]) => to === path);
  useEffect(() => {
    document.documentElement.classList.toggle("with-tabs", shown);
    return () => document.documentElement.classList.remove("with-tabs");
  }, [shown]);
  if (!shown) return null;
  return (
    <nav className="tabs" aria-label="Main">
      {TABS.map(([to, label, Icon]) => (
        <Link
          key={to}
          to={to}
          className={cx("tab", path === to && "on")}
          aria-current={path === to ? "page" : undefined}
        >
          <Icon size={24} aria-hidden />
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
export const App = () => (
  <Guard app="customer">
    <Router>
      <Messages>
        <Store>
          <Screens />
        </Store>
      </Messages>
    </Router>
  </Guard>
);
