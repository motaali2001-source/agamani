import { DAY, clock, day, inr } from "../../../lib/core/util.js";
import { BRAND, brandShape } from "../shared/mark.js";
// Printing: kitchen tickets for a small thermal printer, and the day's report. Built from text nodes, so a note can never run as code.

/** What this phone does with tickets. width is the roll in millimetres. */
export const PRINT = { auto: false, width: 80, copies: 1, big: false };

function sheet(width, big, fill) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  document.body.append(frame);
  const d = frame.contentDocument,
    css = d.createElement("style"),
    narrow = width < 70;
  css.textContent = `@page{size:${width}mm auto;margin:${narrow ? 2 : 4}mm}body{font:${(narrow ? 12 : 13) + (big ? 3 : 0)}px/1.35 Arial,sans-serif;margin:0;color:#000}hr{border:0;border-top:1px dashed #000;margin:6px 0}p{margin:0}.l{display:flex;justify-content:space-between;gap:10px}.b{font-weight:700}.h{font-size:1.8em;font-weight:700}.d{font-size:1.3em;font-weight:700;margin-top:4px}section+section{break-before:page}`;
  d.head.append(css);
  const page = () => {
    const box = d.createElement("section");
    d.body.append(box);
    const mark = d.createElement("div"); // whose order it is, for kitchens that cook for more than one service
    mark.innerHTML = `<svg viewBox="${BRAND.box}" height="${narrow ? 22 : 27}">${brandShape({ fill: "#000", wheel: "#000" })}</svg>`;
    box.append(mark);
    return {
      add(text, look = "", tag = "p") {
        const e = d.createElement(tag);
        e.className = look;
        e.textContent = text;
        box.append(e);
      },
      line(a, b, look = "") {
        const e = d.createElement("p");
        e.className = `l ${look}`;
        for (const t of [a, b]) {
          const s = d.createElement("span");
          s.textContent = t;
          e.append(s);
        }
        box.append(e);
      }
    };
  };
  fill(page);
  setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1500);
  }, 60);
}

export function printTicket(o, { width, copies, big } = PRINT) {
  sheet(width, big, page => {
    for (let n = 0; n < copies; n++) {
      const p = page();
      p.add(o.code, "h");
      p.add(
        o.status === "scheduled"
          ? `${o.customer}, for ${clock(o.sched)}`
          : `${o.customer}, placed ${clock(o.placed)}${o.accepted ? `, ready by ${clock(o.readyBy)}` : ""}`
      );
      p.add("", "", "hr");
      for (const l of o.lines) {
        p.add(`${l.qty} x ${l.name}${l.size ? ` (${l.size})` : ""}`, "d");
        for (const e of l.extras) p.add(`   + ${e.name}`);
        if (l.note) p.add(`   Note: ${l.note}`, "b");
      }
      p.add("", "", "hr");
      if (o.kitchen) p.add(`Note: ${o.kitchen}`, "b");
      p.add(o.cutlery ? "SEND CUTLERY" : "No cutlery");
      p.add(o.paid);
      if (o.pickup) p.line("Pickup code", o.pickup, "b");
    }
  });
}
/** The day's totals, the way a till prints them at closing time. */
export function printDay(d, shop, { width, big } = PRINT) {
  sheet(width, big, page => {
    const p = page();
    p.add(shop.name, "h");
    p.add(`Day report, ${day(d.from)}`);
    p.add(d.from + DAY > Date.now() ? `So far, printed ${clock(Date.now())}` : "Full day");
    p.add("", "", "hr");
    p.line("Orders delivered", d.orders, "b");
    p.line("Cancelled", d.cancelled);
    p.line("Paid online", d.online);
    p.line("Cash", d.cash);
    p.add("", "", "hr");
    p.line("Food", inr(d.food));
    if (d.packing) p.line("Packing", inr(d.packing));
    if (d.offers) p.line("Your offers", `-${inr(d.offers)}`);
    p.line("Commission and GST", `-${inr(d.commission)}`);
    p.line("You earn", inr(d.net), "d");
    p.add("", "", "hr");
    for (const x of d.dishes) p.line(x.name, x.qty);
  });
}
/** A pretend order, to check that the printer works. */
export const testTicket = shop => ({
  code: "TEST",
  customer: "Printer check",
  status: "preparing",
  placed: Date.now(),
  accepted: Date.now(),
  readyBy: Date.now() + 20 * 60e3,
  lines: [
    { qty: 2, name: shop.name, size: "Full", extras: [{ name: "Extra cheese" }], note: "Less spicy" },
    { qty: 1, name: "Sample dish", size: "", extras: [], note: "" }
  ],
  kitchen: "This is only a test",
  cutlery: true,
  paid: "Paid online",
  pickup: "1234"
});
