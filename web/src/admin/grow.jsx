import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, BadgePercent, Image, Megaphone, Plus, Trash2 } from "lucide-react";
import { count, when } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction, useLoad } from "../shared/hooks.js";
import { PhotoPick } from "../shared/photo.jsx";
import { useRouter } from "../shared/router.jsx";
import {
  Bones,
  Button,
  Chip,
  Empty,
  Field,
  IconButton,
  Lanes,
  Photo,
  Segmented,
  Sheet,
  Strip,
  Tag,
  cx,
  useSay
} from "../shared/ui.jsx";
import { OfferForm, OfferList, newOffer } from "../restaurant/offers.jsx";
// Bringing people in and back: the pictures at the top of the customer app, offers, and messages to everyone.

const TABS = [
  ["banners", "Home screen"],
  ["offers", "Offers"],
  ["messages", "Messages"]
];
export function GrowPage() {
  const { query } = useRouter(),
    [tab, setTab] = useState(TABS.some(([k]) => k === query.tab) ? query.tab : "banners");
  return (
    <>
      <Lanes label="What" value={tab} onChange={setTab} options={TABS} />
      {{ banners: <Banners />, offers: <Offers />, messages: <Blasts /> }[tab]}
    </>
  );
}

/** Where a banner or a message can lead. */
const LINKS = [
  ["", "Nowhere"],
  ["/offers", "Offers"],
  ["/under", "Under ₹250"],
  ["/plus", "Agamani Plus"],
  ["/wallet", "Invite a friend"],
  ["/search", "Search"]
];
const FOOD = [
  "/food/tall/mutton-biryani.webp",
  "/food/tall/brass-thali.webp",
  "/food/tall/cheese-pizza.webp",
  "/food/tall/burger.webp",
  "/food/tall/chilli-chicken.webp",
  "/food/tall/masala-dosa.webp"
];
const BLANK = {
  title: "",
  text: "",
  cta: "Order now",
  link: "",
  photo: "",
  tone: "red",
  startsOn: "",
  endsOn: "",
  on: true
};
const running = b =>
  !b.on
    ? ["Off", ""]
    : b.starts > Date.now()
      ? [`From ${b.startsOn}`, "sky"]
      : b.ends && b.ends < Date.now()
        ? ["Ended", "bad"]
        : ["Showing", "good"];
export const BannerCard = ({ b }) => (
  <div className={cx("banner-card", b.tone)}>
    <Photo src={b.photo} />
    <div>
      <b>{b.title || "Big words"}</b>
      {b.text && <span>{b.text}</span>}
      {b.cta && <em>{b.cta}</em>}
    </div>
  </div>
);
function Banners() {
  const { data, put } = useLoad("/admin/banners", () => api.get("/admin/banners")),
    [v, setV] = useState(null),
    [notice, setNotice] = useState(""),
    say = useSay();
  useEffect(() => setNotice(data?.notice || ""), [data?.notice]);
  const act = useAction(async (job, done) => {
    try {
      put(await job());
      setV(null);
      if (done) say.toast(done);
    } catch (e) {
      say.fail(e);
    }
  });
  const move = (i, by) => {
    const ids = data.banners.map(b => b.id),
      [x] = ids.splice(i, 1);
    ids.splice(i + by, 0, x);
    act.run(() => api.post("/admin/banners/order", { ids }));
  };
  if (!data) return <Bones count={2} />;
  return (
    <>
      <section className="block">
        <h2>One line for everyone</h2>
        <p className="muted">Shown at the top of the customer app until you take it away.</p>
        <div className="tools pad-top">
          <input
            className="plain-input"
            value={notice}
            onChange={e => setNotice(e.target.value)}
            maxLength={160}
            aria-label="Notice"
            placeholder="Heavy rain today, deliveries may take longer"
          />
          <Button
            kind="line"
            disabled={notice === data.notice}
            busy={act.busy}
            onClick={() =>
              act.run(
                () => api.post("/admin/notice", { notice }),
                notice ? "Everyone sees it now" : "Taken away"
              )
            }
          >
            Save
          </Button>
        </div>
      </section>
      <section className="block">
        <header>
          <h2>Banners</h2>
          <Button size="small" icon={Plus} onClick={() => setV({ ...BLANK, photo: FOOD[0] })}>
            New banner
          </Button>
        </header>
        {data.banners.map((b, i) => (
          <article key={b.id} className="banner-row">
            <button type="button" onClick={() => setV({ ...BLANK, ...b })} aria-label={`Change ${b.title}`}>
              <BannerCard b={b} />
            </button>
            <div>
              <Tag tone={running(b)[1]}>{running(b)[0]}</Tag>
              <span className="grow" />
              <IconButton
                icon={ArrowUp}
                size={19}
                label="Show earlier"
                disabled={!i}
                onClick={() => move(i, -1)}
              />
              <IconButton
                icon={ArrowDown}
                size={19}
                label="Show later"
                disabled={i === data.banners.length - 1}
                onClick={() => move(i, 1)}
              />
              <input
                type="checkbox"
                role="switch"
                className="switch"
                aria-label={`${b.title} showing`}
                checked={b.on}
                onChange={e => act.run(() => api.post("/admin/banners", { ...b, on: e.target.checked }))}
              />
            </div>
          </article>
        ))}
        {!data.banners.length && (
          <Empty
            icon={Image}
            title="No banners yet"
            text="A festival, a new kitchen, a weekend offer: put it where everyone looks first."
          />
        )}
      </section>
      <Sheet
        open={!!v}
        onClose={() => setV(null)}
        title={v?.id ? "Change banner" : "New banner"}
        tall
        foot={
          <div className={v?.id ? "pair" : ""}>
            {v?.id && (
              <Button
                kind="line"
                icon={Trash2}
                className="down"
                onClick={() => act.run(() => api.del(`/admin/banners/${v.id}`), "Banner deleted")}
              >
                Delete
              </Button>
            )}
            <Button
              wide
              busy={act.busy}
              disabled={(v?.title || "").trim().length < 2 || !v?.photo}
              onClick={() => act.run(() => api.post("/admin/banners", v), "Banner saved")}
            >
              Save banner
            </Button>
          </div>
        }
      >
        {v && (
          <div className="form">
            <BannerCard b={v} />
            <Field
              label="Big words"
              value={v.title}
              onChange={e => setV({ ...v, title: e.target.value })}
              maxLength={40}
              placeholder="Weekend biryani"
            />
            <Field
              label="Smaller words"
              value={v.text}
              onChange={e => setV({ ...v, text: e.target.value })}
              maxLength={80}
            />
            <div>
              <span className="lab">Colour</span>
              <div className="wrap">
                {[
                  ["red", "Red"],
                  ["dark", "Dark"],
                  ["green", "Green"],
                  ["gold", "Gold"]
                ].map(([k, t]) => (
                  <Chip key={k} on={v.tone === k} onClick={() => setV({ ...v, tone: k })}>
                    {t}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <span className="lab">Photo</span>
              <div className="food-pick">
                {FOOD.map(f => (
                  <button
                    key={f}
                    type="button"
                    className={cx(v.photo === f && "on")}
                    aria-label="Use this photo"
                    onClick={() => setV({ ...v, photo: f })}
                  >
                    <Photo src={f} />
                  </button>
                ))}
              </div>
              <PhotoPick
                value={FOOD.includes(v.photo) ? "" : v.photo}
                onChange={photo => setV({ ...v, photo })}
                add="Or add your own"
                width={1000}
                ratio={1.2}
              />
            </div>
            <div>
              <span className="lab">A tap opens</span>
              <div className="wrap">
                {LINKS.map(([k, t]) => (
                  <Chip key={k} on={v.link === k} onClick={() => setV({ ...v, link: k })}>
                    {t}
                  </Chip>
                ))}
              </div>
              <Field
                className="pad-top"
                label="Or an address on your site"
                value={v.link}
                onChange={e => setV({ ...v, link: e.target.value.trim() })}
                placeholder="/r/handi-mahal"
                autoCapitalize="none"
              />
            </div>
            <Field
              label="Words on the button"
              value={v.cta}
              onChange={e => setV({ ...v, cta: e.target.value })}
              maxLength={20}
            />
            <div className="two">
              <Field
                label="First day"
                type="date"
                value={v.startsOn}
                onChange={e => setV({ ...v, startsOn: e.target.value })}
                note="Empty to start now"
              />
              <Field
                label="Last day"
                type="date"
                value={v.endsOn}
                onChange={e => setV({ ...v, endsOn: e.target.value })}
                note="Empty to keep it"
              />
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

function Offers() {
  const { data, put } = useLoad("/admin/offers", () => api.get("/admin/offers")),
    [v, setV] = useState(null),
    say = useSay();
  const save = useAction(async o => {
    try {
      put(await api.post("/admin/offers", o));
      setV(null);
      say.toast("Offer saved");
    } catch (e) {
      say.fail(e);
    }
  });
  const drop = async o => {
    if (
      !(await say.confirm({
        title: `Delete ${o.code}?`,
        text: "People who used it keep their discount.",
        yes: "Delete",
        danger: true
      }))
    )
      return;
    try {
      put(await api.del(`/admin/offers/${o.code}`));
    } catch (e) {
      say.fail(e);
    }
  };
  if (!data) return <Bones kind="line" count={4} />;
  const ours = data.offers.filter(o => !o.rid),
    theirs = data.offers.filter(o => o.rid);
  return (
    <>
      <section className="block">
        <header>
          <h2>Agamani pays for these</h2>
          <Button size="small" icon={Plus} onClick={() => setV(newOffer())}>
            New offer
          </Button>
        </header>
        <OfferList
          data={{ offers: ours }}
          onEdit={setV}
          onSwitch={save.run}
          onDelete={drop}
          empty={
            <Empty icon={BadgePercent} title="No offers yet" text="A first-order offer is a good start." />
          }
        />
      </section>
      {theirs.length > 0 && (
        <section className="block">
          <h2>Restaurants pay for these</h2>
          {theirs.map(o => (
            <div key={o.code} className="kv">
              <span>
                <b>{o.code}</b>
                <small>
                  {" "}
                  {o.text}, used {count(o.used, "time")}
                </small>
              </span>
              <Tag tone={o.on ? "good" : ""}>{o.on ? "Running" : "Off"}</Tag>
            </div>
          ))}
        </section>
      )}
      <Sheet
        open={!!v}
        onClose={() => setV(null)}
        title={v?.saved ? v.code : "New offer"}
        tall
        foot={
          <Button
            wide
            busy={save.busy}
            disabled={(v?.code || "").length < 4 || (v?.title || "").length < 3}
            onClick={() => save.run(v)}
          >
            Save offer
          </Button>
        }
      >
        {v && (
          <>
            <OfferForm value={v} onChange={setV} />
            <p className="muted pad-top">Agamani pays for this discount, not the restaurant.</p>
          </>
        )}
      </Sheet>
    </>
  );
}

const PARTY = { user: "Customers", resto: "Restaurants", rider: "Riders" };
/** A message to everyone: a notification on the phones that allow it, and a line inside the app for the rest. */
function Blasts() {
  const { data, put } = useLoad("/admin/blasts", () => api.get("/admin/blasts")),
    [v, setV] = useState({ party: "user", title: "", body: "", url: "" }),
    say = useSay();
  const send = useAction(async () => {
    if (
      !(await say.confirm({
        title: `Send to all ${PARTY[v.party].toLowerCase()}?`,
        text: `“${v.title}” goes out now. It can't be called back from their phones.`,
        yes: "Send now"
      }))
    )
      return;
    try {
      put(await api.post("/admin/blasts", v));
      setV({ party: v.party, title: "", body: "", url: "" });
      say.toast("Sent");
    } catch (e) {
      say.fail(e);
    }
  });
  const drop = async b => {
    try {
      put(await api.del(`/admin/blasts/${b.id}`));
    } catch (e) {
      say.fail(e);
    }
  };
  if (!data) return <Bones kind="line" count={4} />;
  return (
    <>
      <section className="block">
        <h2>Write to everyone</h2>
        <div className="form">
          <Segmented
            label="Who to"
            value={v.party}
            onChange={party => setV({ ...v, party, url: "" })}
            options={Object.entries(PARTY)}
          />
          <Field
            label="Title"
            value={v.title}
            onChange={e => setV({ ...v, title: e.target.value })}
            maxLength={60}
            placeholder="Free delivery this weekend"
          />
          <Field
            as="textarea"
            rows={2}
            label="Message"
            value={v.body}
            onChange={e => setV({ ...v, body: e.target.value })}
            maxLength={180}
            note={`${180 - v.body.length} letters left`}
          />
          {v.party === "user" && (
            <div>
              <span className="lab">A tap opens</span>
              <div className="wrap">
                {LINKS.map(([k, t]) => (
                  <Chip key={k} on={v.url === k} onClick={() => setV({ ...v, url: k })}>
                    {k ? t : "The home screen"}
                  </Chip>
                ))}
              </div>
            </div>
          )}
          <Strip icon={Megaphone}>
            {count(data.reach[v.party], "phone")} can be notified.{" "}
            {v.party === "user"
              ? "Everyone else sees it inside the app."
              : "Others see it when they open the app."}
          </Strip>
          <Button
            busy={send.busy}
            disabled={v.title.trim().length < 3 || v.body.trim().length < 3}
            onClick={send.run}
          >
            Send
          </Button>
        </div>
      </section>
      <section className="block">
        <h2>Sent before</h2>
        {data.blasts.map(b => (
          <div key={b.id} className="pay-row">
            <span>
              <b>{b.title}</b>
              <small>{b.body}</small>
              <small>
                {PARTY[b.party]}, {when(b.at, Date.now())}, {count(b.phones, "phone")} by {b.by}
              </small>
            </span>
            <IconButton icon={Trash2} size={19} label="Take it out of the app" onClick={() => drop(b)} />
          </div>
        ))}
        {!data.blasts.length && <p className="muted">Nothing sent yet.</p>}
      </section>
    </>
  );
}
