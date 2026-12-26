import { MARKS } from "../../../lib/core/menu-list.js";
import { inr } from "../../../lib/core/util.js";
import { Diet } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";

/** A menu price, with the usual one struck through when it is lower than that. Left out while someone chooses for guests. */
export function Price({ value, was = 0, before = "", children }) {
  const { host } = useStore();
  return host ? null : (
    <>
      {before}
      {inr(value)}
      {was > value && <s>{inr(was)}</s>}
      {children}
    </>
  );
}

/** The veg mark, and why people pick a dish. */
export const Marks = ({ item }) => (
  <span className="dish-marks">
    <Diet kind={item.diet} />
    {item.best && <em>Bestseller</em>}
    {item.marks.map(m => MARKS[m] && <i key={m}>{MARKS[m]}</i>)}
    {item.sold > 0 && <span>{item.sold}+ ordered</span>}
  </span>
);
/** When a dish is made, if that isn't all day. */
export const Served = ({ item }) =>
  item.times ? <small className="served">Served {item.times}</small> : null;
