import { useState } from "react";
import { Phone } from "lucide-react";
import { when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { useRouter } from "../shared/router.jsx";
import { Button, Chip, Field, Row, useSay } from "../shared/ui.jsx";
import { PhotoClip } from "../shared/photo.jsx";
import { TicketSheet } from "../shared/partner.jsx";
import { Members } from "./members.jsx";
import { useStore } from "./store.jsx";
import "./offers.css";

const TOPICS = [
  "Something is missing",
  "Food quality",
  "Wrong item",
  "Late delivery",
  "Payment or refund",
  "Delivery partner",
  "Something else"
];
export function HelpPage() {
  const { user, settings } = useStore(),
    { query: at } = useRouter(),
    say = useSay(),
    { data, refresh } = useLoad(user ? "tickets" : null, () => api.get("/tickets")),
    { data: orders } = useLoad(user ? "orders" : null, () => api.get("/orders"));
  const [topic, setTopic] = useState(""),
    [text, setText] = useState(""),
    [oid, setOid] = useState(at.order || ""),
    [photo, setPhoto] = useState(""),
    [open, setOpen] = useState(null),
    b = settings.brand;
  const send = useAction(async () => {
    try {
      await api.post("/tickets", { topic, text, oid, photo });
      setText("");
      setTopic("");
      setPhoto("");
      refresh();
      say.toast("Sent. We'll reply here.");
    } catch (e) {
      say.fail(e);
    }
  });
  return (
    <Members title="Help">
      <div className="pad">
        <div className="pair help-ways">
          {b.supportPhone && (
            <a className="btn btn-quiet" href={`tel:${b.supportPhone}`}>
              <Phone size={19} aria-hidden />
              Call us
            </a>
          )}
          {b.supportWhatsapp && (
            <a
              className="btn btn-quiet"
              href={`https://wa.me/91${b.supportWhatsapp}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              WhatsApp
            </a>
          )}
        </div>
        <section className="help-ask">
          <h2>What can we help with?</h2>
          <div className="wrap">
            {TOPICS.map(t => (
              <Chip key={t} on={topic === t} onClick={() => setTopic(t)}>
                {t}
              </Chip>
            ))}
          </div>
          {topic && (
            <div className="form">
              {orders?.orders.length > 0 && (
                <Field label="Which order?" as="select">
                  {a => (
                    <select {...a} value={oid} onChange={e => setOid(e.target.value)}>
                      <option value="">Not about an order</option>
                      {orders.orders.map(o => (
                        <option key={o.id} value={o.id}>
                          {o.rest.name}, {when(o.created, Date.now())}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              )}
              <Field
                as="textarea"
                label="Tell us what happened"
                value={text}
                onChange={e => setText(e.target.value)}
                maxLength={1000}
                rows={4}
              />
              <PhotoClip
                value={photo}
                onChange={setPhoto}
                label="Add a photo of the food"
                kind="help"
                width={1000}
              />
              <Button wide busy={send.busy} disabled={text.trim().length < 5} onClick={send.run}>
                Send
              </Button>
            </div>
          )}
        </section>
        {data?.tickets.length > 0 && (
          <>
            <h2 className="heading">Your messages</h2>
            {data.tickets.map(t => (
              <Row
                key={t.id}
                title={t.topic}
                text={t.talk.at(-1)?.text}
                end={t.status === "answered" ? "Replied" : t.status === "closed" ? "Closed" : "Open"}
                onClick={() => setOpen(t)}
              />
            ))}
          </>
        )}
        <TicketSheet
          prefix=""
          value={open}
          onClose={() => setOpen(null)}
          onChange={t => {
            setOpen(t);
            refresh();
          }}
        />
      </div>
    </Members>
  );
}
