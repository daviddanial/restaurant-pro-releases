import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import dicomImageLoader from '@cornerstonejs/dicom-image-loader'
import {
  type Dictionary,
  type ParsedDataSet,
  type TagColor,
  type TagRow,
  TAG_COLORS,
  buildTagRows,
  filterRows,
  loadColors,
  loadDictionary,
  loadPins,
  orderPinned,
  rawFileName,
  rowText,
  storeColors,
  storePins,
} from '../dicomTags'
import type { DicomTagsTarget } from './DicomViewport'
import { type MenuEntry, PopupMenu, holdViewerKeys } from './PopupMenu'

/**
 * RadiAnt DICOM Tags window (Annotations ▾ › Show DICOM tags, Ctrl+Alt+T), RadiAnt 2026.1 behaviour:
 * non-modal, opens at 803×479 over the viewer, snapshot of the image shown when opened, Find text...
 * filters as you type (Enter clears), Esc or Close closes, row menu with RadiAnt's text and keys.
 */

const ROW_H = 18
const DEFAULT_W = 803
const DEFAULT_H = 479
const GEOMETRY_KEY = 'telerad.dicomTags.window'
const HEADER = ['Tag ID', 'VR', 'VM', 'Length', 'Description', 'Value'] as const

type Geometry = { x: number; y: number; w: number; h: number }

function initialGeometry(): Geometry {
  const vw = window.innerWidth
  const vh = window.innerHeight
  let w = DEFAULT_W
  let h = DEFAULT_H
  try {
    const g = JSON.parse(window.localStorage.getItem(GEOMETRY_KEY) || 'null') as Partial<Geometry> | null
    if (g && typeof g.w === 'number' && typeof g.h === 'number') { w = g.w; h = g.h }
  } catch { /* defaults */ }
  w = Math.min(w, vw - 16)
  h = Math.min(h, vh - 16)
  return { w, h, x: Math.max(8, (vw - w) / 2), y: Math.max(8, (vh - h) / 2) }
}

/** The parsed Part-10 file of an image (already in the loader's cache, or fetched like the image). */
async function loadDataSet(imageId: string): Promise<ParsedDataSet> {
  const wadouri = dicomImageLoader.wadouri as unknown as {
    parseImageId: (id: string) => { url: string }
    dataSetCacheManager: {
      get: (url: string) => ParsedDataSet | undefined
      isLoaded: (url: string) => boolean
      load: (url: string, req: undefined, imageId: string) => Promise<ParsedDataSet>
      unload: (url: string) => void
    }
  }
  const { url } = wadouri.parseImageId(imageId)
  const cached = wadouri.dataSetCacheManager.isLoaded(url) ? wadouri.dataSetCacheManager.get(url) : undefined
  if (cached) return cached
  const ds = await wadouri.dataSetCacheManager.load(url, undefined, imageId)
  wadouri.dataSetCacheManager.unload(url) // our use is a snapshot; leave the cache count as it was
  return ds
}

const COLOR_CSS: Record<TagColor, string | undefined> = {
  Default: undefined,
  Grey: 'var(--tags-grey)',
  Yellow: 'var(--tags-yellow)',
  Orange: 'var(--tags-orange)',
  Red: 'var(--tags-red)',
  Purple: 'var(--tags-purple)',
  Blue: 'var(--tags-blue)',
  Green: 'var(--tags-green)',
}

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const copy = (text: string) => { void navigator.clipboard?.writeText(text).catch(() => {}) }

type Props = {
  target: DicomTagsTarget
  /** Download DICOM file (Ctrl+O): off where DICOM export is not allowed (share links). */
  allowDownload: boolean
  onClose: () => void
}

export function DicomTagsWindow({ target, allowDownload, onClose }: Props) {
  const [geo, setGeo] = useState<Geometry>(initialGeometry)
  const [maximized, setMaximized] = useState(false)
  const [dataSet, setDataSet] = useState<ParsedDataSet | null>(null)
  const [dict, setDict] = useState<Dictionary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [pins, setPins] = useState<string[]>(loadPins)
  const [colors, setColors] = useState<Record<string, TagColor>>(loadColors)
  const [selected, setSelected] = useState<TagRow | null>(null)
  const [scrollTop, setScrollTop] = useState(0)
  const [scrollLeft, setScrollLeft] = useState(0)
  const [bodyH, setBodyH] = useState(300)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const findRef = useRef<HTMLInputElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  // Snapshot: load the image the pane showed when the window opened (a new target replaces it).
  useEffect(() => {
    let cancelled = false
    setDataSet(null)
    setError(null)
    setSelected(null)
    Promise.all([loadDataSet(target.imageId), loadDictionary()])
      .then(([ds, d]) => { if (!cancelled) { setDataSet(ds); setDict(d) } })
      .catch(() => { if (!cancelled) setError('Could not read the DICOM header of this image.') })
    return () => { cancelled = true }
  }, [target.imageId])

  const allRows = useMemo(() => (dataSet ? buildTagRows(dataSet, dict) : []), [dataSet, dict])
  const rows = useMemo(() => filterRows(orderPinned(allRows, pins), query), [allRows, pins, query])
  const pinnedSet = useMemo(() => new Set(pins), [pins])

  // Viewer keys stand down while the window has the focus (Ctrl+C here copies a tag, not a measurement).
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
    // Focus may already be inside (StrictMode re-runs this effect after the list took focus).
    if (root.contains(document.activeElement)) onIn()
    return () => {
      root.removeEventListener('focusin', onIn)
      root.removeEventListener('focusout', onOut)
      release?.()
    }
  }, [])

  // Focus the list when opened, like RadiAnt.
  useEffect(() => { bodyRef.current?.focus() }, [])

  useEffect(() => {
    const body = bodyRef.current
    if (!body) return
    const ro = new ResizeObserver(() => setBodyH(body.clientHeight))
    ro.observe(body)
    return () => ro.disconnect()
  }, [])

  const saveGeometry = useCallback((g: Geometry) => {
    try { window.localStorage.setItem(GEOMETRY_KEY, JSON.stringify({ w: g.w, h: g.h })) } catch { /* ignore */ }
  }, [])

  // ---------------------------------------------------------------- move / resize

  const startDrag = (e: React.PointerEvent, mode: 'move' | 'resize') => {
    if (maximized || e.button !== 0) return
    if (mode === 'move' && (e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    const start = { x: e.clientX, y: e.clientY, geo }
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - start.x
      const dy = ev.clientY - start.y
      setGeo(mode === 'move'
        ? { ...start.geo, x: Math.min(Math.max(start.geo.x + dx, 40 - start.geo.w), window.innerWidth - 40), y: Math.min(Math.max(start.geo.y + dy, 0), window.innerHeight - 30) }
        : { ...start.geo, w: Math.max(420, start.geo.w + dx), h: Math.max(220, start.geo.h + dy) })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      setGeo((g) => { if (mode === 'resize') saveGeometry(g); return g })
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // ---------------------------------------------------------------- commands

  const selectedRow = selected && rows.includes(selected) ? selected : null

  const run = useCallback((id: string, row: TagRow | null = selectedRow) => {
    switch (id) {
      case 'open':
        if (allowDownload && dataSet) download(`${target.sopUid}.dcm`, new Blob([dataSet.byteArray as BlobPart], { type: 'application/dicom' }))
        return
      case 'copyValue': if (row) copy(row.value); return
      case 'copyItem': if (row) copy(rowText(row)); return
      case 'copyAll': copy(`${rows.map(rowText).join('\n')}\n`); return // RadiAnt ends it with a newline
      case 'saveRaw':
        if (row?.raw) {
          const { bytes, offset, length } = row.raw
          download(rawFileName(row), new Blob([bytes.slice(offset, offset + length) as BlobPart], { type: 'application/octet-stream' }))
        }
        return
      case 'pin':
        if (!row) return
        setPins((p) => {
          const next = p.includes(row.key) ? p.filter((k) => k !== row.key) : [...p, row.key]
          storePins(next)
          return next
        })
        return
    }
  }, [selectedRow, allowDownload, dataSet, target.sopUid, rows])

  const setColor = (row: TagRow, c: TagColor) => {
    setColors((prev) => {
      const next = { ...prev }
      if (c === 'Default') delete next[row.key]
      else next[row.key] = c
      storeColors(next)
      return next
    })
  }

  const menuItems = (row: TagRow): MenuEntry[] => {
    const pinnable = row.depth === 0 && row.kind === 'element'
    return [
      // RadiAnt: "Show DICOM file in Explorer"; a browser has no Explorer, so it downloads the file.
      { kind: 'item', id: 'open', label: 'Download DICOM file', shortcut: 'Ctrl+O', disabled: !allowDownload, title: allowDownload ? undefined : 'DICOM download is not allowed here', onSelect: () => run('open', row) },
      { kind: 'separator' },
      { kind: 'item', id: 'copyValue', label: 'Copy value', shortcut: 'Ctrl+Shift+V', onSelect: () => run('copyValue', row) },
      { kind: 'item', id: 'copyItem', label: 'Copy selected item', shortcut: 'Ctrl+C', onSelect: () => run('copyItem', row) },
      { kind: 'item', id: 'copyAll', label: 'Copy all items', shortcut: 'Ctrl+Shift+C', onSelect: () => run('copyAll', row) },
      { kind: 'separator' },
      { kind: 'item', id: 'saveRaw', label: 'Save RAW value', shortcut: 'Ctrl+S', disabled: !row.raw, onSelect: () => run('saveRaw', row) },
      { kind: 'separator' },
      {
        kind: 'submenu', id: 'color', label: 'Set color',
        items: TAG_COLORS.map((c): MenuEntry => ({
          kind: 'item', id: `color-${c}`, label: c, checked: (colors[row.key] ?? 'Default') === c, onSelect: () => setColor(row, c),
        })),
      },
      { kind: 'item', id: 'pin', label: pinnedSet.has(row.key) ? 'Unpin' : 'Pin to top', disabled: !pinnable && !pinnedSet.has(row.key), onSelect: () => run('pin', row) },
    ]
  }

  const scrollIntoView = (index: number) => {
    const body = bodyRef.current
    if (!body) return
    const top = index * ROW_H
    if (top < body.scrollTop) body.scrollTop = top
    else if (top + ROW_H > body.scrollTop + body.clientHeight) body.scrollTop = top + ROW_H - body.clientHeight
  }

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (menu) return // the row menu handles its own keys (Esc closes only the menu)
    const ctrl = e.ctrlKey || e.metaKey
    const inFind = e.target === findRef.current
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return }
    const k = e.key.toLowerCase()
    const cmd = ctrl && !e.altKey
      ? k === 'o' && !e.shiftKey ? 'open'
        : k === 'v' && e.shiftKey ? 'copyValue'
          : k === 'c' && e.shiftKey ? 'copyAll'
            : k === 'c' && !e.shiftKey ? 'copyItem'
              : k === 's' && !e.shiftKey ? 'saveRaw' : null
      : null
    if (cmd) {
      // Plain Ctrl+C in the Find box with text selected copies that text.
      if (cmd === 'copyItem' && inFind && findRef.current && findRef.current.selectionStart !== findRef.current.selectionEnd) return
      e.preventDefault()
      e.stopPropagation()
      run(cmd)
      return
    }
    if (!inFind && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End' || e.key === 'PageDown' || e.key === 'PageUp')) {
      e.preventDefault()
      if (!rows.length) return
      const page = Math.max(1, Math.floor(bodyH / ROW_H) - 1)
      const i = selectedRow ? rows.indexOf(selectedRow) : -1
      const next = e.key === 'ArrowDown' ? Math.min(rows.length - 1, i + 1)
        : e.key === 'ArrowUp' ? Math.max(0, i - 1)
          : e.key === 'Home' ? 0
            : e.key === 'End' ? rows.length - 1
              : e.key === 'PageDown' ? Math.min(rows.length - 1, Math.max(0, i) + page)
                : Math.max(0, i - page)
      setSelected(rows[next])
      scrollIntoView(next)
    }
  }

  // ---------------------------------------------------------------- render

  const first = Math.max(0, Math.floor(scrollTop / ROW_H) - 5)
  const last = Math.min(rows.length, Math.ceil((scrollTop + bodyH) / ROW_H) + 5)
  const style = maximized ? { left: 0, top: 0, width: '100vw', height: '100vh' } : { left: geo.x, top: geo.y, width: geo.w, height: geo.h }

  return (
    <div
      ref={rootRef}
      className="dicom-tags-window"
      role="dialog"
      aria-label="DICOM Tags"
      style={style}
      onKeyDown={onKeyDown}
    >
      <div className="dicom-tags-titlebar" onPointerDown={(e) => startDrag(e, 'move')} onDoubleClick={() => setMaximized((m) => !m)}>
        <span className="dicom-tags-title">DICOM Tags ({target.title})</span>
        <button type="button" className="dicom-tags-winbtn" aria-label={maximized ? 'Restore' : 'Maximize'} title={maximized ? 'Restore' : 'Maximize'} onClick={() => setMaximized((m) => !m)}>
          {maximized ? '❐' : '☐'}
        </button>
        <button type="button" className="dicom-tags-winbtn" aria-label="Close" title="Close" onClick={onClose}>✕</button>
      </div>
      <div className="dicom-tags-table">
        <div className="dicom-tags-row dicom-tags-head" role="row" style={{ transform: `translateX(${-scrollLeft}px)` }}>
          {HEADER.map((h) => <span key={h} role="columnheader">{h}</span>)}
        </div>
        <div
          ref={bodyRef}
          className="dicom-tags-body"
          tabIndex={0}
          role="grid"
          aria-rowcount={rows.length}
          onScroll={(e) => { setScrollTop(e.currentTarget.scrollTop); setScrollLeft(e.currentTarget.scrollLeft) }}
        >
          {error && <div className="dicom-tags-msg error">{error}</div>}
          {!error && !dataSet && <div className="dicom-tags-msg">Reading DICOM header…</div>}
          <div className="dicom-tags-sizer" style={{ height: rows.length * ROW_H }}>
            {rows.slice(first, last).map((r, n) => {
              const i = first + n
              const color = COLOR_CSS[colors[r.key] ?? 'Default'] ?? (pinnedSet.has(r.key) && r.depth === 0 ? COLOR_CSS.Grey : undefined)
              return (
                <div
                  key={i}
                  role="row"
                  aria-selected={r === selectedRow}
                  className={`dicom-tags-row${r === selectedRow ? ' selected' : ''}`}
                  style={{ top: i * ROW_H, background: r === selectedRow ? undefined : color }}
                  onMouseDown={(e) => { if (e.button === 0 || e.button === 2) setSelected(r) }}
                  onContextMenu={(e) => { e.preventDefault(); setSelected(r); setMenu({ x: e.clientX, y: e.clientY }) }}
                >
                  <span className="mono" style={{ paddingLeft: r.depth * 12 }}>{r.tag}</span>
                  <span>{r.vr}</span>
                  <span>{r.vm}</span>
                  <span>{r.length}</span>
                  <span style={{ paddingLeft: r.depth * 12 }}>{r.description}</span>
                  <span className="mono">{r.value}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="dicom-tags-footer">
        <input
          ref={findRef}
          type="text"
          className="dicom-tags-find"
          placeholder="Find text..."
          aria-label="Find text"
          value={query}
          onChange={(e) => { setQuery(e.target.value); bodyRef.current && (bodyRef.current.scrollTop = 0) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setQuery('') } }}
        />
        <button type="button" className="btn btn-small" onClick={onClose}>Close</button>
      </div>
      {!maximized && <div className="dicom-tags-resize" onPointerDown={(e) => startDrag(e, 'resize')} aria-hidden />}
      {menu && selectedRow && (
        <PopupMenu
          items={menuItems(selectedRow)}
          x={menu.x}
          y={menu.y}
          label="DICOM tag"
          onClose={() => { setMenu(null); bodyRef.current?.focus() }}
        />
      )}
    </div>
  )
}
