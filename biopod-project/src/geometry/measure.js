// Measurements on closed triangle meshes (pod-local, z up).
//
// Volume uses the divergence theorem with F = (0, 0, min(z, h)):
//   V_below(h) = Σ_triangles  n_z·A · mean(min(z_i, h))
// Exact for triangles fully above or below the plane; triangles that straddle
// it contribute a tiny linearisation error that vanishes as the mesh refines.
// With h = top of the mesh this is the mesh's full enclosed volume.

export function prepareHull(geometry) {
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
  const hull = { nzA, zs, minZ, maxZ }
  hull.signedVolume = volumeBelow(hull, maxZ)   // sign depends on winding
  hull.volume = Math.abs(hull.signedVolume)
  return hull
}

export function volumeBelow({ nzA, zs }, h) {
  let v = 0
  for (let t = 0; t < nzA.length; t++) {
    v += nzA[t] * (Math.min(zs[3*t], h) + Math.min(zs[3*t+1], h) + Math.min(zs[3*t+2], h)) / 3
  }
  return v
}

// Height of the plane below which `fraction` of the hull's volume lies.
export function waterlineFor(hull, fraction) {
  if (fraction >= 1) return hull.maxZ
  let lo = hull.minZ, hi = hull.maxZ
  for (let i = 0; i < 24; i++) {   // 24 halvings → sub-micron on a metre-scale pod
    const mid = (lo + hi) / 2
    if (volumeBelow(hull, mid) / hull.signedVolume < fraction) lo = mid; else hi = mid
  }
  return (lo + hi) / 2
}

export const meshVolume = (geometry) => prepareHull(geometry).volume

export function meshSurfaceArea(geometry) {
  const pos = geometry.attributes.position, idx = geometry.index
  const n = idx ? idx.count / 3 : pos.count / 3
  let area = 0
  for (let t = 0; t < n; t++) {
    const a = idx ? idx.getX(3*t) : 3*t, b = idx ? idx.getX(3*t+1) : 3*t+1, c = idx ? idx.getX(3*t+2) : 3*t+2
    const ux = pos.getX(b) - pos.getX(a), uy = pos.getY(b) - pos.getY(a), uz = pos.getZ(b) - pos.getZ(a)
    const vx = pos.getX(c) - pos.getX(a), vy = pos.getY(c) - pos.getY(a), vz = pos.getZ(c) - pos.getZ(a)
    area += Math.hypot(uy*vz - uz*vy, uz*vx - ux*vz, ux*vy - uy*vx) / 2
  }
  return area
}
