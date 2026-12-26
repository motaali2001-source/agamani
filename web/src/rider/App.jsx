import { lazy, Suspense } from "react";
import { Bike, IndianRupee, UserRound } from "lucide-react";
import { isDemo } from "../shared/api.js";
import { useOnline } from "../shared/hooks.js";
import { Router, useRouter } from "../shared/router.jsx";
import { Failed, Guard, Loader, Messages, cx } from "../shared/ui.jsx";
import { RideStore, useRide } from "./store.jsx";
import { AccountPage } from "./account.jsx";
import { Join } from "./join.jsx";
import { MoneyPage } from "./money.jsx";
import { RidePage } from "./ride.jsx";

const Dock = lazy(() => import("../demo/Dock.jsx"));
const TABS = [
  ["/", "Ride", Bike, RidePage],
  ["/money", "Earnings", IndianRupee, MoneyPage],
  ["/account", "Account", UserRound, AccountPage]
];
function Screens() {
  const { path, go } = useRouter(),
    { boot, error, refresh, live } = useRide(),
    online = useOnline(),
    [, , , Page] = TABS.find(t => t[0] === path) || TABS[0];
  if (!boot)
    return error?.code === "sign_in" ? (
      <Join onDone={refresh} />
    ) : error ? (
      <Failed error={error} retry={refresh} />
    ) : (
      <Loader />
    );
  return (
    <div className="rider-app">
      {isDemo() && (
        <Suspense fallback={<div className="dock" />}>
          <Dock app="/rider" />
        </Suspense>
      )}
      {!online && (
        <p className="offline" role="status">
          No internet. Your steps will go through when it's back.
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
            {to === "/" && live?.asks.length > 0 && <i>1</i>}
          </button>
        ))}
      </nav>
    </div>
  );
}
export const App = () => (
  <Guard app="rider">
    <Router base="/rider">
      <Messages>
        <RideStore>
          <Screens />
        </RideStore>
      </Messages>
    </Router>
  </Guard>
);
