import * as THREE from "three"

// Default pod = our standard module, about 17 × 17 × 8 in. Change it here.
// Stretch X / Y = 1 is this size; the sliders multiply plan width / height.
export const POD_SIZE = { width: 0.43, height: 0.20 }      // m: plan extent (x and y), total height
export const POD_HALF = { xy: POD_SIZE.width / 2, z: POD_SIZE.height / 2 }

// ── Superformula ──────────────────────────────────────────────
export function superformula(theta, phi, m, n1, n2, n3) {
  const safe = (x) => Math.max(Math.abs(x), 1e-10)
  const r1 = Math.pow(
    Math.pow(safe(Math.cos(m * theta / 4)), n2) +
    Math.pow(safe(Math.sin(m * theta / 4)), n3), -1 / n1)
  const r2 = Math.pow(
    Math.pow(safe(Math.cos(m * phi / 4)), n2) +
    Math.pow(safe(Math.sin(m * phi / 4)), n3), -1 / n1)
  return new THREE.Vector3(
    r1 * Math.cos(theta) * r2 * Math.cos(phi),
    r1 * Math.sin(theta) * r2 * Math.cos(phi),
    r2 * Math.sin(phi)
  )
}

// Mesh resolution: full quality, and a lighter one used while a slider is dragged.
export const POD_SEGMENTS       = 128
export const POD_SEGMENTS_DRAFT = 48

// Point on the pod hull (z up), with stretch and flat caps applied.
export function hullPoint(params, half, theta, phi) {
  const { m, n1, n2, n3, stretchX, stretchY, flatTop, flatBottom } = params
  const v = superformula(theta, phi, m, n1, n2, n3)
  // Flat cap logic — flatten top/bottom by clamping height
  let z = v.z * half.z * stretchY
  if (flatTop > 0 && v.z > 0)    z = Math.min(z, half.z * stretchY * (1 - flatTop * 0.8))
  if (flatBottom > 0 && v.z < 0) z = Math.max(z, -half.z * stretchY * (1 - flatBottom * 0.8))
  return [v.x * half.xy * stretchX, v.y * half.xy * stretchX, z]
}

// cups: [{ x, y, radius, floor, rim, clearance }] in pod-local coordinates.
// Each cup pulls the top surface down to a flat floor, blending back to the
// surface across a soft rim. The floor never comes closer than `clearance`
// to the pod's underside: r2(φ) is symmetric, so the underside directly below
// a top vertex is the vertex in the mirrored row of the grid.
export function buildGeometry(params, half, cups = [], seg = POD_SEGMENTS) {
  const positions = [], indices = []
  for (let i = 0; i <= seg; i++) {
    const phi = -Math.PI / 2 + (Math.PI * i) / seg
    for (let j = 0; j <= seg; j++) {
      const theta = -Math.PI + (2 * Math.PI * j) / seg
      positions.push(...hullPoint(params, half, theta, phi))
    }
  }
  if (cups.length) carveCups(positions, seg, cups)
  for (let i = 0; i < seg; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + seg + 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

function carveCups(positions, seg, cups) {
  const cols = seg + 1
  for (let i = Math.ceil(seg / 2); i <= seg; i++) {
    for (let j = 0; j <= seg; j++) {
      const k = 3 * (i * cols + j)
      const x = positions[k], y = positions[k + 1], z = positions[k + 2]
      let zNew = z, clearance = 0
      for (const c of cups) {
        if (c.floor >= z) continue
        const d = Math.hypot(x - c.x, y - c.y), outer = c.radius * (1 + c.rim)
        if (d >= outer) continue
        let t = d <= c.radius ? 1 : (outer - d) / (outer - c.radius)
        t = t * t * (3 - 2 * t)
        const zc = z - t * (z - c.floor)
        if (zc < zNew) { zNew = zc; clearance = c.clearance }
      }
      if (zNew < z) {
        const under = positions[3 * ((seg - i) * cols + j) + 2]
        positions[k + 2] = Math.min(z, Math.max(zNew, under + clearance))
      }
    }
  }
}

// Default form: a rounded square in plan and profile (superellipse, n = 4),
// matching the boxy standard module. n = 1 would give a diamond.
export const DEFAULT = { m:4, n1:4, n2:4, n3:4, stretchX:1, stretchY:1, flatTop:0, flatBottom:0 }
