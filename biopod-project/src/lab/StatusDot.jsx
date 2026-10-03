import { useSyncExternalStore } from "react"
import { subscribeStatus, getStatus } from "./queue"

const LABEL = {
  online: "online",
  saving: "saving…",
  queued: "queued",
  local:  "local only",
}

// Small database status pill: online / saving / queued (n waiting).
export function StatusDot({ style }) {
  const { status, pending, lastError } = useSyncExternalStore(subscribeStatus, getStatus)
  const title = status === "local" ? "No database configured — data is kept on this device"
    : status === "queued" ? `${pending} item(s) waiting to upload${lastError ? ` · ${lastError}` : ""}`
    : status === "saving" ? `Uploading ${pending} item(s)…` : "All data saved"
  return (
    <div className={`status-dot ${status}`} title={title} style={style}>
      <span className="dot"/>{LABEL[status]}{status === "queued" || status === "local" ? ` · ${pending}` : ""}
    </div>
  )
}
