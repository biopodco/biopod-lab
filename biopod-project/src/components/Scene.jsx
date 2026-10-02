import { useRef } from "react"
import { useFrame } from "@react-three/fiber"
import * as THREE from "three"

// ── Water plane ───────────────────────────────────────────────
export function WaterPlane({ waterlineY, salinity }) {
  const meshRef = useRef()
  const color = salinity < 0.5 ? "#7BBAD4" : salinity < 15 ? "#5BA3C0" : "#3A7A9A"
  useFrame(({ clock }) => {
    if (!meshRef.current) return
    const t = clock.getElapsedTime()
    const pos = meshRef.current.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) {
      pos.setZ(i, Math.sin(pos.getX(i)*0.5+t)*0.04 + Math.sin(pos.getY(i)*0.4+t*0.7)*0.03)
    }
    pos.needsUpdate = true
  })
  return (
    <mesh ref={meshRef} rotation={[-Math.PI/2,0,0]} position={[0,waterlineY,0]}>
      <planeGeometry args={[24,24,40,40]}/>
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
