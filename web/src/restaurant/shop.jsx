import { useState } from "react";
import {
  Bell,
  CalendarDays,
  Clock3,
  FileCheck2,
  HelpCircle,
  KeyRound,
  Landmark,
  LogOut,
  MapPin,
  MessageSquareText,
  Printer,
  SlidersHorizontal,
  Store,
  Users
} from "lucide-react";
import { count, day, fromIstDate } from "../../../lib/core/util.js";
import { api } from "../shared/api.js";
import { pushState, turnOnPush } from "../shared/device.js";
import { PartnerHelp, signOut } from "../shared/partner.jsx";
import { BankSheet, payTo } from "../shared/bank.jsx";
import { Photo, Rating, Row, Sheet, Tag, useSay } from "../shared/ui.jsx";
import { useShop } from "./store.jsx";
import { PrinterSheet } from "./tools.jsx";
import { StaffSheet } from "./staff.jsx";
import {
  DetailsSheet,
  HoursSheet,
  NotesSheet,
  OrderRulesSheet,
  PapersSheet,
  PasswordSheet,
  PlaceSheet,
  SpecialSheet
} from "./shop-sheets.jsx";
// The shop itself: everything about the place, how orders come in, and this phone.

export function ShopPage() {
  const { shop, boot, me, can, setShop } = useShop(),
    say = useSay(),
    [sheet, setSheet] = useState(""),
    [push, setPush] = useState(pushState()),
    close = () => setSheet(""),
    show = name => () => setSheet(name),
    owns = can("shop");
  const notify = async () => {
    try {
      await turnOnPush("/shop", boot.push);
      setPush("on");
      say.toast("New orders will notify this phone");
    } catch (e) {
      say.fail(e);
    }
  };
  const week = shop.hours.filter(d => d.length).length,
    specials = [...Object.keys(shop.special), ...shop.holidays].sort(),
    rules = [
      shop.autoAccept && "accepted for you",
      shop.noCash && "no cash",
      shop.noLater && "no later orders",
      shop.maxLive > 0 && `up to ${shop.maxLive} at once`
    ].filter(Boolean),
    fssai = boot.papers.find(p => p.kind === "fssai");
  return (
    <main>
      <header className="shop-top">
        <Photo src={shop.photo} eager />
        <div>
          <h1>{shop.name}</h1>
          <p>
            <Rating value={shop.rating} votes={shop.votes} />
            {shop.cuisines.join(", ") || "Add your cuisines"}
          </p>
        </div>
      </header>
      <div className="pad shop-list">
        {owns && (
          <>
            <section className="block">
              <h2>Taking orders</h2>
              <Row
                icon={Clock3}
                title="Opening hours"
                text={week ? `Open ${count(week, "day")} a week` : "Not set yet"}
                onClick={show("hours")}
              />
              <Row
                icon={CalendarDays}
                title="Holidays and special days"
                text={
                  specials.length
                    ? specials
                        .slice(0, 3)
                        .map(d => day(fromIstDate(d)))
                        .join(", ")
                    : "Close for a day, or open different hours"
                }
                onClick={show("special")}
              />
              <Row
                icon={SlidersHorizontal}
                title="How orders come in"
                text={
                  rules.length
                    ? rules.join(", ").replace(/^./, c => c.toUpperCase())
                    : "You answer each one. Cash and online."
                }
                onClick={show("rules")}
              />
              <Row
                icon={MessageSquareText}
                title="Notes for customers and riders"
                text={shop.notice || shop.riderNote || "For example, which door riders should use"}
                onClick={show("notes")}
              />
            </section>
            <section className="block">
              <h2>Your restaurant</h2>
              <Row
                icon={Store}
                title="Name, photo and details"
                text={shop.about || "Add a line about your kitchen"}
                onClick={show("details")}
              />
              <Row icon={MapPin} title="Address and map pin" text={shop.address} onClick={show("place")} />
              <Row
                icon={FileCheck2}
                title="Licence and papers"
                text={shop.fssai ? `FSSAI ${shop.fssai}` : "FSSAI number needed"}
                onClick={show("papers")}
                end={
                  fssai ? (
                    <Tag tone={{ ok: "good", checking: "wait" }[fssai.state] || "bad"}>
                      {{ ok: "Checked", checking: "Being checked", fix: "Send again" }[fssai.state] ||
                        "Ran out"}
                    </Tag>
                  ) : undefined
                }
              />
              {can("money") && (
                <Row
                  icon={Landmark}
                  title="Where you get paid"
                  text={payTo(shop) || "Add your bank account or UPI ID"}
                  onClick={show("bank")}
                />
              )}
              {can("staff") && (
                <Row
                  icon={Users}
                  title="Staff"
                  text="Give people their own sign-in"
                  onClick={show("staff")}
                />
              )}
            </section>
          </>
        )}
        <section className="block">
          <h2>This phone</h2>
          {push !== "none" && (
            <Row
              icon={Bell}
              title="Notifications"
              text={
                push === "on"
                  ? "On for new orders"
                  : push === "blocked"
                    ? "Blocked in your browser settings"
                    : "Ring even when the screen is off"
              }
              onClick={push === "off" ? notify : undefined}
              end={push === "on" ? <Tag tone="good">On</Tag> : undefined}
            />
          )}
          <Row
            icon={Printer}
            title="Printer"
            text="Paper size, copies and automatic printing"
            onClick={show("printer")}
          />
          <Row icon={HelpCircle} title="Help" text="Write to support or call" onClick={show("help")} />
          {!me.support && <Row icon={KeyRound} title="Change password" onClick={show("password")} />}
          <Row
            icon={LogOut}
            title="Sign out"
            text={me.job === "owner" ? undefined : `${me.name}, ${me.title}`}
            onClick={async () =>
              (await say.confirm({
                title: "Sign out?",
                text: "This phone will stop ringing for new orders.",
                yes: "Sign out"
              })) && signOut("resto")
            }
          />
        </section>
      </div>
      <HoursSheet open={sheet === "hours"} onClose={close} />
      <SpecialSheet open={sheet === "special"} onClose={close} />
      <OrderRulesSheet open={sheet === "rules"} onClose={close} />
      <NotesSheet open={sheet === "notes"} onClose={close} />
      <DetailsSheet open={sheet === "details"} onClose={close} />
      <PlaceSheet open={sheet === "place"} onClose={close} />
      <PapersSheet open={sheet === "papers"} onClose={close} />
      <PasswordSheet open={sheet === "password"} onClose={close} />
      <PrinterSheet open={sheet === "printer"} onClose={close} />
      <StaffSheet open={sheet === "staff"} onClose={close} />
      <BankSheet
        open={sheet === "bank"}
        onClose={close}
        value={shop}
        onSave={async body => setShop((await api.post("/shop/bank", body)).shop)}
      />
      <Sheet open={sheet === "help"} onClose={close} title="Help" tall>
        <PartnerHelp
          prefix="/shop"
          brand={boot.brand}
          topics={["An order", "A payout", "A rider", "My menu", "The app", "Something else"]}
        />
      </Sheet>
    </main>
  );
}
