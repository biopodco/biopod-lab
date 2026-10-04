import { useState, useEffect } from "react"
import { enqueue, whenUploaded } from "./queue"
import { APP_VERSION } from "./version"
import { SITE } from "./supabase"
import { podResults } from "../pod/computePod"

export const SHARE_COOLDOWN_MS = 60_000          // one share per device per minute
const LAST_SHARE_KEY = "biopod-lab-last-share"

const lastShare = () => { try { return +localStorage.getItem(LAST_SHARE_KEY) || 0 } catch { return 0 } }

// Seconds until this device may share again (0 = now), ticking.
export function useShareCooldown() {
  const remaining = () => Math.max(0, Math.ceil((lastShare() + SHARE_COOLDOWN_MS - Date.now()) / 1000))
  const [left, setLeft] = useState(remaining)
  useEffect(() => {
    if (left <= 0) return
    const t = setInterval(() => setLeft(remaining()), 1000)
    return () => clearInterval(t)
  }, [left])
  return [left, () => setLeft(remaining())]
}

export const formatNumber = (n) => String(n).padStart(2, "0")

// Parameters, not meshes: the gallery rebuilds the pod from `design`.
export function galleryRow(session, design, pod) {
  return {
    id:                    crypto.randomUUID(),
    session_id:            session.id,
    shared_at:             new Date().toISOString(),
    app_version:           APP_VERSION,
    site:                  SITE,
    plant_scientific_name: design.plant?.scientific_name ?? null,
    plant_common_name:     design.plant?.common_name ?? null,
    wetland_status:        design.plant?.indicator ?? null,
    design,
    results:               podResults(pod),
    schema_version:        1,
  }
}

// Friendly text for shares the database refused (see supabase/lab_hardening.sql).
export function rejectionMessage(reason) {
  if (reason === "gallery_busy")  return "The gallery is receiving a lot of pods right now. Please try sharing again in a minute."
  if (reason === "session_limit") return "This visit has already shared a pod. Please try again in a minute."
  return "This design couldn't be saved to the gallery. Please adjust it and try again, or ask a BIOPOD team member."
}

// Queue the entry, then wait briefly for the database's answer.
//   { number }            shared, with its gallery number
//   { queued: true }      offline / slow: saved on this device, uploads later
//   { rejected: message } refused (busy or invalid); not retried
export async function shareDesign(row, waitMs = 4000) {
  try { localStorage.setItem(LAST_SHARE_KEY, String(Date.now())) } catch { /* private mode */ }
  enqueue("lab_gallery_entries", row)
  const timeout = new Promise(r => setTimeout(() => r(null), waitMs))
  const res = await Promise.race([whenUploaded(row.id), timeout])
  if (!res) return { queued: true }
  if (!res.ok) return { rejected: rejectionMessage(res.reason) }
  return res.data?.gallery_number != null ? { number: res.data.gallery_number } : { queued: true }
}
