import { calm } from "../shared/hooks.js";

/** The dish's photo hops down into the cart bar, so it's clear where it went. */
export function flyToCart(from) {
  const box = from?.closest("[data-dish], .sheet"),
    photo = box?.querySelector(".on img") || box?.querySelector("img"),
    a = photo?.getBoundingClientRect();
  if (!a?.width || calm() || !photo.animate) return;
  const dot = photo.cloneNode();
  // The cart bar may only just be appearing, so look for it once it has been drawn.
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const bar = document.querySelector(".cart-bar");
      if (!bar) return;
      const size = Math.min(a.width, a.height, 150),
        x = a.left + a.width / 2,
        y = a.top + a.height / 2,
        dx = bar.offsetLeft + 32 - x,
        dy = bar.offsetTop + 32 - y;
      dot.className = "fly";
      dot.alt = "";
      Object.assign(dot.style, {
        left: `${x - size / 2}px`,
        top: `${y - size / 2}px`,
        width: `${size}px`,
        height: `${size}px`
      });
      document.body.append(dot);
      dot
        .animate(
          [
            { transform: "none", borderRadius: "22%" },
            {
              transform: `translate(${dx * 0.35}px, ${Math.min(0, dy * 0.2) - 46}px) scale(.8)`,
              offset: 0.36
            },
            {
              transform: `translate(${dx}px, ${dy}px) scale(${46 / size})`,
              borderRadius: "50%",
              opacity: 0.7
            }
          ],
          { duration: 560, easing: "cubic-bezier(.45, 0, .35, 1)" }
        )
        .finished.catch(() => {})
        .finally(() => dot.remove());
    })
  );
}
