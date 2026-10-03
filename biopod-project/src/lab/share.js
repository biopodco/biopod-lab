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

// Queue the entry, then wait briefly for its gallery number. Offline, the
// entry stays queued (and still appears in the gallery once uploaded).
export async function shareDesign(row, waitMs = 4000) {
  try { localStorage.setItem(LAST_SHARE_KEY, String(Date.now())) } catch { /* private mode */ }
  enqueue("lab_gallery_entries", row)
  const timeout = new Promise(r => setTimeout(() => r(null), waitMs))
  const res = await Promise.race([whenUploaded(row.id), timeout])
  return res?.gallery_number ?? null
}
