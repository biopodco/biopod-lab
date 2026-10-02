// ── UI components ─────────────────────────────────────────────
export function Section({ title, children }) {
  return (
    <div className="section">
      <div className="section-title">{title}</div>
      {children}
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

export function MorphSlider({ label, value, min, max, step, desc, onChange }) {
  return (
    <div className="morph-row">
      <div className="morph-header">
        <span className="morph-label">{label}</span>
        <span className="morph-value">{value}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value}
        onChange={e => onChange(Number(e.target.value))}/>
      <div className="morph-desc">{desc}</div>
    </div>
  )
}
