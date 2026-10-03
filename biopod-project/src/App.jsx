import { useState, useEffect, useMemo} from "react"
import { Canvas } from "@react-three/fiber"
import { OrbitControls } from "@react-three/drei"
import { POD_SIZE, POD_HALF, POD_SEGMENTS, POD_SEGMENTS_DRAFT, DEFAULT, buildGeometry } from "./geometry/pod"
import { prepareHull, meshVolume, meshSurfaceArea } from "./geometry/measure"
import { MYCELIUM, floatState, settleFloat, floatingMass, myceliumDensity } from "./physics/buoyancy"
import { LOAD_CONFIG } from "./config/loads"
import { AFFINITY_CONFIG, affinityFor } from "./config/waterAffinity"
import { autoCupRadius, planCupPlacement, layoutCups, resolveCups, cupVoidEstimate } from "./geometry/planters"
import { growthFormFor, UNSUITED_FOR_CUPS } from "./plants/growthForms"
import { exportOBJ, exportSVGNet, exportGCode } from "./export/exporters"
import { WaterPlane, BiopodMesh, Plants, SCENE_SCALE } from "./components/Scene"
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

function formatRootZone(offset, suffix = "") {
  const cm = Math.round(offset * 1000) / 10      // to the mm
  if (cm === 0) return "at waterline"
  return `${cm > 0 ? "+" : ""}${cm.toFixed(1)} cm ${cm > 0 ? "above" : "below"}${suffix}`
}

// ── Main App ──────────────────────────────────────────────────
export default function App() {
  const [biopodData, setBiopodData]     = useState(null)
  const [plants, setPlants]             = useState(null) // NWPL data
  const [loading, setLoading]           = useState(true)
  const [salinity, setSalinity]         = useState(7.5)
  const [wireframe, setWireframe]       = useState(true)
  const [showPlants, setShowPlants]     = useState(true)
  const [myceliumIdx, setMyceliumIdx]   = useState(0)
  const [saturation, setSaturation]     = useState(LOAD_CONFIG.defaultSaturation) // mycelium water uptake 0–1
  const [morphParams, setMorphParams]   = useState(DEFAULT)
  const [filterIndicator, setFilter]    = useState("OBL") // OBL | FACW | FAC
  const [search, setSearch]             = useState("")
  const [selectedPlant, setSelectedPlant] = useState(null)
  const [planterManual, setPlanterManual] = useState(false)
  const [manualCups, setManualCups]     = useState({ count: 4, radius: 0.03, depth: 0.08 }) // m
  // While a morphology slider is being dragged the pod is meshed at a lower
  // resolution so dragging stays smooth; full resolution returns on release.
  const [dragging, setDragging]         = useState(false)
  // Default open sections, listed oldest-first: the overflow guard closes from the front.
  const [leftAcc, setLeftPanel]   = useAccordion(["plant", "biotic"])
  const [rightAcc, setRightPanel] = useAccordion(["planter", "superformula"])

  const setParam = (k, v) => setMorphParams(p => ({...p, [k]: v}))

  useEffect(() => {
    if (!dragging) return
    const end = () => setDragging(false)
    window.addEventListener("pointerup", end)
    window.addEventListener("pointercancel", end)
    return () => { window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end) }
  }, [dragging])
  const startDrag = (e) => { if (e.target.type === "range") setDragging(true) }
  const segments  = dragging ? POD_SEGMENTS_DRAFT : POD_SEGMENTS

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

  // Water affinity sets the root zone (cup floor) relative to the physics waterline;
  // it never moves the pod itself. See src/config/waterAffinity.js.
  const indicator  = selectedPlant?.indicator ?? AFFINITY_CONFIG.fallbackIndicator
  const growthForm = growthFormFor(selectedPlant)

  // Planter cups: automatic (count = symmetry m, radius from growth form,
  // depth from water affinity) unless the manual override is on.
  const autoRadius = autoCupRadius(selectedPlant, growthForm)
  const cupCount   = planterManual ? manualCups.count  : morphParams.m
  const cupRadius  = planterManual ? manualCups.radius : autoRadius
  // Too steep a top for clean cups → a small automatic flat top. podParams is
  // what the pod is actually built from; the Flat top slider keeps the user's value.
  // Steep top → move cups inward first, else a small automatic flat top.
  const placement = useMemo(() => planCupPlacement(morphParams, POD_HALF, cupCount, cupRadius),
    [morphParams, cupCount, cupRadius])
  const autoFlat  = placement.flat
  const podParams = useMemo(() => autoFlat?.auto ? { ...morphParams, flatTop: autoFlat.flatTop } : morphParams,
    [morphParams, autoFlat])
  const cupLayout  = useMemo(() => layoutCups(podParams, POD_HALF, cupCount, cupRadius, !planterManual, placement.ringFraction),
    [podParams, cupCount, cupRadius, planterManual, placement.ringFraction])

  // Outer hull (no cups): the waterline is solved on it, with the cups'
  // contents counted as part of the floating mass.
  const hullGeometry = useMemo(() => buildGeometry(podParams, POD_HALF, [], segments), [podParams, segments])
  const hull         = useMemo(() => prepareHull(hullGeometry), [hullGeometry])

  // Cups and waterline depend on each other (cup depth follows the waterline;
  // the cups swap mycelium for heavier wet medium), so settle them together.
  // The cup void is estimated while settling, then calibrated once against the
  // real carved mesh and settled again.
  const { cups, geometry } = useMemo(() => {
    const settle = (voidScale) => settleFloat(hull, salinity,
      waterlineY => resolveCups(cupLayout, {
        manualDepth: planterManual ? manualCups.depth : null,
        indicator, waterlineY, podHeight: hull.maxZ - hull.minZ,
      }),
      c => floatingMass({ hullVolume: hull.volume, materialVolume: hull.volume - voidScale * cupVoidEstimate(c),
                          cupCount: c.length, growthForm, dryDensity: mycelium.density, saturation }).total,
      5).cups
    const carve = (c) => c.length ? buildGeometry(podParams, POD_HALF, c, segments) : hullGeometry
    let c = settle(1), g = carve(c)
    const estimate = cupVoidEstimate(c)
    if (!planterManual && estimate > 0) {
      c = settle((hull.volume - meshVolume(g)) / estimate)
      g.dispose(); g = carve(c)
    }
    return { cups: c, geometry: g }
  }, [hull, hullGeometry, podParams, segments, salinity, cupLayout, planterManual, manualCups.depth,
      indicator, growthForm, mycelium.density, saturation])

  // Stats from the real (cut) mesh; the final waterline uses the same mass.
  const volume   = useMemo(() => meshVolume(geometry), [geometry])
  const surfArea = useMemo(() => meshSurfaceArea(geometry), [geometry])
  const massAt   = (sat) => floatingMass({ hullVolume: hull.volume, materialVolume: volume, cupCount: cups.length,
                                           growthForm, dryDensity: mycelium.density, saturation: sat })
  const mass     = massAt(saturation)
  const buoyancy = useMemo(() => floatState(hull, mass.total, salinity), [hull, mass.total, salinity])
  // Same design, bone-dry vs. fully water-logged mycelium
  const dryPct   = floatState(hull, massAt(0).total, salinity).percentSubmerged
  const satPct   = floatState(hull, massAt(1).total, salinity).percentSubmerged

  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length
  const cupDepth   = cups.length ? mean(cups.map(c => c.depth)) : 0
  const cupClamped = !planterManual && cups.some(c => c.clamped)
  // Achieved root zone (cup floor vs. waterline); target offset when there are no cups.
  const rootOffset = cups.length ? mean(cups.map(c => c.floor)) - buoyancy.waterlineY
                                 : affinityFor(indicator).rootOffset

  const togglePlanterManual = () => {
    if (!planterManual) setManualCups({ count: cupCount, radius: +(cups[0]?.radius ?? autoRadius).toFixed(3),
                                        depth: +cupDepth.toFixed(3) })
    setPlanterManual(m => !m)
  }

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
          <button className={`toggle-btn ${showPlants ? "active":""}`} aria-pressed={showPlants}
            title="Show plants" onClick={() => setShowPlants(v => !v)}>plants</button>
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
            Water affinity sets root-zone depth vs. the waterline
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
            {affinityFor(filterIndicator).label} — {affinityFor(filterIndicator).note}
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
            <DataRow label="Root zone" value={formatRootZone(rootOffset)}
              highlight={rootOffset > 0} warning={rootOffset < 0}/>
            <DataRow label="Growth form" value={growthForm} warning={UNSUITED_FOR_CUPS.has(growthForm)}/>
            {UNSUITED_FOR_CUPS.has(growthForm) && (
              <div className="planter-note">
                ⚠ Free-floating aquatic — needs open water; not suited to planter cups
              </div>
            )}
            <DataRow label="Cup depth" value={`${(cupDepth * 100).toFixed(1)} cm${cupClamped ? " · clamped" : ""}`}
              warning={cupClamped}/>
          </div>
        )}
        </Accordion>

      </div>

      {/* ═══ CENTRE CANVAS ═══ */}
      <div className="canvas-wrapper">
        <div className={`canvas-overlay overlay-zone zone-badge ${zone}`}>{zone} zone</div>

        <div className="canvas-overlay" style={{
          top:16, left:16, background:"rgba(245,240,232,0.92)", textAlign:"center",
          border:"1px solid var(--border-strong)",
          borderRadius:"var(--radius-md)", padding:"8px 12px"
        }}>
          <div style={{fontSize:7,color:"var(--text-muted)",letterSpacing:1,marginBottom:2}}>BUOYANCY</div>
          <div style={{fontSize:14,fontWeight:600,color:"var(--dark-marsh)"}}>
            {buoyancy.percentSubmerged}% submerged
          </div>
          <div style={{fontSize:8,color:"var(--text-muted)"}}>
            {Math.round(myceliumDensity(mycelium.density, saturation))} / {buoyancy.waterDensity} kg/m³
          </div>
          <div style={{fontSize:8,color:"var(--text-muted)"}}>
            dry {dryPct}% · saturated {satPct}%
          </div>
          {selectedPlant && (
            <div style={{fontSize:8,color:"var(--new-growth)",marginTop:3}}>
              {selectedPlant.indicator} → roots {formatRootZone(rootOffset, " waterline")}
            </div>
          )}
        </div>

        <div className="canvas-overlay overlay-caption">
          site conditions · biotic candidates · material properties → form
        </div>

        <Canvas camera={{position:[0, 1.5 * SCENE_SCALE, 5 * SCENE_SCALE], fov:45, near: 0.01}} style={{background:"var(--bg)"}}>
          <ambientLight intensity={0.9}/>
          <directionalLight position={[5,8,5]} intensity={1.0}/>
          <pointLight position={[-3,2,-3]} intensity={0.3} color="#7BBAD4"/>
          <WaterPlane waterlineY={buoyancy.waterlineY} salinity={salinity}/>
          <BiopodMesh
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={geometry}
            wireframe={wireframe}
          />
          {/* same frame as the pod mesh: pod-local z up → world y up */}
          <group rotation={[-Math.PI / 2, 0, 0]}>
            {showPlants && <Plants plant={selectedPlant} form={growthForm} cups={cups}/>}
          </group>
          <OrbitControls enablePan={false} minDistance={2 * SCENE_SCALE} maxDistance={10 * SCENE_SCALE}/>
        </Canvas>
      </div>

      {/* ═══ RIGHT — Material Properties + Morphology ═══ */}
      <div className="panel-right" ref={setRightPanel} onPointerDown={startDrag}>

        <div className="panel-right-header">Morphology</div>

        {/* Performance metrics */}
        <div className="metrics-grid">
          <div className="metric-card">
            <div className="metric-label">Surface area</div>
            <div className="metric-value">{surfArea.toFixed(3)}</div>
            <div className="metric-unit">m²</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">Volume</div>
            <div className="metric-value">{(volume * 1000).toFixed(2)}</div>
            <div className="metric-unit">L</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">SA:V ratio</div>
            <div className="metric-value">{(surfArea / volume).toFixed(1)}</div>
            <div className="metric-unit">m⁻¹</div>
          </div>
          <div className="metric-card">
            <div className="metric-label">Total mass</div>
            <div className="metric-value">{mass.total.toFixed(2)}</div>
            <div className="metric-unit">kg</div>
          </div>
        </div>

        {/* MATERIAL PROPERTIES */}
        <Accordion id="buoyancy" title="03 · Buoyancy / floats" acc={rightAcc}>
          <div className="density-row">
            {MYCELIUM.map((m, i) => (
              <button key={i}
                className={`density-btn ${myceliumIdx===i?"active":""}`}
                onClick={() => setMyceliumIdx(i)}>
                <span>{m.label}</span>
                <span className="density-value">{m.density} kg/m³</span>
              </button>
            ))}
          </div>
          <div className="slider-wrapper" style={{marginTop:4}}>
            <div className="slider-labels"><span>Mycelium saturation</span>
              <span className="current">{Math.round(saturation * 100)}%</span></div>
            <input type="range" min="0" max="1" step="0.05" value={saturation}
              onChange={e => setSaturation(Number(e.target.value))}/>
          </div>
          {/* mycelium · growing medium · plants */}
          <DataRow label="Mass split"
            value={`${mass.mycelium.toFixed(2)} · ${mass.medium.toFixed(2)} · ${mass.plants.toFixed(2)}`} unit="kg"/>
          <div className="morph-desc">mycelium · wet medium · plants</div>
          <DataRow label="Water density" value={buoyancy.waterDensity} unit="kg/m³"/>
          <DataRow label="Submerged"     value={`${buoyancy.percentSubmerged}% (dry ${dryPct} · sat. ${satPct})`}
            highlight={buoyancy.percentSubmerged<25} warning={buoyancy.percentSubmerged>50}/>
          <DataRow label="Draft depth"
            value={(buoyancy.draftDepth * 100).toFixed(1)} unit="cm"/>
          <DataRow label="Floats" value={buoyancy.floats?"yes":"sinks"}
            highlight={buoyancy.floats} warning={!buoyancy.floats}/>

          {/* Draft diagram */}
          <div className="draft-indicator">
            <div className="draft-pod"/>
            <div className="draft-waterline" style={{top:`${(1-buoyancy.heightFraction)*100}%`}}/>
            <div className="draft-water-fill" style={{top:`${(1-buoyancy.heightFraction)*100}%`}}/>
          </div>
          <div className="draft-labels">
            <span>above: {100-buoyancy.percentSubmerged}%</span>
            <span>below: {buoyancy.percentSubmerged}%</span>
          </div>
        </Accordion>

        {/* Superformula */}
        <Accordion id="superformula" title="Superformula · θ" acc={rightAcc}>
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
            desc={autoFlat?.auto ? `Auto ${autoFlat.flatTop.toFixed(2)} while planter holes are on` : "Flatten top surface → planting platform"}
            onChange={v => setParam("flatTop",v)}/>
          <MorphSlider label="Flat bottom" value={morphParams.flatBottom} min={0} max={1} step={0.05}
            desc="Flatten bottom → water contact surface"
            onChange={v => setParam("flatBottom",v)}/>
        </Accordion>

        {/* PLANTER HOLES */}
        <Accordion id="planter" title="Planter holes" acc={rightAcc}>
          <div className="toggle-row" style={{marginBottom:4}}>
            <button className={`toggle-btn ${!planterManual ? "active":""}`}
              onClick={() => planterManual && togglePlanterManual()}>auto</button>
            <button className={`toggle-btn ${planterManual ? "active":""}`}
              onClick={() => !planterManual && togglePlanterManual()}>manual override</button>
          </div>
          <MorphSlider label="Count" value={cupCount} min={0} max={12} step={1}
            disabled={!planterManual}
            desc={planterManual ? "Planter cups around the pod" : "Auto · follows Symmetry (m)"}
            onChange={v => setManualCups(c => ({...c, count: v}))}/>
          <MorphSlider label="Cup radius" unit="cm" min={1} max={10} step={0.1}
            value={+((cups[0]?.radius ?? cupRadius) * 100).toFixed(1)}
            disabled={!planterManual}
            desc={planterManual ? "Plug / root-ball size" : `Auto · ${growthForm} size`}
            onChange={v => setManualCups(c => ({...c, radius: v / 100}))}/>
          <MorphSlider label="Cup depth" unit="cm" min={0} step={0.5}
            max={Math.round(POD_SIZE.height * morphParams.stretchY * 100)}
            value={+(cupDepth * 100).toFixed(1)}
            disabled={!planterManual}
            desc={planterManual ? "Depth below the cup rim" : `Auto · ${indicator} water affinity`}
            onChange={v => setManualCups(c => ({...c, depth: v / 100}))}/>
          {placement.inward && (
            <div className="planter-note">Cups moved inward to the flatter crown so they cut cleanly</div>
          )}
          {autoFlat && (
            <div className="planter-note">
              Top too steep for clean cups ({Math.round(autoFlat.slopeDeg)}°)
              {autoFlat.auto && ` — auto flat top ${autoFlat.flatTop.toFixed(2)} applied`}
              {autoFlat.partial && `; cups still meet the slope (Flat top ≥ ${autoFlat.needed.toFixed(2)} for clean wells)`}
            </div>
          )}
        </Accordion>

        {/* EXPORT */}
        <Accordion id="export" title="Export" acc={rightAcc}>
          <button className="density-btn" style={{marginBottom:4}}
            onClick={() => exportOBJ(geometry, "biopod.obj")}>
            <span>.OBJ mesh</span>
            <span className="density-value">3D file</span>
          </button>
          <button className="density-btn" style={{marginBottom:4}}
            onClick={() => exportSVGNet(podParams, POD_HALF, "biopod_net.svg")}>
            <span>SVG net</span>
            <span className="density-value">laser cut</span>
          </button>
          <button className="density-btn"
            onClick={() => exportGCode(podParams, POD_HALF, "biopod.gcode")}>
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
