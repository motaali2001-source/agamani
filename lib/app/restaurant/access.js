// A route of the restaurant app. `duty` is the part of the job it belongs to: see JOBS in core/access.js.
export const shop = (run, duty = "") => ({ who: "resto", need: duty, run });
export const me = c => c.shop;
