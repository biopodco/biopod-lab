import { LOAD_CONFIG } from "../config/loads"
import { waterlineFor } from "../geometry/measure"

export const waterDensity = (salinity) => 1000 + 0.8 * salinity

// Effective mycelium density once it has absorbed water (saturation 0–1).
export const myceliumDensity = (dryDensity, saturation) =>
  dryDensity * (1 + saturation * LOAD_CONFIG.myceliumWaterUptake)

// Everything that floats: the mycelium body, saturated growing medium filling
// the cups (void = hull volume − material volume) and one plant per cup.
export function floatingMass({ hullVolume, materialVolume, cupCount, growthForm, dryDensity, saturation }) {
  const { growingMediumDensity, plantMassKg } = LOAD_CONFIG
  const mycelium = materialVolume * myceliumDensity(dryDensity, saturation)
  const medium   = Math.max(0, hullVolume - materialVolume) * growingMediumDensity
  const plants   = cupCount * (plantMassKg[growthForm] ?? plantMassKg.default)
  return { mycelium, medium, plants, total: mycelium + medium + plants }
}

// Where a pod of total `mass` (kg) floats. Archimedes: the submerged volume
// is mass / ρ_water; the waterline is solved on the outer hull, whose cups are
// treated as filled (medium, plants and their weight are part of `mass`).
export function floatState(hull, mass, salinity) {
  const wd = waterDensity(salinity)
  const fraction = mass / (wd * hull.volume)
  const draft = Math.min(fraction, 1.0)        // submerged fraction of VOLUME
  const waterlineY = waterlineFor(hull, draft)
  return {
    waterDensity:     Math.round(wd),
    draftFraction:    draft,
    heightFraction:   (waterlineY - hull.minZ) / (hull.maxZ - hull.minZ),  // for the draft diagram
    draftDepth:       waterlineY - hull.minZ,
    waterlineY,
    podBottom:        hull.minZ,
    podTop:           hull.maxZ,
    percentSubmerged: Math.round(draft * 100),
    floats:           fraction < 1.0,
    mass,
  }
}

// Cup depth depends on the waterline, and the waterline on the mass that the
// cups remove (and, with loads, add). A few fixed-point passes settle it.
//   cupsFor(waterlineY) → cups      massFor(cups) → kg
export function settleFloat(hull, salinity, cupsFor, massFor, passes = 3) {
  let cups = [], state
  for (let i = 0; i < passes; i++) {
    state = floatState(hull, massFor(cups), salinity)
    cups = cupsFor(state.waterlineY)
  }
  return { cups, state }
}

export const MYCELIUM = [
  { label: "Standard",   density: 112, source: "Jones 2020"    },
  { label: "Hemp",       density: 170, source: "Elsacker 2020" },
  { label: "Compressed", density: 400, source: "Holt 2012"     },
]
