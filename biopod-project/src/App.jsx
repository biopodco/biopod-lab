import { useState, useEffect, useRef, useMemo} from "react"
import { Canvas, useFrame } from "@react-three/fiber"
import { OrbitControls } from "@react-three/drei"
import * as THREE from "three"
import "./App.css"

const POD_RADIUS = 0.9

// ── Superformula ──────────────────────────────────────────────
function superformula(theta, phi, m, n1, n2, n3) {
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

function buildGeometry(params, radius) {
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

function estimateVolume(params, radius) {
  const r = radius * params.stretchX
  const h = radius * params.stretchY
  return Math.round((4/3) * Math.PI * r * r * h * 100) / 100
}

function estimateSurfaceArea(params, radius) {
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

function calcBuoyancy(volume, density, salinity) {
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
function waterAffinityOffset(indicator) {
  return indicator === "OBL" ? -0.25 : indicator === "FACW" ? 0 : 0.25
}

const MYCELIUM = [
  { label: "Standard",   density: 112, source: "Jones 2020"    },
  { label: "Hemp",       density: 170, source: "Elsacker 2020" },
  { label: "Compressed", density: 400, source: "Holt 2012"     },
]

const DEFAULT = { m:4, n1:1, n2:1, n3:1, stretchX:1, stretchY:1, flatTop:0, flatBottom:0 }

// ── Export helpers ────────────────────────────────────────────
function exportOBJ(geometry, filename) {
  const pos = geometry.attributes.position
  const idx = geometry.index
  let obj = "# Biopod export\n"
  for (let i = 0; i < pos.count; i++) {
    obj += `v ${pos.getX(i).toFixed(4)} ${pos.getY(i).toFixed(4)} ${pos.getZ(i).toFixed(4)}\n`
  }
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      obj += `f ${idx.getX(i)+1} ${idx.getX(i+1)+1} ${idx.getX(i+2)+1}\n`
    }
  }
  download(obj, filename, "text/plain")
}

function exportSVGNet(params, radius, filename) {
  // Unfold icosahedron-style net — generate cross-shaped flat layout
  // Each face projected as equilateral triangle in a net pattern
  const size = radius * Math.max(params.stretchX, params.stretchY) * 120
  const h = size * Math.sqrt(3) / 2
  // Simple cross net — 4 faces vertical + 3 on sides
  const faces = [
    [0, -h*2, size, -h*2, size/2, -h],      // top
    [0, -h,   size, -h,   size/2,  0],       // row 2 left
    [size, -h, size*2, -h, size*1.5, 0],     // row 2 right
    [0,  0,   size,  0,   size/2,  h],       // row 3
    [0,  h,   size,  h,   size/2,  h*2],     // bottom
  ]
  const margin = size
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size*4+margin*2}" height="${h*5+margin*2}">\n`
  svg += `<rect width="100%" height="100%" fill="white"/>\n`
  svg += `<g transform="translate(${margin + size}, ${margin + h*2.5})">\n`
  faces.forEach((f, i) => {
    svg += `<polygon points="${f[0]},${f[1]} ${f[2]},${f[3]} ${f[4]},${f[5]}" fill="none" stroke="#1B4A1B" stroke-width="1" stroke-dasharray="${i===0?'none':'5,3'}"/>\n`
  })
  // Add fold lines and labels
  svg += `<text x="${size/2}" y="${-h*1.5}" text-anchor="middle" font-size="12" fill="#6B8B2A">Biopod net · fold along dashed lines</text>\n`
  svg += `<text x="${size/2}" y="${h*2.8}" text-anchor="middle" font-size="10" fill="#888">scale 1:${Math.round(1/radius*10)/10} · laser cut</text>\n`
  svg += `</g></svg>`
  download(svg, filename, "image/svg+xml")
}

function exportGCode(params, radius, filename) {
  const r = radius * params.stretchX * 100 // mm
  const h = radius * params.stretchY * 100
  let gc = `; Biopod G-code stub\n`
  gc += `; Superformula m=${params.m} n1=${params.n1} n2=${params.n2} n3=${params.n3}\n`
  gc += `; Radius: ${r.toFixed(1)}mm Height: ${h.toFixed(1)}mm\n`
  gc += `G21 ; mm units\nG90 ; absolute positioning\nG28 ; home\n`
  gc += `M104 S200 ; set extruder temp\nM109 S200 ; wait for temp\n`
  gc += `G1 Z5 F300\nG1 X0 Y0 F3000\n`
  // Generate perimeter passes at multiple Z heights
  const layers = 20
  for (let l = 0; l < layers; l++) {
    const z = (l / layers) * h
    gc += `; Layer ${l+1}\n`
    for (let a = 0; a <= 360; a += 10) {
      const theta = (a * Math.PI) / 180
      const phi   = (l / layers - 0.5) * Math.PI
      const v = superformula(theta, phi, params.m, params.n1, params.n2, params.n3)
      const x = v.x * r * params.stretchX
      const y = v.y * r * params.stretchX
      gc += `G1 X${x.toFixed(2)} Y${y.toFixed(2)} Z${z.toFixed(2)} F1200 E${(l*360+a)*0.01}\n`
    }
  }
  gc += `M104 S0 ; cool down\nM84 ; motors off\n`
  download(gc, filename, "text/plain")
}

function download(content, filename, type) {
  const blob = new Blob([content], { type })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement("a")
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}

// ── Water plane ───────────────────────────────────────────────
function WaterPlane({ waterlineY, salinity }) {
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
function BiopodMesh({ morphParams, wireframe, podYOffset, geometryRef }) {
  const meshRef  = useRef()
  const clockRef = useRef(0)

  const geometry = useMemo(() => buildGeometry(morphParams, POD_RADIUS), [morphParams])

  // Expose geometry for export
  useEffect(() => {
  if (geometryRef) geometryRef.current = geometry
}, [geometry, geometryRef])

  useFrame((_, delta) => {
    if (!meshRef.current) return
    clockRef.current += delta
    //meshRef.current.rotation.y += delta * 0.12
    // Pod Y = ecological offset + gentle bob
    //meshRef.current.position.y = podYOffset + Math.sin(clockRef.current * 0.7) * 0.04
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

// ── UI components ─────────────────────────────────────────────
function Section({ title, children }) {
  return (
    <div className="section">
      <div className="section-title">{title}</div>
      {children}
    </div>
  )
}

function DataRow({ label, value, highlight, warning, unit }) {
  const cls = highlight ? "value highlight" : warning ? "value warning" : "value"
  return (
    <div className="data-row">
      <span className="label">{label}</span>
      <span className={cls}>{value != null ? `${value}${unit ? " "+unit : ""}` : "—"}</span>
    </div>
  )
}

function MorphSlider({ label, value, min, max, step, desc, onChange }) {
  return (
    <div className="morph-row">
      <div className="morph-header">
        <span className="morph-label">{label}</span>
        <span className="morph-value">{value}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}/>
      <div className="morph-desc">{desc}</div>
    </div>
  )
}

// ── Main App ──────────────────────────────────────────────────
export default function App() {
  const [biopodData, setBiopodData]     = useState(null)
  const [plants, setPlants]             = useState(null) // NWPL data
  const [loading, setLoading]           = useState(true)
  const [salinity, setSalinity]         = useState(7.5)
  const [wireframe, setWireframe]       = useState(true)
  const [myceliumIdx, setMyceliumIdx]   = useState(0)
  const [morphParams, setMorphParams]   = useState(DEFAULT)
  const [filterIndicator, setFilter]    = useState("OBL") // OBL | FACW | FAC
  const [search, setSearch]             = useState("")
  const [selectedPlant, setSelectedPlant] = useState(null)
  const geometryRef = useRef(null)

  const setParam = (k, v) => setMorphParams(p => ({...p, [k]: v}))

  useEffect(() => {
    Promise.all([
      fetch("/biopod_master.json").then(r => r.json()).catch(() => null),
      fetch("/nwpl_plants.json").then(r => r.json()).catch(() => null)
    ]).then(([master, nwpl]) => {
      setBiopodData(master)
      setPlants(nwpl)
      setLoading(false)
    })
  }, [])

  const mycelium = MYCELIUM[myceliumIdx]
  const volume   = useMemo(() => estimateVolume(morphParams, POD_RADIUS), [morphParams])
  const surfArea = useMemo(() => estimateSurfaceArea(morphParams, POD_RADIUS), [morphParams])
  const saVRatio = Math.round(surfArea / volume * 100) / 100
  const buoyancy = calcBuoyancy(volume, mycelium.density, salinity)

  // Plant drives pod height — core ecological linkage
  const affinityOffset = selectedPlant ? waterAffinityOffset(selectedPlant.wetland_indicator) : 0
  // Pod rests at: waterlineY + its own radius above water + affinity offset
  const podYOffset = buoyancy.waterlineY + POD_RADIUS + affinityOffset

  const zone = salinity < 0.5 ? "freshwater" : salinity < 30 ? "brackish" : "coastal"

  // Filtered plant list
  const filteredPlants = useMemo(() => {
    if (!plants) return []
    const list = plants[filterIndicator] || []
    if (!search.trim()) return list.slice(0, 60)
    const q = search.toLowerCase()
    return list.filter(p =>
      p.scientific_name.toLowerCase().includes(q) ||
      p.common_name.toLowerCase().includes(q)
    ).slice(0, 60)
  }, [plants, filterIndicator, search])

  const waterQuality = biopodData?.water_quality?.parameters || {}

  if (loading) return <div className="loading">loading ecological data...</div>

  return (
    <div className="app">

      {/* ═══ LEFT — Site Conditions + Biotic Candidates ═══ */}
      <div className="panel">

        <div className="panel-header">
          <h1>Biopod</h1>
          <div className="site-name">{biopodData?.site_name || "Cambridge, MA"}</div>
        </div>

        <div className="toggle-row">
          <button className={`toggle-btn ${!wireframe ? "active":""}`} onClick={() => setWireframe(false)}>filled</button>
          <button className={`toggle-btn ${wireframe ? "active":""}`}  onClick={() => setWireframe(true)}>net</button>
        </div>

        {/* SITE CONDITIONS */}
        <Section title="01 · Site conditions">
          <div className="slider-wrapper">
            <input type="range" min="0" max="40" step="0.5" value={salinity}
              onChange={e => setSalinity(Number(e.target.value))}/>
            <div className="slider-labels">
              <span>0 fresh</span>
              <span className="current">{salinity} ppt</span>
              <span>40 coastal</span>
            </div>
          </div>
          <div style={{marginTop:6}}>
            <div className={`zone-badge ${zone}`}>{zone} zone</div>
          </div>
          <div style={{marginTop:8}}>
            <DataRow label="pH"           value={waterQuality?.pH?.value}/>
            <DataRow label="Dissolved O₂" value={waterQuality?.dissolved_oxygen_mgl?.value} unit="mg/L"/>
            <DataRow label="Salinity est." value={waterQuality?.salinity_ppt_estimated?.value} unit="ppt"/>
            <div style={{fontSize:8,color:"var(--text-muted)",marginTop:3,fontStyle:"italic"}}>
              Charles River · USGS live sensors
            </div>
          </div>
        </Section>

        {/* BIOTIC CANDIDATES */}
        <Section title="02 · Biotic candidates">
          <div style={{fontSize:9,color:"var(--text-muted)",marginBottom:6}}>
            Water affinity drives pod height above waterline
          </div>

          {/* Indicator filter */}
          <div className="toggle-row" style={{marginBottom:6}}>
            {["OBL","FACW","FAC"].map(ind => (
              <button key={ind}
                className={`toggle-btn ${filterIndicator===ind?"active":""}`}
                onClick={() => setFilter(ind)}
                style={{fontSize:8}}
              >{ind}</button>
            ))}
          </div>

          {/* Indicator description */}
          <div style={{fontSize:8,color:"var(--text-muted)",marginBottom:6,fontStyle:"italic"}}>
            {filterIndicator==="OBL" && "Obligate wetland — pod sits lower, more water contact"}
            {filterIndicator==="FACW" && "Usually wetland — pod at neutral waterline"}
            {filterIndicator==="FAC" && "Tolerates wetland — pod rides higher above water"}
          </div>

          {/* Search */}
          <input
            type="text"
            placeholder={`Search ${plants?.[filterIndicator]?.length||0} species...`}
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{
              width:"100%", padding:"4px 8px", fontSize:10,
              border:"1px solid var(--border)", borderRadius:"var(--radius-sm)",
              background:"var(--bg-card)", color:"var(--text-primary)",
              marginBottom:6, boxSizing:"border-box"
            }}
          />

          {/* Plant list */}
          <div style={{
            display:"flex", flexDirection:"column", gap:2,
            maxHeight:160, overflowY:"auto"
          }}>
            {filteredPlants.map(p => (
              <button key={p.scientific_name}
                onClick={() => {
                  const newSelection = selectedPlant?.scientific_name === p.scientific_name ? null : p;
                  setSelectedPlant(newSelection);

                  // THIS IS THE DESIGN DRIVER
                  if (newSelection.indicator === 'OBL') {
                    setPodYOffset(-0.4); 
                    setParam("n1", 2.5); 
                  } else if (newSelection.indicator === 'FAC') {
                    setPodYOffset(0.5);  
                    setParam("n1", 0.8); 
                  }
                }}
                style={{
                  background: selectedPlant?.scientific_name===p.scientific_name
                    ? "var(--dark-marsh)" : "transparent",
                  border: `1px solid ${
                    selectedPlant?.scientific_name===p.scientific_name
                      ? "var(--dark-marsh)" : "var(--border)"}`,
                  color: selectedPlant?.scientific_name===p.scientific_name
                    ? "var(--marsh)" : "var(--text-muted)",
                  padding:"3px 7px", cursor:"pointer", fontSize:9,
                  textAlign:"left", borderRadius:"var(--radius-sm)"
                }}
              >
                <span style={{fontStyle:"italic"}}>{p.scientific_name}</span>
                {p.common_name && <span style={{color:"inherit",opacity:0.7}}> · {p.common_name}</span>}
              </button>
            ))}
          </div>
        </Section>

        {/* Selected plant */}
        {selectedPlant && (
          <div className="species-card">
            <div className="species-name">{selectedPlant.scientific_name}</div>
            <DataRow label="Common name"   value={selectedPlant.common_name}/>
            <DataRow label="Wetland status" value={selectedPlant.wetland_indicator} highlight/>
            <DataRow label="Pod offset"
              value={affinityOffset > 0 ? `+${affinityOffset}m (higher)` :
                     affinityOffset < 0 ? `${affinityOffset}m (lower)` : "neutral"}
              highlight={affinityOffset > 0} warning={affinityOffset < 0}/>
            <div style={{fontSize:8,color:"var(--text-muted)",marginTop:4,fontStyle:"italic"}}>
              {selectedPlant.description}
            </div>
          </div>
        )}

      </div>

      {/* ═══ CENTRE CANVAS ═══ */}
      <div className="canvas-wrapper">
        <div className={`canvas-overlay overlay-zone zone-badge ${zone}`}>{zone} zone</div>

        <div className="canvas-overlay" style={{
          top:16, left:16, background:"rgba(245,240,232,0.92)",
          border:"1px solid var(--border-strong)",
          borderRadius:"var(--radius-md)", padding:"8px 12px"
        }}>
          <div style={{fontSize:7,color:"var(--text-muted)",letterSpacing:1,marginBottom:2}}>BUOYANCY</div>
          <div style={{fontSize:14,fontWeight:600,color:"var(--dark-marsh)"}}>
            {buoyancy.percentSubmerged}% submerged
          </div>
          <div style={{fontSize:8,color:"var(--text-muted)"}}>
            {mycelium.density} / {buoyancy.waterDensity} kg/m³
          </div>
          {selectedPlant && (
            <div style={{fontSize:8,color:"var(--new-growth)",marginTop:3}}>
              {selectedPlant.wetland_indicator} → pod {affinityOffset>0?"↑ higher":"↓ lower"}
            </div>
          )}
        </div>

        <div className="canvas-overlay overlay-caption">
          site conditions · biotic candidates · material properties → form
        </div>

        <Canvas camera={{position:[0,1.5,5],fov:45}} style={{background:"var(--bg)"}}>
          <ambientLight intensity={0.9}/>
          <directionalLight position={[5,8,5]} intensity={1.0}/>
          <pointLight position={[-3,2,-3]} intensity={0.3} color="#7BBAD4"/>
          <WaterPlane waterlineY={buoyancy.waterlineY} salinity={salinity}/>
          <BiopodMesh
            rotation={[-Math.PI / 2, 0, 0]}
            morphParams={morphParams}
            wireframe={wireframe}
            podYOffset={podYOffset}
            geometryRef={geometryRef}
          />
          <OrbitControls enablePan={false} minDistance={2} maxDistance={10}/>
        </Canvas>
      </div>

      {/* ═══ RIGHT — Material Properties + Morphology ═══ */}
      <div className="panel-right">

        <div className="panel-right-header">Morphology</div>

        {/* Performance metrics */}
        <div className="metrics-grid">
          <div className="metric-card">
            <div className="metric-label">Surface area</div>
            <div className="metric-value">{surfArea}</div>
            <div className="metric-unit">m²</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">Volume</div>
            <div className="metric-value">{volume}</div>
            <div className="metric-unit">m³</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">SA:V ratio</div>
            <div className="metric-value">{saVRatio}</div>
            <div className="metric-unit">m⁻¹</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">Pod mass</div>
            <div className="metric-value">{buoyancy.podMass}</div>
            <div className="metric-unit">kg</div>
          </div>
        </div>

        {/* MATERIAL PROPERTIES */}
        <Section title="03 · Material properties">
          {MYCELIUM.map((m, i) => (
            <button key={i}
              className={`density-btn ${myceliumIdx===i?"active":""}`}
              onClick={() => setMyceliumIdx(i)}>
              <span>{m.label}</span>
              <span className="density-value">{m.density} kg/m³</span>
            </button>
          ))}
          <DataRow label="Water density" value={buoyancy.waterDensity} unit="kg/m³"/>
          <DataRow label="Submerged"     value={buoyancy.percentSubmerged} unit="%"
            highlight={buoyancy.percentSubmerged<25} warning={buoyancy.percentSubmerged>50}/>
          <DataRow label="Draft depth"
            value={Math.round(buoyancy.draftFraction*POD_RADIUS*200)/100} unit="m"/>
          <DataRow label="Floats" value={buoyancy.floats?"yes":"sinks"}
            highlight={buoyancy.floats} warning={!buoyancy.floats}/>

          {/* Draft diagram */}
          <div className="draft-indicator">
            <div className="draft-pod"/>
            <div className="draft-waterline" style={{top:`${(1-buoyancy.draftFraction)*100}%`}}/>
            <div className="draft-water-fill" style={{top:`${(1-buoyancy.draftFraction)*100}%`}}/>
          </div>
          <div className="draft-labels">
            <span>above: {100-buoyancy.percentSubmerged}%</span>
            <span>below: {buoyancy.percentSubmerged}%</span>
          </div>
        </Section>

        {/* Superformula */}
        <Section title="Superformula · longitude (θ)">
          <MorphSlider label="Symmetry (m)" value={morphParams.m} min={1} max={12} step={1}
            desc="Rotational lobes → planter cup count"
            onChange={v => setParam("m",v)}/>
          <MorphSlider label="Inflation (n1)" value={morphParams.n1} min={0.1} max={5} step={0.1}
            desc="Overall form → buoyancy volume"
            onChange={v => setParam("n1",v)}/>
          <MorphSlider label="Texture (n2)" value={morphParams.n2} min={0.1} max={5} step={0.1}
            desc="Surface complexity → filtration area"
            onChange={v => setParam("n2",v)}/>
          <MorphSlider label="Texture (n3)" value={morphParams.n3} min={0.1} max={5} step={0.1}
            desc="Lateral texture → root intermingling"
            onChange={v => setParam("n3",v)}/>
        </Section>

        <Section title="Stretch">
          <MorphSlider label="Stretch X (a)" value={morphParams.stretchX} min={0.3} max={2.5} step={0.05}
            desc="Horizontal spread → lateral root area"
            onChange={v => setParam("stretchX",v)}/>
          <MorphSlider label="Stretch Y (b)" value={morphParams.stretchY} min={0.3} max={2.5} step={0.05}
            desc="Vertical depth → root accommodation"
            onChange={v => setParam("stretchY",v)}/>
        </Section>

        <Section title="Flat caps">
          <MorphSlider label="Flat top" value={morphParams.flatTop} min={0} max={1} step={0.05}
            desc="Flatten top surface → planting platform"
            onChange={v => setParam("flatTop",v)}/>
          <MorphSlider label="Flat bottom" value={morphParams.flatBottom} min={0} max={1} step={0.05}
            desc="Flatten bottom → water contact surface"
            onChange={v => setParam("flatBottom",v)}/>
        </Section>

        {/* EXPORT */}
        <Section title="Export">
          <button className="density-btn" style={{marginBottom:4}}
            onClick={() => geometryRef.current && exportOBJ(geometryRef.current, "biopod.obj")}>
            <span>.OBJ mesh</span>
            <span className="density-value">3D file</span>
          </button>
          <button className="density-btn" style={{marginBottom:4}}
            onClick={() => exportSVGNet(morphParams, POD_RADIUS, "biopod_net.svg")}>
            <span>SVG net</span>
            <span className="density-value">laser cut</span>
          </button>
          <button className="density-btn"
            onClick={() => exportGCode(morphParams, POD_RADIUS, "biopod.gcode")}>
            <span>G-code</span>
            <span className="density-value">CNC / print</span>
          </button>
          <div style={{fontSize:8,color:"var(--text-muted)",marginTop:4,fontStyle:"italic"}}>
            AM fungi richness: {biopodData?.fungal_community?.am_richness?.toFixed?.(1)||"—"} sp.
          </div>
        </Section>

      </div>
    </div>
  )
}