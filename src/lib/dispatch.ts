export type Place = { id: string; lat: number; lng: number };

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** Closest entry to `from` that has usable coordinates, or undefined. */
export function nearest<T extends Place>(from: { lat: number; lng: number }, places: T[]): T | undefined {
  return places
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
    .sort((x, y) => distanceKm(from, x) - distanceKm(from, y))[0];
}
