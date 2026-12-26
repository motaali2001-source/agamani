import { Refuse, MIN } from "./util.js";
// The one place that says what may happen to an order, who may do it, and what changes. No database, no network.
export const STEPS = ["Placed", "Cooking", "Packed", "On the way", "At your door", "Delivered"];
export const LIVE = ["scheduled", "placed", "preparing", "ready", "picked_up"];
export const STATUS_TEXT = {
  pending_payment: "Waiting for payment",
  scheduled: "Scheduled",
  placed: "Waiting for the restaurant",
  preparing: "Being cooked",
  ready: "Packed",
  picked_up: "On the way",
  delivered: "Delivered",
  cancelled: "Cancelled"
};
/** How many of the six petals are lit. */
export function petals(o) {
  if (o.status === "delivered") return 6;
  if (o.status === "picked_up") return o.stage === "at_door" ? 5 : 4;
  return { placed: 1, preparing: 2, ready: 3 }[o.status] || 0;
}

const RULES = {
  paid: { who: ["system"], from: ["pending_payment"], wrong: "This order isn't waiting for payment." },
  release: { who: ["system"], from: ["scheduled"], wrong: "This order isn't scheduled." },
  accept: { who: ["resto", "admin"], from: ["placed"], wrong: "This order has already been answered." },
  reject: {
    who: ["resto", "admin", "system"],
    from: ["placed"],
    wrong: "This order has already been answered."
  },
  delay: {
    who: ["resto", "admin"],
    from: ["preparing"],
    wrong: "Only an order being cooked can be given more time."
  },
  ready: { who: ["resto", "admin"], from: ["preparing"], wrong: "This order isn't being cooked." },
  short: {
    who: ["resto", "admin"],
    from: ["placed", "preparing"],
    wrong: "Dishes can be taken out only until the order is packed."
  },
  at_shop: {
    who: ["rider"],
    from: ["preparing", "ready"],
    wrong: "This order has already left the restaurant."
  },
  pick: {
    who: ["rider", "admin"],
    from: ["preparing", "ready"],
    wrong: "This order can't be picked up now."
  },
  at_door: { who: ["rider"], from: ["picked_up"], wrong: "Pick the order up first." },
  deliver: { who: ["rider", "admin"], from: ["picked_up"], wrong: "This order isn't on the way." },
  cancel: {
    who: ["user", "resto", "admin", "system"],
    from: ["pending_payment", "scheduled", "placed", "preparing", "ready", "picked_up"],
    wrong: "This order is already finished."
  }
};
export const FREE_CANCEL = 60e3;
/** Customers can cancel for free until the restaurant starts cooking, and for a minute after ordering. */
export function canCancel(o, now) {
  if (["pending_payment", "scheduled", "placed"].includes(o.status)) return true;
  return o.status === "preparing" && now - o.placed_at < FREE_CANCEL;
}

/** Returns { patch, tell }: the columns to change and who should hear about it. Throws Refuse if the move isn't allowed. */
export function advance(o, act, who, x, now) {
  const rule = RULES[act];
  if (!rule || !rule.who.includes(who))
    throw new Refuse("You can't do that to this order.", 403, "not_allowed");
  if (!rule.from.includes(o.status))
    throw new Refuse(o.status === "cancelled" ? "This order was cancelled." : rule.wrong, 409, "too_late");
  const log = [...(o.data.log || []), { act, who, at: now, ...(x.note ? { note: x.note } : {}) }];
  const step = (patch, data, tell) => ({
    patch: { ...patch, updated: now, data: { ...o.data, ...data, log } },
    tell
  });
  const rest = o.data.rest.name,
    code = o.code,
    first = `${o.data.lines[0].name}${o.data.lines.length > 1 ? ` and ${o.data.lines.length - 1} more` : ""}`;

  if (act === "paid" || act === "release") {
    const later = act === "paid" && o.sched_at && x.releaseAt > now;
    if (later)
      return step({ status: "scheduled", paid: true }, {}, [
        { to: "user", title: "Order scheduled", body: `${rest} will start on it in time.` }
      ]);
    return step({ status: "placed", placed_at: now, ...(act === "paid" ? { paid: true } : {}) }, {}, [
      { to: "resto", ring: true, title: `New order ${code}`, body: first },
      ...(act === "release"
        ? [{ to: "user", title: "Your scheduled order is starting", body: `Sent to ${rest}.` }]
        : [])
    ]);
  }
  if (act === "accept") {
    const prep = Math.min(120, Math.max(5, Math.round(x.prep) || 20));
    return step({ status: "preparing", accepted_at: now, prep_min: prep }, x.auto ? { auto: true } : {}, [
      { to: "user", title: `${rest} is cooking your order`, body: `Ready in about ${prep} minutes.` }
    ]);
  }
  if (act === "delay") {
    const add = Math.min(30, Math.max(5, Math.round(x.min) || 5));
    if ((o.data.delays || 0) >= 3)
      throw new Refuse("This order has already been given more time three times.", 409, "too_late");
    const soFar = Math.max(o.prep_min, Math.ceil((now - o.accepted_at) / MIN));
    return step({ prep_min: soFar + add }, { delays: (o.data.delays || 0) + 1 }, [
      { to: "user", title: "A little more time needed", body: `${rest} needs ${add} more minutes.` },
      { to: "rider", title: `Order ${code} is delayed`, body: `${add} more minutes at ${rest}.` }
    ]);
  }
  if (act === "short")
    return step(
      { total: x.bill.total },
      { bill: x.bill, lines: x.lines, gone: [...(o.data.gone || []), ...x.gone] },
      [
        {
          to: "user",
          ring: true,
          title: `${x.names} ${x.gone.length > 1 ? "aren't" : "isn't"} available`,
          body: `${rest} is making the rest. ${x.back}`
        }
      ]
    );
  if (act === "ready")
    return step({ status: "ready", ready_at: now }, {}, [
      { to: "rider", title: `Order ${code} is packed`, body: `Collect it from ${rest}.` },
      { to: "user", title: "Your order is packed", body: "A delivery partner will pick it up now." }
    ]);
  if (act === "at_shop") {
    if (o.stage !== "to_shop") throw new Refuse("You're already marked at the restaurant.", 409, "too_late");
    return step({ stage: "at_shop" }, { atShop: now }, [
      { to: "resto", title: "Rider has arrived", body: `Hand over order ${code}.` }
    ]);
  }
  if (act === "pick")
    return step(
      { status: "picked_up", stage: "to_door", picked_at: now, ...(o.ready_at ? {} : { ready_at: now }) },
      {},
      [
        {
          to: "user",
          title: "Your food is on the way",
          body: `Keep PIN ${o.data.pin} ready for the delivery partner.`
        }
      ]
    );
  if (act === "at_door") {
    if (o.stage === "at_door") throw new Refuse("You're already marked at the door.", 409, "too_late");
    return step({ stage: "at_door" }, { atDoor: now }, [
      {
        to: "user",
        ring: true,
        title: "Your delivery partner is at the door",
        body: o.data.leave
          ? "Your food will be left where you asked."
          : `Share PIN ${o.data.pin} to get your food.`
      }
    ]);
  }
  if (act === "deliver")
    return step(
      { status: "delivered", stage: "done", done_at: now, paid: true },
      { proof: x.proof || "", doneBy: x.how || "pin" },
      [{ to: "user", title: "Delivered. Enjoy your meal", body: `How was the food from ${rest}?` }]
    );
  if (act === "reject" || act === "cancel") {
    const why = String(x.reason || "").slice(0, 160) || "Cancelled";
    const tell = [];
    if (who !== "user")
      tell.push({
        to: "user",
        title: `Order ${code} was cancelled`,
        body: `${why}${x.refund ? ` ${x.refund}` : ""}`
      });
    if (who !== "resto" && o.status !== "pending_payment" && o.status !== "scheduled")
      tell.push({ to: "resto", title: `Order ${code} was cancelled`, body: why });
    if (o.did)
      tell.push({
        to: "rider",
        title: `Order ${code} was cancelled`,
        body:
          o.status === "picked_up"
            ? "Call support about the food you're carrying."
            : "You don't need to collect it."
      });
    return step(
      { status: "cancelled", stage: "done", cancelled_at: now },
      { cancel: { by: who, why, was: o.status, at: now } },
      tell
    );
  }
  throw new Refuse("Unknown action.", 400);
}
