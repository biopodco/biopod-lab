import { useEffect } from "react"

// Kiosk: if the grid is taller than the screen, scroll slowly down, pause at
// the bottom, glide back to the top, pause, repeat. Any touch / mouse / key
// pauses it for a while so visitors can look at a pod.
export const KIOSK = { speedPxPerSec: 18, pauseEndsMs: 5000, pauseOnInputMs: 15000, hideCursorMs: 3000 }

export function useKioskScroll(ref, enabled) {
  useEffect(() => {
    const el = ref.current
    if (!enabled || !el) return
    let raf, last = performance.now(), holdUntil = performance.now() + KIOSK.pauseEndsMs
    let dir = 1, pos = el.scrollTop, cursorTimer
    const hold = (ms) => { holdUntil = Math.max(holdUntil, performance.now() + ms); pos = el.scrollTop }
    const onInput = () => {
      hold(KIOSK.pauseOnInputMs)
      el.classList.remove("hide-cursor"); clearTimeout(cursorTimer)
      cursorTimer = setTimeout(() => el.classList.add("hide-cursor"), KIOSK.hideCursorMs)
    }
    const tick = (now) => {
      const dt = Math.min(100, now - last); last = now
      const max = el.scrollHeight - el.clientHeight
      if (max > 4 && now > holdUntil) {
        pos += dir * (dir > 0 ? KIOSK.speedPxPerSec : KIOSK.speedPxPerSec * 8) * dt / 1000
        if (pos >= max) { pos = max; dir = -1; hold(KIOSK.pauseEndsMs) }
        else if (pos <= 0) { pos = 0; dir = 1; hold(KIOSK.pauseEndsMs) }
        el.scrollTop = pos
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    const opts = { passive: true }
    el.addEventListener("pointermove", onInput, opts); el.addEventListener("pointerdown", onInput, opts)
    el.addEventListener("wheel", onInput, opts); window.addEventListener("keydown", onInput)
    el.classList.add("hide-cursor")
    return () => {
      cancelAnimationFrame(raf); clearTimeout(cursorTimer)
      el.removeEventListener("pointermove", onInput); el.removeEventListener("pointerdown", onInput)
      el.removeEventListener("wheel", onInput); window.removeEventListener("keydown", onInput)
    }
  }, [ref, enabled])
}
