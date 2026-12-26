import { Photo, cx } from "./ui.jsx";
import "./promo.css";

/** One banner: big words on a colour, running into a photo. tone: red, dark, green, gold, or sky for offers. */
export const Promo = ({ tone = "dark", photo, title, text, cta, eager }) => (
  <div className={cx("promo", tone)}>
    <Photo src={photo} eager={eager} />
    <div>
      <b>{title}</b>
      {text && <span>{text}</span>}
      {cta && <em>{cta}</em>}
    </div>
  </div>
);
