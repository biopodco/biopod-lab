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
      <span className={cls}>{value != null ? `${value}${unit ? " "+unit : ""}` : "—"}</span>
    </div>
  )
}

export function MorphSlider({ label, value, min, max, step, desc, unit, disabled, onChange }) {
  return (
    <div className={`morph-row ${disabled ? "disabled" : ""}`} data-track={`control:${label}`}>
      <div className="morph-header">
        <span className="morph-label">{label}</span>
        <span className="morph-value">{value}{unit ? ` ${unit}` : ""}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={e => onChange(Number(e.target.value))}/>
      <div className="morph-desc">{desc}</div>
    </div>
  )
}
