import { useLayoutEffect, useRef, useState } from "react";
// One small chart for all apps: thin bars on one axis, with a value for whichever bar is touched and a table for screen readers.

/** A round number at or above the highest value that also halves cleanly, for the three axis labels. */
function niceTop(max) {
  if (max <= 10) return Math.max(2, Math.ceil(max / 2) * 2);
  const unit = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 4, 5, 8, 10].map(m => m * unit).find(v => v >= max);
}
/** rows: [{ key, label, value, note, was }]. format turns a value into words; axis turns it into a short axis label.
 *  was: the same moment in an earlier week, as a wide grey bar behind. The page names both colours with <Key>. */
export function Bars({ rows, format, axis = format, title, height = 180, start = -1 }) {
  const box = useRef(null),
    [width, setWidth] = useState(0),
    [at, setAt] = useState(start < 0 ? rows.length - 1 : start);
  useLayoutEffect(() => {
    const o = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const versus = rows.some(r => r.was !== undefined),
    top = niceTop(Math.max(...rows.map(r => Math.max(r.value, r.was || 0)), 0)),
    left = 44,
    bottom = 24,
    plot = height - bottom - 8,
    step = Math.max(1, width - left) / rows.length,
    bar = Math.min(24, Math.max(3, step - Math.max(2, step * 0.3)));
  const every = Math.ceil(rows.length / Math.max(1, Math.floor((width - left) / 52))),
    sel = rows[Math.min(at, rows.length - 1)],
    marks = rows.some(r => r.value > 0 || r.was > 0) ? [0, 0.5, 1] : [0];
  const y = v => 8 + plot - (v / top) * plot;
  const shape = (i, v, wide) => {
    const h = Math.max(2, (v / top) * plot),
      x = left + step * i + (step - wide) / 2,
      round = Math.min(4, h, wide / 2),
      yy = 8 + plot - h;
    return `M${x} ${yy + h}V${yy + round}Q${x} ${yy} ${x + round} ${yy}H${x + wide - round}Q${x + wide} ${yy} ${x + wide} ${yy + round}V${yy + h}Z`;
  };
  const touch = e => {
    const r = box.current.getBoundingClientRect(),
      i = Math.floor((e.clientX - r.left - left) / step);
    if (i >= 0 && i < rows.length) setAt(i);
  };
  const keys = e => {
    const move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!move) return;
    e.preventDefault();
    setAt(i => Math.min(rows.length - 1, Math.max(0, i + move)));
  };
  return (
    <figure className={versus ? "bars versus" : "bars"}>
      <figcaption>
        <b>{sel ? format(sel.value) : ""}</b>
        <span>{sel?.note || sel?.label}</span>
      </figcaption>
      <div
        ref={box}
        className="bars-box"
        style={{ height }}
        role="img"
        aria-label={`${title}. Use the arrow keys to read each bar.`}
        tabIndex={0}
        onKeyDown={keys}
        onPointerDown={touch}
        onPointerMove={e => (e.pointerType === "mouse" || e.buttons) && touch(e)}
      >
        {width > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            {versus && <rect className="at" x={left + step * at} y={0} width={step} height={height} rx={6} />}
            {marks.map(f => (
              <g key={f}>
                <line x1={left} x2={width} y1={y(top * f)} y2={y(top * f)} className={f ? "grid" : "base"} />
                <text x={left - 8} y={y(top * f) + 4} textAnchor="end">
                  {axis(top * f)}
                </text>
              </g>
            ))}
            {rows.map(
              (r, i) => r.was > 0 && <path key={`was${r.key}`} className="was" d={shape(i, r.was, bar)} />
            )}
            {rows.map(
              (r, i) =>
                r.value > 0 && (
                  <path
                    key={r.key}
                    className={i === at ? "bar on" : "bar"}
                    d={shape(i, r.value, versus ? Math.max(3, bar * 0.5) : bar)}
                  />
                )
            )}
            {rows.map((r, i) =>
              i % every === 0 ? (
                <text
                  key={r.key}
                  x={left + step * (i + 0.5)}
                  y={height - 5}
                  textAnchor="middle"
                  className={i === at ? "on" : ""}
                >
                  {r.label}
                </text>
              ) : null
            )}
          </svg>
        )}
      </div>
      <table className="hush">
        <caption>{title}</caption>
        <tbody>
          {rows.map(r => (
            <tr key={r.key}>
              <th>{r.note || r.label}</th>
              <td>{format(r.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
/** What the two colours of a chart with an earlier week stand for. */
export const Key = ({ now, was }) => (
  <span className="key">
    <i /> {now} <i className="was" /> {was}
  </span>
);
/** 1,24,000 becomes 1.2L, the way amounts are said in India. */
export function shortRupees(paise) {
  const n = paise / 100;
  if (n >= 1e7) return `₹${+(n / 1e7).toFixed(1)}Cr`;
  if (n >= 1e5) return `₹${+(n / 1e5).toFixed(1)}L`;
  if (n >= 1000) return `₹${+(n / 1000).toFixed(1)}k`;
  return `₹${Math.round(n)}`;
}
/** "12% more than the week before", or nothing when there is no earlier week to compare with. */
export function Change({ now, before, span }) {
  if (!before) return null;
  const p = Math.round(((now - before) / before) * 100);
  return (
    <small className={p >= 0 ? "good" : "down"}>
      {p === 0 ? "Same as" : `${Math.abs(p)}% ${p > 0 ? "more" : "less"} than`} the {span} before
    </small>
  );
}
