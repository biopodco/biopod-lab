import { enqueue } from "./queue"
import { APP_VERSION } from "./version"
import { SITE } from "./supabase"

// One anonymous session per configurator visit: a random id and coarse
// device info only (no personal data, no IP, no user agent string).

function browserFamily(ua) {
  if (/Edg\//.test(ua)) return "Edge"
  if (/Firefox\//.test(ua)) return "Firefox"
  if (/Chrome\//.test(ua)) return "Chrome"
  if (/Safari\//.test(ua)) return "Safari"
  return "Other"
}
function osFamily(ua) {
  if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "iOS/iPadOS"
  if (/Android/.test(ua)) return "Android"
  if (/Mac OS X/.test(ua)) return "macOS"
  if (/Windows/.test(ua)) return "Windows"
  return "Other"
}

export function deviceInfo() {
  const ua = navigator.userAgent
  return {
    screen:   { w: screen.width, h: screen.height },
    viewport: { w: innerWidth, h: innerHeight },
    dpr:      Math.round((devicePixelRatio || 1) * 100) / 100,
    pointer:  matchMedia("(pointer: coarse)").matches ? "touch" : "mouse",
    touch_points: navigator.maxTouchPoints || 0,
    browser:  browserFamily(ua),
    os:       osFamily(ua),
  }
}

const sessions = new Map()   // visit number → session (idempotent under StrictMode)

// Start (or return) the session for configurator visit `visit`.
export function sessionFor(visit) {
  let s = sessions.get(visit)
  if (s) return s
  s = { id: crypto.randomUUID(), visit, t0: performance.now(), startedAt: new Date(), ended: false }
  sessions.set(visit, s)
  enqueue("lab_sessions", {
    id: s.id, started_at: s.startedAt.toISOString(), app_version: APP_VERSION,
    site: SITE, device: deviceInfo(), schema_version: 1,
  })
  return s
}

// ms since session start (all event timestamps are relative to this)
export const sessionTime = (s) => Math.round(performance.now() - s.t0)
