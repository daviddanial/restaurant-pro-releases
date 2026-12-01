import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MASK } from '../annotationsDisplay'
import { AUTO_PANELS } from '../viewportLayout'
import { filterRows, rowKey, selectRow, type OpenSeriesRow, type Selection } from '../openMultipleSeries'
import { useDialogKeys } from './MessageDialog'

/**
 * RadiAnt "Open multiple series" (F4): pick series, OK opens one per panel. Text, columns and behaviour as
 * RadiAnt 2026.1; rules in openMultipleSeries.ts.
 */
export function OpenMultipleSeriesDialog({ rows, hidePatient, onOk, onCancel }: {
  rows: OpenSeriesRow[]
  hidePatient: boolean
  onOk: (chosen: OpenSeriesRow[]) => void
  onCancel: () => void
}) {
  const [find, setFind] = useState('')
  const [sel, setSel] = useState<Selection>({ keys: new Set(), anchor: null })
  const visible = useMemo(() => filterRows(rows, find), [rows, find])
  const visibleKeys = useMemo(() => visible.map(rowKey), [visible])
  const listRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => { listRef.current?.focus() }, [])

  // Selected rows in list order (RadiAnt opens them in list order, whatever order they were clicked in).
  const chosen = rows.filter((r) => sel.keys.has(rowKey(r)))
  const ok = () => onOk(chosen)
  useDialogKeys(onCancel, ok)

  return createPortal(
    <div className="tic-backdrop">
      <div className="tic-dialog tic-picker open-series" role="dialog" aria-modal="true" aria-label="Open multiple series">
        <div className="tic-dialog-title">Open multiple series</div>
        <div className="tic-dialog-body">
          <p>Please select series for opening in multiple panels (hold CTRL key and click left mouse button to change selection)</p>
          <div className="tic-picker-list" ref={listRef} tabIndex={-1}>
            <table>
              <thead>
                <tr><th>Number</th><th>Time</th><th>Modality</th><th>Series description</th><th>Patient</th></tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const key = rowKey(r)
                  const on = sel.keys.has(key)
                  return (
                    <tr
                      key={key}
                      className={on ? 'selected' : ''}
                      aria-selected={on}
                      onMouseDown={(e) => {
                        e.preventDefault()
                        setSel((s) => selectRow(s, visibleKeys, key, { ctrl: e.ctrlKey || e.metaKey, shift: e.shiftKey }))
                      }}
                      onDoubleClick={() => onOk([r])}
                    >
                      <td>{r.number}</td>
                      <td>{r.time}</td>
                      <td>{r.modality}</td>
                      <td>{r.description}</td>
                      <td>{hidePatient ? MASK : r.patient}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {chosen.length > AUTO_PANELS && (
            <p className="open-series-note" role="status">Telerad opens up to {AUTO_PANELS} panels: the first {AUTO_PANELS} selected series open.</p>
          )}
        </div>
        <div className="tic-dialog-buttons open-series-buttons">
          <input
            type="text"
            className="open-series-find"
            placeholder="Find text..."
            aria-label="Find text"
            value={find}
            onChange={(e) => setFind(e.target.value)}
          />
          <button type="button" className="btn btn-small btn-primary" onClick={ok}>OK</button>
          <button type="button" className="btn btn-small" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
