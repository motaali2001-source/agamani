import { api, query } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { Bones, Button, Empty, Failed, Photo } from "../shared/ui.jsx";
import { PlaceDishes } from "./cards.jsx";
import { useStore } from "./store.jsx";
import "./home.css";

const MOST = 25000;
/** Everything that costs ₹250 or less, restaurant by restaurant. */
export function UnderPage() {
  const { spot, veg } = useStore(),
    { go } = useRouter(),
    ask = `/under${query({ lat: spot.lat.toFixed(4), lng: spot.lng.toFixed(4), veg, most: MOST })}`,
    { data, error, refresh } = useLoad(ask, () => api.get(ask));
  return (
    <main className="page collection">
      <header className="collection-top under">
        <Photo src="/food/tall/chowmein.webp" eager />
        <h1>Under ₹250</h1>
        <p>Full plates and quick bites, ready to add</p>
      </header>
      <div className="pad">
        {error && !data ? (
          <Failed error={error} retry={refresh} />
        ) : !data ? (
          <Bones count={3} />
        ) : data.groups.length ? (
          data.groups.map(g => <PlaceDishes key={g.card.id} card={g.card} items={g.items} />)
        ) : (
          <Empty
            title="No restaurant is open right now"
            text="Come back a little later, or order ahead from a menu."
          >
            <Button onClick={() => go("/")}>See all restaurants</Button>
          </Empty>
        )}
      </div>
    </main>
  );
}
