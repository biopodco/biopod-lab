import { POD_HALF, POD_SEGMENTS, DEFAULT, buildGeometry } from "../geometry/pod"
import { prepareHull, meshVolume, meshSurfaceArea } from "../geometry/measure"
import { MYCELIUM, floatState, settleFloat, floatingMass } from "../physics/buoyancy"
import { LOAD_CONFIG } from "../config/loads"
import { AFFINITY_CONFIG, affinityFor } from "../config/waterAffinity"
import { autoCupRadius, planCupPlacement, layoutCups, resolveCups, cupVoidEstimate } from "../geometry/planters"
import { growthFormFor } from "../plants/growthForms"

// A "design" is everything that determines a pod, as plain JSON. It is what
// gets shared to the gallery and replayed, so the gallery rebuilds every pod
// with exactly the same code as the configurator.
export const DEFAULT_DESIGN = {
  morph:       DEFAULT,
  planter:     { manual: false, count: 4, radius: 0.03, depth: 0.08 },   // m; used when manual
  plant:       null,          // { scientific_name, common_name, indicator }
  salinity:    7.5,           // ppt
  myceliumIdx: 0,
  saturation:  LOAD_CONFIG.defaultSaturation,
}

// Hulls are reused between calls (e.g. salinity changes, many gallery pods
// sharing a shape). Small LRU keyed by shape + resolution.
const hullCache = new Map()
function cachedHull(podParams, segments) {
  const key = JSON.stringify([podParams, segments])
  let hit = hullCache.get(key)
  if (hit) { hullCache.delete(key); hullCache.set(key, hit); return hit }
  const geometry = buildGeometry(podParams, POD_HALF, [], segments)
  hit = { geometry, hull: prepareHull(geometry) }
  hullCache.set(key, hit)
  if (hullCache.size > 24) hullCache.delete(hullCache.keys().next().value)
  return hit
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length

export function computePod(design, { segments = POD_SEGMENTS } = {}) {
  const { morph, planter, plant, salinity, saturation } = design
  const mycelium = MYCELIUM[design.myceliumIdx] ?? MYCELIUM[0]

  // Water affinity sets the root zone (cup floor) relative to the physics waterline;
  // it never moves the pod itself. See src/config/waterAffinity.js.
  const indicator  = plant?.indicator ?? AFFINITY_CONFIG.fallbackIndicator
  const growthForm = growthFormFor(plant)

  // Planter cups: automatic (count = symmetry m, radius from growth form,
  // depth from water affinity) unless the manual override is on.
  const autoRadius = autoCupRadius(plant, growthForm)
  const cupCount   = planter.manual ? planter.count  : morph.m
  const cupRadius  = planter.manual ? planter.radius : autoRadius

  // Steep top → move cups inward first, else a small automatic flat top.
  // podParams is what the pod is actually built from; the Flat top slider
  // keeps the user's own value.
  const placement = planCupPlacement(morph, POD_HALF, cupCount, cupRadius)
  const autoFlat  = placement.flat
  const podParams = autoFlat?.auto ? { ...morph, flatTop: autoFlat.flatTop } : morph
  const cupLayout = layoutCups(podParams, POD_HALF, cupCount, cupRadius, !planter.manual, placement.ringFraction)

  // Outer hull (no cups): the waterline is solved on it, with the cups'
  // contents counted as part of the floating mass.
  const { geometry: hullGeometry, hull } = cachedHull(podParams, segments)

  // Cups and waterline depend on each other (cup depth follows the waterline;
  // the cups swap mycelium for heavier wet medium), so settle them together.
  // The cup void is estimated while settling, then calibrated once against the
  // real carved mesh and settled again.
  const settle = (voidScale) => settleFloat(hull, salinity,
    waterlineY => resolveCups(cupLayout, {
      manualDepth: planter.manual ? planter.depth : null,
      indicator, waterlineY, podHeight: hull.maxZ - hull.minZ,
    }),
    c => floatingMass({ hullVolume: hull.volume, materialVolume: hull.volume - voidScale * cupVoidEstimate(c),
                        cupCount: c.length, growthForm, dryDensity: mycelium.density, saturation }).total,
    5).cups
  const carve = (c) => c.length ? buildGeometry(podParams, POD_HALF, c, segments) : hullGeometry
  let cups = settle(1), geometry = carve(cups)
  const estimate = cupVoidEstimate(cups)
  if (!planter.manual && estimate > 0) {
    cups = settle((hull.volume - meshVolume(geometry)) / estimate)
    geometry.dispose(); geometry = carve(cups)
  }

  // Stats from the real (cut) mesh; the final waterline uses the same mass.
  const volume   = meshVolume(geometry)
  const surfArea = meshSurfaceArea(geometry)
  const massAt   = (sat) => floatingMass({ hullVolume: hull.volume, materialVolume: volume, cupCount: cups.length,
                                           growthForm, dryDensity: mycelium.density, saturation: sat })
  const mass     = massAt(saturation)
  const buoyancy = floatState(hull, mass.total, salinity)
  // Same design, bone-dry vs. fully water-logged mycelium
  const dryPct   = floatState(hull, massAt(0).total, salinity).percentSubmerged
  const satPct   = floatState(hull, massAt(1).total, salinity).percentSubmerged

  const cupDepth   = cups.length ? mean(cups.map(c => c.depth)) : 0
  const cupClamped = !planter.manual && cups.some(c => c.clamped)
  // Achieved root zone (cup floor vs. waterline); target offset when there are no cups.
  const rootOffset = cups.length ? mean(cups.map(c => c.floor)) - buoyancy.waterlineY
                                 : affinityFor(indicator).rootOffset

  return {
    mycelium, indicator, growthForm, autoRadius, cupCount, cupRadius,
    placement, autoFlat, podParams, cups, geometry, hull,
    volume, surfArea, mass, buoyancy, dryPct, satPct, cupDepth, cupClamped, rootOffset,
  }
}

// Compact summary stored with a shared design (the gallery recomputes the rest).
export function podResults(pod) {
  return {
    percent_submerged: pod.buoyancy.percentSubmerged,
    percent_submerged_dry: pod.dryPct,
    percent_submerged_saturated: pod.satPct,
    cup_count: pod.cups.length,
    cup_depth_m: +pod.cupDepth.toFixed(4),
    cup_radius_m: +(pod.cups[0]?.radius ?? 0).toFixed(4),
    root_zone_m: +pod.rootOffset.toFixed(4),
    volume_l: +(pod.volume * 1000).toFixed(3),
    surface_area_m2: +pod.surfArea.toFixed(4),
    total_mass_kg: +pod.mass.total.toFixed(3),
    growth_form: pod.growthForm,
    auto_flat_top: pod.autoFlat?.auto ? +pod.autoFlat.flatTop.toFixed(3) : null,
  }
}
