import { DEFAULT_DESIGN } from "../pod/computePod"
import { formatNumber } from "../lab/share"

// Merge defaults so older / partial designs still render.
export function designOf(entry) {
  const d = entry.design ?? {}
  return { ...DEFAULT_DESIGN, ...d, morph: { ...DEFAULT_DESIGN.morph, ...d.morph },
           planter: { ...DEFAULT_DESIGN.planter, ...d.planter } }
}

export const numberLabel = (entry) => entry.pending ? "··" : formatNumber(entry.gallery_number)
