import { inr } from "../../../lib/core/util.js";
import { Diet } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";

/** A menu price. Left out while someone is choosing for guests; the cart always shows them. */
export function Price({ value, children }) {
  const { host } = useStore();
  return host ? null : (
    <>
      {inr(value)}
      {children}
    </>
  );
}

/** The veg mark, and why people pick it. */
export const Marks = ({ item }) => (
  <span className="dish-marks">
    <Diet kind={item.diet} />
    {item.best && <em>Bestseller</em>}
    {item.sold > 0 && (
      <span className="dish-sold">
        <i style={{ "--part": Math.min(1, 0.35 + Math.log10(item.sold) / 4) }} aria-hidden />
        {item.sold}+ ordered
      </span>
    )}
  </span>
);
