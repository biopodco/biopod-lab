import { useState, useEffect, useRef, useMemo} from "react"
import { Canvas } from "@react-three/fiber"
import { OrbitControls } from "@react-three/drei"
import { POD_RADIUS, DEFAULT, estimateVolume, estimateSurfaceArea } from "./geometry/pod"
import { MYCELIUM, calcBuoyancy, waterAffinityOffset } from "./physics/buoyancy"
import { exportOBJ, exportSVGNet, exportGCode } from "./export/exporters"
import { WaterPlane, BiopodMesh } from "./components/Scene"
import { Accordion, DataRow, MorphSlider } from "./components/ui"
import { useAccordion } from "./components/accordion"
import "./App.css"

const PLANT_LIST_LIMIT = 60

function filterPlants(plants, indicator, search) {
  const list = plants?.[indicator] || []
  const q = search.trim().toLowerCase()
  if (!q) return list.slice(0, PLANT_LIST_LIMIT)
  return list.filter(p =>
    p.scientific_name.toLowerCase().includes(q) ||
    p.common_name.toLowerCase().includes(q)
  ).slice(0, PLANT_LIST_LIMIT)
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
  // Default open sections, listed oldest-first: the overflow guard closes from the front.
  const [leftAcc, setLeftPanel]   = useAccordion(["biotic", "plant"])
  const [rightAcc, setRightPanel] = useAccordion(["export", "superformula"])

  const setParam = (k, v) => setMorphParams(p => ({...p, [k]: v}))

  useEffect(() => {
    Promise.all([
      fetch("/biopod_master.json").then(r => r.json()).catch(() => null),
      fetch("/nwpl_plants.json").then(r => r.json()).catch(() => null)
    ]).then(([master, nwpl]) => {
      setBiopodData(master)
      setPlants(nwpl)
      setSelectedPlant(nwpl?.OBL?.[0] ?? null)
      setLoading(false)
    })
  }, [])

  const mycelium = MYCELIUM[myceliumIdx]
  const volume   = useMemo(() => estimateVolume(morphParams, POD_RADIUS), [morphParams])
  const surfArea = useMemo(() => estimateSurfaceArea(morphParams, POD_RADIUS), [morphParams])
  const saVRatio = Math.round(surfArea / volume * 100) / 100
  const buoyancy = calcBuoyancy(volume, mycelium.density, salinity)

  // Plant drives pod height — core ecological linkage
  const affinityOffset = selectedPlant ? waterAffinityOffset(selectedPlant.indicator) : 0
  // Pod rests at: waterlineY + its own radius above water + affinity offset
  const podYOffset = buoyancy.waterlineY + POD_RADIUS + affinityOffset

  const zone = salinity < 0.5 ? "freshwater" : salinity < 30 ? "brackish" : "coastal"

  // Filtered plant list
  const filteredPlants = useMemo(() => filterPlants(plants, filterIndicator, search),
    [plants, filterIndicator, search])

  // Switching category keeps the card and 3D view consistent: if the selected
  // plant isn't in the new category, select the first species in the new list.
  const chooseIndicator = (ind) => {
    setFilter(ind)
    if (selectedPlant?.indicator === ind) return
    const list = filterPlants(plants, ind, search)
    setSelectedPlant(list[0] ?? plants?.[ind]?.[0] ?? null)
  }

  const waterQuality = biopodData?.water_quality?.parameters || {}

  if (loading) return <div className="loading">loading ecological data...</div>

  return (
    <div className="app">

      {/* ═══ LEFT — Site Conditions + Biotic Candidates ═══ */}
      <div className="panel" ref={setLeftPanel}>

        <div className="panel-header">
          <h1>Biopod</h1>
          <div className="site-name">{biopodData?.site_name || "Cambridge, MA"}</div>
        </div>

        <div className="toggle-row">
          <button className={`toggle-btn ${!wireframe ? "active":""}`} onClick={() => setWireframe(false)}>filled</button>
          <button className={`toggle-btn ${wireframe ? "active":""}`}  onClick={() => setWireframe(true)}>net</button>
        </div>

        {/* SITE CONDITIONS */}
        <Accordion id="site" title="01 · Site conditions" acc={leftAcc}>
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
        </Accordion>

        {/* BIOTIC CANDIDATES */}
        <Accordion id="biotic" title="02 · Biotic candidates" acc={leftAcc}>
          <div style={{fontSize:9,color:"var(--text-muted)",marginBottom:6}}>
            Water affinity drives pod height above waterline
          </div>

          {/* Indicator filter */}
          <div className="toggle-row" style={{marginBottom:6}}>
            {["OBL","FACW","FAC"].map(ind => (
              <button key={ind}
                className={`toggle-btn ${filterIndicator===ind?"active":""}`}
                onClick={() => chooseIndicator(ind)}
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
                onClick={() => setSelectedPlant(p)}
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
        </Accordion>

        {/* Selected plant */}
        <Accordion id="plant" title="Selected plant" acc={leftAcc}>
        {!selectedPlant && (
          <div style={{fontSize:9,color:"var(--text-muted)",fontStyle:"italic"}}>No species selected</div>
        )}
        {selectedPlant && (
          <div className="species-card">
            <div className="species-name">{selectedPlant.scientific_name}</div>
            <DataRow label="Common name"   value={selectedPlant.common_name}/>
            <DataRow label="Wetland status" value={selectedPlant.indicator} highlight/>
            <DataRow label="Pod offset"
              value={affinityOffset > 0 ? `+${affinityOffset}m (higher)` :
                     affinityOffset < 0 ? `${affinityOffset}m (lower)` : "neutral"}
              highlight={affinityOffset > 0} warning={affinityOffset < 0}/>
            <div style={{fontSize:8,color:"var(--text-muted)",marginTop:4,fontStyle:"italic"}}>
              {selectedPlant.description}
            </div>
          </div>
        )}
        </Accordion>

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
              {selectedPlant.indicator} → pod {affinityOffset>0?"↑ higher":affinityOffset<0?"↓ lower":"· neutral"}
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
      <div className="panel-right" ref={setRightPanel}>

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
        <Accordion id="buoyancy" title="03 · Buoyancy / floats" acc={rightAcc}>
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
        </Accordion>

        {/* Superformula */}
        <Accordion id="superformula" title="Superformula · longitude (θ)" acc={rightAcc}>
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
        </Accordion>

        <Accordion id="stretch" title="Stretch" acc={rightAcc}>
          <MorphSlider label="Stretch X (a)" value={morphParams.stretchX} min={0.3} max={2.5} step={0.05}
            desc="Horizontal spread → lateral root area"
            onChange={v => setParam("stretchX",v)}/>
          <MorphSlider label="Stretch Y (b)" value={morphParams.stretchY} min={0.3} max={2.5} step={0.05}
            desc="Vertical depth → root accommodation"
            onChange={v => setParam("stretchY",v)}/>
        </Accordion>

        <Accordion id="caps" title="Flat caps" acc={rightAcc}>
          <MorphSlider label="Flat top" value={morphParams.flatTop} min={0} max={1} step={0.05}
            desc="Flatten top surface → planting platform"
            onChange={v => setParam("flatTop",v)}/>
          <MorphSlider label="Flat bottom" value={morphParams.flatBottom} min={0} max={1} step={0.05}
            desc="Flatten bottom → water contact surface"
            onChange={v => setParam("flatBottom",v)}/>
        </Accordion>

        {/* EXPORT */}
        <Accordion id="export" title="Export" acc={rightAcc}>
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
        </Accordion>

      </div>
    </div>
  )
}
