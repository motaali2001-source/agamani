import { useEffect, useState } from "react";
import {
  BadgePercent,
  Bell,
  Bookmark,
  ChevronRight,
  Crown,
  EyeOff,
  FileText,
  HelpCircle,
  Leaf,
  LogOut,
  MapPin,
  ReceiptText,
  Trash2,
  UserRound,
  Wallet,
  Wand2
} from "lucide-react";
import { day, inr } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { pushEndpoint, pushState, turnOnPush } from "../shared/device.js";
import { Link, useRouter } from "../shared/router.jsx";
import { Button, Field, Sheet, Switch, cx, useSay } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";
import "./account.css";

/** One line in a group. It opens a screen, or runs something. */
const Item = ({ icon: Icon, title, text, to, href, onClick, danger }) => {
  const Tag = to ? Link : href ? "a" : "button";
  return (
    <Tag
      className={cx("item", danger && "danger")}
      to={to}
      href={href}
      type={Tag === "button" ? "button" : undefined}
      onClick={onClick}
    >
      <i>
        <Icon size={18} aria-hidden />
      </i>
      <span>{title}</span>
      {text && <small>{text}</small>}
      <ChevronRight size={18} aria-hidden />
    </Tag>
  );
};
const Group = ({ title, children }) => (
  <section className="group">
    <h2>{title}</h2>
    {children}
  </section>
);

export function AccountPage() {
  const { boot, user, needUser, refresh, settings, openPlaces, veg, setVeg, host, setHost, setMet } =
      useStore(),
    { go } = useRouter(),
    say = useSay(),
    [edit, setEdit] = useState(false),
    [push, setPush] = useState(pushState());
  const out = async () => {
    if (!(await say.confirm({ title: "Log out?", text: "Your cart stays on this phone.", yes: "Log out" })))
      return;
    await api.post("/auth/out", { kind: "user", push: await pushEndpoint() }).catch(() => {});
    localStorage.removeItem("ag-push");
    localStorage.removeItem("ag-spot");
    setMet(false); // back to the welcome screen
    await refresh();
    go("/");
  };
  const remove = async () => {
    const sure = await say.confirm({
      title: "Delete your account?",
      text: "Your name, number, addresses, credit and membership are erased for good. Bills are kept without your details, as tax law asks.",
      yes: "Delete for good",
      danger: true
    });
    if (!sure) return;
    try {
      await api.del("/me");
      localStorage.clear();
      setMet(false);
      say.toast("Your account is deleted");
      await refresh();
      go("/");
    } catch (e) {
      say.fail(e);
    }
  };
  const notify = async () => {
    try {
      await turnOnPush("", boot.push);
      setPush("on");
      say.toast("Notifications are on");
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <main className="page account">
      <Me user={user} onEdit={() => setEdit(true)} onSign={needUser} />
      {settings.plus.on && (
        <Link to="/plus" className="plus-line">
          <Crown size={24} aria-hidden />
          <span>
            <b>Agamani Plus</b>
            <small>
              {user?.plusUntil
                ? `Active until ${day(user.plusUntil)}`
                : `Free delivery above ${inr(settings.plus.freeAbove)}`}
            </small>
          </span>
          <em>
            {!boot.pay.online
              ? "Coming soon"
              : user?.plusUntil
                ? "Extend"
                : `Join for ${inr(settings.plus.price)}`}
            <ChevronRight size={16} aria-hidden />
          </em>
        </Link>
      )}
      <div className="quick">
        <Link to="/wallet">
          <Wallet size={21} aria-hidden />
          <span>
            <b>Credits</b>
            <small>{user ? inr(user.credit) : "Give and get"}</small>
          </span>
        </Link>
        <Link to="/offers">
          <BadgePercent size={21} aria-hidden />
          <span>
            <b>Offers</b>
            <small>See them all</small>
          </span>
        </Link>
      </div>
      <Group title="Your preferences">
        <div className="item">
          <i>
            <Leaf size={18} aria-hidden />
          </i>
          <Switch on={veg} onChange={setVeg} label="Veg mode" />
        </div>
        <div className="item">
          <i>
            <EyeOff size={18} aria-hidden />
          </i>
          <Switch
            on={host}
            onChange={setHost}
            label="Hide prices for guests"
            note="They show only in the cart"
          />
        </div>
        {push === "off" && (
          <Item icon={Bell} title="Turn on notifications" text="Live order updates" onClick={notify} />
        )}
      </Group>
      <Group title="Food delivery">
        <Item icon={ReceiptText} title="Your orders" to="/orders" />
        <Item
          icon={MapPin}
          title="Address book"
          text={boot.addresses.length ? `${boot.addresses.length} saved` : ""}
          onClick={openPlaces}
        />
        <Item icon={Bookmark} title="Saved restaurants" to="/saved" />
        <Item icon={Wand2} title="Plan a meal" to="/decide" />
        <Item icon={HelpCircle} title="Help with an order" to="/help" />
        <Item icon={Bell} title="Updates from Agamani" to="/updates" />
      </Group>
      <Group title="More">
        <Item icon={FileText} title="Terms, privacy and refunds" href="/terms" />
        {user && <Item icon={LogOut} title="Log out" onClick={out} />}
        {user && <Item icon={Trash2} title="Delete account" danger onClick={remove} />}
      </Group>
      {user && <EditMe open={edit} onClose={() => setEdit(false)} />}
    </main>
  );
}

const Me = ({ user, onEdit, onSign }) =>
  user?.name ? (
    <button type="button" className="me" onClick={onEdit}>
      <span className="me-face">{user.name[0].toUpperCase()}</span>
      <span>
        <b>{user.name}</b>
        <small>{user.phone ? `+91 ${user.phone}` : user.email}</small>
        <em>
          Edit profile
          <ChevronRight size={15} aria-hidden />
        </em>
      </span>
    </button>
  ) : (
    <div className="me">
      <span className="me-face">
        <UserRound size={28} aria-hidden />
      </span>
      <span>
        <b>Your profile</b>
        <small>Sign in to see your orders, addresses and credits</small>
      </span>
      <Button kind="line" size="small" onClick={onSign}>
        Sign in
      </Button>
    </div>
  );

function EditMe({ open, onClose }) {
  const { user, refresh } = useStore(),
    [v, setV] = useState({ name: "", phone: "" }),
    say = useSay();
  useEffect(() => {
    if (open) setV({ name: user.name, phone: user.phone });
  }, [open]);
  const save = useAction(async () => {
    await api.post("/me", v);
    await refresh();
    onClose();
    say.toast("Saved");
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Your profile"
      foot={
        <Button wide busy={save.busy} onClick={save.run}>
          Save
        </Button>
      }
    >
      <div className="form">
        <Field
          label="Name"
          value={v.name}
          onChange={e => setV({ ...v, name: e.target.value })}
          maxLength={60}
          autoComplete="name"
        />
        <Field
          label="Mobile number"
          type="tel"
          inputMode="numeric"
          value={v.phone}
          onChange={e => setV({ ...v, phone: e.target.value })}
          error={save.error?.message}
          note="Delivery partners call this number"
        />
        {user.email && <p className="muted">Signed in with {user.email}</p>}
      </div>
    </Sheet>
  );
}
