import { superformula, hullPoint } from "./pod"
import { AFFINITY_CONFIG, targetCupDepth } from "../config/waterAffinity"
import { seededRandom } from "../plants/random"

// Automatic cup radius for a species: base size for its growth form, varied
// per species (seeded by name) so neighbouring species differ slightly.
export function autoCupRadius(plant, growthForm) {
  const { cupRadius, radiusJitter } = AFFINITY_CONFIG
  const base = cupRadius[growthForm] ?? cupRadius.default
  const rand = seededRandom(`${plant?.scientific_name ?? ""}:cup`)
  return base * (1 + (rand() * 2 - 1) * radiusJitter)
}

// Cup centres on a ring, one per lobe. Lobes sit either at θ = 0 or half a
// step over depending on the superformula exponents, so pick the phase whose
// radius is larger. Each cup carries the hull's top and underside heights at
// its centre (pod-local z, z up).
export function layoutCups(params, radius, count, cupRadius, clampToSpacing) {
  if (count < 1) return []
  const { m, n1, n2, n3 } = params
  const r1 = th => superformula(th, 0, m, n1, n2, n3).length()
  const step  = 2 * Math.PI / count
  const phase = r1(Math.PI / count) > r1(0) ? Math.PI / count : 0
  const cups = []
  for (let k = 0; k < count; k++) {
    const theta = phase + k * step
    const [ex, ey] = hullPoint(params, radius, theta, 0)
    const rho = AFFINITY_CONFIG.ringFraction * Math.hypot(ex, ey)
    const { top, bottom } = surfaceAt(params, radius, theta, rho)
    let r = cupRadius
    if (clampToSpacing && count > 1)
      r = Math.min(r, AFFINITY_CONFIG.maxRadiusOfChord * 2 * rho * Math.sin(Math.PI / count))
    cups.push({ x: rho * Math.cos(theta), y: rho * Math.sin(theta), top, bottom, radius: r })
  }
  return cups
}

// Top and underside heights of the hull at horizontal distance `rho` along
// direction `theta`: find the top-hemisphere latitude at that distance.
export function surfaceAt(params, radius, theta, rho) {
  let lo = 0, hi = Math.PI / 2
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    const [x, y] = hullPoint(params, radius, theta, mid)
    if (Math.hypot(x, y) > rho) lo = mid; else hi = mid
  }
  return { top: hullPoint(params, radius, theta, lo)[2], bottom: hullPoint(params, radius, theta, -lo)[2] }
}

// When the top is too steep where the cups sit, a flat top lets them be cut
// as clean wells. Returns null if no change is needed (feature off, no cups,
// gentle slope, or the user's own flat top already reaches every cup), else
//   { flatTop, auto, needed, slopeDeg, partial }
//   flatTop: value to build with · auto: we raised it · needed: value for
//   fully clean wells · partial: flatTop < needed (capped at maxFlatTop).
export function autoFlatTop(params, radius, count, cupRadius) {
  const cfg = AFFINITY_CONFIG.autoFlatTop
  if (!cfg.enabled || count < 1) return null
  let maxSlope = 0, plateauZ = Infinity
  for (const c of layoutCups(params, radius, count, cupRadius, true)) {
    const theta = Math.atan2(c.y, c.x), rho = Math.hypot(c.x, c.y)
    const zIn  = surfaceAt(params, radius, theta, Math.max(0, rho - c.radius)).top
    const zOut = surfaceAt(params, radius, theta, rho + c.radius).top
    maxSlope = Math.max(maxSlope, (zIn - zOut) / (2 * c.radius))
    // the plateau must reach past the soft rim plus a wall's thickness
    const edge = rho + c.radius * (1 + AFFINITY_CONFIG.rimWidth) + cfg.wallMargin
    plateauZ = Math.min(plateauZ, surfaceAt(params, radius, theta, edge).top)
  }
  if (maxSlope <= cfg.maxSlope) return null
  // hullPoint clamps the top at  radius · stretchY · (1 − 0.8 · flatTop)
  const needed = Math.min(1, (1 - plateauZ / (radius * params.stretchY)) / 0.8)
  if (needed <= params.flatTop) return null
  const flatTop = Math.max(params.flatTop, Math.min(cfg.maxFlatTop, needed))
  return { flatTop, auto: flatTop > params.flatTop, needed,
           slopeDeg: Math.atan(maxSlope) * 180 / Math.PI, partial: needed > flatTop + 1e-6 }
}

// Give each cup its floor height. Auto: from water affinity (cup floor =
// waterline + rootOffset). Manual: a fixed depth below each cup's rim.
export function resolveCups(layout, { manualDepth, indicator, waterlineY, podHeight }) {
  const { floorClearance } = AFFINITY_CONFIG.cupDepth
  return layout.map(c => {
    const target = manualDepth != null
      ? { depth: manualDepth, clamped: false }
      : targetCupDepth(indicator, waterlineY, c.top, podHeight)
    const lowest = c.bottom + floorClearance
    const floor  = Math.max(c.top - target.depth, lowest)
    return {
      ...c, floor,
      depth:     c.top - floor,
      clamped:   target.clamped || floor > c.top - target.depth + 1e-6,
      rim:       AFFINITY_CONFIG.rimWidth,
      clearance: floorClearance,
    }
  })
}

// Rough void volume of carved cups (flat-floored cylinder plus ~30% of the rim
// band), used while settling the waterline; final stats use the real mesh.
export function cupVoidEstimate(cups) {
  return cups.reduce((v, c) =>
    v + Math.PI * c.radius ** 2 * c.depth * (1 + 0.3 * ((1 + c.rim) ** 2 - 1)), 0)
}
