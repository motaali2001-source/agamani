import { useEffect, useMemo, useState } from "react";
import {
  BadgePercent,
  ChevronDown,
  Clock3,
  MapPin,
  Mic,
  Search,
  SlidersHorizontal,
  Star,
  User,
  Wand2
} from "lucide-react";
import { ist } from "../../../lib/core/util.js";
import { api, query } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import { Link, useRouter } from "../shared/router.jsx";
import {
  Bones,
  Button,
  Chip,
  Empty,
  Failed,
  Flower,
  IconButton,
  Photo,
  Segmented,
  Sheet,
  Switch,
  cx
} from "../shared/ui.jsx";
import { PlaceCard } from "./cards.jsx";
import { useStore } from "./store.jsx";

const MEALS = [
  [5, "A late-night bite"],
  [11, "Breakfast"],
  [16, "Lunch"],
  [19, "Something hot"],
  [23, "Dinner"],
  [24, "A late-night bite"]
];
const mealAt = t => MEALS.find(([h]) => ist(t).hour < h)[1];
const HINTS = ["biryani", "kosha mangsho", "momo", "mishti doi", "chowmein", "masala dosa"];
const SORTS = [
  ["best", "Best match"],
  ["fast", "Fastest first"],
  ["rating", "Rating"],
  ["near", "Nearest"],
  ["low", "Price, low to high"],
  ["high", "Price, high to low"]
];
const NONE = { sort: "best", fast: false, rated: false, offers: false, open: false, under: "", cuisine: "" };

export function Home() {
  const { boot, spot, veg, setVeg, settings, openPlaces, user } = useStore(),
    { go } = useRouter(),
    [f, setF] = useState(NONE),
    [more, setMore] = useState(false);
  const ask = `/home${query({ lat: spot.lat.toFixed(4), lng: spot.lng.toFixed(4), veg, ...f, sort: f.sort === "best" ? "" : f.sort })}`,
    { data, error, refresh } = useLoad(`home${ask}`, () => api.get(ask));
  const flip = k => setF(x => ({ ...x, [k]: !x[k] })),
    used = Object.entries(f).filter(([k, v]) => v && !(k === "sort" && v === "best")).length;
  const open = data?.cards.filter(c => c.open) || [],
    soonest = open.length ? Math.min(...open.map(c => c.eta.hi)) : 0;
  return (
    <main className="home">
      <Top
        spot={spot}
        user={user}
        veg={veg}
        setVeg={setVeg}
        onPlace={openPlaces}
        onSearch={voice => go(voice ? "/search?voice=1" : "/search")}
        line={greeting({
          now: boot.now,
          loaded: !!data,
          soonest,
          next: data?.cards.find(c => !c.open)?.reason
        })}
      />
      <div className="home-body">
        {settings.preview && (
          <p className="strip note">
            <Flower size={16} />
            Preview: sample restaurants, and orders to them are only tests.
          </p>
        )}
        {!settings.open.ordering && (
          <p className="strip warn">
            {settings.open.note || "Ordering is paused for now. You can still look around."}
          </p>
        )}
        <section aria-labelledby="crave">
          <h2 id="crave">What are you craving?</h2>
          <div className="rail craving">
            {boot.cravings
              .filter(c => !veg || !/Chicken|Fish|Rolls/.test(c.name))
              .map((c, i) => (
                <Link key={c.name} to={`/search?q=${encodeURIComponent(c.name)}`}>
                  <Photo src={c.photo} eager={i < 8} />
                  <span>{c.name}</span>
                </Link>
              ))}
          </div>
        </section>
        {data?.offers.length > 0 && (
          <section aria-label="Offers" className="rail offers">
            {data.offers.map((o, i) => (
              <Link key={o.code} to="/offers" className={`deal deal-${i % 3}`}>
                <span className="deal-text">
                  <b>{o.text.split(" above ")[0]}</b>
                  <span>{o.title}</span>
                  <code>{o.code}</code>
                </span>
                <Photo src={boot.cravings[(i * 5 + 1) % boot.cravings.length]?.photo} />
              </Link>
            ))}
          </section>
        )}
        <DecideCard onClick={() => go("/decide")} />
        <section aria-labelledby="near">
          <h2 id="near" className="near">
            {data
              ? data.total
                ? `${data.total} ${data.total === 1 ? "restaurant delivers" : "restaurants deliver"} to ${spot.guess ? spot.label : spot.area?.split(",")[0] || spot.label}`
                : "Restaurants near you"
              : "Finding restaurants near you"}
          </h2>
          <div className="filters rail" role="toolbar" aria-label="Filters">
            <Chip icon={SlidersHorizontal} on={used > 0 || undefined} onClick={() => setMore(true)}>
              {used ? `Filters, ${used} on` : "Sort"}
            </Chip>
            <Chip icon={Clock3} on={f.fast} onClick={() => flip("fast")}>
              Under 30 min
            </Chip>
            <Chip icon={BadgePercent} on={f.offers} onClick={() => flip("offers")}>
              Offers
            </Chip>
            <Chip icon={Star} on={f.rated} onClick={() => flip("rated")}>
              Rating 4+
            </Chip>
            <Chip on={f.open} onClick={() => flip("open")}>
              Open now
            </Chip>
            {data?.cuisines.slice(0, 8).map(c => (
              <Chip
                key={c}
                on={f.cuisine === c}
                onClick={() => setF(x => ({ ...x, cuisine: x.cuisine === c ? "" : c }))}
              >
                {c}
              </Chip>
            ))}
          </div>
          {error && !data ? (
            <Failed error={error} retry={refresh} />
          ) : !data ? (
            <Bones count={3} />
          ) : data.cards.length ? (
            <div className="places">
              {data.cards.map((c, i) => (
                <PlaceCard key={c.id} card={c} eager={i < 2} />
              ))}
            </div>
          ) : used || veg ? (
            <Empty title="Nothing matches those filters" text="Take one off to see more restaurants.">
              <Button
                kind="quiet"
                onClick={() => {
                  setF(NONE);
                  setVeg(false);
                }}
              >
                Clear filters
              </Button>
            </Empty>
          ) : (
            <Empty
              title="We don't deliver here yet"
              text={`Agamani delivers around ${settings.city.name}. Try another address.`}
            >
              <Button onClick={openPlaces}>Change address</Button>
            </Empty>
          )}
        </section>
        <Foot />
      </div>
      <FilterSheet
        open={more}
        onClose={() => setMore(false)}
        value={f}
        onChange={setF}
        cuisines={data?.cuisines || []}
        count={data?.cards.length}
      />
    </main>
  );
}

/** A line that changes with the hour: the meal, and how soon the nearest kitchen can bring it. */
function greeting({ now, loaded, soonest, next }) {
  const meal = mealAt(now);
  if (!loaded) return meal;
  if (soonest) return `${meal}, about ${soonest} minutes away`;
  return next ? `Kitchens are resting. ${next.replace(/^Opens/, "The first opens")}` : meal;
}
function Top({ spot, user, veg, setVeg, onPlace, onSearch, line }) {
  const [hint, setHint] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setHint(h => (h + 1) % HINTS.length), 2800);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <header className="top">
        <button type="button" className="where" onClick={onPlace}>
          <MapPin size={24} aria-hidden />
          <span>
            <b>
              {spot.label}
              <ChevronDown size={18} aria-hidden />
            </b>
            <small>{spot.area || "Choose where to deliver"}</small>
          </span>
        </button>
        <Link to="/account" className="my-account" aria-label="Your account">
          {user?.name ? user.name[0].toUpperCase() : <User size={21} aria-hidden />}
        </Link>
      </header>
      <div className="top-seek">
        <div className="seek">
          <button type="button" className="seek-main" onClick={() => onSearch(false)}>
            <Search size={20} aria-hidden />
            <span>
              Search for <i key={hint}>{HINTS[hint]}</i>
            </span>
          </button>
          <IconButton icon={Mic} label="Search by voice" onClick={() => onSearch(true)} />
        </div>
        <label className={cx("veg-toggle", veg && "on")}>
          <span>Veg</span>
          <input type="checkbox" role="switch" checked={veg} onChange={e => setVeg(e.target.checked)} />
          <i aria-hidden />
        </label>
      </div>
      <p className="hello">
        <Clock3 size={15} aria-hidden />
        {line}
      </p>
    </>
  );
}
const DecideCard = ({ onClick }) => (
  <button type="button" className="decide-card" onClick={onClick}>
    <span>
      <b>
        <Wand2 size={19} aria-hidden />
        Can't decide?
      </b>
      <small>Say how many people and how much to spend. We'll put together three full meals.</small>
    </span>
    <Photo src="/food/hero-curry.webp" />
  </button>
);

function FilterSheet({ open, onClose, value: f, onChange, cuisines, count }) {
  const set = p => onChange({ ...f, ...p });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Sort and filter"
      foot={
        <div className="pair">
          <Button kind="quiet" onClick={() => onChange(NONE)}>
            Clear all
          </Button>
          <Button onClick={onClose}>{count === undefined ? "Show" : `Show ${count} restaurants`}</Button>
        </div>
      }
    >
      <fieldset className="options">
        <legend>Sort by</legend>
        {SORTS.map(([v, t]) => (
          <label key={v}>
            <span>{t}</span>
            <input type="radio" name="sort" checked={f.sort === v} onChange={() => set({ sort: v })} />
          </label>
        ))}
      </fieldset>
      <div className="form">
        <Switch on={f.open} onChange={v => set({ open: v })} label="Open now" />
        <Switch on={f.fast} onChange={v => set({ fast: v })} label="Here in 30 minutes or less" />
        <Switch on={f.rated} onChange={v => set({ rated: v })} label="Rated 4 and up" />
        <Switch on={f.offers} onChange={v => set({ offers: v })} label="With an offer" />
      </div>
      <h3 className="sub">Cost for two</h3>
      <Segmented
        label="Cost for two"
        value={f.under}
        onChange={v => set({ under: v })}
        options={[
          ["", "Any"],
          ["20000", "₹200"],
          ["30000", "₹300"],
          ["45000", "₹450"]
        ]}
      />
      <h3 className="sub">Cuisine</h3>
      <div className="wrap">
        {cuisines.map(c => (
          <Chip key={c} on={f.cuisine === c} onClick={() => set({ cuisine: f.cuisine === c ? "" : c })}>
            {c}
          </Chip>
        ))}
      </div>
    </Sheet>
  );
}
export function Foot() {
  const { settings } = useStore(),
    b = settings.brand,
    year = useMemo(() => new Date().getFullYear(), []);
  return (
    <footer className="foot">
      <div className="foot-brand">
        <Flower size={34} />
        <b>Agamani</b>
        <p lang="bn">আগমনী</p>
      </div>
      <p>In Bengal, agamani is the song that welcomes someone home. Here it is dinner that arrives.</p>
      <nav aria-label="More">
        <a href="/restaurant">Add your restaurant</a>
        <a href="/rider">Ride with us</a>
        <Link to="/help">Help</Link>
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a>
        <a href="/refunds">Refunds</a>
        <a href="/credits">Photo credits</a>
      </nav>
      <small className={cx(!b.legalName && "hush")}>
        {b.legalName}
        {b.address && `, ${b.address}`}
      </small>
      <small>
        {b.fssai && `FSSAI ${b.fssai}. `}
        {year} Agamani
      </small>
    </footer>
  );
}
