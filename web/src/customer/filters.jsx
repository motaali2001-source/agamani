import { useState } from "react";
import { BadgePercent, Clock3, SlidersHorizontal, Star } from "lucide-react";
import { Button, Chip, Segmented, Sheet, Switch } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";
// Sorting and filtering a list of restaurants: a row of chips, and a panel with everything.

const SORTS = [
  ["best", "Best match"],
  ["fast", "Fastest first"],
  ["rating", "Rating"],
  ["near", "Nearest"],
  ["low", "Price, low to high"],
  ["high", "Price, high to low"]
];
export const NO_FILTERS = {
  sort: "best",
  fast: false,
  rated: false,
  offers: false,
  open: false,
  under: "",
  cuisine: ""
};
/** What to send to the server: nothing for whatever is still on its default. */
export const filterAsk = f => ({ ...f, sort: f.sort === "best" ? "" : f.sort });
export const filtersOn = f => Object.keys(f).filter(k => f[k] !== NO_FILTERS[k]).length;

export function Filters({ value: f, onChange, cuisines = [], count }) {
  const [open, setOpen] = useState(false),
    { host } = useStore(),
    set = patch => onChange({ ...f, ...patch }),
    flip = k => set({ [k]: !f[k] }),
    pick = c => set({ cuisine: f.cuisine === c ? "" : c }),
    used = filtersOn(f);
  return (
    <>
      <div className="filters rail" role="toolbar" aria-label="Filters">
        <Chip icon={SlidersHorizontal} on={used > 0 || undefined} onClick={() => setOpen(true)}>
          {used ? `Filters (${used})` : "Filters"}
        </Chip>
        <Chip icon={Clock3} on={f.fast} onClick={() => flip("fast")}>
          Under 30 mins
        </Chip>
        <Chip icon={BadgePercent} on={f.offers} onClick={() => flip("offers")}>
          Offers
        </Chip>
        <Chip icon={Star} on={f.rated} onClick={() => flip("rated")}>
          Rating 4.0+
        </Chip>
        <Chip on={f.open} onClick={() => flip("open")}>
          Open now
        </Chip>
        {cuisines.slice(0, 8).map(c => (
          <Chip key={c} on={f.cuisine === c} onClick={() => pick(c)}>
            {c}
          </Chip>
        ))}
      </div>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title="Sort and filter"
        foot={
          <div className="pair">
            <Button kind="quiet" onClick={() => onChange(NO_FILTERS)}>
              Clear all
            </Button>
            <Button onClick={() => setOpen(false)}>
              {count === undefined ? "Show" : `Show ${count} restaurants`}
            </Button>
          </div>
        }
      >
        <fieldset className="options">
          <legend>Sort by</legend>
          {SORTS.map(([v, t]) => (
            <label key={v}>
              <span>{t}</span>
              <input type="radio" name="sort" checked={f.sort === v} onChange={() => set({ sort: v })} />
            </label>
          ))}
        </fieldset>
        <div className="filter-switches">
          <Switch on={f.open} onChange={v => set({ open: v })} label="Open now" />
          <Switch on={f.fast} onChange={v => set({ fast: v })} label="Here in 30 minutes or less" />
          <Switch on={f.rated} onChange={v => set({ rated: v })} label="Rated 4 and up" />
          <Switch on={f.offers} onChange={v => set({ offers: v })} label="With an offer" />
        </div>
        {!host && (
          <>
            <h3 className="sub">Cost for two</h3>
            <Segmented
              label="Cost for two"
              value={f.under}
              onChange={v => set({ under: v })}
              options={[
                ["", "Any"],
                ["20000", "₹200"],
                ["30000", "₹300"],
                ["45000", "₹450"]
              ]}
            />
          </>
        )}
        <h3 className="sub">Cuisine</h3>
        <div className="wrap">
          {cuisines.map(c => (
            <Chip key={c} on={f.cuisine === c} onClick={() => pick(c)}>
              {c}
            </Chip>
          ))}
        </div>
      </Sheet>
    </>
  );
}
