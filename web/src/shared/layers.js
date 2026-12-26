import { useEffect, useRef } from "react";
// The phone's back button closes the panel on top instead of leaving the screen.
// However many panels are open, they share one extra entry in the browser's history. It is added and removed only after
// React has finished opening and closing panels, so one panel can give way to another without losing its place.

const open = []; // refs to the close functions, the top panel last
const waiting = [];
let entry = false, // our extra history entry is in place
  leaving = false, // we asked the browser to step back over it and it hasn't yet
  planned = false;

function settle() {
  planned = false;
  if (leaving) return; // the popstate below carries on from here
  if (open.length && !entry) {
    history.pushState({ ...history.state, layer: true }, "");
    entry = true;
  } else if (!open.length && entry) {
    entry = false;
    leaving = true;
    history.back();
  }
}
const plan = () => {
  if (!planned) setTimeout(settle);
  planned = true;
};
window.addEventListener(
  "popstate",
  e => {
    if (leaving) {
      leaving = false;
      e.stopImmediatePropagation();
      for (const job of waiting.splice(0)) job();
      plan();
    } else if (entry) {
      entry = false;
      e.stopImmediatePropagation();
      open.at(-1)?.current();
      plan(); // panels underneath still need an entry of their own
    }
  },
  { capture: true }
);

/** While `isOpen`, the back button calls `close`. */
export function useBackCloses(isOpen, close) {
  const shut = useRef(close);
  shut.current = close;
  useEffect(() => {
    if (!isOpen) return undefined;
    open.push(shut);
    plan();
    return () => {
      open.splice(open.indexOf(shut), 1);
      plan();
    };
  }, [isOpen]);
}
/** Runs a move to another screen. `move(true)` means it should replace the panels' entry instead of adding one. */
export function pastLayers(move) {
  if (leaving) return void waiting.push(() => move(false));
  const instead = entry;
  entry = false;
  move(instead);
}
