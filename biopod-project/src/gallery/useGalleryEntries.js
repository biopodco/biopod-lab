import { useState, useEffect, useCallback } from "react"
import { supabase } from "../lab/supabase"
import { pendingRows, subscribeStatus } from "../lab/queue"

export const GALLERY_POLL_MS = 20_000     // fallback if realtime is not enabled
const PAGE = 1000

async function fetchAll() {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase.from("lab_gallery_entries")
      .select("*").order("gallery_number", { ascending: false }).range(from, from + PAGE - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}

// Gallery entries, newest first: server rows (live via Supabase realtime,
// with polling as a fallback) plus entries still in this device's upload
// queue (shared while offline), shown first without a number.
export function useGalleryEntries() {
  const [server, setServer] = useState([])
  const [pending, setPending] = useState(() => pendingRows("lab_gallery_entries"))
  const [error, setError] = useState(null)
  const [loaded, setLoaded] = useState(!supabase)

  const refresh = useCallback(async () => {
    if (!supabase) return
    try { setServer(await fetchAll()); setError(null) }
    catch (e) { setError(e.message || String(e)) }
    finally { setLoaded(true) }
  }, [])

  useEffect(() => {
    refresh()
    const poll = setInterval(refresh, GALLERY_POLL_MS)
    let channel
    if (supabase) {
      channel = supabase.channel("lab-gallery")
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "lab_gallery_entries" }, ({ new: row }) =>
          setServer(rows => rows.some(r => r.id === row.id) ? rows
            : [row, ...rows].sort((a, b) => b.gallery_number - a.gallery_number)))
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "lab_gallery_entries" }, ({ old }) =>
          setServer(rows => rows.filter(r => r.id !== old.id)))
        .subscribe()
    }
    // pending rows change when the configurator (same device, other window)
    // queues or uploads an entry
    const readPending = () => setPending(pendingRows("lab_gallery_entries"))
    const onStorage = (e) => { if (!e.key || e.key.startsWith("biopod-lab-queue")) { readPending(); refresh() } }
    window.addEventListener("storage", onStorage)
    const unsub = subscribeStatus(readPending)
    return () => {
      clearInterval(poll); window.removeEventListener("storage", onStorage); unsub()
      if (channel) supabase.removeChannel(channel)
    }
  }, [refresh])

  const serverIds = new Set(server.map(r => r.id))
  const local = pending.filter(r => !serverIds.has(r.id)).reverse().map(r => ({ ...r, gallery_number: null, pending: true }))
  return { entries: [...local, ...server], loaded, error, refresh, setServer }
}
