import * as THREE from "three"
import { seededRandom } from "./random"

// ═══════════════════════════════════════════════════════════════
//  PLANT VISUALS · tuning knobs   (metres, pod-local frame, z up)
// ═══════════════════════════════════════════════════════════════
export const PLANT_CONFIG = {
  maxLeaves: 600,         // cap across ALL cups (leaves per cup = maxLeaves / cups)
  swayAmplitude: 0.012,   // m of tip movement (real size)
  // The form builders below are written in reference units (sized for a 1.8 m
  // pod); `scale` shrinks the finished plant to suit the 0.43 m module.
  // Cup depth and width are converted, so plants still sit on the real cup floor.
  // Real emergent height = emergent × scale (graminoid ≈ 0.26 m).
  scale: 0.35,
  // emergent = height above the cup rim; leaves = base leaf count per cluster
  forms: {
    graminoid: { emergent: 0.75, leaves: 16, hue: 0.25, sat: 0.45, light: 0.34 },
    forb:      { emergent: 0.55, leaves: 12, hue: 0.30, sat: 0.42, light: 0.32 },
    shrub:     { emergent: 0.80, leaves: 60, hue: 0.29, sat: 0.38, light: 0.28 },
    vine:      { emergent: 0.35, leaves: 36, hue: 0.27, sat: 0.45, light: 0.33 },
    aquatic:   { emergent: 0.00, leaves: 28, hue: 0.26, sat: 0.55, light: 0.40 },
    default:   { emergent: 0.35, leaves: 12, hue: 0.24, sat: 0.35, light: 0.36 },
  },
  // per-species variation, seeded by scientific name
  variation: { height: 0.2, leaves: 0.25, hue: 0.035, light: 0.06 },
  // One neutral palette for every flower head: no real flower-colour data yet,
  // so nothing should look botanically specific (see growthForms.js).
  flower: { petalBase: "#D8CEB2", petalTip: "#EEE8D7", centre: "#A8873F",
            petals: 12, tiltDeg: 15 },
  stemColor: "#6B5A3A",
}

// ── Merged-geometry builder ───────────────────────────────────
// aSway = (tip displacement weight in m, phase) consumed by the sway shader.
class Builder {
  constructor() { this.pos = []; this.col = []; this.sway = []; this.idx = []; this.leaves = 0 }
  vertex(p, c, w, phase) {
    this.pos.push(p.x, p.y, p.z); this.col.push(c.r, c.g, c.b); this.sway.push(w, phase)
    return this.pos.length / 3 - 1
  }
  build() {
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute("color",    new THREE.Float32BufferAttribute(this.col, 3))
    g.setAttribute("aSway",    new THREE.Float32BufferAttribute(this.sway, 2))
    g.setIndex(this.idx)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return g
  }
}

const cubic = (p0, p1, p2, p3) => (t, out = new THREE.Vector3()) => {
  const u = 1 - t
  return out.set(0, 0, 0)
    .addScaledVector(p0, u*u*u).addScaledVector(p1, 3*u*u*t)
    .addScaledVector(p2, 3*u*t*t).addScaledVector(p3, t*t*t)
}

// Flat ribbon along a curve — generalises v1's makeLeafGeometry (bezier
// blade, width tapering base → tip, optional ribbon waviness). `side` is a
// fixed horizontal vector so the blade never flips where the curve is vertical.
function ribbon(b, curve, { side, width, wave = 0, seed = 0, segments = 10,
                            colorA, colorB, sway = 0, swayFrom = 0, phase = 0 }) {
  const P = new THREE.Vector3(), L = new THREE.Vector3(), R = new THREE.Vector3(), c = new THREE.Color()
  const start = b.pos.length / 3
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    curve(t, P)
    const w = width(t) * (1 + wave * Math.sin(6 * t + seed))
    L.copy(P).addScaledVector(side,  0.5 * w)
    R.copy(P).addScaledVector(side, -0.5 * w)
    c.copy(colorA).lerp(colorB, t)
    const sw = sway * Math.max(0, (t - swayFrom) / (1 - swayFrom)) ** 2
    b.vertex(L, c, sw, phase); b.vertex(R, c, sw, phase)
    if (i < segments) {
      const a = start + i * 2
      b.idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1)
    }
  }
  b.leaves++
}

// Thin tube (woody stems, vine stems) along a curve.
function tube(b, curve, { radius, color, sides = 4, segments = 8, sway = 0, phase = 0 }) {
  const P = new THREE.Vector3(), P2 = new THREE.Vector3(), T = new THREE.Vector3()
  const N = new THREE.Vector3(), B = new THREE.Vector3(), V = new THREE.Vector3()
  const start = b.pos.length / 3
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    curve(t, P); curve(Math.min(1, t + 0.01), P2)
    T.copy(P2).sub(curve(Math.max(0, t - 0.01), V)).normalize()
    N.set(0, 0, 1).cross(T); if (N.lengthSq() < 1e-6) N.set(1, 0, 0); N.normalize()
    B.copy(T).cross(N)
    const r = radius(t), sw = sway * t * t
    for (let k = 0; k < sides; k++) {
      const a = 2 * Math.PI * k / sides
      V.copy(P).addScaledVector(N, Math.cos(a) * r).addScaledVector(B, Math.sin(a) * r)
      b.vertex(V, color, sw, phase)
    }
    if (i < segments) for (let k = 0; k < sides; k++) {
      const a = start + i * sides + k, n = start + i * sides + (k + 1) % sides
      b.idx.push(a, a + sides, n, n, a + sides, n + sides)
    }
  }
}

const v3 = (x, y, z) => new THREE.Vector3(x, y, z)
const horizontal = (a) => v3(Math.cos(a), Math.sin(a), 0)
const perp = (a) => v3(-Math.sin(a), Math.cos(a), 0)

// Broad leaf width profile: narrow petiole, widest a third of the way out.
const broadLeaf = (w) => t => w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.08 + t * 0.95)), 0.8)

// ── Growth forms ──────────────────────────────────────────────
// Each builder receives: b, rand, depth (cup floor → rim), H (emergent height),
// n (leaf budget), colours. The cluster origin is the cup floor centre; the
// instance is rotated so +x points away from the pod centre.

function graminoid(b, { rand, depth, H, n, leafA, leafB, sway, spread }) {
  // v1-style blades: straight up the well, arching outward above the rim.
  for (let k = 0; k < n; k++) {
    const dir = rand() * Math.PI * 2
    const h = depth + H * (0.65 + rand() * 0.6)
    const bend = H * (0.18 + rand() * 0.3)
    const base = v3((rand() - 0.5) * spread, (rand() - 0.5) * spread, 0)
    const d = horizontal(dir)
    const bw = 0.022 + rand() * 0.012, tw = bw * (0.12 + rand() * 0.15)
    ribbon(b, cubic(base, base.clone().setZ(depth * 0.9),
                    base.clone().addScaledVector(d, bend * 0.35).setZ(h * 0.92),
                    base.clone().addScaledVector(d, bend).setZ(h)),
      { side: perp(dir), width: t => THREE.MathUtils.lerp(bw, tw, t), wave: 0.12, seed: rand() * 6,
        segments: 12, colorA: leafA, colorB: leafB, sway, swayFrom: depth / h, phase: rand() * 6.28 })
  }
}

function forb(b, { rand, depth, H, n, leafA, leafB, sway, spread, flower }) {
  const crown = depth + 0.02
  // short petiole stems from the plug up to the rosette crown
  for (let k = 0; k < 3; k++) {
    const x = (rand() - 0.5) * spread, y = (rand() - 0.5) * spread
    tube(b, cubic(v3(x, y, 0), v3(x, y, crown * 0.3), v3(x * 0.5, y * 0.5, crown * 0.7), v3(0, 0, crown)),
      { radius: () => 0.008, color: leafA, segments: 4 })
  }
  // rosette of broad leaves
  const nRosette = Math.max(3, Math.round(n * 0.65))
  for (let k = 0; k < nRosette; k++) {
    const dir = (k / nRosette) * Math.PI * 2 + rand() * 0.5
    const L = H * (0.45 + rand() * 0.25), d = horizontal(dir), o = v3(0, 0, crown)
    ribbon(b, cubic(o, o.clone().addScaledVector(d, L * 0.3).setZ(crown + L * 0.45),
                    o.clone().addScaledVector(d, L * 0.75).setZ(crown + L * 0.35),
                    o.clone().addScaledVector(d, L).setZ(crown + L * 0.08)),
      { side: perp(dir), width: broadLeaf(L * (0.32 + rand() * 0.12)), segments: 9,
        colorA: leafA, colorB: leafB, sway: sway * 0.6, phase: rand() * 6.28 })
  }
  // upright flowering stem with a few stem leaves
  const top = crown + H * (0.9 + rand() * 0.25)
  const lean = v3((rand() - 0.5) * 0.08, (rand() - 0.5) * 0.08, 0)
  const stem = cubic(v3(0, 0, 0), v3(0, 0, crown), v3(0, 0, (crown + top) / 2).add(lean), v3(0, 0, top).addScaledVector(lean, 2))
  tube(b, stem, { radius: t => 0.011 * (1 - 0.5 * t), color: leafA, segments: 10, sway, phase: 1 })
  const nStem = Math.max(0, n - nRosette)
  for (let k = 0; k < nStem; k++) {
    const t = 0.55 + 0.35 * (k / Math.max(1, nStem)), at = stem(t), dir = k * 2.4 + rand()
    const L = H * 0.2, d = horizontal(dir)
    ribbon(b, cubic(at, at.clone().addScaledVector(d, L * 0.4).setZ(at.z + L * 0.3),
                    at.clone().addScaledVector(d, L * 0.8).setZ(at.z + L * 0.25), at.clone().addScaledVector(d, L)),
      { side: perp(dir), width: broadLeaf(L * 0.35), segments: 6, colorA: leafA, colorB: leafB, sway: sway * t * t, phase: 1 })
  }
  if (flower) {
    // face mostly up, tilted gently the way the stem leans
    const tilt = THREE.MathUtils.degToRad(PLANT_CONFIG.flower.tiltDeg)
    const leanDir = lean.lengthSq() > 1e-8 ? lean.clone().normalize() : v3(1, 0, 0)
    const axis = v3(0, 0, Math.cos(tilt)).addScaledVector(leanDir, Math.sin(tilt))
    flowerHead(b, { at: stem(1), axis, ...flower, sway, phase: 1 })
  }
}

// Flower head: a low domed centre with petals evenly spaced around it, cupped
// slightly upward. Every vertex gets the stem tip's full sway, so the head
// moves as one rigid piece instead of shearing away from the stem.
function flowerHead(b, { at, axis, petals, petalBase, petalTip, centre, sway, phase,
                         centreR = 0.011, domeH = 0.006, petalL = 0.036, petalW = 0.014, cupDeg = 18 }) {
  const U = axis.clone().normalize()
  const E1 = (Math.abs(U.z) < 0.9 ? v3(0, 0, 1) : v3(1, 0, 0)).cross(U).normalize()
  const E2 = U.clone().cross(E1)
  const P = v3(), c = new THREE.Color()
  const around = (a) => E1.clone().multiplyScalar(Math.cos(a)).addScaledVector(E2, Math.sin(a))
  const vert = (p, col) => b.vertex(p, col, sway, phase)

  // centre: a shallow dome (apex + rings)
  const rings = 3, sides = 14
  const apex = vert(P.copy(at).addScaledVector(U, domeH), centre)
  for (let i = 1; i <= rings; i++) {
    const phi = (i / rings) * Math.PI / 2
    for (let k = 0; k < sides; k++) {
      P.copy(at).addScaledVector(around(2 * Math.PI * k / sides), centreR * Math.sin(phi))
        .addScaledVector(U, domeH * Math.cos(phi))
      vert(P, centre)
    }
  }
  const ringStart = (i) => apex + 1 + (i - 1) * sides
  for (let k = 0; k < sides; k++) b.idx.push(apex, ringStart(1) + k, ringStart(1) + (k + 1) % sides)
  for (let i = 1; i < rings; i++) for (let k = 0; k < sides; k++) {
    const a = ringStart(i) + k, a2 = ringStart(i) + (k + 1) % sides
    const n = ringStart(i + 1) + k, n2 = ringStart(i + 1) + (k + 1) % sides
    b.idx.push(a, n, a2, a2, n, n2)
  }

  // petals: flat strips from under the centre's rim outward, rising slightly
  const segs = 5, rise = Math.tan(THREE.MathUtils.degToRad(cupDeg))
  for (let k = 0; k < petals; k++) {
    const a = 2 * Math.PI * k / petals
    const out = around(a), side = around(a + Math.PI / 2)
    const lift = (k % 2) * 0.0006                 // alternate petals overlap without z-fighting
    const start = b.pos.length / 3
    for (let j = 0; j <= segs; j++) {
      const t = j / segs, r = centreR * 0.75 + petalL * t
      const w = petalW * Math.pow(Math.sin(Math.PI * (0.08 + 0.84 * t)), 0.6)
      P.copy(at).addScaledVector(out, r).addScaledVector(U, lift + rise * petalL * t * t)
      c.copy(petalBase).lerp(petalTip, Math.min(1, t * 1.6))
      vert(P.clone().addScaledVector(side,  0.5 * w), c)
      vert(P.clone().addScaledVector(side, -0.5 * w), c)
      if (j < segs) { const v = start + j * 2; b.idx.push(v, v + 2, v + 1, v + 2, v + 3, v + 1) }
    }
  }
}

function shrub(b, { rand, depth, H, n, leafA, leafB, sway, spread, stemColor }) {
  const nStems = 3 + Math.floor(rand() * 2)
  const tips = []
  for (let s = 0; s < nStems; s++) {
    const dir = (s / nStems) * Math.PI * 2 + rand() * 0.6, d = horizontal(dir)
    const base = v3((rand() - 0.5) * spread, (rand() - 0.5) * spread, 0)
    const top = depth + H * (0.75 + rand() * 0.3), out = H * (0.2 + rand() * 0.2)
    const stem = cubic(base, base.clone().setZ(depth * 0.9),
                       base.clone().addScaledVector(d, out * 0.4).setZ(depth + (top - depth) * 0.6),
                       base.clone().addScaledVector(d, out).setZ(top))
    tube(b, stem, { radius: t => 0.016 * (1 - 0.6 * t), color: stemColor, sides: 5, segments: 10, sway: sway * 0.4, phase: s })
    tips.push([stem(1), dir, s])
    // two side branches from the upper half of the stem
    for (let k = 0; k < 2; k++) {
      const t0 = 0.55 + rand() * 0.25, from = stem(t0)
      const bd = horizontal(dir + (k ? 1 : -1) * (0.6 + rand() * 0.5)), len = H * (0.2 + rand() * 0.15)
      const to = from.clone().addScaledVector(bd, len).setZ(from.z + len * 0.6)
      tube(b, cubic(from, from.clone().lerp(to, 0.33).setZ(from.z + len * 0.3), from.clone().lerp(to, 0.66), to),
        { radius: t => 0.008 * (1 - 0.5 * t), color: stemColor, segments: 5, sway: sway * 0.4, phase: s })
      tips.push([to, dir, s])
    }
  }
  // leaf clusters at every tip, sharing the leaf budget
  const perTip = Math.max(2, Math.floor(n / tips.length))
  for (const [tip, , s] of tips) {
    for (let k = 0; k < perTip; k++) {
      const dir = rand() * Math.PI * 2, d = horizontal(dir), L = 0.07 + rand() * 0.05
      const at = tip.clone().add(v3((rand() - 0.5) * 0.06, (rand() - 0.5) * 0.06, (rand() - 0.7) * 0.08))
      const rise = (rand() - 0.3) * L
      ribbon(b, cubic(at, at.clone().addScaledVector(d, L * 0.33).setZ(at.z + rise * 0.5),
                      at.clone().addScaledVector(d, L * 0.66).setZ(at.z + rise * 0.8), at.clone().addScaledVector(d, L).setZ(at.z + rise)),
        { side: perp(dir), width: broadLeaf(L * 0.5), segments: 5, colorA: leafA, colorB: leafB, sway, phase: s })
    }
  }
}

function vine(b, { rand, depth, H, n, leafA, leafB, sway, spread, stemColor }) {
  // trailing stems that climb out of the cup and drape outward (+x) over the pod
  const nStems = 3 + Math.floor(rand() * 2)
  const perStem = Math.max(2, Math.floor(n / nStems))
  for (let s = 0; s < nStems; s++) {
    const dir = (rand() - 0.5) * 2.4, d = horizontal(dir)
    const base = v3((rand() - 0.5) * spread, (rand() - 0.5) * spread, 0)
    const reach = 0.3 + rand() * 0.25 + H * 0.4, crest = depth + H * (0.5 + rand() * 0.5)
    const stem = cubic(base, base.clone().setZ(crest),
                       base.clone().addScaledVector(d, reach * 0.55).setZ(crest + 0.05),
                       base.clone().addScaledVector(d, reach).setZ(depth - 0.15 - rand() * 0.2))
    tube(b, stem, { radius: () => 0.006, color: stemColor, segments: 14, sway, phase: s })
    for (let k = 0; k < perStem; k++) {
      const t = 0.3 + 0.68 * (k / perStem), at = stem(t)
      const ld = dir + (k % 2 ? 1 : -1) * (0.9 + rand() * 0.4), dd = horizontal(ld), L = 0.05 + rand() * 0.025
      ribbon(b, cubic(at, at.clone().addScaledVector(dd, L * 0.4).setZ(at.z + 0.006),
                      at.clone().addScaledVector(dd, L * 0.8).setZ(at.z - L * 0.15), at.clone().addScaledVector(dd, L).setZ(at.z - L * 0.4)),
        { side: perp(ld), width: broadLeaf(L * 0.75), segments: 4, colorA: leafA, colorB: leafB, sway: sway * t, phase: s })
    }
  }
}

function aquatic(b, { rand, depth, n, leafA, leafB, sway, spread }) {
  // free-floating fronds (duckweed-like) on the water pocket at the cup floor
  const z = Math.min(0.03, depth * 0.5)
  for (let k = 0; k < n; k++) {
    const dir = rand() * Math.PI * 2, d = horizontal(dir)
    const at = v3((rand() - 0.5) * spread * 1.6, (rand() - 0.5) * spread * 1.6, z + rand() * 0.004)
    const L = 0.018 + rand() * 0.014
    ribbon(b, cubic(at, at.clone().addScaledVector(d, L * 0.33), at.clone().addScaledVector(d, L * 0.66), at.clone().addScaledVector(d, L)),
      { side: perp(dir), width: broadLeaf(L * 0.8), segments: 3, colorA: leafA, colorB: leafB, sway: sway * 0.15, phase: rand() * 6.28 })
  }
}

function fallback(b, { rand, depth, H, n, leafA, leafB, sway, spread }) {
  // low mound of short, broad, strongly arching leaves
  for (let k = 0; k < n; k++) {
    const dir = rand() * Math.PI * 2, d = horizontal(dir)
    const base = v3((rand() - 0.5) * spread, (rand() - 0.5) * spread, 0)
    const h = depth + H * (0.5 + rand() * 0.5), out = H * (0.4 + rand() * 0.3)
    ribbon(b, cubic(base, base.clone().setZ(depth),
                    base.clone().addScaledVector(d, out * 0.5).setZ(h),
                    base.clone().addScaledVector(d, out).setZ(depth + H * 0.15)),
      { side: perp(dir), width: broadLeaf(0.05 + rand() * 0.02), segments: 8,
        colorA: leafA, colorB: leafB, sway, swayFrom: depth / h, phase: rand() * 6.28 })
  }
}

const FORM_BUILDERS = { graminoid, forb, shrub, vine, aquatic, default: fallback }

// One plant cluster for `plant`, seated at the origin (cup floor) of a cup
// `depth` deep and `cupRadius` wide. Same species → same geometry.
export function buildPlantCluster(plant, form, depth, cupRadius, leafBudget) {
  const cfg = PLANT_CONFIG.forms[form] ?? PLANT_CONFIG.forms.default
  const { variation: v } = PLANT_CONFIG
  const rand = seededRandom(plant?.scientific_name ?? "default")
  const jitter = (amt) => 1 + (rand() * 2 - 1) * amt

  const hue = cfg.hue + (rand() * 2 - 1) * v.hue
  const light = cfg.light + (rand() * 2 - 1) * v.light
  const leafA = new THREE.Color().setHSL(hue, cfg.sat, light * 0.7)
  const leafB = new THREE.Color().setHSL(hue - 0.02, cfg.sat * 0.9, Math.min(0.7, light * 1.45))
  // Most species flower; same neutral colours for all.
  const fc = PLANT_CONFIG.flower
  const flowers = rand() < 0.75
  if (flowers) rand()   // used to pick a colour; still drawn so each species' leaves stay as they were
  const flower = flowers ? {
    petals: fc.petals,
    petalBase: new THREE.Color(fc.petalBase), petalTip: new THREE.Color(fc.petalTip), centre: new THREE.Color(fc.centre),
  } : null

  const s = PLANT_CONFIG.scale
  const b = new Builder()
  FORM_BUILDERS[form in FORM_BUILDERS ? form : "default"](b, {
    rand, depth: depth / s,
    H: cfg.emergent * jitter(v.height),
    // a forb flower head counts as 6 leaves of the same budget
    n: Math.max(3, Math.min(leafBudget - (form === "forb" && flower ? 6 : 0),
                            Math.round(cfg.leaves * jitter(v.leaves)))),
    leafA, leafB, flower,
    stemColor: new THREE.Color(PLANT_CONFIG.stemColor),
    sway: PLANT_CONFIG.swayAmplitude,
    spread: cupRadius * 0.8 / s,
  })
  const geometry = b.build()
  geometry.scale(s, s, s)   // aSway is not scaled: swayAmplitude is already real metres
  geometry.computeBoundingSphere()
  geometry.userData.leaves = b.leaves
  return geometry
}

// Shared material: vertex colours + GPU sway. Each instance's phase is offset
// by its position so neighbouring cups don't sway in lockstep.
export const swayUniforms = { uTime: { value: 0 } }
export const plantMaterial = new THREE.MeshStandardMaterial({
  vertexColors: true, roughness: 0.9, metalness: 0, side: THREE.DoubleSide,
})
function addSway(shader) {
  shader.uniforms.uTime = swayUniforms.uTime
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nattribute vec2 aSway;\nuniform float uTime;")
    .replace("#include <begin_vertex>", `#include <begin_vertex>
      float swayPhase = aSway.y;
      #ifdef USE_INSTANCING
        swayPhase += instanceMatrix[3].x * 3.1 + instanceMatrix[3].y * 2.3;
      #endif
      transformed.x += aSway.x * sin(uTime * 1.4 + swayPhase);
      transformed.y += aSway.x * 0.7 * cos(uTime * 1.1 + swayPhase * 1.3);`)
}
plantMaterial.onBeforeCompile = addSway

// Field views: one flat material per hue (no vertex colours), same sway.
const fieldMaterials = new Map()
export function fieldPlantMaterial(hex) {
  let m = fieldMaterials.get(hex)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: hex, emissive: hex, emissiveIntensity: 0.22,
      roughness: 0.8, metalness: 0, side: THREE.DoubleSide })
    m.onBeforeCompile = addSway
    fieldMaterials.set(hex, m)
  }
  return m
}

// Move a field material's glow a fraction k of the way toward target (per frame).
export function easeFieldHeat(material, target, k) {
  material.emissiveIntensity += (target - material.emissiveIntensity) * k
}
