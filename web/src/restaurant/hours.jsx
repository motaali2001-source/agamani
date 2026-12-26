import { Plus, Trash2 } from "lucide-react";
import { DAYS } from "../../../lib/core/util.js";
import { IconButton } from "../shared/ui.jsx";
// Choosing hours: stretches of a day, and a week of them. A closing time earlier than the opening runs past midnight.

const toTime = m =>
    `${String(Math.floor((m % 1440) / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`,
  fromTime = t => {
    const [h, m] = t.split(":").map(Number);
    return h * 60 + m;
  };
/** Up to three stretches of one day. start is what "add" begins with when there are none. */
export function SpanEditor({ value, onChange, label, empty = "Closed", add = "Add another opening", start }) {
  const change = (i, span) => onChange(value.map((s, j) => (j === i ? span : s))),
    last = value.at(-1);
  return (
    <div className="spans">
      {value.map(([a, b], i) => (
        <span key={i} className="span">
          <input
            type="time"
            value={toTime(a)}
            aria-label={`${label} opens`}
            onChange={e => e.target.value && change(i, [fromTime(e.target.value), b])}
          />
          to
          <input
            type="time"
            value={toTime(b)}
            aria-label={`${label} closes`}
            onChange={e => {
              if (!e.target.value) return;
              const t = fromTime(e.target.value);
              change(i, [a, t <= a ? t + 1440 : t]);
            }}
          />
          {(value.length > 1 || start) && (
            <IconButton
              icon={Trash2}
              size={17}
              label="Remove these hours"
              onClick={() => onChange(value.filter((_, j) => j !== i))}
            />
          )}
        </span>
      ))}
      {!value.length && <small>{empty}</small>}
      {(last ? value.length < 3 && last[1] < 1380 : !!start) && (
        <button
          type="button"
          className="link"
          onClick={() => onChange(last ? [...value, [Math.min(1320, last[1] + 120), 1380]] : [[...start]])}
        >
          <Plus size={15} aria-hidden /> {last ? "Add another opening" : add}
        </button>
      )}
    </div>
  );
}
export function HoursEditor({ value, onChange }) {
  const set = (d, list) => onChange(value.map((x, i) => (i === d ? list : x)));
  return (
    <div className="hours">
      {DAYS.map((name, d) => (
        <div key={name} className="hours-day">
          <label>
            <input
              type="checkbox"
              className="switch"
              role="switch"
              checked={value[d].length > 0}
              onChange={e =>
                set(d, e.target.checked ? value.find(x => x.length)?.map(s => [...s]) || [[600, 1320]] : [])
              }
              aria-label={`Open on ${name}`}
            />
            <b>{name}</b>
          </label>
          <SpanEditor value={value[d]} onChange={list => set(d, list)} label={name} />
        </div>
      ))}
    </div>
  );
}
