import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { MASK } from '../annotationsDisplay'
import { TIC_ERROR, type TicPoint, type TicRow, fmtPct, fmtTm, fmtVal, ticChart } from '../timeIntensity'
import { holdViewerKeys } from './PopupMenu'

/**
 * RadiAnt Generate time-intensity curve (Ctrl+Shift+E): the error message, the "Time-Intensity Curve
 * Tool" series picker and the curve. RadiAnt shows the curve as a new 3-image series in an extra panel;
 * Telerad shows the same pages (curve, then each image with its ellipse) in a floating window.
 */

/** Esc / Enter for a dialog wherever the focus is (a disabled button drops it to the page). */
function useDialogKeys(onEscape: () => void, onEnter: () => void) {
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

/** RadiAnt's error box (title, text and Close as RadiAnt). */
export function TicErrorDialog({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => { closeRef.current?.focus() }, [])
  useDialogKeys(onClose, onClose)
  return createPortal(
    <div className="tic-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div
        className="tic-dialog tic-error"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="tic-error-title"
      >
        <div className="tic-dialog-title">TeleRad</div>
        <div className="tic-dialog-body">
          <strong id="tic-error-title">Error</strong>
          <p>{TIC_ERROR}</p>
        </div>
        <div className="tic-dialog-buttons">
          <button ref={closeRef} type="button" className="btn btn-small" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** "Time-Intensity Curve Tool": pick the series (all selected; click = only this one, Ctrl+click = toggle). */
export function TicPickerDialog({ points, hidePatient, onOk, onCancel }: {
  points: TicPoint[]
  hidePatient: boolean
  onOk: (selected: TicPoint[]) => void
  onCancel: () => void
}) {
  const [selected, setSelected] = useState<Set<number>>(() => new Set(points.map((_, i) => i)))
  const okRef = useRef<HTMLButtonElement | null>(null)
  useEffect(() => { okRef.current?.focus() }, [])
  const enough = selected.size >= 2
  const ok = () => { if (enough) onOk(points.filter((_, i) => selected.has(i))) }
  useDialogKeys(onCancel, ok)
  const onRow = (i: number, toggle: boolean) => {
    setSelected((prev) => {
      if (!toggle) return new Set([i])
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })
  }
  return createPortal(
    <div className="tic-backdrop">
      <div
        className="tic-dialog tic-picker"
        role="dialog"
        aria-modal="true"
        aria-label="Time-Intensity Curve Tool"
      >
        <div className="tic-dialog-title">Time-Intensity Curve Tool</div>
        <div className="tic-dialog-body">
          <p>Please select series for curve generation (hold CTRL key and click left mouse button to change selection)</p>
          <div className="tic-picker-list">
            <table>
              <thead>
                <tr><th>Number</th><th>Time</th><th>Modality</th><th>Series description</th><th>Patient</th></tr>
              </thead>
              <tbody>
                {points.map((p, i) => (
                  <tr
                    key={p.imageId}
                    className={selected.has(i) ? 'selected' : ''}
                    aria-selected={selected.has(i)}
                    onMouseDown={(e) => { e.preventDefault(); onRow(i, e.ctrlKey || e.metaKey) }}
                  >
                    <td>{p.seriesNumber}</td>
                    <td>{p.timeText}</td>
                    <td>{p.modality}</td>
                    <td>{p.seriesDescription}</td>
                    <td>{hidePatient ? MASK : p.patient}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="tic-dialog-buttons">
          <button ref={okRef} type="button" className="btn btn-small btn-primary" disabled={!enough}
            title={enough ? undefined : 'Select at least two series'} onClick={ok}>OK</button>
          <button type="button" className="btn btn-small" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

const W = 560
const H = 620
const CHART = { left: 70, top: 120, w: 400, h: 300 }

function CurvePage({ rows }: { rows: TicRow[] }) {
  const { points, zeroY } = ticChart(rows, CHART.w, CHART.h)
  const px = (x: number) => CHART.left + x
  const py = (y: number) => CHART.top + y
  const labelTop = CHART.top + CHART.h + 30
  const lines = (r: TicRow) => [r.point.seriesNumber, fmtTm(r.seconds), fmtVal(r.point.mean), fmtPct(r.percent)]
  return (
    <svg className="tic-curve" viewBox={`0 0 ${W} ${H - 60}`} role="img" aria-label="Time-intensity curve">
      {/* axis, 0 % line with an end tick, curve */}
      <line x1={px(0)} y1={py(0) - 16} x2={px(0)} y2={py(CHART.h) + 16} className="tic-axis" />
      <line x1={px(0)} y1={py(zeroY)} x2={px(CHART.w)} y2={py(zeroY)} className="tic-axis" />
      <line x1={px(CHART.w)} y1={py(zeroY) - 3} x2={px(CHART.w)} y2={py(zeroY) + 3} className="tic-axis" />
      <polyline points={points.map((p) => `${px(p.x)},${py(p.y)}`).join(' ')} className="tic-line" />
      {/* No. / Tm / Val / % under each point (RadiAnt) */}
      {['No.', 'Tm', 'Val', '%'].map((h, i) => (
        <text key={h} x={8} y={labelTop + i * 16} className="tic-label">{h}</text>
      ))}
      {rows.map((r, n) => {
        const last = n === rows.length - 1 && rows.length > 1
        return lines(r).map((t, i) => (
          <text key={`${n}-${i}`} x={px(points[n].x) + (last ? -2 : 2)} y={labelTop + i * 16}
            textAnchor={last ? 'end' : 'start'} className="tic-label">{t}</text>
        ))
      })}
    </svg>
  )
}

/** The generated pages: 1 = curve, 2…n = each point's image with its ellipse. */
export function TicCurveWindow({ rows, onClose }: { rows: TicRow[]; onClose: () => void }) {
  const [page, setPage] = useState(0)
  const [pos, setPos] = useState(() => ({ x: Math.max(8, (window.innerWidth - W) / 2), y: Math.max(8, (window.innerHeight - H) / 2) }))
  const rootRef = useRef<HTMLDivElement | null>(null)
  const pages = rows.length + 1

  // Viewer keys stand down while the window has the focus (↑/↓ page through it).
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
    if (root.contains(document.activeElement)) onIn()
    return () => { root.removeEventListener('focusin', onIn); root.removeEventListener('focusout', onOut); release?.() }
  }, [])

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); onClose(); return }
    const step = e.key === 'ArrowDown' || e.key === 'PageDown' ? 1 : e.key === 'ArrowUp' || e.key === 'PageUp' ? -1 : 0
    if (step) { e.preventDefault(); setPage((p) => Math.min(pages - 1, Math.max(0, p + step))) }
    else if (e.key === 'Home') { e.preventDefault(); setPage(0) }
    else if (e.key === 'End') { e.preventDefault(); setPage(pages - 1) }
  }

  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY, pos }
    const move = (ev: PointerEvent) => setPos({
      x: Math.min(Math.max(start.pos.x + ev.clientX - start.x, 40 - W), window.innerWidth - 40),
      y: Math.min(Math.max(start.pos.y + ev.clientY - start.y, 0), window.innerHeight - 30),
    })
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const shown = page > 0 ? rows[page - 1].point : null
  return (
    <div
      ref={rootRef}
      className="tic-window"
      role="dialog"
      aria-label="Time-intensity curve"
      tabIndex={-1}
      style={{ left: pos.x, top: pos.y, width: W, height: H }}
      onKeyDown={onKeyDown}
      onWheel={(e) => setPage((p) => Math.min(pages - 1, Math.max(0, p + (e.deltaY > 0 ? 1 : -1))))}
    >
      <div className="dicom-tags-titlebar" onPointerDown={startDrag}>
        <span className="dicom-tags-title">Time-intensity curve</span>
        <button type="button" className="dicom-tags-winbtn" aria-label="Previous image" title="Previous image (↑)"
          disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>▲</button>
        <button type="button" className="dicom-tags-winbtn" aria-label="Next image" title="Next image (↓)"
          disabled={page === pages - 1} onClick={() => setPage((p) => Math.min(pages - 1, p + 1))}>▼</button>
        <button type="button" className="dicom-tags-winbtn" aria-label="Close" title="Close" onClick={onClose}>✕</button>
      </div>
      <div className="tic-page">
        <div className="tic-hud tic-hud-left">Im: {page + 1}/{pages}</div>
        {shown && <div className="tic-hud tic-hud-right">Se: {shown.seriesNumber}, Im: {shown.imageNumber}</div>}
        {page === 0 ? <CurvePage rows={rows} />
          : shown?.snapshot ? <img className="tic-snapshot" src={shown.snapshot} alt={`Series ${shown.seriesNumber}, image ${shown.imageNumber}`} />
            : <div className="tic-hud tic-missing">Image not available</div>}
      </div>
    </div>
  )
}
