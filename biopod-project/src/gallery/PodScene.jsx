import { useRef, useMemo } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"
import { BiopodMesh, Plants } from "../components/Scene"
import { POD_SIZE } from "../geometry/pod"

// A shared pod rendered from its parameters (`pod` = computePod(design)).
// Gentle bob on a small patch of water; plants sway via the shared shader.
// `active` = on screen; off-screen pods skip all per-frame work.
export function PodScene({ pod, plant, active = true, seed = 0, water = true }) {
  const group = useRef()
  const phase = useMemo(() => (seed * 2.399) % (Math.PI * 2), [seed])
  useFrame(({ clock }) => {
    if (!active || !group.current) return
    const t = clock.getElapsedTime() + phase
    group.current.position.y = Math.sin(t * 0.9) * 0.006          // ±6 mm bob
    group.current.rotation.z = Math.sin(t * 0.7) * 0.012
    group.current.rotation.x = Math.sin(t * 0.55) * 0.010
  })
  return (
    <>
      <ambientLight intensity={0.95}/>
      <directionalLight position={[2, 4, 3]} intensity={1.1}/>
      <directionalLight position={[-3, 1, -2]} intensity={0.3} color="#BFD9E8"/>
      {water && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, pod.buoyancy.waterlineY, 0]}>
          <circleGeometry args={[POD_SIZE.width * 0.95, 64]}/>
          <meshStandardMaterial color="#9CC8DD" transparent opacity={0.45} roughness={0.15}
            side={THREE.DoubleSide} depthWrite={false}/>
        </mesh>
      )}
      <group ref={group}>
        <BiopodMesh geometry={pod.geometry} wireframe={false}/>
        {/* pod-local z up → world y up, same as the configurator */}
        <group rotation={[-Math.PI / 2, 0, 0]}>
          <Plants plant={plant} form={pod.growthForm} cups={pod.cups}/>
        </group>
      </group>
    </>
  )
}
