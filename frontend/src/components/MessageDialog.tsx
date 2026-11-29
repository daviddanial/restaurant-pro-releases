import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

/** Esc / Enter for a dialog wherever the focus is (a disabled button drops it to the page). */
export function useDialogKeys(onEscape: () => void, onEnter: () => void) {
  const ref = useRef({ onEscape, onEnter })
  ref.current = { onEscape, onEnter }
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ref.current.onEscape() }
      else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); e.stopPropagation(); ref.current.onEnter() }
    }
    window.addEventListener('keydown', on, true)
    return () => window.removeEventListener('keydown', on, true)
  }, [])
}

/**
 * RadiAnt-style message box: app name in the title bar, a bold heading ("Error", "Warning"), the text and
 * one Close button. Modal (the viewer keys stand down); Esc and Enter close it.
 */
export function MessageDialog({ heading, text, onClose }: { heading: string; text: string; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => { closeRef.current?.focus() }, [])
  useDialogKeys(onClose, onClose)
  return createPortal(
    <div className="tic-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="tic-dialog tic-error" role="alertdialog" aria-modal="true" aria-labelledby="message-dialog-heading">
        <div className="tic-dialog-title">TeleRad</div>
        <div className="tic-dialog-body">
          <strong id="message-dialog-heading">{heading}</strong>
          <p>{text}</p>
        </div>
        <div className="tic-dialog-buttons">
          <button ref={closeRef} type="button" className="btn btn-small" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
