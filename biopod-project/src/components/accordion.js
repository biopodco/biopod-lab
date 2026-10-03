import { useState, useEffect, useRef } from "react"

// Set to false to let panels scroll instead of auto-collapsing sections.
export const ACCORDION_OVERFLOW_GUARD = true

// Open/closed state for one panel's accordion sections.
// `open` is kept in the order sections were opened (oldest first), so when the
// overflow guard needs room it closes the section the user opened longest ago.
// State lives in App (not storage), so it persists while the app is running.
// onEvent(id, open, auto) is called for every open/close (auto = closed by the guard).
export function useAccordion(defaultOpen, onEvent) {
  const [panel, setPanel] = useState(null)   // callback ref for the panel element
  const [open, setOpen] = useState(defaultOpen)
  const onEventRef = useRef(onEvent)
  useEffect(() => { onEventRef.current = onEvent })

  const toggle = (id) => {
    const willOpen = !open.includes(id)
    onEventRef.current?.(id, willOpen, false)
    setOpen(o => o.includes(id) ? o.filter(x => x !== id) : [...o, id])
  }
  const openRef = useRef(open)
  useEffect(() => { openRef.current = open })

  useEffect(() => {
    if (!ACCORDION_OVERFLOW_GUARD || !panel) return
    const check = () => {
      if (panel.scrollHeight > panel.clientHeight + 1 && openRef.current.length > 1) {
        onEventRef.current?.(openRef.current[0], false, true)
        setOpen(o => o.length > 1 ? o.slice(1) : o)
      }
    }
    const ro = new ResizeObserver(check)
    ro.observe(panel)
    for (const child of panel.children) ro.observe(child)
    return () => ro.disconnect()
  }, [panel])

  return [{ isOpen: id => open.includes(id), toggle }, setPanel]
}
