import { lazy, Suspense, useEffect, useState } from "react";
import {
  Bike,
  ChartNoAxesColumn,
  ChevronLeft,
  ClipboardCheck,
  Ellipsis,
  Gauge,
  History as Clock,
  LifeBuoy,
  Megaphone,
  ReceiptText,
  Search,
  Settings,
  Star,
  Store,
  UserCog,
  Users,
  WalletCards
} from "lucide-react";
import { DAYS, day, ist } from "../../../lib/core/util.js";
import { api, isDemo } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { Router, match, useRouter } from "../shared/router.jsx";
import {
  Brand,
  Button,
  Empty,
  Failed,
  Field,
  Guard,
  IconButton,
  Loader,
  Logo,
  Messages,
  PasswordField,
  Segmented,
  Sheet,
  cx
} from "../shared/ui.jsx";
import { AdminStore, useAdmin } from "./store.jsx";
import { FindSheet } from "./find.jsx";
import { TodayPage } from "./today.jsx";
import { OrdersPage } from "./orders.jsx";
import { OrderSheet } from "./order.jsx";
import { ShopsPage } from "./shops.jsx";
import { ShopPage } from "./shop.jsx";
import { RidersPage } from "./riders.jsx";
import { RiderPage } from "./rider.jsx";
import { ChecksPage } from "./checks.jsx";
import { CustomersPage } from "./customers.jsx";
import { CustomerPage } from "./customer.jsx";
import { MoneyPage } from "./money.jsx";
import { GrowPage } from "./grow.jsx";
import { ReportsPage } from "./reports.jsx";
import { HelpPage, ReviewsPage } from "./care.jsx";
import { SettingsPage } from "./settings.jsx";
import { TeamPage } from "./team.jsx";
import { ActivityPage } from "./activity.jsx";

const Dock = lazy(() => import("../demo/Dock.jsx"));
/** The panel by department: address, name, picture, screen, and the permission it needs. */
const GROUPS = [
  [
    "Now",
    [
      ["/", "Today", Gauge, TodayPage, ""],
      ["/orders", "Orders", ReceiptText, OrdersPage, "orders"]
    ]
  ],
  [
    "People",
    [
      ["/restaurants", "Restaurants", Store, ShopsPage, "shops"],
      ["/riders", "Riders", Bike, RidersPage, "riders"],
      ["/checks", "Papers to check", ClipboardCheck, ChecksPage, "riders|shops"],
      ["/customers", "Customers", Users, CustomersPage, "customers"]
    ]
  ],
  [
    "Business",
    [
      ["/money", "Money", WalletCards, MoneyPage, "money"],
      ["/grow", "Growth", Megaphone, GrowPage, "growth"],
      ["/reports", "Reports", ChartNoAxesColumn, ReportsPage, "reports"]
    ]
  ],
  [
    "Care",
    [
      ["/help", "Help", LifeBuoy, HelpPage, "support"],
      ["/reviews", "Reviews", Star, ReviewsPage, "support"]
    ]
  ],
  [
    "Set up",
    [
      ["/settings", "Settings", Settings, SettingsPage, ""],
      ["/team", "Team", UserCog, TeamPage, "team"],
      ["/activity", "Activity", Clock, ActivityPage, "settings"]
    ]
  ]
];
/** Pages about one person or place, each with the list it belongs to. */
const ONE = [
  ["/restaurants/:id", ShopPage, "/restaurants", "shops"],
  ["/riders/:id", RiderPage, "/riders", "riders"],
  ["/customers/:id", CustomerPage, "/customers", "customers"]
];
/** What a page is called: "Orders", or "Restaurant" for one of them. */
const nameOf = path => {
  const one = ONE.find(([p]) => match(p, path)),
    page = GROUPS.flatMap(([, list]) => list).find(p => p[0] === (one?.[2] || path));
  return one ? page[1].replace(/s$/, "") : page?.[1] || "";
};
/** Addresses from older versions, still in people's bookmarks and notifications. */
const MOVED = { "/shops": "/restaurants", "/offers": "/grow", "/payouts": "/money", "/live": "/" };

function SignIn() {
  const { refresh, error } = useAdmin(),
    [who, setWho] = useState("owner"),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    enter = useAction(async () => {
      await api.post("/auth/admin", { password, ...(who === "team" ? { email } : {}) });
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
        <Brand height={42} />
        <h1>Run Agamani</h1>
        <Segmented
          label="Who is signing in"
          value={who}
          onChange={w => {
            setWho(w);
            enter.clear();
          }}
          options={[
            ["owner", "Owner"],
            ["team", "Team"]
          ]}
        />
        {who === "team" && (
          <Field
            label="Email"
            type="email"
            autoComplete="username"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
        )}
        <PasswordField
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          error={enter.error?.message || (error?.code !== "sign_in" ? error?.message : "")}
        />
        <Button type="submit" wide busy={enter.busy} disabled={!password || (who === "team" && !email)}>
          Sign in
        </Button>
      </form>
    </main>
  );
}
function Screens() {
  const { path: asked, go, back, query } = useRouter(),
    { boot, error, live, may, openOrder } = useAdmin(),
    [more, setMore] = useState(false),
    [find, setFind] = useState(false),
    path = MOVED[asked] || asked,
    name = nameOf(path),
    waits = live?.alerts.length || 0;
  // The browser's tab says which page this is and how much is waiting, also while another tab is in front.
  useEffect(() => {
    if (boot && name) document.title = `${waits ? `(${waits}) ` : ""}${name}, Agamani`;
  }, [!!boot, name, waits]);
  // Notifications and search open an order over whatever page is showing.
  useEffect(() => {
    if (boot && query.open) {
      openOrder(query.open);
      go(path, { replace: true });
    }
  }, [!!boot, query.open]);
  useEffect(() => {
    const keys = e => {
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) {
        e.preventDefault();
        setFind(true);
      }
    };
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  }, []);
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
  const allowed = need => need.split("|").some(may),
    groups = GROUPS.map(([name, list]) => [name, list.filter(p => allowed(p[4]))]).filter(
      ([, l]) => l.length
    ),
    pages = groups.flatMap(([, l]) => l),
    one = ONE.map(([p, Page, list, need]) => ({ params: match(p, path), Page, list, need })).find(
      x => x.params && may(x.need)
    ),
    at = pages.find(p => p[0] === (one?.list || path)),
    { waiting } = boot;
  const badge = to =>
    ({
      "/": live?.alerts.filter(a => a.level > 1).length,
      "/checks": waiting.papers,
      "/restaurants": waiting.shops,
      "/riders": waiting.riders,
      "/help": waiting.tickets
    })[to] || 0;
  const item = ([to, name, Icon]) => (
    <button
      key={to}
      type="button"
      className={cx(at?.[0] === to && "on")}
      aria-current={at?.[0] === to ? "page" : undefined}
      onClick={() => {
        setMore(false);
        if (asked !== to) go(to, { replace: path !== "/" && !one });
      }}
    >
      <Icon size={23} aria-hidden />
      <span>{name}</span>
      {badge(to) > 0 && <i>{badge(to)}</i>}
    </button>
  );
  const main = pages.slice(0, 4),
    rest = pages.slice(4),
    Page = one?.Page || at?.[3];
  return (
    <div className="admin">
      {isDemo() && (
        <Suspense fallback={<div className="dock" />}>
          <Dock app="/admin" />
        </Suspense>
      )}
      <nav className="rail" aria-label="Sections">
        <p>
          <Brand height={38} />
        </p>
        <button type="button" className="find-key" onClick={() => setFind(true)}>
          <Search size={19} aria-hidden />
          <span>Find anything</span>
          <kbd>/</kbd>
        </button>
        {groups.map(([name, list]) => (
          <div key={name}>
            <h2>{name}</h2>
            {list.map(item)}
          </div>
        ))}
      </nav>
      <main>
        <header className="admin-top">
          {one ? (
            <IconButton icon={ChevronLeft} label="Back" size={27} onClick={() => back(one.list)} />
          ) : (
            <Logo size={38} />
          )}
          <h1>
            {Page ? name : "Not here"}
            {path === "/" && <small>{`${DAYS[ist(boot.now).dow]} ${day(boot.now)}`}</small>}
          </h1>
          {boot.settings.preview && (
            <button type="button" className="tag wait" onClick={() => go("/settings")}>
              Preview
            </button>
          )}
          <IconButton
            icon={Search}
            label="Find anything"
            className="find-btn"
            onClick={() => setFind(true)}
          />
        </header>
        <div className="admin-page">
          {Page ? (
            <Page key={path} {...one?.params} />
          ) : (
            <Empty title="This page isn't here" text="Or it isn't part of your access. Ask the owner.">
              <Button onClick={() => go("/")}>Go to Today</Button>
            </Empty>
          )}
        </div>
      </main>
      <nav className="tabs" aria-label="Main">
        {main.map(item)}
        {rest.length > 0 && (
          <button
            type="button"
            className={cx(rest.some(p => p[0] === at?.[0]) && "on")}
            onClick={() => setMore(true)}
          >
            <Ellipsis size={23} aria-hidden />
            <span>More</span>
            {rest.reduce((n, p) => n + badge(p[0]), 0) > 0 && (
              <i>{rest.reduce((n, p) => n + badge(p[0]), 0)}</i>
            )}
          </button>
        )}
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title="Everything">
        {groups.map(([name, list]) => (
          <section key={name} className="more-group">
            <h3>{name}</h3>
            <div className="more-grid">{list.map(item)}</div>
          </section>
        ))}
      </Sheet>
      <FindSheet open={find} onClose={() => setFind(false)} />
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
