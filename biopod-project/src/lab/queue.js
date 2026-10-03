import { supabase } from "./supabase"

// ── Offline-safe upload queue ─────────────────────────────────────────────
// Every row (sessions, event batches, gallery entries) goes through here.
// Rows are written to localStorage first, then uploaded in order. If the
// database is unreachable they stay queued and upload automatically when the
// connection returns (retry every few seconds, and on the browser 'online'
// event). Rows carry client-generated ids, so a retry after a lost response
// hits a duplicate key (23505), which counts as "already uploaded".

const KEY  = "biopod-lab-queue-v1"
const DEAD = "biopod-lab-rejected-v1"   // rows the database refused as invalid (kept, never dropped)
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

// Resolves with the inserted row (for gallery entries: { gallery_number })
// once this item has been uploaded — possibly much later if offline.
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

// Invalid data (22xxx data exceptions, 23xxx constraint violations): retrying
// won't help, so set it aside locally. Anything else — network down, 5xx,
// permissions or missing tables (SQL not run yet) — stays queued.
const isRejected = (error) => /^2[23]/.test(error?.code ?? "")

export async function flush() {
  if (!supabase || flushing || !items.length) return
  if (typeof navigator !== "undefined" && navigator.onLine === false) { emit(); return }
  flushing = true; emit()
  try {
    while (items.length) {
      const item = items[0]
      let res
      try { res = await send(item) } catch (e) { res = { error: { message: String(e) } } }
      if (res.error && !isRejected(res.error)) { lastError = res.error.message || "upload failed"; break }
      items.shift()
      if (res.error) {
        const dead = read(DEAD); dead.push({ ...item, error: res.error })
        try { localStorage.setItem(DEAD, JSON.stringify(dead)) } catch { /* full */ }
      } else lastError = null
      save()
      waiters.get(item.id)?.(res.data ?? null); waiters.delete(item.id)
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
