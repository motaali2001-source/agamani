import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { buzz } from "../shared/hooks.js";
import { Pot, cx } from "../shared/ui.jsx";
import "./placed.css";

const STAY = 2300,
  LEAVE = 420;
/** The moment after ordering: a big green yes, then it makes way for live tracking. A tap skips it. */
export function Placed({ o }) {
  const [step, setStep] = useState("in"),
    later = o.status === "scheduled";
  useEffect(() => {
    history.replaceState(history.state, "", location.pathname); // a reload shouldn't celebrate again
    buzz([20, 60, 30]);
    const t = setTimeout(() => setStep("out"), STAY);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (step !== "out") return undefined;
    const t = setTimeout(() => setStep("gone"), LEAVE);
    return () => clearTimeout(t);
  }, [step]);
  if (step === "gone") return null;
  return (
    <div className={cx("just-placed", step)} role="status" onClick={() => setStep("out")}>
      <span className="placed-tick">
        <Check size={62} strokeWidth={3.4} aria-hidden />
      </span>
      <h2>{later ? "Order scheduled!" : "Order placed!"}</h2>
      <p>
        Delivering to <b>{o.addr.label || "you"}</b>
      </p>
      <p>{[o.addr.line, o.addr.area].filter(Boolean).join(", ")}</p>
      {!later && (
        <span className="placed-pot">
          <Pot size={92} go />
        </span>
      )}
    </div>
  );
}
