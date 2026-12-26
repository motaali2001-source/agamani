import { tallPhoto } from "../core/photos.js";
import { inr } from "../core/util.js";
import { need } from "./base.js";
import { onePlace, placesNear, spotOf } from "./catalog.js";
// Real titles, photos and text for a shared restaurant link and for search engines. The app then takes over the same page.

const esc = s =>
  String(s ?? "").replace(
    /[&<>"']/g,
    x => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[x]
  );
const site = c => `https://${c.env.site || c.host}`;
const full = (c, u) => (/^https:/.test(u) ? u : /^\//.test(u) ? site(c) + u : `${site(c)}/og.jpg`);

export async function placePageHtml(c) {
  const place = need(await onePlace(c, c.params.slug, spotOf(c, {})), "This restaurant"),
    { rest, items, card } = place,
    url = `${site(c)}/r/${rest.slug}`;
  const title = `${rest.name}, ${rest.data.area}: order online | ${c.s.brand.name}`,
    text = `${card.cuisines.join(", ")}. ${items
      .slice(0, 5)
      .map(i => i.name)
      .join(", ")} and more, delivered in about ${card.eta.hi} minutes.`;
  const data = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    name: rest.name,
    url,
    image: full(c, card.photo),
    servesCuisine: card.cuisines,
    address: {
      "@type": "PostalAddress",
      streetAddress: rest.data.address,
      addressLocality: c.s.city.name,
      addressCountry: "IN"
    },
    geo: { "@type": "GeoCoordinates", latitude: rest.lat, longitude: rest.lng },
    priceRange: card.cost2 ? `${inr(card.cost2)} for two` : undefined,
    ...(card.votes && !rest.sample
      ? { aggregateRating: { "@type": "AggregateRating", ratingValue: card.rating, ratingCount: card.votes } }
      : {})
  };
  c.out.page = {
    cache: "public, max-age=0, s-maxage=600, stale-while-revalidate=86400",
    title,
    text,
    head: `${card.photo ? `<link rel="preload" as="image" href="${esc(tallPhoto(card.photo))}">` : ""}<link rel="canonical" href="${esc(url)}"><meta property="og:type" content="website"><meta property="og:site_name" content="${esc(c.s.brand.name)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(text)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(full(c, card.photo))}"><meta name="twitter:card" content="summary_large_image">${rest.sample ? '<meta name="robots" content="noindex">' : ""}<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`,
    body: `<main><h1>${esc(rest.name)}</h1><p>${esc(text)}</p><ul>${items
      .slice(0, 40)
      .map(i => `<li>${esc(i.name)}, ${esc(inr(i.price))}</li>`)
      .join("")}</ul></main>`
  };
}
export async function sitemap(c) {
  const places = (await placesNear(c, spotOf(c, {}), { far: true })).filter(p => !p.rest.sample);
  const urls = [
    "/",
    "/restaurant",
    "/rider",
    "/terms",
    "/privacy",
    "/refunds",
    ...places.map(p => `/r/${p.rest.slug}`)
  ];
  c.out.file = {
    type: "application/xml; charset=utf-8",
    body: `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${esc(site(c) + u)}</loc></url>`).join("")}</urlset>`,
    cache: "public, max-age=0, s-maxage=3600"
  };
}
/** Puts a page's title, description, tags and readable text into the app's own HTML. */
export function fillShell(shell, page) {
  const html = shell
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(page.title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(page.text)}">`)
    .replace(/<meta (property="og:|name="twitter:)[^>]*>\s*/g, "")
    .replace(/<link rel="(canonical|preload)"[^>]*>\s*/g, "")
    .replace("</head>", () => page.head + "</head>");
  return html.replace(/<!--start-->[\s\S]*?<!--end-->/, () => `<!--start-->${page.body}<!--end-->`);
}
