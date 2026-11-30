// Geometry for the hand-drawn SVG charts (dataviz mark specs).

// Axis ticks from 0 in a clean step (1, 2 or 5 × 10ⁿ), about five of them,
// reaching at least `max`.
export const niceTicks = (max: number): number[] => {
  if (max <= 0) return [0, 1]
  const rough = max / 5
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const step = ([1, 2, 5, 10].find((factor) => factor * magnitude >= rough) ?? 10) * magnitude
  const ticks: number[] = []
  for (let tick = 0; tick < max + step; tick += step) ticks.push(Math.round(tick * 1e6) / 1e6)
  return ticks
}

// A column standing on a baseline: the data end rounded by `radius` (less for a
// short column), the baseline end square. Nothing for a zero-height column.
export const columnPath = (x: number, top: number, width: number, height: number, radius: number): string => {
  if (height <= 0) return ''
  const r = Math.min(radius, height, width / 2)
  const base = top + height
  return `M${String(x)},${String(base)} V${String(top + r)} Q${String(x)},${String(top)} ${String(x + r)},${String(top)} `
    + `H${String(x + width - r)} Q${String(x + width)},${String(top)} ${String(x + width)},${String(top + r)} V${String(base)} Z`
}
