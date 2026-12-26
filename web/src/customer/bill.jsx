import { inr, kmText } from "../../../lib/core/util.js";
import "./bill.css";

/** The bill, line by line, in the cart and on every order. sum: what the last line is called. */
export function Bill({ bill: b, km, gst, sum = "To pay" }) {
  const tax = b.gstFood + b.gstFees;
  const rows = [
    ["Food", b.items],
    b.packing > 0 && ["Packing", b.packing, "Set by the restaurant"],
    ["Delivery", b.delivery, km ? kmText(km) : "", b.deliveryWas],
    b.surge > 0 && [b.surgeLabel || "Busy time", b.surge, "Goes to the delivery partner"],
    b.small > 0 && ["Small order fee", b.small],
    b.platform > 0 && ["Platform fee", b.platform],
    (gst || tax > 0) && ["GST", tax, `Food ${inr(b.gstFood)}, fees ${inr(b.gstFees)}`],
    b.off > 0 && [b.coupon || "Offer", -b.off],
    b.tip > 0 && ["Delivery partner tip", b.tip],
    b.credit > 0 && ["Credit used", -b.credit],
    b.round !== 0 && ["Rounded", b.round]
  ].filter(Boolean);
  return (
    <dl className="bill-rows">
      {rows.map(([name, value, note, was]) => (
        <div key={name}>
          <dt>
            {name}
            {note && <small>{note}</small>}
          </dt>
          <dd className={value < 0 || (value === 0 && was > 0) ? "good" : ""}>
            {was > value && value >= 0 && <s>{inr(was)}</s>}
            {value === 0 ? "Free" : inr(value)}
          </dd>
        </div>
      ))}
      <div className="sum">
        <dt>{sum}</dt>
        <dd>{inr(b.total)}</dd>
      </div>
    </dl>
  );
}
