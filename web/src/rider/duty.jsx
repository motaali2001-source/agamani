import { useState } from "react";
import { api, demoHelper, isDemo } from "../shared/api.js";
import { useAction } from "../shared/hooks.js";
import { locate, wakeSound } from "../shared/device.js";
import { useRouter } from "../shared/router.jsx";
import { Camera } from "../shared/camera.jsx";
import { Choices, Sheet, useSay } from "../shared/ui.jsx";
import { useRide } from "./store.jsx";
// Starting and stopping work. The first time each day, a photo with today's pose shows that the right person is riding.

/** In the demo the rider stands near the station; a real rider's phone says where they are. */
const whereAmI = () => (isDemo() ? demoHelper().crew.mySpot() : locate({ timeout: 15000 }));

export function useDuty() {
  const { rider, boot, setRider, setOnlineNow, look, inTown } = useRide(),
    { go } = useRouter(),
    say = useSay(),
    [camera, setCamera] = useState(false);
  const flip = useAction(async on => {
    try {
      const spot = on ? inTown(await whereAmI()) : {},
        r = await api.post("/ride/online", { on, ...spot });
      setOnlineNow(r.rider);
      await look();
      return true;
    } catch (e) {
      if (e.code === "need_selfie") setCamera(true);
      else {
        say.fail(e);
        if (e.code === "need_papers") go("/account");
      }
      return false;
    }
  });
  const start = async () => {
    wakeSound();
    if (rider.stop?.code === "need_selfie") {
      setCamera(true);
      return false;
    }
    return flip.run(true);
  };
  return {
    busy: flip.busy,
    start,
    stop: () => flip.run(false),
    camera: (
      <Camera
        open={camera}
        shape="face"
        title="Today's photo"
        hint={`${boot.pose}, with your face in the oval. No helmet or mask.`}
        onClose={() => setCamera(false)}
        onTake={async data => {
          setRider((await api.post("/ride/duty-photo", { data })).rider);
          setCamera(false);
          await flip.run(true);
        }}
      />
    )
  };
}
/** A rest without going off duty: no offers for a while, and work starts again by itself. */
export function BreakSheet({ open, onClose }) {
  const { setRider, look } = useRide(),
    say = useSay();
  const rest = async minutes => {
    try {
      setRider((await api.post("/ride/break", { minutes })).rider);
      await look();
      onClose();
      say.toast(`Rest for ${minutes} minutes. No offers until then.`);
    } catch (e) {
      say.fail(e);
    }
  };
  return (
    <Sheet open={open} onClose={onClose} title="Take a break">
      <p className="muted">You stay on duty, but no new orders come. Offers start again by themselves.</p>
      <Choices
        list={[
          [10, "10 minutes"],
          [20, "20 minutes"],
          [30, "30 minutes"],
          [60, "An hour"]
        ]}
        onPick={rest}
      />
    </Sheet>
  );
}
