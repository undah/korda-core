// src/features/budget/lib/grafiek.ts — small helpers the PC charts share.

/** A round top for a chart axis: 1, 2, 2.5 or 5 times a power of ten. */
export function mooiMax(v: number) {
  if (v <= 0) return 100;
  const macht = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((f) => f * macht).find((x) => x >= v) ?? 10 * macht;
}

/** Axis label: 1250 -> "1,3k". */
export const asLabel = (v: number) =>
  v >= 1000 ? `${(v / 1000).toLocaleString("nl-NL", { maximumFractionDigits: 1 })}k` : String(Math.round(v));
