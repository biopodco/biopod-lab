import { useRef, useMemo, useEffect, useLayoutEffect } from "react"
import { useFrame, useThree } from "@react-three/fiber"
import * as THREE from "three"
import { PLANT_CONFIG, buildPlantCluster, plantMaterial, swayUniforms } from "../plants/buildPlants"
import { POD_SIZE } from "../geometry/pod"

// Camera, zoom limits and water were tuned for a 1.8 m pod; scale them to the
// default pod so it fills the view the same way.
export const SCENE_SCALE = POD_SIZE.width / 1.8

// ── Water plane ───────────────────────────────────────────────
export function WaterPlane({ waterlineY, salinity }) {
  const meshRef = useRef()
  const color = salinity < 0.5 ? "#7BBAD4" : salinity < 15 ? "#5BA3C0" : "#3A7A9A"
  useFrame(({ clock }) => {
    if (!meshRef.current) return
    const t = clock.getElapsedTime()
    const pos = meshRef.current.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) / SCENE_SCALE, y = pos.getY(i) / SCENE_SCALE
      pos.setZ(i, (Math.sin(x*0.5+t)*0.04 + Math.sin(y*0.4+t*0.7)*0.03) * SCENE_SCALE)
    }
    pos.needsUpdate = true
  })
  return (
    <mesh ref={meshRef} rotation={[-Math.PI/2,0,0]} position={[0,waterlineY,0]}>
      <planeGeometry args={[24 * SCENE_SCALE, 24 * SCENE_SCALE, 40, 40]}/>
      <meshStandardMaterial color={color} transparent opacity={0.55} roughness={0.1}/>
    </mesh>
  )
}

// ── Biopod mesh ───────────────────────────────────────────────
export function BiopodMesh({ geometry, wireframe }) {
  const meshRef  = useRef()
  const clockRef = useRef(0)

  useFrame((_, delta) => {
    if (!meshRef.current) return
    clockRef.current += delta
    //meshRef.current.rotation.y += delta * 0.12
  })

  return (
    <mesh 
      ref={meshRef} 
      geometry={geometry} 
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <meshStandardMaterial
        color="#5B7A3A" wireframe={wireframe}
        roughness={0.6} metalness={0.05}
        transparent={!wireframe} opacity={wireframe ? 1 : 0.88}
        side={THREE.DoubleSide}
      />
    </mesh>
  )
}

// ── Plants ────────────────────────────────────────────────────
// One cluster geometry per species, instanced once per planter cup and seated
// on the cup floor. Instances face away from the pod centre (vines drape outward).
export function Plants({ plant, form, cups }) {
  const meshRef = useRef()
  const count  = cups.length
  // rounded to mm so tiny waterline changes don't rebuild the plant geometry
  const depth  = count ? Math.round(cups.reduce((a, c) => a + c.depth, 0) / count * 1000) / 1000 : 0
  const radius = count ? Math.round(cups[0].radius * 1000) / 1000 : 0
  const budget = Math.max(3, Math.floor(PLANT_CONFIG.maxLeaves / Math.max(1, count)))

  const geometry = useMemo(() => buildPlantCluster(plant, form, depth, radius, budget),
    [plant, form, depth, radius, budget])
  useEffect(() => () => geometry.dispose(), [geometry])

  useLayoutEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1), one = new THREE.Vector3(1, 1, 1)
    cups.forEach((c, i) => {
      q.setFromAxisAngle(z, Math.atan2(c.y, c.x) + i * 0.7)   // outward, varied per cup
      m.compose(new THREE.Vector3(c.x, c.y, c.floor), q, one)
      mesh.setMatrixAt(i, m)
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [cups, geometry])

  useFrame(({ clock }) => { swayUniforms.uTime.value = clock.getElapsedTime() })

  if (!count) return null
  return <instancedMesh key={count} ref={meshRef} args={[geometry, plantMaterial, count]} frustumCulled={false}/>
}

// Keep the pod in frame on narrow (portrait) canvases: the default camera is
// framed for a landscape view, so pull it back when the canvas is taller
// than it is wide. Runs only when the canvas aspect changes.
export function FrameForAspect({ minAspect = 1.25 }) {
  const camera = useThree(s => s.camera)
  const aspect = useThree(s => s.size.width / s.size.height)
  const base = useRef(null)
  useEffect(() => {
    if (!base.current) base.current = camera.position.length()
    const want = base.current * Math.max(1, minAspect / aspect)
    camera.position.setLength(want)
    camera.updateProjectionMatrix()
  }, [aspect, camera, minAspect])
  return null
}
