// ═══════════════════════════════════════════════════════════════
//  WATER AFFINITY → ROOT ZONE · tuning knobs
//  Units: metres, in the same frame as the 3D scene (default pod 0.43 × 0.43 × 0.20 m).
// ═══════════════════════════════════════════════════════════════
//
// The pod's float height is set by physics alone (density / salinity →
// waterline). Water affinity never moves the pod; it moves the ROOT ZONE
// inside the pod by setting how deep each planter cup is cut:
//
//   cup floor height = waterline + rootOffset
//   cup depth        = pod top surface at the cup − cup floor   (then clamped)
//
// Because rootOffset is ordered OBL < FACW < FAC, OBL always gets the deepest
// cups and FAC the shallowest, whatever the pod shape or density.
// Offsets are sized for the standard 0.20 m module, which floats with roughly
// 8–9 cm of freeboard at the cups: OBL 1 cm under water, FACW at the surface,
// FAC 3 cm above it.
export const AFFINITY_CONFIG = {
  indicators: {
    // Obligate wetland (>99% of occurrences in wetlands). Tolerates permanent
    // inundation, so the root crown sits just under the water surface.
    OBL:  { rootOffset: -0.010, label: "Obligate wetland",
            note: "roots at / just below waterline · deepest cups" },
    // Facultative wetland (67–99%). Wants saturated soil but not a drowned
    // crown: the crown sits a few cm above water and wicks moisture down.
    FACW: { rootOffset:  0.005, label: "Facultative wetland",
            note: "roots at the neutral waterline · medium cups" },
    // Facultative (34–66%). Prefers moist but aerated soil; the crown rides
    // well above water and roots grow down to reach it.
    FAC:  { rootOffset:  0.030, label: "Facultative",
            note: "roots ride above the water · shallowest cups" },
  },

  // Used when no plant is selected or the indicator is unrecognised.
  fallbackIndicator: "FACW",

  cupDepth: {
    min:            0.02,  // m — always cut at least a shallow seat for the plug
    maxFracOfPod:   0.90,  // never deeper than this fraction of pod height
    floorClearance: 0.015, // m — material kept between cup floor and pod underside
  },

  // Auto cup radius (m) by growth form, sized to the plug / root ball each
  // form needs. Each species is varied ±radiusJitter (seeded by its name).
  cupRadius: {
    graminoid: 0.026, // tight clump of blades     (~5 cm plug)
    forb:      0.031, // rosette needs a little more room
    shrub:     0.040, // woody root ball           (~8 cm plug)
    vine:      0.022, // single crown, stems trail out
    aquatic:   0.024, // free-floating: just an open water pocket
    default:   0.026,
  },
  radiusJitter:      0.15,  // ±15 %
  maxRadiusOfChord:  0.45,  // auto radius ≤ this × spacing between neighbouring cups

  // Cups sit on a ring at this fraction of the pod's half-width, one per lobe.
  ringFraction: 0.4,
  // If the top is too steep at that ring, cups may move inward down to this
  // fraction (before any automatic flat top is considered).
  minRingFraction: 0.2,
  // Width of the soft rim blending the cup wall into the pod surface, × cup radius.
  rimWidth: 0.35,

  // Steep tops make cups break through the side as notches. When the top
  // slope across any cup exceeds maxSlope (rise/run; 0.35 ≈ 19°), a flat top
  // is applied automatically, just low enough to reach past each cup's rim,
  // but never more than maxFlatTop (same 0–1 scale as the Flat top slider).
  // wallMargin (m): material kept between a cup's rim and the plateau edge.
  autoFlatTop: { enabled: true, maxSlope: 0.35, maxFlatTop: 0.5, wallMargin: 0.008 },
}

export function affinityFor(indicator) {
  const { indicators, fallbackIndicator } = AFFINITY_CONFIG
  return indicators[indicator] ?? indicators[fallbackIndicator]
}

// Target cup depth for a cup whose rim (pod top surface) is at `surfaceTop`.
// Returns the depth plus whether a clamp prevented the root zone from
// reaching its target height.
export function targetCupDepth(indicator, waterlineY, surfaceTop, podHeight) {
  const { min, maxFracOfPod } = AFFINITY_CONFIG.cupDepth
  const want = surfaceTop - (waterlineY + affinityFor(indicator).rootOffset)
  const depth = Math.min(Math.max(want, min), maxFracOfPod * podHeight)
  return { depth, clamped: Math.abs(depth - want) > 1e-6 }
}
