import { Bookmark } from "lucide-react";
import { api, query } from "../shared/api.js";
import { useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { Bones, Button, Empty, Failed } from "../shared/ui.jsx";
import { Places } from "./cards.jsx";
import { Members } from "./members.jsx";
import { useStore } from "./store.jsx";

export function SavedPage() {
  const { user, spot, favs } = useStore(),
    { go } = useRouter(),
    { data, error, refresh } = useLoad(user ? `favs${favs.length}` : null, () =>
      api.get(`/favs${query({ lat: spot.lat, lng: spot.lng })}`)
    );
  return (
    <Members title="Saved restaurants" text="Then you can save restaurants and find them here.">
      <div className="pad">
        {error && !data ? (
          <Failed error={error} retry={refresh} />
        ) : !data ? (
          <Bones count={2} />
        ) : data.cards.length ? (
          <Places cards={data.cards} />
        ) : (
          <Empty
            icon={Bookmark}
            title="Nothing saved yet"
            text="Tap the bookmark on a restaurant to keep it here."
          >
            <Button onClick={() => go("/")}>See restaurants</Button>
          </Empty>
        )}
      </div>
    </Members>
  );
}
