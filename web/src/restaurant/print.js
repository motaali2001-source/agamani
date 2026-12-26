import { clock } from "../../../lib/core/util.js";
/** Prints a kitchen ticket sized for an 80 mm roll. Built from text nodes, so notes can never run as code. */
export function printTicket(o) {
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;width:0;height:0;border:0";
  document.body.append(frame);
  const d = frame.contentDocument,
    add = (tag, text, style = "") => {
      const e = d.createElement(tag);
      e.textContent = text;
      e.style.cssText = style;
      d.body.append(e);
    };
  const css = d.createElement("style");
  css.textContent =
    "@page{size:80mm auto;margin:4mm}body{font:13px/1.35 Arial,sans-serif;margin:0;color:#000}hr{border:0;border-top:1px dashed #000;margin:6px 0}p{margin:0}";
  d.head.append(css);
  add("p", o.code, "font-size:24px;font-weight:700");
  add("p", `${o.customer}, placed ${clock(o.placed)}, ready by ${clock(o.readyBy)}`);
  add("hr", "");
  for (const l of o.lines) {
    add(
      "p",
      `${l.qty} x ${l.name}${l.size ? ` (${l.size})` : ""}`,
      "font-size:17px;font-weight:700;margin-top:4px"
    );
    for (const e of l.extras) add("p", `   + ${e.name}`);
    if (l.note) add("p", `   Note: ${l.note}`, "font-weight:700");
  }
  add("hr", "");
  if (o.kitchen) add("p", `Note: ${o.kitchen}`, "font-weight:700");
  add("p", o.cutlery ? "SEND CUTLERY" : "No cutlery");
  add("p", `${o.paid}. Pickup code ${o.pickup || "-"}`);
  setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1500);
  }, 60);
}
