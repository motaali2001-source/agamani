import { useEffect, useState } from "react";
import { Bell, ChevronDown, MapPin, Megaphone, Mic, MoonStar, Search, User } from "lucide-react";
import { useLoad, useStored } from "../shared/hooks.js";
import { useBackCloses } from "../shared/layers.js";
import { Link, useRouter } from "../shared/router.jsx";
import { Bones, Brand, Button, Empty, Failed, IconButton, Strip, cx } from "../shared/ui.jsx";
import { Places } from "./cards.jsx";
import { Filters, NO_FILTERS, filterAsk, filtersOn } from "./filters.jsx";
import { Foot } from "./foot.jsx";
import { Promos, promosFrom } from "./promos.jsx";
import { Again, Explore, FoodStrip, Popular, Recommended, ShelfBones } from "./shelves.jsx";
import { homeAsk, shelvesAsk, useStore } from "./store.jsx";
import "./home.css";

const MEATY = /Chicken|Fish/;

export function Home() {
  const { boot, user, spot, veg, setVeg, settings, openPlaces } = useStore(),
    [food, setFood] = useState(""),
    [f, setF] = useState(NO_FILTERS);
  const all = useLoad(...homeAsk(spot, veg)), // what the rows are made of: filters only change the list
    { data, error, refresh } = useLoad(...homeAsk(spot, veg, { ...filterAsk(f), food })),
    { data: shelves } = useLoad(...shelvesAsk(spot, veg));
  useBackCloses(!!food, () => setFood(""));
  const used = filtersOn(f),
    plain = !food && !used,
    offers = all.data?.offers,
    // The server already puts what suits this hour first; the ones with an offer lead.
    best = (all.data?.cards || []).filter(c => c.open).sort((a, b) => !!b.offer - !!a.offer),
    first = !best.length && firstToOpen(all.data?.cards);
  const clear = () => {
    setF(NO_FILTERS);
    setFood("");
    setVeg(false);
  };
  /** Ways to look around, tucked in between the restaurants. */
  const between = plain &&
    shelves && {
      2: (
        <Explore picks={shelves.picks} best={offers?.length ? offers[0].text.split(/ (up|above) /)[0] : ""} />
      ),
      5: shelves.popular.length > 2 && <Popular dishes={shelves.popular} />
    };
  return (
    <main className="home">
      <Top />
      <div className="home-body">
        <FoodStrip
          list={boot.cravings.filter(c => !veg || !MEATY.test(c.name))}
          value={food}
          onChange={setFood}
        />
        <Filters value={f} onChange={setF} cuisines={all.data?.cuisines} count={data?.cards.length} />
        {!settings.open.ordering && (
          <Strip tone="warn" icon={Megaphone}>
            {settings.open.note || "Ordering is paused for now. You can still look around."}
          </Strip>
        )}
        {settings.notice && (
          <Strip tone="sky" icon={Megaphone}>
            {settings.notice}
          </Strip>
        )}
        {first && (
          <p className="asleep-note">
            <MoonStar size={26} aria-hidden />
            <span>
              <b>Restaurants are closed for now</b>
              {first.name} opens first,{" "}
              {first.reason.replace("Opens ", "").replace("tomorrow,", "tomorrow at")}. You can order ahead
              from any menu.
            </span>
          </p>
        )}
        {plain && settings.preview && (
          <p className="strip note">
            Preview: these restaurants and their ratings are samples, and orders are only tests.
          </p>
        )}
        {plain && <Promos list={promosFrom(all.data?.banners, offers)} />}
        {plain && user && !shelves && <ShelfBones />}
        {plain && shelves?.again.length > 0 && <Again meals={shelves.again} />}
        {plain && best.length > 3 && <Recommended cards={best.slice(0, 12)} />}
        <section className="shelf" aria-labelledby="near">
          <div className="shelf-top">
            <h2 id="near" className="heading">
              {heading({ data, food, used })}
            </h2>
            {!plain && (
              <button type="button" className="link" onClick={clear}>
                Clear
              </button>
            )}
          </div>
          {error && !data ? (
            <Failed error={error} retry={refresh} />
          ) : !data ? (
            <Bones count={3} />
          ) : data.cards.length ? (
            <Places key={food} cards={data.cards} between={between} />
          ) : !plain || veg ? (
            <Empty title="Nothing here right now" text="Try another food, or take a filter off.">
              <Button kind="line" onClick={clear}>
                Clear everything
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
    </main>
  );
}
function heading({ data, food, used }) {
  if (!data) return "Finding restaurants near you";
  const open = data.cards.filter(c => c.open).length,
    n = food || used ? data.cards.length : open,
    places = n === 1 ? "restaurant" : "restaurants";
  if (food) return `${n} ${places} for ${food}`;
  if (data.cards.length && !open) return "Opening later";
  return n ? `${n} ${places} delivering to you` : "Restaurants near you";
}
/** Of the restaurants that say when they open, the one that opens first. */
const firstToOpen = (cards = []) =>
  cards.filter(c => c.opensAt).sort((a, b) => a.opensAt - b.opensAt)[0] || null;

const HINTS = ["biryani", "pizza", "butter chicken", "burger", "momo", "masala dosa"];
/** Where it goes, who you are, and search. The search row stays at the top while the rest scrolls away. */
function Top() {
  const { boot, spot, user, veg, setVeg, openPlaces } = useStore(),
    { go } = useRouter(),
    [hint, setHint] = useState(0),
    [read] = useStored("ag-news-read", 0),
    news = boot.news[0];
  useEffect(() => {
    const t = setInterval(() => setHint(h => (h + 1) % HINTS.length), 2800);
    return () => clearInterval(t);
  }, []);
  return (
    <>
      <header className="top">
        <Brand height={38} />
        {news && (
          <Link
            to="/updates"
            className={cx("top-news", news.at > read && "new")}
            aria-label={news.at > read ? "Updates, one is new" : "Updates"}
          >
            <Bell size={24} aria-hidden />
          </Link>
        )}
        <Link to="/account" className="my-account" aria-label="Your account">
          {user?.name ? user.name[0].toUpperCase() : <User size={22} aria-hidden />}
        </Link>
        <button type="button" className="where" onClick={openPlaces}>
          <MapPin size={19} strokeWidth={2.5} aria-hidden />
          <b>{spot.label}</b>
          <ChevronDown size={20} strokeWidth={2.8} aria-hidden />
          <small>{spot.area || "Choose where to deliver"}</small>
        </button>
      </header>
      <div className="top-seek">
        <div className="seek">
          <button type="button" className="seek-main" onClick={() => go("/search")}>
            <Search size={21} strokeWidth={2.4} aria-hidden />
            <span>
              Search "<i key={hint}>{HINTS[hint]}</i>"
            </span>
          </button>
          <IconButton icon={Mic} label="Search by voice" onClick={() => go("/search?voice=1")} />
        </div>
        <label className={cx("veg-toggle", veg && "on")}>
          <span>Veg mode</span>
          <input type="checkbox" role="switch" checked={veg} onChange={e => setVeg(e.target.checked)} />
          <i aria-hidden />
        </label>
      </div>
    </>
  );
}
