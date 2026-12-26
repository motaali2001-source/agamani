import { useEffect } from "react";
import { Bell, ChevronRight } from "lucide-react";
import { when } from "../../../lib/core/util.js";
import { useStored } from "../shared/hooks.js";
import { Link, useRouter } from "../shared/router.jsx";
import { Empty, TopBar } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";
import "./account.css";

/** What Agamani has written to everyone lately. Opening the page counts as having read it. */
export function UpdatesPage() {
  const { boot } = useStore(),
    { back } = useRouter(),
    [, setRead] = useStored("ag-news-read", 0),
    list = boot.news;
  useEffect(() => {
    if (list[0]) setRead(list[0].at);
  }, [list[0]?.at]);
  return (
    <main className="page updates">
      <TopBar title="Updates" onBack={() => back()} />
      <div className="pad">
        {list.map(n => {
          const Box = n.url ? Link : "article";
          return (
            <Box key={n.id} className="update" {...(n.url && { to: n.url })}>
              <span>
                <small>{when(n.at, Date.now())}</small>
                <b>{n.title}</b>
                <p>{n.body}</p>
              </span>
              {n.url && <ChevronRight size={20} aria-hidden />}
            </Box>
          );
        })}
        {!list.length && (
          <Empty icon={Bell} title="Nothing new" text="Offers and news from Agamani show up here." />
        )}
      </div>
    </main>
  );
}
