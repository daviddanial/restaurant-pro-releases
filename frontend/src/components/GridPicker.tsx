import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { holdViewerKeys } from './PopupMenu'
import { MAX_GRID } from '../viewportLayout'

/**
 * RadiAnt's Split screen picker (the icon of the Split screen button, RadiAnt 2026.1, P04): a 5 × 5 grid of grey
 * squares under the button; the squares from the top-left to the pointer light up; a click gives that many columns ×
 * rows. No caption. Esc or a click elsewhere closes it with no change. (Telerad: the arrow keys and Enter work too.)
 */
export function GridPicker({ anchor, onPick, onClose }: {
  /** Bottom-left of the Split screen button (viewport coordinates). */
  anchor: { x: number; y: number }
  onPick: (cols: number, rows: number) => void
  onClose: () => void
}) {
  const [at, setAt] = useState<{ c: number; r: number }>({ c: 1, r: 1 })
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const release = holdViewerKeys()
    rootRef.current?.focus()
    const onDown = (e: PointerEvent) => { if (!rootRef.current?.contains(e.target as Node)) onClose() }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => { release(); window.removeEventListener('pointerdown', onDown, true); window.removeEventListener('keydown', onKey, true) }
  }, [onClose])

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }
    if (step[e.key]) {
      e.preventDefault()
      const [dc, dr] = step[e.key]
      setAt((a) => ({ c: Math.min(MAX_GRID, Math.max(1, a.c + dc)), r: Math.min(MAX_GRID, Math.max(1, a.r + dr)) }))
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onPick(at.c, at.r)
    }
  }

  const cells = []
  for (let r = 1; r <= MAX_GRID; r++) {
    for (let c = 1; c <= MAX_GRID; c++) {
      const lit = c <= at.c && r <= at.r
      cells.push(
        <button
          key={`${c}x${r}`}
          type="button"
          className={`grid-picker-cell${lit ? ' lit' : ''}`}
          aria-label={`${c} × ${r}`}
          tabIndex={-1}
          onPointerEnter={() => setAt({ c, r })}
          onFocus={() => setAt({ c, r })}
          onClick={() => onPick(c, r)}
        />,
      )
    }
  }
  return createPortal(
    <div
      ref={rootRef}
      className="grid-picker"
      role="dialog"
      aria-label={`Split screen: ${at.c} × ${at.r}`}
      tabIndex={-1}
      style={{ left: anchor.x, top: anchor.y }}
      onKeyDown={onKeyDown}
    >
      {cells}
    </div>,
    document.body,
  )
}
