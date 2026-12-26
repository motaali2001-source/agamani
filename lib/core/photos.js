// The app's own food photos live in web/public/food (720x540). Each has a small square version (264x264) for round pictures,
// and some a tall, sharper one (960x1104) for places where one photo fills the phone's width. tools/photos.py makes them all.

const TALL = new Set(
  (
    "brass-thali burger butter-chicken cheese-pizza chicken-biryani chicken-roll chilli-chicken chocolate-cake " +
    "chowmein fried-chicken gulab-jamun handi-biryani idli masala-dosa mutton-biryani paneer-butter paneer-tikka " +
    "pav-bhaji samosa steamed-momo sundae"
  ).split(" ")
);

/** The sharpest version there is: the tall one of ours, or the photo a restaurant uploaded. */
export const tallPhoto = photo => {
  const name = /^\/food\/([a-z-]+)\.webp$/.exec(photo || "")?.[1];
  return TALL.has(name) ? `/food/tall/${name}.webp` : photo;
};
/** The light version for round pictures. A restaurant's own photo has none, and is used as it is. */
export const smallPhoto = photo =>
  (photo || "").replace(/^\/food\/(tall\/)?(?=[a-z-]+\.webp$)/, "/food/small/");
