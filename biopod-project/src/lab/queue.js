import { supabase } from "./supabase"

// ── Offline-safe upload queue ─────────────────────────────────────────────
// Every row (sessions, event batches, gallery entries) goes through here.
// Rows are written to localStorage first, then uploaded in order. If the
// database is unreachable they stay queued and upload automatically when the
// connection returns (retry every few seconds, and on the browser 'online'
// event). Rows carry client-generated ids, so a retry after a lost response
// hits a duplicate key (23505), which counts as "already uploaded". Rows the
// database refuses (validation, rate limits) are never retried forever.

const KEY  = "biopod-lab-queue-v1"
const DEAD = "biopod-lab-rejected-v1"   // shares / sessions the database refused (last 50 kept)
const RETRY_MS = 5000

const read  = (k) => { try { return JSON.parse(localStorage.getItem(k) || "[]") } catch { return [] } }
let items = read(KEY)
let flushing = false
let lastError = null
const waiters = new Map()       // item id → resolve(data) for callers awaiting an upload
const listeners = new Set()
let snapshot = computeStatus()

function computeStatus() {
  const pending = items.length
  let status
  if (!supabase) status = "local"
  else if (flushing) status = "saving"
  else if (pending) status = "queued"
  else status = "online"
  return { status, pending, lastError }
}
function emit() {
  snapshot = computeStatus()
  listeners.forEach(l => l())
}

function save() {
  for (;;) {
    try { localStorage.setItem(KEY, JSON.stringify(items)); return }
    catch {
      // Storage full: drop the oldest interaction batch (never shares/sessions).
      const i = items.findIndex(it => it.table === "lab_events")
      if (i < 0) return
      items.splice(i, 1)
    }
  }
}

export function enqueue(table, row) {
  const item = { id: row.id, table, row, queuedAt: Date.now() }
  items.push(item)
  save()
  // Notify after the current render/task (enqueue may be called while React renders).
  queueMicrotask(() => { emit(); flush() })
  return item.id
}

// Resolves once this item is settled — possibly much later if offline:
//   { ok: true,  data }            uploaded (gallery entries: data.gallery_number)
//   { ok: false, reason, error }   refused by the database (see classify below)
export function whenUploaded(id) {
  return new Promise(resolve => waiters.set(id, resolve))
}

async function send(item) {
  if (item.table === "lab_gallery_entries") {
    const res = await supabase.from(item.table).insert(item.row).select("gallery_number").single()
    if (res.error?.code === "23505") {            // already there: fetch its number
      return await supabase.from(item.table).select("gallery_number").eq("id", item.id).single()
    }
    return res
  }
  const res = await supabase.from(item.table).insert(item.row)
  if (res.error?.code === "23505") return { data: null, error: null }
  return res
}

// What to do when the database answers with an error (lab_hardening.sql):
//   "reject"  — will never succeed: invalid data (22xxx / 23xxx), a session
//               over its share or event cap. Not retried.
//   "backoff" — busy for now: per-minute limits, or the parent session row
//               not uploaded yet (23503). Retried after a pause, skipping
//               ahead so other rows keep flowing; gives up after MAX_TRIES.
//   "stop"    — network down, 5xx, permissions / tables missing: keep
//               everything queued and try again later.
const BACKOFF_MS = 65_000, MAX_TRIES = 15
const REJECT_HINTS  = new Set(["session_limit", "events_cap"])
const BACKOFF_HINTS = new Set(["events_rate", "sessions_rate", "gallery_busy"])
function classify(error, item) {
  if (error.code === "LR429") {
    // someone is waiting on this share right now: tell them instead of retrying quietly
    if (error.hint === "gallery_busy" && waiters.has(item.id)) return "reject"
    if (REJECT_HINTS.has(error.hint)) return "reject"
    if (BACKOFF_HINTS.has(error.hint)) return "backoff"
  }
  if (error.code === "23503") return "backoff"
  if (/^2[23]/.test(error.code ?? "")) return "reject"
  return "stop"
}

function settle(item, result) {
  waiters.get(item.id)?.(result); waiters.delete(item.id)
}

// Refused shares/sessions are kept locally (last 50) for inspection; refused
// interaction batches are simply dropped.
function setAside(item, error) {
  if (item.table === "lab_events") return
  const dead = read(DEAD).concat({ ...item, error, refusedAt: Date.now() }).slice(-50)
  try { localStorage.setItem(DEAD, JSON.stringify(dead)) } catch { /* storage full */ }
}

export async function flush() {
  if (!supabase || flushing || !items.length) return
  if (typeof navigator !== "undefined" && navigator.onLine === false) { emit(); return }
  flushing = true; emit()
  try {
    for (let i = 0; i < items.length; ) {
      const item = items[i]
      if (item.retryAt && item.retryAt > Date.now()) { i++; continue }     // backing off
      let res
      try { res = await send(item) } catch (e) { res = { error: { message: String(e) } } }
      if (!res.error) {
        items.splice(i, 1); save(); lastError = null
        settle(item, { ok: true, data: res.data ?? null })
        continue
      }
      const action = classify(res.error, item)
      if (action === "stop") { lastError = res.error.message || "upload failed"; break }
      if (action === "backoff" && (item.tries ?? 0) < MAX_TRIES) {
        item.tries = (item.tries ?? 0) + 1; item.retryAt = Date.now() + BACKOFF_MS
        save(); i++; continue
      }
      items.splice(i, 1); save(); setAside(item, res.error)
      settle(item, { ok: false, reason: res.error.hint || res.error.code, error: res.error.message })
    }
  } finally {
    flushing = false; emit()
  }
}

// Rows still waiting to upload (e.g. gallery entries shared while offline).
export function pendingRows(table) {
  return read(KEY).filter(it => it.table === table).map(it => it.row)
}

export function subscribeStatus(l) { listeners.add(l); return () => listeners.delete(l) }
export function getStatus() { return snapshot }

if (typeof window !== "undefined") {
  setInterval(flush, RETRY_MS)
  window.addEventListener("online", flush)
  window.addEventListener("offline", emit)
  flush()
}
