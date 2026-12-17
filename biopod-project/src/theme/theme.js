import { useSyncExternalStore, useMemo } from "react"

// ═══════════════════════════════════════════════════════════════
//  VIEW THEMES
//   marsh  · the original cream / green look
//   field  · the field design language, black ground (DESIGN.md)
//   paper  · the same language on a light ground
//  The theme lives on <html data-theme> (set before first paint by the
//  inline script in index.html) and in localStorage under STORAGE_KEY.
//  "field" and "paper" share structure via <html data-family="field">.
// ═══════════════════════════════════════════════════════════════
export const THEMES = [
  { id: "marsh", label: "Marsh", title: "Original view" },
  { id: "field", label: "Field", title: "Field view, dark" },
  { id: "paper", label: "Paper", title: "Field view, light" },
]
export const DEFAULT_THEME = "marsh"
const STORAGE_KEY = "biopod-theme"
const ids = new Set(THEMES.map(t => t.id))

const listeners = new Set()

export function getTheme() {
  const t = document.documentElement.dataset.theme
  return ids.has(t) ? t : DEFAULT_THEME
}

export function applyTheme(id) {
  if (!ids.has(id)) id = DEFAULT_THEME
  const root = document.documentElement
  root.dataset.theme = id
  root.dataset.family = id === "marsh" ? "marsh" : "field"
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = readVar("--bg") || meta.content
}

export function setTheme(id) {
  applyTheme(id)
  try { localStorage.setItem(STORAGE_KEY, id) } catch { /* private mode: theme just won't persist */ }
  listeners.forEach(fn => fn())
}

function subscribe(fn) {
  listeners.add(fn)
  // follow other tabs (the gallery and configurator open side by side)
  const onStorage = (e) => { if (e.key === STORAGE_KEY && e.newValue) { applyTheme(e.newValue); fn() } }
  window.addEventListener("storage", onStorage)
  return () => { listeners.delete(fn); window.removeEventListener("storage", onStorage) }
}

function readVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

// Colours the 3D scene needs, read from the CSS tokens so the palette is
// changed in CSS alone (src/theme/tokens.css).
export function readTheme() {
  const v = (n, fallback) => readVar(n) || fallback
  return {
    family:   document.documentElement.dataset.family ?? "marsh",
    bg:       v("--bg", "#F5F0E8"),
    pod:      v("--scene-pod", "#5B7A3A"),
    water:    v("--scene-water", ""),
    waterGrid: v("--scene-water-grid", ""),
    fillLight: v("--scene-fill-light", "#7BBAD4"),
    indicator: {
      OBL:  v("--ind-obl", ""),
      FACW: v("--ind-facw", ""),
      FAC:  v("--ind-fac", ""),
    },
  }
}

// Current theme id plus the scene palette for it.
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme, () => DEFAULT_THEME)
  const palette = useMemo(() => { void theme; return readTheme() }, [theme])
  return { theme, palette, isField: palette.family === "field" }
}
