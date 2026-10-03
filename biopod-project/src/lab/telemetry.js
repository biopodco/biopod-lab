import { enqueue } from "./queue"
import { sessionTime } from "./session"

// ── Anonymous interaction recording ───────────────────────────────────────
// Events are buffered in memory and uploaded as one lab_events row every few
// seconds (and on page hide). Every event has t = ms since session start.
//
// Event types
//   init          { design }                    full design at start (replay base)
//   param         { control, from, to, t_end }  control = design path, e.g. "morph.m"
//   view          { control, from, to }         display-only toggles (net/filled, plants)
//   plant         { from, to, indicator }       species selection
//   category      { from, to }                  OBL / FACW / FAC filter
//   search        { query, results }
//   accordion     { id, open, auto }            auto = closed by the overflow guard
//   camera        { action, azimuth, polar, distance }
//   hover         { target, phase: "enter"|"exit", duration }
//   m             { x, y }                      pointer sample, 0–1 of window size (~5/s)
//   click         { x, y, target }
//   share         { gallery_number }
//   session_end   { outcome: "shared"|"abandoned"|"idle", total_ms }

export const TELEMETRY_CONFIG = {
  uploadEveryMs:     5000,
  mouseSampleMs:     200,      // ~5 samples per second
  maxMouseSamples:   3000,     // per session (~10 min of continuous movement)
  coalesceParamMs:   400,      // slider drags merge into one event per control
  idleResetMs:       3 * 60_000,  // no input this long after interacting → new visitor
}

const round3 = (v) => Math.round(v * 1000) / 1000
const NOISE = new Set(["m", "hover", "click"])

// Names of all [data-track] ancestors of an element (innermost first).
function trackPath(el) {
  const out = []
  for (let n = el instanceof Element ? el : null; n; n = n.parentElement) {
    const name = n.getAttribute?.("data-track")
    if (name) out.push(name)
  }
  return out
}

export function createRecorder(session, { onIdle } = {}) {
  const cfg = TELEMETRY_CONFIG
  let buffer = [], seq = 0, mouseSamples = 0, ended = false, interacted = false
  let pointer = null, pointerMoved = false, lastInput = performance.now()
  const hoverSince = new Map()       // target → enter time

  const now = () => sessionTime(session)
  let hasInit = false
  const record = (type, data = {}) => {
    if (ended) return
    if (type === "init") { if (hasInit) return; hasInit = true }
    buffer.push({ t: now(), type, ...data })
  }

  const flushBatch = () => {
    if (!buffer.length) return
    enqueue("lab_events", {
      id: crypto.randomUUID(), session_id: session.id, seq: seq++,
      event_count: buffer.length, events: buffer, schema_version: 1,
    })
    buffer = []
  }

  // Parameter change; consecutive changes of the same control (a slider drag)
  // are merged so replay stays step-by-step without 60 events per second.
  const param = (control, from, to, type = "param") => {
    if (ended || Object.is(from, to)) return
    const t = now()
    // most recent meaningful event, skipping pointer samples / hovers / clicks
    let i = buffer.length - 1
    while (i >= 0 && NOISE.has(buffer[i].type)) i--
    const last = buffer[i]
    if (last && last.type === type && last.control === control && t - (last.t_end ?? last.t) < cfg.coalesceParamMs) {
      last.to = to; last.t_end = t
      if (Object.is(last.from, last.to)) buffer.splice(i, 1)
      return
    }
    buffer.push({ t, type, control, from, to })
  }

  const markInput = () => { lastInput = performance.now(); interacted = true }

  // ── DOM listeners ──
  const onMove = (e) => {
    pointer = { x: e.clientX / innerWidth, y: e.clientY / innerHeight }; pointerMoved = true; markInput()
    if (e.pointerType !== "mouse" && e.pointerType !== "pen") return
    const now_ = performance.now(), path = new Set(trackPath(e.target))
    for (const [target, since] of hoverSince) if (!path.has(target)) {
      record("hover", { target, phase: "exit", duration: Math.round(now_ - since) }); hoverSince.delete(target)
    }
    for (const target of path) if (!hoverSince.has(target)) {
      hoverSince.set(target, now_); record("hover", { target, phase: "enter" })
    }
  }
  const onDown = (e) => {
    markInput()
    record("click", { x: round3(e.clientX / innerWidth), y: round3(e.clientY / innerHeight),
                      target: trackPath(e.target)[0] ?? e.target.tagName?.toLowerCase(), pointer: e.pointerType })
  }
  const onKey = () => markInput()
  const onHide = () => { if (document.visibilityState === "hidden") flushBatch() }
  const onPageHide = () => end("abandoned")

  window.addEventListener("pointermove", onMove, { passive: true })
  window.addEventListener("pointerdown", onDown, { passive: true })
  window.addEventListener("keydown", onKey)
  window.addEventListener("wheel", markInput, { passive: true })
  document.addEventListener("visibilitychange", onHide)
  window.addEventListener("pagehide", onPageHide)

  const sampler = setInterval(() => {
    if (!pointerMoved || !pointer || mouseSamples >= cfg.maxMouseSamples) return
    pointerMoved = false
    if (++mouseSamples === cfg.maxMouseSamples) record("mouse_cap")
    record("m", { x: round3(pointer.x), y: round3(pointer.y) })
  }, cfg.mouseSampleMs)
  const uploader = setInterval(flushBatch, cfg.uploadEveryMs)
  const idleCheck = setInterval(() => {
    if (interacted && performance.now() - lastInput > cfg.idleResetMs) onIdle?.()
  }, 5000)

  function stop() {
    clearInterval(sampler); clearInterval(uploader); clearInterval(idleCheck)
    window.removeEventListener("pointermove", onMove)
    window.removeEventListener("pointerdown", onDown)
    window.removeEventListener("keydown", onKey)
    window.removeEventListener("wheel", markInput)
    document.removeEventListener("visibilitychange", onHide)
    window.removeEventListener("pagehide", onPageHide)
  }

  function end(outcome) {
    if (ended) return
    const t = now()
    for (const [target, since] of hoverSince) record("hover", { target, phase: "exit", duration: Math.round(performance.now() - since) })
    record("session_end", { outcome, total_ms: t })
    ended = true
    flushBatch(); stop()
  }

  return { record, param, end, stop, flush: flushBatch }
}
