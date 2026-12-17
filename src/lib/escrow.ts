export const TRANCHES = [30, 40, 30];

/** Rupees due for tranche 1-3: the cumulative share of what was raised, minus what already went out. */
export function trancheAmount(raised: number, released: number, tranche: number) {
  const percent = TRANCHES.slice(0, tranche).reduce((a, b) => a + b, 0);
  return Math.max(0, Math.floor((raised * percent) / 100) - released);
}
