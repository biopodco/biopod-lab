// Per-triangle data for submerged-volume queries on a closed mesh (z up).
// By the divergence theorem with F = (0, 0, min(z, h)):
//   V_below(h) = Σ_triangles  n_z·A · mean(min(z_i, h))
// Exact for triangles fully above or below the plane; triangles that straddle
// it contribute a tiny linearisation error that vanishes as the mesh refines.
function hullTriangles(geometry) {
  const pos = geometry.attributes.position, idx = geometry.index
  const n = idx ? idx.count / 3 : pos.count / 3
  const nzA = new Float64Array(n), zs = new Float64Array(n * 3)
  let minZ = Infinity, maxZ = -Infinity
  for (let t = 0; t < n; t++) {
    const a = idx ? idx.getX(3*t) : 3*t, b = idx ? idx.getX(3*t+1) : 3*t+1, c = idx ? idx.getX(3*t+2) : 3*t+2
    const ax = pos.getX(a), ay = pos.getY(a), bx = pos.getX(b), by = pos.getY(b), cx = pos.getX(c), cy = pos.getY(c)
    // z-component of (b-a)×(c-a) / 2  =  n_z · area
    nzA[t] = ((bx-ax)*(cy-ay) - (by-ay)*(cx-ax)) / 2
    zs[3*t] = pos.getZ(a); zs[3*t+1] = pos.getZ(b); zs[3*t+2] = pos.getZ(c)
  }
  for (let i = 0; i < pos.count; i++) { const z = pos.getZ(i); if (z < minZ) minZ = z; if (z > maxZ) maxZ = z }
  return { nzA, zs, minZ, maxZ }
}

function volumeBelow({ nzA, zs }, h) {
  let v = 0
  for (let t = 0; t < nzA.length; t++) {
    v += nzA[t] * (Math.min(zs[3*t], h) + Math.min(zs[3*t+1], h) + Math.min(zs[3*t+2], h)) / 3
  }
  return v
}

// Height (pod-local z, which is world y) of the plane below which `fraction`
// of the pod's volume lies. Archimedes: submerged volume fraction = ρ_pod / ρ_water.
export function solveWaterline(geometry, fraction) {
  const hull = hullTriangles(geometry)
  const total = volumeBelow(hull, hull.maxZ)   // sign depends on winding; ratio cancels it
  let lo = hull.minZ, hi = hull.maxZ
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (volumeBelow(hull, mid) / total < fraction) lo = mid; else hi = mid
  }
  return { waterlineY: (lo + hi) / 2, podBottom: hull.minZ, podTop: hull.maxZ }
}

export function calcBuoyancy(geometry, volume, density, salinity) {
  const wd = 1000 + 0.8 * salinity
  const draft = Math.min(density / wd, 1.0)    // submerged fraction of VOLUME
  const { waterlineY, podBottom, podTop } = solveWaterline(geometry, draft)
  return {
    waterDensity:     Math.round(wd),
    draftFraction:    draft,
    heightFraction:   (waterlineY - podBottom) / (podTop - podBottom),  // for the draft diagram
    draftDepth:       waterlineY - podBottom,
    waterlineY,
    podBottom,
    podTop,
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
