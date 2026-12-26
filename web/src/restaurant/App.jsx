import { lazy, Suspense } from "react";
import { BookOpenText, LifeBuoy, ReceiptText, Store, TrendingUp, Wallet } from "lucide-react";
import { api, isDemo } from "../shared/api.js";
import { useOnline } from "../shared/hooks.js";
import { Router, useRouter } from "../shared/router.jsx";
import { Failed, Guard, Loader, Messages, Strip, cx } from "../shared/ui.jsx";
import { ShopStore, useShop } from "./store.jsx";
import { Join } from "./join.jsx";
import { Board } from "./board.jsx";
import { MenuPage } from "./menu.jsx";
import { GrowPage } from "./grow.jsx";
import { MoneyPage } from "./money.jsx";
import { ShopPage } from "./shop.jsx";

const Dock = lazy(() => import("../demo/Dock.jsx"));
/** address, name, picture, screen, and the part of the job it belongs to */
const TABS = [
  ["/", "Orders", ReceiptText, Board, "orders"],
  ["/menu", "Menu", BookOpenText, MenuPage, "stock"],
  ["/grow", "Grow", TrendingUp, GrowPage, "numbers"],
  ["/money", "Money", Wallet, MoneyPage, "money"],
  ["/shop", "Shop", Store, ShopPage, ""]
];
/** Addresses from older versions of the app, still in people's shortcuts. */
const MOVED = { "/numbers": "/grow", "/sales": "/grow" };

function Screens() {
  const { path, go } = useRouter(),
    { boot, me, error, refresh, live, can } = useShop(),
    online = useOnline();
  if (!boot)
    return error?.code === "sign_in" ? (
      <Join onDone={refresh} />
    ) : error ? (
      <Failed error={error} retry={refresh} />
    ) : (
      <Loader />
    );
  const mine = TABS.filter(t => !t[4] || can(t[4])),
    at = mine.find(t => t[0] === (MOVED[path] || path)) || mine[0],
    Page = at[3],
    fresh = live?.orders.filter(o => o.status === "placed").length || 0;
  return (
    <div className="with-rail">
      {isDemo() && (
        <Suspense fallback={<div className="dock" />}>
          <Dock app="/restaurant" />
        </Suspense>
      )}
      {me.support && (
        <Strip tone="sky" icon={LifeBuoy} end={<LeaveSupport />}>
          <b>{me.name}</b> from Agamani is helping here
        </Strip>
      )}
      {!online && (
        <p className="offline" role="status">
          No internet. New orders can't reach you until it's back.
        </p>
      )}
      <Page />
      <nav className="tabs" aria-label="Main">
        {mine.map(([to, name, Icon]) => (
          <button
            key={to}
            type="button"
            className={cx(at[0] === to && "on")}
            aria-current={at[0] === to ? "page" : undefined}
            onClick={() => path !== to && go(to, { replace: path !== "/" && to !== "/" })}
          >
            <Icon size={24} aria-hidden />
            <span>{name}</span>
            {to === "/" && fresh > 0 && <i>{fresh}</i>}
          </button>
        ))}
      </nav>
    </div>
  );
}
/** Someone from support has this restaurant's app open. Leaving puts them back in the owner's panel. */
const LeaveSupport = () => (
  <button
    type="button"
    className="link"
    onClick={async () => {
      await api.post("/shop/leave").catch(() => {});
      location.href = "/admin/restaurants";
    }}
  >
    Leave
  </button>
);
export const App = () => (
  <Guard app="restaurant">
    <Router base="/restaurant">
      <Messages>
        <ShopStore>
          <Screens />
        </ShopStore>
      </Messages>
    </Router>
  </Guard>
);
