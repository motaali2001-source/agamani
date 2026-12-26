import { Link } from "../shared/router.jsx";
import { Wordmark } from "../shared/ui.jsx";
import { useStore } from "./store.jsx";

/** The end of the home screen: whose app this is, and the pages people look for last. */
export function Foot() {
  const { settings } = useStore(),
    b = settings.brand;
  const legal = [b.legalName, b.address, b.fssai && `FSSAI ${b.fssai}`].filter(Boolean).join(", ");
  return (
    <footer className="foot">
      <Wordmark height={34} />
      <p>Food from restaurants near you, delivered hot.</p>
      <nav aria-label="More">
        <a href="/restaurant">Add your restaurant</a>
        <a href="/rider">Deliver with us</a>
        <Link to="/help">Help</Link>
        <a href="/terms">Terms</a>
        <a href="/privacy">Privacy</a>
        <a href="/refunds">Refunds</a>
        <a href="/credits">Photo credits</a>
      </nav>
      {legal && <small>{legal}</small>}
    </footer>
  );
}
