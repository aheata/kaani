export function kmhToMph(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return null;
  return value / 1.60934;
}

export function mphToKmh(value: number | null | undefined) {
  if (value == null || Number.isNaN(value)) return null;
  return value * 1.60934;
}

/** e.g. "18 mph · 29 km/h" */
export function formatWindBoth(
  kmh: number | null | undefined,
  digits = 0,
): string {
  if (kmh == null || Number.isNaN(kmh)) return "—";
  const mph = kmh / 1.60934;
  const mphText = digits > 0 ? mph.toFixed(digits) : String(Math.round(mph));
  const kmhText = digits > 0 ? kmh.toFixed(digits) : String(Math.round(kmh));
  return `${mphText} mph · ${kmhText} km/h`;
}
