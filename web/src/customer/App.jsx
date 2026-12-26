import { lazy, Suspense, useEffect } from "react";
import { isDemo } from "../shared/api.js";
import { useOnline } from "../shared/hooks.js";
import { Router, match, useRouter } from "../shared/router.jsx";
import { Button, Empty, Failed, Guard, Loader, Messages } from "../shared/ui.jsx";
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
      <PlacesSheet />
      <SignInSheet />
    </>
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
