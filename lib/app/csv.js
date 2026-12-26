import { DAY, MIN, ist } from "../core/util.js";
// Files for Excel and Google Sheets.

/** Cells that start with = + - @ would run as formulas, so they get a leading apostrophe. */
const cell = v => {
  let s = String(v ?? "");
  if (/^[=+\-@\t]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const BOM = String.fromCharCode(0xfeff); // so Excel reads the file as UTF-8
export const csv = rows => BOM + rows.map(r => r.map(cell).join(",")).join("\r\n");
export const rupeesCell = p => (p / 100).toFixed(2);
export const timeCell = t => (t ? new Date(t + 330 * MIN).toISOString().slice(0, 16).replace("T", " ") : "");
/** Answers the request with a file to download. */
export function sendCsv(c, name, rows) {
  c.out.file = {
    name: `agamani-${name}-${ist(c.now).date}.csv`,
    type: "text/csv; charset=utf-8",
    body: csv(rows)
  };
}
/** The start of the period a download covers: a number of days back, up to a year. */
export const fromDays = (c, d = 31) =>
  c.now - Math.min(366, Math.max(1, Math.round(Number(c.query.days)) || d)) * DAY;
