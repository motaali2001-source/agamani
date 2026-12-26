import { lazy, Suspense } from "react";
import { BookOpenText, ChartNoAxesColumn, ReceiptText, Store } from "lucide-react";
import { isDemo } from "../shared/api.js";
import { useOnline } from "../shared/hooks.js";
import { Router, useRouter } from "../shared/router.jsx";
import { Failed, Guard, Loader, Messages, cx } from "../shared/ui.jsx";
import { ShopStore, useShop } from "./store.jsx";
import { Join } from "./join.jsx";
import { OrdersPage } from "./orders.jsx";
import { MenuPage } from "./menu.jsx";
import { NumbersPage } from "./numbers.jsx";
import { ShopPage } from "./shop.jsx";

const Dock = lazy(() => import("../demo/Dock.jsx"));
const TABS = [
  ["/", "Orders", ReceiptText, OrdersPage],
  ["/menu", "Menu", BookOpenText, MenuPage],
  ["/numbers", "Numbers", ChartNoAxesColumn, NumbersPage],
  ["/shop", "Shop", Store, ShopPage]
];

function Screens() {
  const { path, go } = useRouter(),
    { boot, error, refresh, live } = useShop(),
    online = useOnline(),
    [, , , Page] = TABS.find(t => t[0] === path) || TABS[0],
    fresh = live?.orders.filter(o => o.status === "placed").length || 0;
  if (!boot)
    return error?.code === "sign_in" ? (
      <Join onDone={refresh} />
    ) : error ? (
      <Failed error={error} retry={refresh} />
    ) : (
      <Loader />
    );
  return (
    <>
      {isDemo() && (
        <Suspense fallback={<div className="dock" />}>
          <Dock app="/restaurant" />
        </Suspense>
      )}
      {!online && (
        <p className="offline" role="status">
          No internet. New orders can't reach you until it's back.
        </p>
      )}
      <Page />
      <nav className="tabs" aria-label="Main">
        {TABS.map(([to, name, Icon]) => (
          <button
            key={to}
            type="button"
            className={cx(path === to && "on")}
            aria-current={path === to ? "page" : undefined}
            onClick={() => path !== to && go(to, { replace: path !== "/" && to !== "/" })}
          >
            <Icon size={23} aria-hidden />
            <span>{name}</span>
            {to === "/" && fresh > 0 && <i>{fresh}</i>}
          </button>
        ))}
      </nav>
    </>
  );
}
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
