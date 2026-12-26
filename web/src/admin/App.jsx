import { lazy, Suspense, useState } from "react";
import {
  BadgePercent,
  Bike,
  ChartNoAxesColumn,
  Ellipsis,
  LifeBuoy,
  MapPinned,
  ReceiptText,
  Settings,
  Star,
  Store,
  Users,
  WalletCards
} from "lucide-react";
import { api, isDemo } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { Router, useRouter } from "../shared/router.jsx";
import { Button, Failed, Field, Flower, Guard, Loader, Messages, Sheet, cx } from "../shared/ui.jsx";
import { AdminStore, useAdmin } from "./store.jsx";
import { LivePage } from "./live.jsx";
import { OrderSheet, OrdersPage } from "./orders.jsx";
import { CustomersPage, RidersPage, ShopsPage } from "./people.jsx";
import { MoneyPage, ReportsPage } from "./money.jsx";
import { HelpPage, OffersPage, ReviewsPage, SettingsPage } from "./settings.jsx";

const Dock = lazy(() => import("../demo/Dock.jsx"));
const PAGES = [
  ["/", "Live", MapPinned, LivePage],
  ["/orders", "Orders", ReceiptText, OrdersPage],
  ["/restaurants", "Restaurants", Store, ShopsPage],
  ["/riders", "Riders", Bike, RidersPage],
  ["/money", "Payouts", WalletCards, MoneyPage],
  ["/reports", "Reports", ChartNoAxesColumn, ReportsPage],
  ["/customers", "Customers", Users, CustomersPage],
  ["/offers", "Offers", BadgePercent, OffersPage],
  ["/help", "Help", LifeBuoy, HelpPage],
  ["/reviews", "Reviews", Star, ReviewsPage],
  ["/settings", "Settings", Settings, SettingsPage]
];

function SignIn() {
  const { refresh, error } = useAdmin(),
    [password, setPassword] = useState(""),
    enter = useAction(async () => {
      await api.post("/auth/admin", { password });
      await refresh();
    });
  return (
    <main className="admin-sign">
      <form
        onSubmit={e => {
          e.preventDefault();
          enter.run();
        }}
      >
        <Flower size={54} />
        <h1>Owner panel</h1>
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          error={enter.error?.message || (error?.code !== "sign_in" ? error?.message : "")}
        />
        <Button type="submit" wide busy={enter.busy} disabled={!password}>
          Sign in
        </Button>
      </form>
    </main>
  );
}
function Screens() {
  const { path, go } = useRouter(),
    { boot, error, live } = useAdmin(),
    [more, setMore] = useState(false),
    at = PAGES.find(p => p[0] === path) || PAGES[0],
    [, title, , Page] = at;
  if (!boot)
    return error ? (
      error.code === "sign_in" ? (
        <SignIn />
      ) : (
        <Failed error={error} retry={() => location.reload()} />
      )
    ) : (
      <Loader />
    );
  const badge = to =>
    ({
      "/": live?.alerts.filter(a => a.level > 1).length,
      "/restaurants": boot.waiting.shops,
      "/riders": boot.waiting.riders,
      "/help": boot.waiting.tickets
    })[to] || 0;
  const item = ([to, name, Icon]) => (
    <button
      key={to}
      type="button"
      className={cx(path === to && "on")}
      aria-current={path === to ? "page" : undefined}
      onClick={() => {
        setMore(false);
        if (path !== to) go(to, { replace: path !== "/" });
      }}
    >
      <Icon size={21} aria-hidden />
      <span>{name}</span>
      {badge(to) > 0 && <i>{badge(to)}</i>}
    </button>
  );
  return (
    <div className="admin">
      {isDemo() && (
        <Suspense fallback={<div className="dock" />}>
          <Dock app="/admin" />
        </Suspense>
      )}
      <nav className="side" aria-label="Sections">
        <p>
          <Flower size={28} />
          Agamani
        </p>
        {PAGES.map(item)}
      </nav>
      <main>
        <header className="admin-top">
          <h1>{title}</h1>
          {boot.settings.preview && <em className="tag applied">Preview mode</em>}
        </header>
        <Page />
      </main>
      <nav className="tabs" aria-label="Main">
        {PAGES.slice(0, 4).map(item)}
        <button
          type="button"
          className={cx(PAGES.slice(4).some(p => p[0] === path) && "on")}
          onClick={() => setMore(true)}
        >
          <Ellipsis size={21} aria-hidden />
          <span>More</span>
          {badge("/help") > 0 && <i>{badge("/help")}</i>}
        </button>
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title="More">
        <div className="more-grid">{PAGES.slice(4).map(item)}</div>
      </Sheet>
      <OrderSheet />
    </div>
  );
}
export const App = () => (
  <Guard app="admin">
    <Router base="/admin">
      <Messages>
        <AdminStore>
          <Screens />
        </AdminStore>
      </Messages>
    </Router>
  </Guard>
);
