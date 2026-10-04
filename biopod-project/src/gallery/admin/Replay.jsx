import { useState, useEffect, useMemo, useRef } from "react"
import { Canvas } from "@react-three/fiber"
import { OrbitControls } from "@react-three/drei"
import { computePod, DEFAULT_DESIGN } from "../../pod/computePod"
import { PodScene } from "../PodScene"
import { sessionEvents } from "./adminData"
import { designOf } from "../entries"
import { controlLabel } from "../../pod/labels"

const TRAIL_MS = 3000
const SPEEDS = [1, 4, 16]
const PANEL_PX = 200          // configurator side panels (for the trail backdrop)

function setPath(obj, path, value) {
  const [head, ...rest] = path.split(".")
  if (!rest.length) return { ...obj, [head]: value }
  return { ...obj, [head]: setPath(obj?.[head] ?? {}, rest.join("."), value) }
}

const fmt = (ms) => {
  const s = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

function describe(e) {
  switch (e.type) {
    case "param":     return `${controlLabel(e.control)}: ${e.from} → ${e.to}`
    case "view":      return `${e.control}: ${e.from} → ${e.to}`
    case "plant":     return `plant → ${e.to?.scientific_name ?? "none"}`
    case "category":  return `category ${e.from} → ${e.to}`
    case "search":    return `search “${e.query}” (${e.results})`
    case "accordion": return `${e.open ? "open" : "close"} ${e.panel}/${e.id}${e.auto ? " (auto)" : ""}`
    case "camera":    return `camera ${e.action}`
    case "share":     return `shared → No. ${e.gallery_number ?? "(queued)"}`
    case "session_end": return `session end · ${e.outcome}`
    case "init":      return "session start"
    default:          return e.type
  }
}

export function Replay({ session, onClose }) {
  const [events, setEvents] = useState(null)
  const [error, setError] = useState(null)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(4)

  useEffect(() => {
    sessionEvents(session.id).then(setEvents).catch(e => setError(e.message))
  }, [session.id])

  const timeline = useMemo(() => {
    if (!events) return null
    const init = events.find(e => e.type === "init")
    const steps = events.filter(e => e.type === "param" || e.type === "plant")
    const mouse = events.filter(e => e.type === "m")
    const clicks = events.filter(e => e.type === "click")
    const log = events.filter(e => !["m", "hover", "click"].includes(e.type))
    const end = events.find(e => e.type === "session_end")
    const duration = end?.total_ms ?? events.reduce((a, e) => Math.max(a, e.t_end ?? e.t), 0)
    return { init: designOf({ design: init?.design ?? DEFAULT_DESIGN }), steps, mouse, clicks, log, duration, outcome: end?.outcome }
  }, [events])

  // playback clock
  const last = useRef(null)
  useEffect(() => {
    if (!playing || !timeline) return
    let raf
    const tick = (now) => {
      const dt = last.current == null ? 0 : now - last.current
      last.current = now
      setTime(t => {
        const next = t + dt * speed
        if (next >= timeline.duration) { setPlaying(false); return timeline.duration }
        return next
      })
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); last.current = null }
  }, [playing, speed, timeline])

  const stepIndex = timeline ? timeline.steps.filter(e => e.t <= time).length : 0
  const design = useMemo(() => {
    if (!timeline) return null
    let d = timeline.init
    for (const e of timeline.steps.slice(0, stepIndex)) d = e.type === "plant" ? { ...d, plant: e.to } : setPath(d, e.control, e.to)
    return d
  }, [timeline, stepIndex])
  const pod = useMemo(() => design && computePod(design, { segments: 64 }), [design])

  const vw = session.device?.viewport?.w ?? 1440, vh = session.device?.viewport?.h ?? 900
  const trail = timeline ? timeline.mouse.filter(e => e.t <= time && e.t > time - TRAIL_MS) : []
  const older = timeline ? timeline.mouse.filter(e => e.t <= time - TRAIL_MS) : []
  const recentClicks = timeline ? timeline.clicks.filter(e => e.t <= time && e.t > time - 1500) : []
  const current = timeline ? [...timeline.log].reverse().find(e => e.t <= time) : null

  return (
    <div className="replay">
      <div className="replay-head">
        <div>
          <div className="admin-label">Session replay</div>
          <div className="replay-title">{session.id.slice(0, 8)} · {session.device?.pointer} · {session.device?.browser} · {fmt(timeline?.duration ?? 0)}{timeline?.outcome ? ` · ${timeline.outcome}` : ""}</div>
        </div>
        <button className="toggle-btn" onClick={onClose}>close</button>
      </div>
      {error && <div className="gallery-empty">{error}</div>}
      {!timeline && !error && <div className="gallery-empty">Loading events…</div>}
      {timeline && <>
        <div className="replay-stage">
          <div className="replay-pod">
            <Canvas camera={{ position: [0, 0.58, 1.4], fov: 36 }}>
              {pod && <PodScene pod={pod} plant={design.plant}/>}
              <OrbitControls target={[0, 0.1, 0]} enablePan={false}/>
            </Canvas>
          </div>
          <div className="replay-trail" style={{ aspectRatio: `${vw} / ${vh}` }}>
            <svg viewBox="0 0 1 1" preserveAspectRatio="none">
              <rect x="0" y="0" width={PANEL_PX / vw} height="1" className="panel-shape"/>
              <rect x={1 - PANEL_PX / vw} y="0" width={PANEL_PX / vw} height="1" className="panel-shape"/>
              {older.length > 1 && <polyline className="trail-old" points={older.map(e => `${e.x},${e.y}`).join(" ")}/>}
              {trail.length > 1 && <polyline className="trail" points={trail.map(e => `${e.x},${e.y}`).join(" ")}/>}
            </svg>
            {trail.length > 0 && <div className="trail-dot" style={{ left: `${trail.at(-1).x * 100}%`, top: `${trail.at(-1).y * 100}%` }}/>}
            {recentClicks.map((c, i) => <div key={i} className="click-ring" style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}/>)}
            <div className="trail-caption">pointer · visitor's window {vw}×{vh}</div>
          </div>
        </div>
        <div className="replay-controls">
          <button className="toggle-btn active" onClick={() => { if (time >= timeline.duration) setTime(0); setPlaying(p => !p) }}>
            {playing ? "pause" : "play"}
          </button>
          {SPEEDS.map(s => <button key={s} className={`toggle-btn ${speed === s ? "active" : ""}`} onClick={() => setSpeed(s)}>{s}×</button>)}
          <input type="range" min={0} max={timeline.duration} step={50} value={time}
            onChange={e => { setPlaying(false); setTime(Number(e.target.value)) }}/>
          <span className="replay-time">{fmt(time)} / {fmt(timeline.duration)} · step {stepIndex}/{timeline.steps.length}</span>
        </div>
        <div className="replay-current">{current ? describe(current) : "—"}</div>
        <div className="replay-log">
          {timeline.log.map((e, i) => (
            <button key={i} className={`replay-log-row ${e.t <= time ? "past" : ""}`} onClick={() => { setPlaying(false); setTime(e.t) }}>
              <span>{fmt(e.t)}</span><span>{describe(e)}</span>
            </button>
          ))}
        </div>
      </>}
    </div>
  )
}
