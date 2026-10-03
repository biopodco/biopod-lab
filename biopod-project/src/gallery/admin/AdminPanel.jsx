import { useState, useEffect } from "react"
import { supabase } from "../../lab/supabase"
import { formatNumber } from "../../lab/share"
import { exportAll, fetchAll } from "./adminData"
import { Replay } from "./Replay"

export function LoginCard({ auth }) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [msg, setMsg] = useState(null)
  if (!supabase) return <div className="admin-card">No database configured (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY).</div>
  const submit = async (e) => {
    e.preventDefault(); setMsg("Signing in…")
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setMsg(error ? error.message : null)
  }
  return (
    <form className="admin-card" onSubmit={submit}>
      <div className="admin-label">Admin sign-in</div>
      {auth.state === "not-admin" && <p className="admin-warn">{auth.email} is not listed as a BIOPOD Lab admin.
        <button type="button" className="link-btn" onClick={() => supabase.auth.signOut()}>Sign out</button></p>}
      <input type="email" placeholder="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required/>
      <input type="password" placeholder="password" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required/>
      <button className="toggle-btn active" type="submit">Sign in</button>
      {msg && <p className="admin-msg">{msg}</p>}
    </form>
  )
}

export function AdminBar({ auth, tab, setTab }) {
  const [msg, setMsg] = useState(null)
  const run = async (format) => {
    setMsg(`Exporting ${format.toUpperCase()}…`)
    try {
      const n = await exportAll(format)
      setMsg(`Exported ${Object.entries(n).map(([k, v]) => `${v} ${k}`).join(", ")}`)
    } catch (e) { setMsg(`Export failed: ${e.message}`) }
  }
  return (
    <div className="admin-bar">
      <span className="admin-label">Admin · {auth.email}</span>
      <button className={`toggle-btn ${tab === "gallery" ? "active" : ""}`} onClick={() => setTab("gallery")}>gallery</button>
      <button className={`toggle-btn ${tab === "sessions" ? "active" : ""}`} onClick={() => setTab("sessions")}>sessions</button>
      <span className="admin-spacer"/>
      <button className="toggle-btn" onClick={() => run("csv")}>export CSV</button>
      <button className="toggle-btn" onClick={() => run("json")}>export JSON</button>
      <button className="toggle-btn" onClick={() => supabase.auth.signOut()}>sign out</button>
      {msg && <span className="admin-msg">{msg}</span>}
    </div>
  )
}

export function SessionsPanel({ entries }) {
  const [sessions, setSessions] = useState(null)
  const [error, setError] = useState(null)
  const [replay, setReplay] = useState(null)
  useEffect(() => {
    fetchAll("lab_sessions").then(s => setSessions(s.reverse())).catch(e => setError(e.message))
  }, [])
  const shared = new Map(entries.filter(e => e.session_id).map(e => [e.session_id, e.gallery_number]))
  if (replay) return <Replay session={replay} onClose={() => setReplay(null)}/>
  return (
    <div className="sessions">
      {error && <div className="gallery-empty">{error}</div>}
      {!sessions && !error && <div className="gallery-empty">Loading sessions…</div>}
      {sessions && <table className="sessions-table">
        <thead><tr><th>Started</th><th>Session</th><th>Device</th><th>Viewport</th><th>Shared</th><th>App</th><th/></tr></thead>
        <tbody>
          {sessions.map(s => (
            <tr key={s.id}>
              <td>{new Date(s.started_at ?? s.created_at).toLocaleString(undefined, { dateStyle: "short", timeStyle: "medium" })}</td>
              <td className="mono">{s.id.slice(0, 8)}</td>
              <td>{s.device?.pointer} · {s.device?.browser} · {s.device?.os}</td>
              <td>{s.device?.viewport ? `${s.device.viewport.w}×${s.device.viewport.h}` : "—"}</td>
              <td>{shared.has(s.id) ? `No. ${formatNumber(shared.get(s.id))}` : ""}</td>
              <td className="mono">{s.app_version}</td>
              <td><button className="toggle-btn" onClick={() => setReplay(s)}>replay</button></td>
            </tr>
          ))}
        </tbody>
      </table>}
    </div>
  )
}
