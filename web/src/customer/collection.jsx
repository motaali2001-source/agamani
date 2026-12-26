import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import { collection } from "../../../lib/core/picks.js";
import { useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { Bones, Button, Empty, Failed, IconButton, Photo } from "../shared/ui.jsx";
import { Places } from "./cards.jsx";
import { Filters, NO_FILTERS, filterAsk, filtersOn } from "./filters.jsx";
import { homeAsk, useStore } from "./store.jsx";
import "./home.css";

/** One of the home screen's collections, opened: "Here in 30 minutes", "Pure veg restaurants" and so on. */
export function CollectionPage({ id }) {
  const { spot, veg } = useStore(),
    { back, go } = useRouter(),
    [f, setF] = useState(NO_FILTERS),
    { data, error, refresh } = useLoad(...homeAsk(spot, veg, { ...filterAsk(f), pick: id })),
    info = collection(id);
  if (!info)
    return (
      <main className="page">
        <Empty title="That collection isn't here" text="The link may be old.">
          <Button onClick={() => go("/")}>Go to the start</Button>
        </Empty>
      </main>
    );
  return (
    <main className="page collection">
      <header className="collection-top">
        <Photo src={`/food/tall/${info.photo}.webp`} eager />
        <IconButton icon={ChevronLeft} label="Back" className="glass" size={26} onClick={() => back()} />
        <h1>{info.title}</h1>
      </header>
      <div className="pad">
        <Filters value={f} onChange={setF} cuisines={data?.cuisines} count={data?.cards.length} />
        {error && !data ? (
          <Failed error={error} retry={refresh} />
        ) : !data ? (
          <Bones count={3} />
        ) : data.cards.length ? (
          <Places cards={data.cards} eager={2} />
        ) : (
          <Empty title="No restaurant fits right now" text="Take a filter off, or look again a little later.">
            {filtersOn(f) > 0 ? (
              <Button kind="quiet" onClick={() => setF(NO_FILTERS)}>
                Clear filters
              </Button>
            ) : (
              <Button onClick={() => go("/")}>See all restaurants</Button>
            )}
          </Empty>
        )}
      </div>
    </main>
  );
}
