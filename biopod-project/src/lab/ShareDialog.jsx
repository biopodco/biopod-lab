import { formatNumber } from "./share"

// stage: "confirm" | "sending" | { number } | { queued: true } | { rejected: message }
export function ShareDialog({ stage, onConfirm, onCancel }) {
  if (!stage) return null
  return (
    <div className="share-backdrop" role="dialog" aria-modal="true">
      <div className="share-card">
        {stage === "confirm" && <>
          <p className="share-text">
            Your design will appear in the public gallery and be saved for BIOPOD Co research.
          </p>
          <div className="share-actions">
            <button className="toggle-btn" onClick={onCancel}>Cancel</button>
            <button className="toggle-btn active" onClick={onConfirm} autoFocus>Share</button>
          </div>
        </>}
        {stage === "sending" && <p className="share-text">Sharing…</p>}
        {stage?.number != null && <>
          <div className="share-label">Thank you</div>
          <div className="share-number">Your pod is No. {formatNumber(stage.number)}</div>
          <p className="share-sub">Resetting for the next visitor…</p>
        </>}
        {stage?.rejected && <>
          <div className="share-label">Not shared</div>
          <p className="share-text">{stage.rejected}</p>
          <div className="share-actions">
            <button className="toggle-btn active" onClick={onCancel} autoFocus>OK</button>
          </div>
        </>}
        {stage?.queued && <>
          <div className="share-label">Thank you</div>
          <div className="share-number">Your pod is saved</div>
          <p className="share-sub">It will join the gallery as soon as the connection returns.<br/>Resetting for the next visitor…</p>
        </>}
      </div>
    </div>
  )
}
