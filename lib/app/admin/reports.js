import { DAY, MIN, Refuse, by, clamp, dayStart, ist, sum, toInt } from "../../core/util.js";
import { audit } from "../base.js";
import { rating } from "../catalog.js";
import { fromDays, rupeesCell, sendCsv, timeCell } from "../csv.js";
import { admin, may } from "./access.js";
// How the business is doing, and files for the accountant.

async function stats(c) {
  const days = clamp(toInt(c.query.days, 14), 1, 90),
    from = dayStart(c.now) - (days - 1) * DAY;
  const rows = (await c.db.all("orders", { placed_at: { gte: from } }, { limit: 20000 })).filter(
      o => c.env.demo || c.s.preview || !o.sample
    ),
    done = rows.filter(o => o.status === "delivered"),
    shopsBy = new Map();
  const earned = o => {
    const b = o.data.bill;
    return (
      Math.round(((b.items - (b.offBy === "resto" ? b.off : 0)) * o.data.commission) / 100) +
      b.delivery +
      b.surge +
      b.small +
      b.platform -
      (b.offBy === "platform" ? b.off : 0)
    );
  };
  for (const o of done) {
    const s = shopsBy.get(o.rid) || { id: o.rid, name: o.data.rest.name, orders: 0, sales: 0, income: 0 };
    s.orders++;
    s.sales += o.data.bill.items;
    s.income += earned(o);
    shopsBy.set(o.rid, s);
  }
  const areas = new Map(),
    why = new Map(),
    ridersBy = new Map(),
    names = new Map((await c.db.all("riders", {}, { limit: 5000 })).map(r => [r.id, r.name]));
  for (const o of done) {
    const a = (o.data.addr.area || "Unknown").split(",")[0];
    areas.set(a, (areas.get(a) || 0) + 1);
    if (o.did) {
      const r = ridersBy.get(o.did) || {
        id: o.did,
        name: names.get(o.did) || "Former rider",
        trips: 0,
        km: 0
      };
      r.trips++;
      r.km += o.data.road;
      ridersBy.set(o.did, r);
    }
  }
  for (const o of rows.filter(o => o.status === "cancelled")) {
    const who = {
      user: "Customer changed their mind",
      system: "Restaurant didn't answer",
      resto: "Restaurant declined",
      admin: "Agamani cancelled"
    }[o.data.cancel?.by];
    why.set(who || "Other", (why.get(who || "Other") || 0) + 1);
  }
  const paid = (
      await c.db.all("ledger", { party: "rider", created: { gte: from } }, { limit: 20000 })
    ).filter(l => c.env.demo || c.s.preview || !l.data.sample),
    trip = sum(
      paid.filter(l => l.kind !== "tip"),
      l => l.amount
    ),
    on = l => (l.length ? Math.round(sum(l) / l.length) : 0);
  return {
    days,
    daily: Array.from({ length: days }, (_, i) => {
      const a = from + i * DAY,
        list = done.filter(o => o.placed_at >= a && o.placed_at < a + DAY);
      return { day: ist(a).date, orders: list.length, sales: sum(list, o => o.total) };
    }),
    orders: done.length,
    cancelled: rows.filter(o => o.status === "cancelled").length,
    sales: sum(done, o => o.total),
    food: sum(done, o => o.data.bill.items),
    income: sum(done, earned),
    riderPay: trip,
    left: sum(done, earned) - trip,
    gst: { food: sum(done, o => o.data.bill.gstFood), fees: sum(done, o => o.data.bill.gstFees) },
    minutes: on(done.map(o => (o.done_at - o.placed_at) / MIN)),
    onTime: done.length
      ? Math.round(
          (done.filter(o => o.done_at <= o.placed_at + (o.data.promise.hi + 5) * MIN).length / done.length) *
            100
        )
      : 0,
    average: done.length ? Math.round(sum(done, o => o.total) / done.length) : 0,
    newCustomers: await c.db.count("users", { created: { gte: from }, gone: false }),
    online: done.length ? Math.round((done.filter(o => o.pay === "online").length / done.length) * 100) : 0,
    shops: [...shopsBy.values()].sort(by("orders", -1)).slice(0, 25),
    hours: Array.from({ length: 24 }, (_, h) => done.filter(o => ist(o.placed_at).hour === h).length),
    areas: [...areas]
      .map(([name, n]) => ({ name, n }))
      .sort(by("n", -1))
      .slice(0, 10),
    why: [...why]
      .map(([name, n]) => ({ name, n }))
      .sort(by("n", -1))
      .slice(0, 8),
    people: {
      all: new Set(done.map(o => o.uid)).size,
      back: [...new Set(done.map(o => o.uid))].filter(id => done.filter(o => o.uid === id).length > 1).length
    },
    riders: [...ridersBy.values()].sort(by("trips", -1)).slice(0, 25)
  };
}
/** A file about people is only for those who may see those people in the panel. */
const FILE_NEEDS = {
  orders: "reports",
  payouts: "money",
  customers: "customers",
  restaurants: "shops",
  riders: "riders"
};
async function exportFile(c) {
  const what = c.params.what,
    from = fromDays(c),
    rs = rupeesCell,
    at = timeCell;
  if (!FILE_NEEDS[what]) throw new Refuse("Unknown report.", 404);
  if (!may(c, FILE_NEEDS[what])) throw new Refuse("You don't have access to this file.", 403, "no_access");
  let rows;
  if (what === "orders")
    rows = [
      [
        "Order",
        "Placed",
        "Delivered",
        "Restaurant",
        "Status",
        "Payment",
        "Food",
        "Packing",
        "Delivery",
        "Other fees",
        "GST on food",
        "GST on fees",
        "Discount",
        "Paid by",
        "Tip",
        "Credit used",
        "Total",
        "Test"
      ],
      ...(await c.db.all("orders", { placed_at: { gte: from } }, { order: "placed_at", limit: 20000 })).map(
        o => {
          const b = o.data.bill;
          return [
            o.code,
            at(o.placed_at),
            at(o.done_at),
            o.data.rest.name,
            o.status,
            o.pay,
            rs(b.items),
            rs(b.packing),
            rs(b.delivery + b.surge),
            rs(b.platform + b.small),
            rs(b.gstFood),
            rs(b.gstFees),
            rs(b.off),
            b.off ? b.offBy : "",
            rs(b.tip),
            rs(b.credit),
            rs(o.total),
            o.sample ? "yes" : ""
          ];
        }
      )
    ];
  else if (what === "payouts") {
    const names = new Map(
      [...(await c.db.all("restaurants", {})), ...(await c.db.all("riders", {}))].map(r => [r.id, r])
    );
    rows = [
      [
        "Payout",
        "For",
        "Name",
        "UPI",
        "Account name",
        "Account number",
        "IFSC",
        "Amount",
        "Status",
        "Reference",
        "Made",
        "Paid"
      ],
      ...(await c.db.all("payouts", { created: { gte: from } }, { order: "created", limit: 5000 })).map(p => [
        p.id,
        p.party === "resto" ? "Restaurant" : "Rider",
        names.get(p.who)?.name,
        names.get(p.who)?.data?.upi,
        names.get(p.who)?.data?.bank?.name,
        names.get(p.who)?.data?.bank?.number && ` ${names.get(p.who).data.bank.number}`, // the space keeps every digit in Excel
        names.get(p.who)?.data?.bank?.ifsc,
        rs(p.amount),
        p.status,
        p.ref,
        at(p.created),
        at(p.paid_at)
      ])
    ];
  } else if (what === "customers") {
    rows = [
      ["Name", "Mobile", "Email", "Orders", "Credit", "Joined", "Last seen"],
      ...(await c.db.all("users", { gone: false }, { order: "created desc", limit: 20000 })).map(u => [
        u.name,
        u.phone,
        u.email,
        u.orders,
        rs(u.credit),
        at(u.created),
        at(u.seen)
      ])
    ];
  } else if (what === "restaurants") {
    rows = [
      [
        "Name",
        "Area",
        "Owner",
        "Mobile",
        "Status",
        "FSSAI",
        "GSTIN",
        "Commission %",
        "Orders",
        "Rating",
        "Joined"
      ],
      ...(await c.db.all("restaurants", { sample: false }, { order: "created", limit: 5000 })).map(r => [
        r.name,
        r.data.area,
        r.data.owner,
        r.phone,
        r.status,
        r.data.fssai,
        r.data.gstin,
        r.data.commission ?? c.s.resto.commission,
        r.orders,
        rating(r),
        at(r.created)
      ])
    ];
  } else if (what === "riders") {
    rows = [
      [
        "Name",
        "Mobile",
        "Status",
        "Vehicle",
        "Plate",
        "Trips",
        "Rating",
        "Holding",
        "Papers checked",
        "Joined"
      ],
      ...(await c.db.all("riders", { status: { not: "left" } }, { order: "created", limit: 5000 })).map(r => [
        r.name,
        r.phone,
        r.status,
        r.data.vehicle,
        r.data.plate,
        r.trips,
        r.votes ? (r.stars / r.votes).toFixed(1) : "",
        rs(r.cash),
        at(r.data.checkedAt),
        at(r.created)
      ])
    ];
  }
  sendCsv(c, what, rows);
  await audit(c, `downloaded ${what}`);
}

export const reportRoutes = {
  "GET /admin/stats": admin("reports", stats),
  "GET /admin/export/:what": admin("", exportFile)
};
