import { useEffect, useId, useRef, useState } from 'react'
import { useExportJobPoller } from '../exportApi'
import { IconExport } from '../icons'
import { useToolbarLabels } from './ToolButton'
import { holdViewerKeys } from './PopupMenu'
import {
  captureLayoutBlob,
  captureViewportBlob,
  downloadBlob,
  type ImageFormat,
} from '../viewerCapture'

type Props = {
  studyId: string
  patientLabel: string
  seriesInstanceUid: string | null
  sopInstanceUid: string | null
  disabled?: boolean
  /** When false, hide DICOM zip options (share sessions without allowDicomDownload). */
  allowDicom?: boolean
  /** Each change opens the menu (Ctrl+E, RadiAnt "Export images"). */
  openSignal?: number
}

export function ViewerExportMenu({
  studyId,
  patientLabel,
  seriesInstanceUid,
  sopInstanceUid,
  disabled,
  allowDicom = true,
  openSignal,
}: Props) {
  const [open, setOpen] = useState(false)
  const [labels] = useToolbarLabels()
  // Open only when the signal really changes (a "skip first run" guard misfires under StrictMode).
  const lastSignal = useRef(openSignal)
  useEffect(() => {
    if (openSignal === lastSignal.current) return
    lastSignal.current = openSignal
    setOpen(true)
  }, [openSignal])
  const [localError, setLocalError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const menuId = useId()
  const { job, busy, error, start, dismiss } = useExportJobPoller()

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); setOpen(false) }
    }
    // While open, the viewer's own keys stand down (its Esc handler would otherwise swallow Esc).
    const release = holdViewerKeys()
    document.addEventListener('mousedown', onDoc)
    window.addEventListener('keydown', onKey, true)
    return () => {
      release()
      document.removeEventListener('mousedown', onDoc)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const safeName = (patientLabel || 'study').replace(/[^\w.-]+/g, '_').slice(0, 40)

  async function exportRaster(kind: 'viewport' | 'layout', format: ImageFormat) {
    setLocalError(null)
    try {
      const blob =
        kind === 'viewport'
          ? await captureViewportBlob(format)
          : await captureLayoutBlob('png')
      const ext = format === 'jpeg' ? 'jpg' : 'png'
      downloadBlob(blob, `${safeName}-${kind}.${ext}`)
      setOpen(false)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Export failed')
    }
  }

  async function exportDicom(scope: 'IMAGE' | 'SERIES' | 'STUDY') {
    setLocalError(null)
    if (scope === 'IMAGE' && !sopInstanceUid) {
      setLocalError('No active image to export')
      return
    }
    if (scope === 'SERIES' && !seriesInstanceUid) {
      setLocalError('No active series to export')
      return
    }
    setOpen(false)
    await start(
      studyId,
      {
        scope,
        seriesInstanceUid: scope === 'STUDY' ? null : seriesInstanceUid,
        sopInstanceUid: scope === 'IMAGE' ? sopInstanceUid : null,
      },
      `${safeName}-${scope.toLowerCase()}.zip`,
    )
  }

  const progress =
    job && job.totalObjects > 0
      ? Math.round((100 * job.completedObjects) / job.totalObjects)
      : busy
        ? 0
        : null

  return (
    <div className="viewer-export tb-group" ref={rootRef}>
      <button
        type="button"
        className={`tb-btn ${labels ? 'with-label' : ''}`}
        disabled={disabled || busy}
        aria-expanded={open}
        aria-controls={menuId}
        aria-haspopup="menu"
        title="Export images (Ctrl+E)"
        aria-label="Export images (Ctrl+E)"
        onClick={() => setOpen((v) => !v)}
      >
        <IconExport size={20} />
        {labels && <span className="tb-label">Export</span>}
      </button>
      {open && (
        <div className="viewer-export-menu" id={menuId} role="menu">
          <div className="viewer-export-group">
            <div className="viewer-export-heading">Current viewport</div>
            <button type="button" role="menuitem" onClick={() => exportRaster('viewport', 'png')}>PNG</button>
            <button type="button" role="menuitem" onClick={() => exportRaster('viewport', 'jpeg')}>JPEG</button>
          </div>
          <div className="viewer-export-group">
            <div className="viewer-export-heading">Current layout</div>
            <button type="button" role="menuitem" onClick={() => exportRaster('layout', 'png')}>PNG</button>
          </div>
          {allowDicom && (
            <>
              <div className="viewer-export-group">
                <div className="viewer-export-heading">Current image</div>
                <button type="button" role="menuitem" disabled={!sopInstanceUid} onClick={() => exportDicom('IMAGE')}>DICOM</button>
              </div>
              <div className="viewer-export-group">
                <div className="viewer-export-heading">Series</div>
                <button type="button" role="menuitem" disabled={!seriesInstanceUid} onClick={() => exportDicom('SERIES')}>DICOM</button>
              </div>
              <div className="viewer-export-group">
                <div className="viewer-export-heading">Study</div>
                <button type="button" role="menuitem" onClick={() => exportDicom('STUDY')}>DICOM</button>
              </div>
            </>
          )}
        </div>
      )}
      {(busy || job || error || localError) && (
        <div className="viewer-export-progress" role="status">
          {localError && <span className="error">{localError}</span>}
          {error && <span className="error">{error}</span>}
          {busy && job && (
            <span>
              Exporting DICOM… {job.completedObjects}/{job.totalObjects || '…'}
              {progress != null ? ` (${progress}%)` : ''}
            </span>
          )}
          {!busy && job?.status === 'DONE' && <span>Download started</span>}
          {(error || localError || (!busy && job)) && (
            <button type="button" className="linkish" onClick={() => { dismiss(); setLocalError(null) }}>
              Dismiss
            </button>
          )}
        </div>
      )}
    </div>
  )
}
