import { POD_RADIUS } from "../geometry/pod"

export function calcBuoyancy(volume, density, salinity) {
  const wd = 1000 + 0.8 * salinity
  const draft = Math.min(density / wd, 1.0)
  return {
    waterDensity:     Math.round(wd),
    draftFraction:    draft,
    waterlineY:       -POD_RADIUS + draft * POD_RADIUS * 2,
    percentSubmerged: Math.round(draft * 100),
    floats:           draft < 1.0,
    podMass:          Math.round(volume * density * 100) / 100
  }
}

// Water affinity → pod vertical offset above waterline
// OBL loves water → sits lower (offset -0.3)
// FAC tolerates water → sits higher (offset +0.3)
export function waterAffinityOffset(indicator) {
  return indicator === "OBL" ? -0.25 : indicator === "FACW" ? 0 : 0.25
}

export const MYCELIUM = [
  { label: "Standard",   density: 112, source: "Jones 2020"    },
  { label: "Hemp",       density: 170, source: "Elsacker 2020" },
  { label: "Compressed", density: 400, source: "Holt 2012"     },
]
