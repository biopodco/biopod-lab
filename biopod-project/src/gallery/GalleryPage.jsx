import { useState, useEffect, useRef, useMemo } from "react"
import { Canvas } from "@react-three/fiber"
import { View, PerspectiveCamera, OrbitControls } from "@react-three/drei"
import { computePod } from "../pod/computePod"
import { PARAM_LABELS } from "../pod/labels"
import { designOf, numberLabel } from "./entries"
import { MYCELIUM } from "../physics/buoyancy"
import { StatusDot } from "../lab/StatusDot"
import { ThemeSwitch } from "../components/ui"
import { useTheme, setTheme } from "../theme/theme"
import { useGalleryEntries } from "./useGalleryEntries"
import { PodScene } from "./PodScene"
import { useAdmin } from "./admin/useAdmin"
import { LoginCard, AdminBar, SessionsPanel } from "./admin/AdminPanel"
import { deleteEntry } from "./admin/adminData"
import { useKioskScroll } from "./useKioskScroll"
import "../App.css"
import "./gallery.css"

const CELL_SEGMENTS   = 64     // mesh resolution in the grid (detail view uses full)
const CAMERA_POSITION = [0, 0.62, 1.55]   // same scale in every cell (contact sheet)
const CAMERA_TARGET   = [0, 0.10, 0]

function useOnScreen(ref, margin = "200px") {
  const [on, setOn] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => setOn(e.isIntersecting), { rootMargin: margin })
    io.observe(el)
    return () => io.disconnect()
  }, [ref, margin])
  return on
}

function Annotation({ entry }) {
  return (
    <div className="annotation">
      <div className="annotation-number">No. {numberLabel(entry)}</div>
      <div>{entry.site}</div>
      {entry.plant_scientific_name && <div><i>{entry.plant_scientific_name}</i></div>}
      {entry.plant_common_name && <div className="muted">{entry.plant_common_name}</div>}
      {entry.wetland_status && <div>Wetland status · {entry.wetland_status}</div>}
      {entry.pending && <div className="muted">waiting to upload</div>}
    </div>
  )
}

function Cell({ entry, index, active, onActivate, onOpen, onDelete }) {
  const ref = useRef()
  const onScreen = useOnScreen(ref)
  const [seen, setSeen] = useState(false)
  if (onScreen && !seen) setSeen(true)             // build lazily, keep once built
  const design = useMemo(() => designOf(entry), [entry])
  const pod = useMemo(() => seen ? computePod(design, { segments: CELL_SEGMENTS }) : null, [seen, design])

  // Mouse: hover shows the annotation, click opens. Touch: first tap
  // shows the annotation, second tap opens.
  const onPointerUp = (e) => {
    if (e.pointerType === "mouse" || active) onOpen(entry)
    else onActivate(entry.id)
  }
  return (
    <div ref={ref} className={`cell ${active ? "active" : ""}`} onPointerUp={onPointerUp}
         onMouseEnter={() => onActivate(entry.id)} onMouseLeave={() => onActivate(null)}>
      <div className="cell-number">{numberLabel(entry)}</div>
      {pod && (
        <View className="cell-view" visible={onScreen}>
          <PerspectiveCamera makeDefault position={CAMERA_POSITION} fov={32}
            onUpdate={c => c.lookAt(...CAMERA_TARGET)}/>
          <PodScene pod={pod} plant={design.plant} active={onScreen} seed={index} heat={active}/>
        </View>
      )}
      {active && <Annotation entry={entry}/>}
      {onDelete && !entry.pending && <DeleteButton entry={entry} onDelete={onDelete}/>}
    </div>
  )
}

function DeleteButton({ entry, onDelete }) {
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const stop = (e) => e.stopPropagation()
  return (
    <div className="cell-delete" onPointerUp={stop} onClick={stop}>
      {!confirm && <button className="toggle-btn" onClick={() => setConfirm(true)}>delete</button>}
      {confirm && <>
        <span>Delete No. {numberLabel(entry)}?</span>
        <button className="toggle-btn active" disabled={busy}
          onClick={async () => { setBusy(true); setErr(null); try { await onDelete(entry) } catch (e) { setErr(e.message) } finally { setBusy(false); setConfirm(false) } }}>yes</button>
        <button className="toggle-btn" onClick={() => setConfirm(false)}>no</button>
      </>}
      {err && <span className="admin-warn">{err}</span>}
    </div>
  )
}

function Row({ label, value }) {
  return <div className="detail-row"><span>{label}</span><span>{value}</span></div>
}

function DetailCard({ entry, onClose }) {
  const design = useMemo(() => designOf(entry), [entry])
  const pod = useMemo(() => computePod(design), [design])
  const m = design.morph, pl = design.planter, r = entry.results ?? {}
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose() }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onClose])
  const date = new Date(entry.created_at ?? entry.shared_at)
  return (
    <div className="detail-backdrop" onClick={onClose}>
      <div className="detail-card" onClick={e => e.stopPropagation()}>
        <button className="detail-close" onClick={onClose} aria-label="Close">×</button>
        <div className="detail-view">
          <Canvas camera={{ position: [0, 0.58, 1.4], fov: 36 }} gl={{ alpha: true }}>
            <PodScene pod={pod} plant={design.plant} heat/>
            <OrbitControls target={CAMERA_TARGET} enablePan={false} minDistance={0.35} maxDistance={2}/>
          </Canvas>
        </div>
        <div className="detail-info">
          <div className="detail-number">No. {numberLabel(entry)}</div>
          <Row label="Site" value={entry.site}/>
          <Row label="Plant" value={<><i>{entry.plant_scientific_name ?? "—"}</i>{entry.plant_common_name ? ` · ${entry.plant_common_name}` : ""}</>}/>
          <Row label="Wetland status" value={entry.wetland_status ?? "—"}/>
          <Row label="Shared" value={isNaN(date) ? "—" : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}/>
          <div className="detail-heading">Morphology</div>
          {["m", "n1", "n2", "n3", "stretchX", "stretchY"].map(k => <Row key={k} label={PARAM_LABELS[k]} value={m[k]}/>)}
          <Row label="Flat top · bottom" value={`${m.flatTop} · ${m.flatBottom}`}/>
          <div className="detail-heading">Planter cups {pl.manual ? "· manual override" : "· automatic"}</div>
          <Row label="Count" value={r.cup_count ?? pod.cups.length}/>
          <Row label="Radius · depth" value={`${((r.cup_radius_m ?? pod.cups[0]?.radius ?? 0) * 100).toFixed(1)} cm · ${((r.cup_depth_m ?? pod.cupDepth) * 100).toFixed(1)} cm`}/>
          <div className="detail-heading">Results</div>
          <Row label="Submerged" value={`${r.percent_submerged ?? pod.buoyancy.percentSubmerged}%`}/>
          <Row label="Volume" value={`${Number(r.volume_l ?? pod.volume * 1000).toFixed(1)} L`}/>
          <Row label="Salinity · mycelium" value={`${design.salinity} ppt · ${MYCELIUM[design.myceliumIdx]?.label ?? "—"}`}/>
        </div>
      </div>
    </div>
  )
}

export default function GalleryPage() {
  const params = new URLSearchParams(location.search)
  const kiosk = params.has("kiosk")
  const adminMode = params.has("admin")
  const { entries, loaded, error, setServer } = useGalleryEntries()
  const { theme } = useTheme()
  const auth = useAdmin()
  const isAdmin = adminMode && auth.state === "admin"
  const [tab, setTab] = useState("gallery")
  const removeEntry = async (entry) => {
    await deleteEntry(entry.id)
    setServer(rows => rows.filter(r => r.id !== entry.id))
  }
  const [active, setActive] = useState(null)
  const [open, setOpen] = useState(null)
  const scroller = useRef()
  useKioskScroll(scroller, kiosk && !open)

  return (
    <div className={`gallery-page ${kiosk ? "kiosk" : ""}`} ref={scroller}>
      {!kiosk && (
        <header className="gallery-header">
          <div className="gallery-title">BIOPOD Lab<span className="gallery-title-sep"> · </span><span className="gallery-title-name">Gallery</span></div>
          <div className="gallery-meta">
            <span>{entries.length} pod{entries.length === 1 ? "" : "s"}</span>
            <StatusDot/>
            <a href="/">Configurator →</a>
            <ThemeSwitch theme={theme} onChange={setTheme}/>
          </div>
        </header>
      )}
      {adminMode && auth.state !== "admin" && auth.state !== "loading" && <LoginCard auth={auth}/>}
      {isAdmin && <AdminBar auth={auth} tab={tab} setTab={setTab}/>}
      {isAdmin && tab === "sessions" && <SessionsPanel entries={entries}/>}
      {error && <div className="gallery-empty">Could not load the gallery ({error}). Retrying…</div>}
      {loaded && !entries.length && !error && <div className="gallery-empty">No pods shared yet.</div>}
      <div className="grid" hidden={isAdmin && tab === "sessions"}>
        {entries.map((e, i) => (
          <Cell key={e.id} entry={e} index={i} active={active === e.id}
            onActivate={setActive} onOpen={setOpen} onDelete={isAdmin ? removeEntry : null}/>
        ))}
      </div>
      {/* One WebGL context for the whole grid: each cell is a scissored viewport. */}
      <Canvas className="gallery-canvas" eventSource={scroller} gl={{ alpha: true, antialias: true }}
              dpr={[1, 2]}>
        <View.Port/>
      </Canvas>
      {kiosk && <div className="kiosk-status"><StatusDot/></div>}
      {open && <DetailCard entry={open} onClose={() => setOpen(null)}/>}
    </div>
  )
}
