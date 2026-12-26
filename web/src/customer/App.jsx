import { lazy, Suspense, useEffect } from "react";
import { House, ReceiptText, Search, UserRound } from "lucide-react";
import { isDemo } from "../shared/api.js";
import { useOnline } from "../shared/hooks.js";
import { Link, Router, match, useRouter } from "../shared/router.jsx";
import { Button, Empty, Failed, Guard, Loader, Messages, cx } from "../shared/ui.jsx";
import {
  AccountPage,
  DecidePage,
  FavouritesPage,
  HelpPage,
  OffersPage,
  OrdersPage,
  PlusPage,
  WalletPage
} from "./account.jsx";
import { CartBar, CartPage } from "./cart.jsx";
import { Home } from "./home.jsx";
import { PlacesSheet } from "./location.jsx";
import { LiveBar, OrderPage, TrackPage } from "./order.jsx";
import { PlacePage } from "./place.jsx";
import { SearchPage } from "./search.jsx";
import { SignInSheet } from "./signin.jsx";
import { Store, useStore } from "./store.jsx";

const Dock = lazy(() => import("../demo/Dock.jsx"));
const PAGES = [
  ["/", Home],
  ["/search", SearchPage],
  ["/r/:slug", PlacePage],
  ["/cart", CartPage],
  ["/orders", OrdersPage],
  ["/order/:id", OrderPage],
  ["/t/:id/:token", TrackPage],
  ["/account", AccountPage],
  ["/favourites", FavouritesPage],
  ["/wallet", WalletPage],
  ["/offers", OffersPage],
  ["/plus", PlusPage],
  ["/help", HelpPage],
  ["/decide", DecidePage]
];

function Screens() {
  const { path, go, query } = useRouter(),
    { boot, error, refresh } = useStore(),
    online = useOnline();
  useEffect(() => {
    if (query.ref) {
      try {
        sessionStorage.setItem("ag-ref", query.ref);
      } catch {}
    }
  }, [query.ref]);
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
  );
}
/** The four places people go most, always one tap away, like the food apps people already know. */
const TABS = [
  ["/", "Home", House],
  ["/search", "Search", Search],
  ["/orders", "Orders", ReceiptText],
  ["/account", "Account", UserRound]
];
function Tabs() {
  const { path } = useRouter(),
    shown = TABS.some(([to]) => to === path);
  useEffect(() => {
    document.documentElement.classList.toggle("with-tabs", shown);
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
          <Icon size={23} strokeWidth={path === to ? 2.3 : 1.9} aria-hidden />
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
