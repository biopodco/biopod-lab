import { useState, useEffect, useMemo, useRef } from "react"
import { Canvas } from "@react-three/fiber"
import { OrbitControls } from "@react-three/drei"
import { POD_SIZE, POD_HALF, POD_SEGMENTS, POD_SEGMENTS_DRAFT } from "./geometry/pod"
import { MYCELIUM, myceliumDensity } from "./physics/buoyancy"
import { affinityFor } from "./config/waterAffinity"
import { UNSUITED_FOR_CUPS } from "./plants/growthForms"
import { computePod, DEFAULT_DESIGN } from "./pod/computePod"
import { exportOBJ, exportSVGNet, exportGCode } from "./export/exporters"
import { WaterPlane, BiopodMesh, Plants, SCENE_SCALE, FrameForAspect } from "./components/Scene"
import { Accordion, DataRow, MorphSlider } from "./components/ui"
import { useAccordion } from "./components/accordion"
import { StatusDot } from "./lab/StatusDot"
import { ShareDialog } from "./lab/ShareDialog"
import { galleryRow, shareDesign, useShareCooldown } from "./lab/share"
import { sessionFor } from "./lab/session"
import { createRecorder } from "./lab/telemetry"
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
export default function App({ visit = 1, onNextVisitor }) {
  const [biopodData, setBiopodData]     = useState(null)
  const [plants, setPlants]             = useState(null) // NWPL data
  const [loading, setLoading]           = useState(true)
  const [salinity, setSalinity]         = useState(DEFAULT_DESIGN.salinity)
  const [wireframe, setWireframe]       = useState(true)
  const [showPlants, setShowPlants]     = useState(true)
  const [myceliumIdx, setMyceliumIdx]   = useState(DEFAULT_DESIGN.myceliumIdx)
  const [saturation, setSaturation]     = useState(DEFAULT_DESIGN.saturation) // mycelium water uptake 0–1
  const [morphParams, setMorphParams]   = useState(DEFAULT_DESIGN.morph)
  const [filterIndicator, setFilter]    = useState("OBL") // OBL | FACW | FAC
  const [search, setSearch]             = useState("")
  const [selectedPlant, setSelectedPlant] = useState(null)
  const [planterManual, setPlanterManual] = useState(DEFAULT_DESIGN.planter.manual)
  const [manualCups, setManualCups]     = useState(() => {               // m
    const { count, radius, depth } = DEFAULT_DESIGN.planter
    return { count, radius, depth }
  })
  // While a morphology slider is being dragged the pod is meshed at a lower
  // resolution so dragging stays smooth; full resolution returns on release.
  const [dragging, setDragging]         = useState(false)
  // Research session for this visit (anonymous) and the share flow.
  const [session]                       = useState(() => sessionFor(visit))
  const [shareStage, setShareStage]     = useState(null)
  const [cooldown, refreshCooldown]     = useShareCooldown()
  // Default open sections, listed oldest-first: the overflow guard closes from the front.
  const recorderRef = useRef(null)
  const accEvent = (panel) => (id, open, auto) => recorderRef.current?.record("accordion", { panel, id, open, auto })
  const [leftAcc, setLeftPanel]   = useAccordion(["plant", "biotic"], accEvent("left"))
  const [rightAcc, setRightPanel] = useAccordion(["planter", "superformula"], accEvent("right"))

  // Anonymous interaction recording for this session (see lab/telemetry.js).
  const rec = (fn) => { if (recorderRef.current) fn(recorderRef.current) }
  useEffect(() => {
    const r = createRecorder(session, { onIdle: () => { r.end("idle"); onNextVisitor?.() } })
    recorderRef.current = r
    return () => { r.stop(); r.flush() }
  }, [session, onNextVisitor])

  // Every design change goes through these so it can be replayed step by step.
  const setParam = (k, v) => { rec(r => r.param(`morph.${k}`, morphParams[k], v)); setMorphParams(p => ({...p, [k]: v})) }
  const changeSalinity = (v)   => { rec(r => r.param("salinity", salinity, v)); setSalinity(v) }
  const changeMycelium = (i)   => { rec(r => r.param("myceliumIdx", myceliumIdx, i)); setMyceliumIdx(i) }
  const changeSaturation = (v) => { rec(r => r.param("saturation", saturation, v)); setSaturation(v) }
  const changeManualCup = (k, v) => { rec(r => r.param(`planter.${k}`, manualCups[k], v)); setManualCups(c => ({...c, [k]: v})) }
  const changeView = (control, from, to, set) => { rec(r => r.param(control, from, to, "view")); set(to) }
  const plantRef = (p) => p && { scientific_name: p.scientific_name, common_name: p.common_name, indicator: p.indicator }
  const selectPlant = (p) => {
    if (p?.scientific_name === selectedPlant?.scientific_name) return
    rec(r => r.record("plant", { from: selectedPlant?.scientific_name ?? null, to: plantRef(p) }))
    setSelectedPlant(p)
  }
  const cameraStart = useRef(null)
  const onCameraStart = (e) => { cameraStart.current = e?.target?.getDistance?.() }
  const onCameraEnd = (e) => {
    const c = e?.target; if (!c) return
    const distance = c.getDistance(), zoom = Math.abs(distance - (cameraStart.current ?? distance)) > distance * 0.01
    rec(r => r.record("camera", { action: zoom ? "zoom" : "rotate", azimuth: +c.getAzimuthalAngle().toFixed(3),
                                  polar: +c.getPolarAngle().toFixed(3), distance: +distance.toFixed(3) }))
  }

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
      const first = nwpl?.OBL?.[0] ?? null
      setSelectedPlant(first)
      setLoading(false)
      // Replay starts from this snapshot (all state is at its defaults here).
      recorderRef.current?.record("init", { design: { ...DEFAULT_DESIGN, plant: first &&
        { scientific_name: first.scientific_name, common_name: first.common_name, indicator: first.indicator } } })
    })
  }, [])

  // Everything that determines the pod, as plain JSON (shared / replayed as-is).
  const design = useMemo(() => ({
    morph:   morphParams,
    planter: { manual: planterManual, ...manualCups },
    plant:   selectedPlant && { scientific_name: selectedPlant.scientific_name,
                                common_name: selectedPlant.common_name, indicator: selectedPlant.indicator },
    salinity, myceliumIdx, saturation,
  }), [morphParams, planterManual, manualCups, selectedPlant, salinity, myceliumIdx, saturation])
  const pod = useMemo(() => computePod(design, { segments }), [design, segments])
  const { mycelium, indicator, growthForm, autoRadius, cupCount, cupRadius, placement, autoFlat,
          podParams, cups, geometry, volume, surfArea, mass, buoyancy, dryPct, satPct,
          cupDepth, cupClamped, rootOffset } = pod

  const confirmShare = async () => {
    setShareStage("sending")
    const result = await shareDesign(galleryRow(session, design, pod))
    refreshCooldown()
    if (result.rejected) {
      // refused by the database: tell the visitor, keep their design, no reset
      rec(r => r.record("share_rejected", { message: result.rejected }))
      setShareStage(result)
      return
    }
    rec(r => { r.record("share", { gallery_number: result.number ?? null }); r.end("shared") })
    setShareStage(result)
    setTimeout(() => onNextVisitor?.(), 5000)
  }

  const togglePlanterManual = () => {
    if (!planterManual) {
      // manual starts from the current automatic values
      const seeded = { count: cupCount, radius: +(cups[0]?.radius ?? autoRadius).toFixed(3), depth: +cupDepth.toFixed(3) }
      rec(r => { for (const k of ["count", "radius", "depth"]) r.param(`planter.${k}`, manualCups[k], seeded[k]) })
      setManualCups(seeded)
    }
    rec(r => r.param("planter.manual", planterManual, !planterManual))
    setPlanterManual(m => !m)
  }

  const zone = salinity < 0.5 ? "freshwater" : salinity < 30 ? "brackish" : "coastal"

  // Filtered plant list
  const filteredPlants = useMemo(() => filterPlants(plants, filterIndicator, search),
    [plants, filterIndicator, search])

  // Species searches (recorded once typing pauses)
  useEffect(() => {
    if (!search.trim()) return
    const t = setTimeout(() => rec(r => r.record("search", { query: search.trim(), results: filteredPlants.length })), 800)
    return () => clearTimeout(t)
  }, [search])  // eslint-disable-line react-hooks/exhaustive-deps

  // Switching category keeps the card and 3D view consistent: if the selected
  // plant isn't in the new category, select the first species in the new list.
  const chooseIndicator = (ind) => {
    rec(r => r.record("category", { from: filterIndicator, to: ind }))
    setFilter(ind)
    if (selectedPlant?.indicator === ind) return
    const list = filterPlants(plants, ind, search)
    selectPlant(list[0] ?? plants?.[ind]?.[0] ?? null)
  }

  const waterQuality = biopodData?.water_quality?.parameters || {}

  if (loading) return <div className="loading">loading ecological data...</div>

  return (
    <div className="app">

      {/* ═══ LEFT — Site Conditions + Biotic Candidates ═══ */}
      <div className="panel" ref={setLeftPanel} onPointerDown={startDrag} data-track="panel:left">

        <div className="panel-header">
          <h1>Biopod</h1>
          <div className="site-name">{biopodData?.site_name || "Cambridge, MA"}</div>
        </div>

        <div className="toggle-row">
          <button className={`toggle-btn ${!wireframe ? "active":""}`} data-track="button:filled"
            onClick={() => changeView("view.wireframe", wireframe, false, setWireframe)}>filled</button>
          <button className={`toggle-btn ${wireframe ? "active":""}`}  data-track="button:net"
            onClick={() => changeView("view.wireframe", wireframe, true, setWireframe)}>net</button>
          <button className={`toggle-btn ${showPlants ? "active":""}`} aria-pressed={showPlants}
            title="Show plants" data-track="button:plants"
            onClick={() => changeView("view.plants", showPlants, !showPlants, setShowPlants)}>plants</button>
        </div>

        {/* SITE CONDITIONS */}
        <Accordion id="site" title="01 · Site conditions" acc={leftAcc}>
          <div className="slider-wrapper" data-track="control:salinity">
            <input type="range" min="0" max="40" step="0.5" value={salinity}
              onChange={e => changeSalinity(Number(e.target.value))}/>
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
                onClick={() => chooseIndicator(ind)} data-track={`button:${ind}`}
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
            onChange={e => setSearch(e.target.value)} data-track="control:search"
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
                onClick={() => selectPlant(p)} data-track="plant-list"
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
      <div className="canvas-wrapper" data-track="canvas">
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

        <div className="canvas-overlay" style={{ bottom: 16, left: 16 }}>
          <StatusDot/>
        </div>

        <div className="share-bar">
          <button className="share-btn" data-track="button:share" disabled={cooldown > 0 || !!shareStage}
            onClick={() => setShareStage("confirm")}>
            {cooldown > 0 ? `Share again in ${cooldown} s` : "Share"}
          </button>
        </div>
        <div className="research-notice">
          This page records anonymous interaction data for BIOPOD Co research.
        </div>
        <ShareDialog stage={shareStage} onConfirm={confirmShare} onCancel={() => setShareStage(null)}/>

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
          <FrameForAspect/>
          <OrbitControls enablePan={false} minDistance={2 * SCENE_SCALE} maxDistance={10 * SCENE_SCALE}
            onStart={onCameraStart} onEnd={onCameraEnd}/>
        </Canvas>
      </div>

      {/* ═══ RIGHT — Material Properties + Morphology ═══ */}
      <div className="panel-right" ref={setRightPanel} onPointerDown={startDrag} data-track="panel:right">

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
                onClick={() => changeMycelium(i)} data-track={`button:mycelium-${m.label}`}>
                <span>{m.label}</span>
                <span className="density-value">{m.density} kg/m³</span>
              </button>
            ))}
          </div>
          <div className="slider-wrapper" style={{marginTop:4}} data-track="control:saturation">
            <div className="slider-labels"><span>Mycelium saturation</span>
              <span className="current">{Math.round(saturation * 100)}%</span></div>
            <input type="range" min="0" max="1" step="0.05" value={saturation}
              onChange={e => changeSaturation(Number(e.target.value))}/>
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
              onClick={() => planterManual && togglePlanterManual()} data-track="button:planter-auto">auto</button>
            <button className={`toggle-btn ${planterManual ? "active":""}`}
              onClick={() => !planterManual && togglePlanterManual()} data-track="button:planter-manual">manual override</button>
          </div>
          <MorphSlider label="Count" value={cupCount} min={0} max={12} step={1}
            disabled={!planterManual}
            desc={planterManual ? "Planter cups around the pod" : "Auto · follows Symmetry (m)"}
            onChange={v => changeManualCup("count", v)}/>
          <MorphSlider label="Cup radius" unit="cm" min={1} max={10} step={0.1}
            value={+((cups[0]?.radius ?? cupRadius) * 100).toFixed(1)}
            disabled={!planterManual}
            desc={planterManual ? "Plug / root-ball size" : `Auto · ${growthForm} size`}
            onChange={v => changeManualCup("radius", v / 100)}/>
          <MorphSlider label="Cup depth" unit="cm" min={0} step={0.5}
            max={Math.round(POD_SIZE.height * morphParams.stretchY * 100)}
            value={+(cupDepth * 100).toFixed(1)}
            disabled={!planterManual}
            desc={planterManual ? "Depth below the cup rim" : `Auto · ${indicator} water affinity`}
            onChange={v => changeManualCup("depth", v / 100)}/>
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
