import { supabase } from "../../lab/supabase"

const PAGE = 1000

export async function fetchAll(table, order = "created_at", filter) {
  const rows = []
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select("*").order(order, { ascending: true }).range(from, from + PAGE - 1)
    if (filter) q = filter(q)
    const { data, error } = await q
    if (error) throw error
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}

// Admin = logged in AND listed in lab_admins (RLS lets you read only your own row).
export async function isAdmin(email) {
  const { data, error } = await supabase.from("lab_admins").select("email").eq("email", email).maybeSingle()
  return !error && !!data
}

export async function deleteEntry(id) {
  const { data, error } = await supabase.from("lab_gallery_entries").delete().eq("id", id).select("id")
  if (error) throw error
  if (!data?.length) throw new Error("Not deleted (are you logged in as an admin?)")
}

// One session's events in order (batches flattened).
export async function sessionEvents(sessionId) {
  const batches = await fetchAll("lab_events", "seq", q => q.eq("session_id", sessionId))
  return batches.sort((a, b) => a.seq - b.seq).flatMap(b => b.events)
}

// ── Export ────────────────────────────────────────────────────────────────
function download(text, filename, type) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement("a"), { href: url, download: filename })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const csvCell = (v) => {
  if (v == null) return ""
  const s = typeof v === "object" ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
function toCSV(rows, columns) {
  columns ??= [...new Set(rows.flatMap(r => Object.keys(r)))]
  return [columns.join(","), ...rows.map(r => columns.map(c => csvCell(r[c])).join(","))].join("\n")
}

export async function exportAll(format) {
  const [gallery, sessions, batches] = await Promise.all([
    fetchAll("lab_gallery_entries", "gallery_number"), fetchAll("lab_sessions"), fetchAll("lab_events")])
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")
  if (format === "json") {
    download(JSON.stringify({ exported_at: new Date().toISOString(), lab_gallery_entries: gallery,
      lab_sessions: sessions, lab_events: batches }, null, 2), `biopod-lab-${stamp}.json`, "application/json")
    return { gallery: gallery.length, sessions: sessions.length, batches: batches.length }
  }
  // CSV: one file per table; events flattened to one row per event.
  const events = batches.sort((a, b) => (a.session_id > b.session_id ? 1 : -1) || a.seq - b.seq)
    .flatMap(b => b.events.map(({ t, type, ...data }) => ({ session_id: b.session_id, batch_seq: b.seq, t_ms: t, type,
                                                            data: Object.keys(data).length ? data : null })))
  download(toCSV(gallery), `biopod-lab-gallery-${stamp}.csv`, "text/csv")
  download(toCSV(sessions), `biopod-lab-sessions-${stamp}.csv`, "text/csv")
  download(toCSV(events, ["session_id", "batch_seq", "t_ms", "type", "data"]), `biopod-lab-events-${stamp}.csv`, "text/csv")
  return { gallery: gallery.length, sessions: sessions.length, events: events.length }
}
