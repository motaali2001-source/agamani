import { Megaphone, X } from "lucide-react";
import { useStored } from "./hooks.js";
import { IconButton } from "./ui.jsx";

/** The newest message from the Agamani team, on the partners' first screen until this phone closes it. */
export function News({ list, app }) {
  const [closed, setClosed] = useStored(`ag-news-${app}`, 0),
    n = list?.[0];
  if (!n || n.at <= closed) return null;
  return (
    <section className="news" aria-label="From Agamani">
      <Megaphone size={22} aria-hidden />
      <div>
        <b>{n.title}</b>
        <p>{n.body}</p>
      </div>
      <IconButton icon={X} size={20} label="Close" onClick={() => setClosed(n.at)} />
    </section>
  );
}
