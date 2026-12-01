import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { holdViewerKeys } from './PopupMenu'
import { MPR_WINDOW_SIZE, clampRect, initialRect, type Rect } from '../mprWindow'

const screenRect = (): Rect => ({ x: 0, y: 0, w: window.innerWidth, h: window.innerHeight })

/**
 * RadiAnt's 3D MPR window, drawn inside the page: title bar (drag to move, double-click to maximise), minimise,
 * maximise / restore and close; drag the edges or the corner to resize. The reading layout underneath stays as it
 * was and keeps working. While the focus is inside, the viewer's keys stand down.
 */
export function MprWindow({ title, index, z, minimizedSlot, onFocus, onClose, children, size = MPR_WINDOW_SIZE }: {
  title: string
  /** Order of opening (each next window starts a little lower). */
  index: number
  z: number
  /** Place of this window's bar along the bottom when minimised. */
  minimizedSlot: number
  onFocus: () => void
  onClose: () => void
  children: ReactNode
  /** Size at first (RadiAnt: 3D MPR 800 × 600, 3D VR 640 × 480). */
  size?: { w: number; h: number }
}) {
  const [rect, setRect] = useState<Rect>(() => initialRect(screenRect(), index, size))
  const [state, setState] = useState<'normal' | 'max' | 'min'>('normal')
  const rootRef = useRef<HTMLDivElement | null>(null)

  // Viewer keys stand down while the focus is in this window (as the time-intensity window).
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    let release: (() => void) | null = null
    const onIn = () => { if (!release) release = holdViewerKeys() }
    const onOut = (e: FocusEvent) => {
      if (e.relatedTarget instanceof Node && root.contains(e.relatedTarget)) return
      release?.()
      release = null
    }
    root.addEventListener('focusin', onIn)
    root.addEventListener('focusout', onOut)
    root.focus()
    return () => { root.removeEventListener('focusin', onIn); root.removeEventListener('focusout', onOut); release?.() }
  }, [])

  // Stay reachable when the browser window gets smaller.
  useEffect(() => {
    const on = () => setRect((r) => clampRect(r, screenRect()))
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])

  /** Drag the title bar (move) or an edge / the corner (resize). */
  const startDrag = (e: React.PointerEvent, mode: 'move' | 'e' | 's' | 'se') => {
    if (e.button !== 0 || state !== 'normal') return
    if (mode === 'move' && (e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY, r: rect }
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x
      const dy = ev.clientY - start.y
      const r = start.r
      const next = mode === 'move' ? { ...r, x: r.x + dx, y: r.y + dy }
        : { ...r, w: mode === 's' ? r.w : r.w + dx, h: mode === 'e' ? r.h : r.h + dy }
      setRect(clampRect(next, screenRect()))
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const style: React.CSSProperties = state === 'max'
    ? { left: 0, top: 0, width: '100vw', height: '100vh', zIndex: z }
    : state === 'min'
      ? { left: 8 + minimizedSlot * 268, bottom: 8, width: 260, zIndex: z }
      : { left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: z }

  return createPortal(
    <div
      ref={rootRef}
      className={`mpr-window mpr-window-${state}`}
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      style={style}
      onPointerDownCapture={onFocus}
    >
      <div
        className="mpr-window-titlebar"
        onPointerDown={(e) => startDrag(e, 'move')}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button')) return
          setState((s) => (s === 'max' ? 'normal' : s === 'min' ? 'normal' : 'max'))
        }}
      >
        <span className="mpr-window-title" title={title}>{title}</span>
        <button type="button" className="mpr-window-btn" aria-label={state === 'min' ? 'Restore' : 'Minimize'} title={state === 'min' ? 'Restore' : 'Minimize'}
          onClick={() => setState((s) => (s === 'min' ? 'normal' : 'min'))}>
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 9.5h8" /></svg>
        </button>
        {state !== 'min' && (
          <button type="button" className="mpr-window-btn" aria-label={state === 'max' ? 'Restore' : 'Maximize'} title={state === 'max' ? 'Restore' : 'Maximize'}
            onClick={() => setState((s) => (s === 'max' ? 'normal' : 'max'))}>
            {state === 'max'
              ? <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="3.5" width="7" height="7" /><path d="M3.5 3.5V1.5h7v7h-2" /></svg>
              : <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" /></svg>}
          </button>
        )}
        <button type="button" className="mpr-window-btn mpr-window-close" aria-label="Close" title="Close" onClick={onClose}>
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" /></svg>
        </button>
      </div>
      {/* Kept mounted while minimised: the volume and the view stay as they were. */}
      <div className="mpr-window-body" style={state === 'min' ? { display: 'none' } : undefined}>{children}</div>
      {state === 'normal' && (
        <>
          <div className="mpr-window-grip e" onPointerDown={(e) => startDrag(e, 'e')} />
          <div className="mpr-window-grip s" onPointerDown={(e) => startDrag(e, 's')} />
          <div className="mpr-window-grip se" onPointerDown={(e) => startDrag(e, 'se')} aria-label="Resize" />
        </>
      )}
    </div>,
    document.body,
  )
}
