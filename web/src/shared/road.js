/** The part of a road still in front of a rider. road: [[lng, lat], ...]. */
export function ahead(road, spot) {
  if (!road || !spot) return road;
  let best = 0,
    near = Infinity;
  road.forEach(([lng, lat], i) => {
    const d = (lng - spot.lng) ** 2 + (lat - spot.lat) ** 2;
    if (d < near) {
      near = d;
      best = i;
    }
  });
  return [[spot.lng, spot.lat], ...road.slice(best + 1)];
}
