import { useState } from "react"
import { THEMES } from "../theme/theme"

// ── UI components ─────────────────────────────────────────────
export function Section({ title, children }) {
  return (
    <div className="section">
      <div className="section-title">{title}</div>
      {children}
    </div>
  )
}

export function Accordion({ id, title, acc, children }) {
  const open = acc.isOpen(id)
  return (
    <div className={`section accordion ${open ? "open" : ""}`} data-track={`section:${id}`}>
      <button className="section-title accordion-header" aria-expanded={open}
        onClick={() => acc.toggle(id)}>
        <span>{title}</span>
        <span className="accordion-caret">{open ? "▾" : "▸"}</span>
      </button>
      {open && <div className="accordion-body">{children}</div>}
    </div>
  )
}

export function DataRow({ label, value, highlight, warning, unit }) {
  const cls = highlight ? "value highlight" : warning ? "value warning" : "value"
  return (
    <div className="data-row">
      <span className="label">{label}</span>
      <span className={cls}>{value != null ? <>{value}{unit ? " "+unit : ""}</> : "—"}</span>
    </div>
  )
}

export function MorphSlider({ label, value, min, max, step, desc, unit, disabled, onChange }) {
  return (
    <div className={`morph-row ${disabled ? "disabled" : ""}`} data-track={`control:${label}`}>
      <div className="morph-header">
        <span className="morph-label">{label}</span>
        <span className="morph-value"><Hot value={value}>{value}{unit ? ` ${unit}` : ""}</Hot></span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={e => onChange(Number(e.target.value))}/>
      <div className="morph-desc">{desc}</div>
    </div>
  )
}

// ── Theme switch: marsh / field / paper ───────────────────────
export function ThemeSwitch({ theme, onChange }) {
  return (
    <div className="theme-switch" role="group" aria-label="View">
      <div className="section-title">View</div>
      <div className="toggle-row">
        {THEMES.map(t => (
          <button key={t.id} className={`toggle-btn ${theme === t.id ? "active" : ""}`}
            aria-pressed={theme === t.id} title={t.title} data-track={`button:theme-${t.id}`}
            onClick={() => theme !== t.id && onChange(t.id)}>{t.label}</button>
        ))}
      </div>
    </div>
  )
}

// ── Heat: a value that just changed glows, then cools (field views only, CSS) ──
// Remounting the span on each change restarts the CSS animation. Values still
// at their load-time value never glow, so nothing heats on page load.
export function Hot({ value, children }) {
  const [initial] = useState(value)
  return <span key={String(value)} className={value !== initial ? "hot" : undefined}>{children ?? value}</span>
}

// ── Legend strip along the canvas bottom (field views) ──
export function IndicatorLegend({ current }) {
  return (
    <div className="legend-strip" aria-label="Legend">
      <span className="legend-prefix">Wetland status</span>
      {["OBL", "FACW", "FAC"].map(ind => (
        <span key={ind} className={`legend-item ${current === ind ? "current" : ""}`}>
          <i className="swatch" data-ind={ind}/>{ind}
        </span>
      ))}
    </div>
  )
}
