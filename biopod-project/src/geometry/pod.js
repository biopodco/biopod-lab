import * as THREE from "three"

export const POD_RADIUS = 0.9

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

export function buildGeometry(params, radius) {
  const { m, n1, n2, n3, stretchX, stretchY, flatTop, flatBottom } = params
  const SEG = 48
  const positions = [], normals = [], indices = []
  for (let i = 0; i <= SEG; i++) {
    const phi = -Math.PI / 2 + (Math.PI * i) / SEG
    for (let j = 0; j <= SEG; j++) {
      const theta = -Math.PI + (2 * Math.PI * j) / SEG
      const v = superformula(theta, phi, m, n1, n2, n3)
      let sx = stretchX, sy = stretchY
      // Flat cap logic — flatten top/bottom by clamping Y
      let yVal = v.z * radius * sy
      if (flatTop > 0 && v.z > 0)   yVal = Math.min(yVal, radius * sy * (1 - flatTop * 0.8))
      if (flatBottom > 0 && v.z < 0) yVal = Math.max(yVal, -radius * sy * (1 - flatBottom * 0.8))
      positions.push(v.x * radius * sx, v.y * radius * sx, yVal)
      const n = v.clone().normalize()
      normals.push(n.x, n.y, n.z)
    }
  }
  for (let i = 0; i < SEG; i++) {
    for (let j = 0; j < SEG; j++) {
      const a = i * (SEG + 1) + j, b = a + SEG + 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute("normal",   new THREE.Float32BufferAttribute(normals, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export function estimateVolume(params, radius) {
  const r = radius * params.stretchX
  const h = radius * params.stretchY
  return Math.round((4/3) * Math.PI * r * r * h * 100) / 100
}

export function estimateSurfaceArea(params, radius) {
  const { m, n1, n2, n3, stretchX, stretchY } = params
  const N = 24
  let area = 0
  const sc = new THREE.Vector3(radius*stretchX, radius*stretchX, radius*stretchY)
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const p1 = superformula(-Math.PI+2*Math.PI*j/N,     -Math.PI/2+Math.PI*i/N,     m,n1,n2,n3).multiply(sc.clone())
      const p2 = superformula(-Math.PI+2*Math.PI*(j+1)/N, -Math.PI/2+Math.PI*i/N,     m,n1,n2,n3).multiply(sc.clone())
      const p3 = superformula(-Math.PI+2*Math.PI*j/N,     -Math.PI/2+Math.PI*(i+1)/N, m,n1,n2,n3).multiply(sc.clone())
      area += p2.clone().sub(p1).cross(p3.clone().sub(p1)).length() * 0.5
    }
  }
  return Math.round(area * 100) / 100
}

export const DEFAULT = { m:4, n1:1, n2:1, n3:1, stretchX:1, stretchY:1, flatTop:0, flatBottom:0 }
