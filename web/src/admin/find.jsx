import { useEffect, useState } from "react";
import { ReceiptText } from "lucide-react";
import { api, query } from "../shared/api.js";
import { useDebounced, useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { Bones, Empty, Seek, Sheet, Tag } from "../shared/ui.jsx";
import { useAdmin } from "./store.jsx";
import { Face } from "./parts.jsx";
// One box that finds an order, a restaurant, a rider or a customer by code, name or mobile number.

const KIND = { order: "Order", shop: "Restaurant", rider: "Rider", customer: "Customer" };
const PLACE = { shop: "/restaurants/", rider: "/riders/", customer: "/customers/" };
export function FindSheet({ open, onClose }) {
  const [q, setQ] = useState(""),
    word = useDebounced(q.trim(), 220),
    ready = word.length > 1,
    { data } = useLoad(ready ? `find:${word}` : null, () => api.get(`/admin/find${query({ q: word })}`)),
    { openOrder } = useAdmin(),
    { go } = useRouter();
  useEffect(() => {
    if (open) setQ("");
  }, [open]);
  return (
    <Sheet open={open} onClose={onClose} title="Find anything" tall>
      <div className="find-box">
        <Seek value={q} onChange={setQ} placeholder="Order code, name or mobile" data-autofocus autoFocus />
      </div>
      {!ready ? (
        <p className="muted pad-top">
          Try the last letters of an order code, part of a name, or a 10-digit mobile number.
        </p>
      ) : !data ? (
        <div className="pad-top">
          <Bones kind="line" count={4} />
        </div>
      ) : data.rows.length ? (
        data.rows.map(r => (
          <button
            key={r.kind + r.id}
            type="button"
            className="person-row"
            onClick={() => {
              onClose();
              if (r.kind === "order") openOrder(r.id);
              else go(PLACE[r.kind] + r.id);
            }}
          >
            {r.kind === "order" ? (
              <span className="face letter">
                <ReceiptText size={22} aria-hidden />
              </span>
            ) : (
              <Face name={r.title} photo={r.photo} round={r.kind !== "shop"} />
            )}
            <span>
              <b>{r.title}</b>
              <small>{r.text}</small>
            </span>
            <span className="end">
              <Tag>{KIND[r.kind]}</Tag>
            </span>
          </button>
        ))
      ) : (
        <Empty title="Nothing found" text="Check the spelling, or try fewer letters." />
      )}
    </Sheet>
  );
}
