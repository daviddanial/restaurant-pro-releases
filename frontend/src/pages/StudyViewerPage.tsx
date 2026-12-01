import { OrderFlags } from '../components/OrderFlags'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { seriesStepTarget, type SeriesStep } from '../viewerShortcuts'
import {
  autoSliceTarget,
  displayedMode,
  loadSyncSettings,
  manualSliceTarget,
  nextUsableMode,
  saveSyncSettings,
  sliceLinked,
  syncPaneFromSeries,
  windowLinked,
  zoomPanLinked,
  type SyncMode,
  type SyncOptions,
  type SyncPane,
} from '../seriesSync'
import { resetMouseButtons } from '../mouseBindings'
import { SeriesSyncControl } from '../components/SeriesSyncControl'
import { ToolButton, ToolbarSeparator, useToolbarLabels } from '../components/ToolButton'
import { ShortcutSheet } from '../components/ShortcutSheet'
import { isPopupMenuOpen, type MenuEntry } from '../components/PopupMenu'
import { ANNOTATIONS_MENU, PAGE_COMMANDS, findShortcut, getShortcut, shortcutText, type ShortcutId } from '../viewerShortcuts'
import { MASK, toggleAnnotationsDisplay, useAnnotationsDisplay } from '../annotationsDisplay'
import { DicomTagsWindow } from '../components/DicomTagsWindow'
import { TicCurveWindow, TicErrorDialog, TicPickerDialog } from '../components/TimeIntensity'
import { type TicPoint, type TicRow, acquisitionDateTime, dicomDateTime, formatTicTime, headerText, pointFromHeader, ticRows } from '../timeIntensity'
import { getCachedDataSet, loadDataSet } from '../cornerstone/dicomDataSet'
import { buildWadoUriImageId } from '../cornerstone/initCornerstone'
import { state as toolsState } from '@cornerstonejs/tools'
import { SLICE_INTERVAL_WARNING, isSliceIntervalIrregular } from '../sliceInterval'
import { MessageDialog } from '../components/MessageDialog'
import { OpenMultipleSeriesDialog } from '../components/OpenMultipleSeriesDialog'
import { slotsForSeries, type OpenSeriesRow } from '../openMultipleSeries'
import { lowestImage, splitParts } from '../splitSeries'
import { canReformat, type ReformatPlane } from '../reformat'
import type { ImagePlane } from '../crossRef'
import { ReformatViewport } from '../components/ReformatViewport'
import {
  IconAnnotations,
  IconFullscreen,
  IconHelp,
  IconLayout2x2,
  IconMpr,
  IconVolume3d,
  IconPrint,
  IconWorklist,
} from '../icons'
import { MeasurementUndoToast } from '../components/MeasurementUndoToast'
import { DicomViewport, TIME_INTENSITY_EVENT, type DicomTagsTarget, type DicomViewportHandle, type ViewportPersistence } from '../components/DicomViewport'
import { useAuth } from '../auth'
import {
  type KeyImage,
  type KeyImageRequest,
  addKeyImage,
  deleteKeyImage,
  keyImageBlob,
  listKeyImages,
} from '../studyAnnotations'
import { ImagesNotHere } from '../components/ImagesNotHere'
import { MprViewer } from '../components/MprViewer'
import { MprWindow } from '../components/MprWindow'
import { VrViewer } from '../components/VrViewer'
import { MAX_MPR_WINDOWS, VR_WINDOW_SIZE, mprWindowTitle } from '../mprWindow'
import { PatientSharePanel } from '../components/PatientSharePanel'
import { GridPicker } from '../components/GridPicker'
import { PrintPreviewModal } from '../components/PrintPreviewModal'
import { SeriesThumbnail } from '../components/SeriesThumbnail'
import { ViewerExportMenu } from '../components/ViewerExportMenu'
import { clearShareToken, shareApi, shareBlob } from '../shareApi'
import { resolveImageSource, type ImageSource } from '../imageSource'
import { pickDefaultMprSeriesIdx } from '../mprEligibility'
import { defaultPrior, formatStudyDate, matchPriorSeries } from '../priors'
import type { SeriesDto, StudyDetail, StudyListItem } from '../types'
import type { LayoutTile } from '../viewerCapture'
import {
  buildSlots,
  clampActiveId,
  addSlot,
  closeSlot,
  compareSlots,
  decodeSeriesDrag,
  dropStudySlots,
  encodeSeriesDrag,
  railStudyOrder,
  studySeriesSummary,
  layoutClassName,
  layoutGridStyle,
  panelSpan,
  pickGrid,
  layoutForCount,
  panelHeaderText,
  splitSlot,
  type LayoutMode,
  type ViewportSlot,
} from '../viewportLayout'
import { ViewerToolsSlotContext } from '../viewerToolsSlot'

type SeriesRailProps = {
  /** A prior's id; absent = the current study. */
  studyId?: string
  studyUid: string
  series: SeriesDto[]
  activeIdx: number | null
  /** newPanel: Ctrl+click (RadiAnt) opens the series in a new panel. */
  onSelect: (idx: number, newPanel?: boolean) => void
  /** Thumbnails can be dragged onto a panel (any study, as RadiAnt). */
  draggable?: boolean
  /** RadiAnt thumbnail tooltip; built when the pointer enters a thumbnail. */
  tooltip?: (s: SeriesDto) => Promise<string>
}

/** Drag data type for a series dragged from the rail ("<studyId>|<series index>"). */
const SERIES_DRAG_TYPE = 'application/x-telerad-series'

function SeriesRail({ studyId, studyUid, series, activeIdx, onSelect, draggable = false, tooltip }: SeriesRailProps) {
  const [tips, setTips] = useState<Record<string, string>>({})
  if (series.length === 0) {
    return <div className="muted">No series metadata yet.</div>
  }
  return (
    <>
      {series.map((s, idx) => {
        const frames = s.instances.reduce((n, i) => n + (i.numberOfFrames || 1), 0)
        const firstInstance = s.instances[0]
        return (
          <button
            key={s.id}
            type="button"
            className={`series-item ${idx === activeIdx ? 'active' : ''}`}
            title={tips[s.id]}
            draggable={draggable}
            onDragStart={(e) => {
              e.dataTransfer.setData(SERIES_DRAG_TYPE, encodeSeriesDrag(studyId, idx))
              e.dataTransfer.effectAllowed = 'copy'
            }}
            onMouseEnter={() => {
              if (!tooltip || tips[s.id] !== undefined) return
              void tooltip(s).then((t) => setTips((prev) => ({ ...prev, [s.id]: t })))
            }}
            onClick={(e) => onSelect(idx, e.ctrlKey || e.metaKey)}
          >
            {firstInstance ? (
              <SeriesThumbnail
                studyUid={studyUid}
                seriesUid={s.seriesInstanceUid}
                sopUid={firstInstance.sopInstanceUid}
              />
            ) : (
              <span className="series-thumb"><span className="series-thumb-empty" /></span>
            )}
            <span className="series-text">
              <span className="series-title">
                {s.seriesDescription || `Series ${s.seriesNumber ?? idx + 1}`}
              </span>
              <span className="series-sub">
                {s.modality} · {s.instanceCount} img
                {frames > s.instanceCount ? ` · ${frames} frames` : ''}
              </span>
            </span>
          </button>
        )
      })}
    </>
  )
}

/** RadiAnt rail study block: "8/10/2026 2:42:22 PM" (StudyDate + StudyTime), description, "CT: 3 series". */
function StudyRailHeader({ detail, prior }: { detail: StudyDetail; prior: boolean }) {
  const [when, setWhen] = useState<string>(() => fallbackStudyDate(detail.study.studyDate))
  useEffect(() => {
    let cancelled = false
    const s = detail.series.find((x) => x.instances.length)
    const first = s?.instances[0]
    setWhen(fallbackStudyDate(detail.study.studyDate))
    if (!s || !first) return
    loadDataSet(buildWadoUriImageId(detail.study.studyInstanceUid, s.seriesInstanceUid, first.sopInstanceUid))
      .then((ds) => {
        const t = dicomDateTime(headerText(ds, '00080020'), headerText(ds, '00080030'))
        if (!cancelled && t != null) setWhen(formatTicTime(t))
      })
      .catch(() => undefined)
    return () => { cancelled = true }
  }, [detail])
  return (
    <div className={`rail-study${prior ? ' prior' : ''}`} title={prior ? 'Prior study' : 'Current study'}>
      <span className="rail-study-date">{when}</span>
      <span className="rail-study-desc">{detail.study.studyDescription ?? ''}</span>
      <span className="rail-study-count">{studySeriesSummary(detail.series)}</span>
    </div>
  )
}

/** The series a panel shows: the whole series, or the part of it after Split series (Ctrl+F5). */
function slotSeriesOf(d: StudyDetail | null | undefined, slot: ViewportSlot | undefined): SeriesDto | undefined {
  const series = slot && !slot.empty ? d?.series[slot.seriesIdx] : undefined
  if (!series || !slot?.part) return series
  return { ...series, instances: slot.part.map((i) => series.instances[i]).filter(Boolean) }
}

/** Series date/time as RadiAnt shows it (tooltip, Open multiple series): SeriesDate/Time, else acquisition. */
async function seriesDateTime(d: StudyDetail, s: SeriesDto): Promise<string> {
  const first = s.instances[0]
  if (!first) return ''
  const ds = await loadDataSet(buildWadoUriImageId(d.study.studyInstanceUid, s.seriesInstanceUid, first.sopInstanceUid)).catch(() => null)
  return ds ? formatTicTime(dicomDateTime(headerText(ds, '00080021'), headerText(ds, '00080031')) ?? acquisitionDateTime(ds)) : ''
}

/** Study date as RadiAnt writes it (M/D/YYYY) until the header's time is read. */
function fallbackStudyDate(value: string | null): string {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null
  return m ? `${Number(m[2])}/${Number(m[3])}/${m[1]}` : ''
}

type StudyViewerProps = {
  /** Public patient share: same viewer, staff chrome hidden; data via share JWT. */
  shareMode?: boolean
}

export function StudyViewerPage({ shareMode = false }: StudyViewerProps) {
  const { id, token: shareLinkToken } = useParams()
  const navigate = useNavigate()
  const [detail, setDetail] = useState<StudyDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Where the current study's images load from (hospital server or cloud). */
  const [imgSource, setImgSource] = useState<ImageSource | null>(null)
  const [sourceAttempt, setSourceAttempt] = useState(0)

  const [layout, setLayout] = useState<LayoutMode>('1x1')
  const [slots, setSlots] = useState<ViewportSlot[]>(() => buildSlots('1x1', 1))
  const [activeSlotId, setActiveSlotId] = useState('slot-0')
  /** RadiAnt series synchronization (F5): mode + options, kept per browser. */
  const [sync, setSync] = useState(loadSyncSettings)
  /** RadiAnt 3D MPR windows (floating over the reading layout, which stays as it was). */
  const [mprWindows, setMprWindows] = useState<{ key: number; kind: 'mpr' | 'vr'; studyId?: string; seriesIdx: number; time: string; z: number }[]>([])
  const mprKeyRef = useRef(0)
  const [mprLimit, setMprLimit] = useState(false)
  const [printOpen, setPrintOpen] = useState(false)
  /** Print from a 3D VR window (Ctrl+P there): the preview shows that 3D image. */
  const [printVr, setPrintVr] = useState<{ study: StudyListItem; tiles: LayoutTile[] } | null>(null)

  const [priors, setPriors] = useState<StudyListItem[]>([])
  const [priorId, setPriorId] = useState<string | null>(null)
  const [priorDetail, setPriorDetail] = useState<StudyDetail | null>(null)

  const viewportRefs = useRef<Record<string, DicomViewportHandle | null>>({})

  // ---- saved measurements / key images (current study only; never in patient share mode)
  const { user } = useAuth()
  const studyId = detail?.study.id
  const canEdit = !shareMode && (user?.role === 'RADIOLOGIST' || user?.role === 'ADMIN')
  const [keyImages, setKeyImages] = useState<KeyImage[]>([])
  const [keyThumbs, setKeyThumbs] = useState<Record<string, string>>({})

  const reloadKeyImages = useCallback(async () => {
    if (!studyId || shareMode) return
    setKeyImages(await listKeyImages(studyId))
  }, [studyId, shareMode])

  useEffect(() => {
    setKeyImages([])
    reloadKeyImages().catch(() => undefined)
  }, [reloadKeyImages])

  // Thumbnails (object URLs) for the sidebar; fetched once per key image.
  useEffect(() => {
    if (!studyId) return
    let cancelled = false
    for (const k of keyImages) {
      if (!k.hasSnapshot || keyThumbs[k.id]) continue
      keyImageBlob(studyId, k.id)
        .then((b) => {
          if (cancelled) return
          const url = URL.createObjectURL(b)
          setKeyThumbs((prev) => ({ ...prev, [k.id]: url }))
        })
        .catch(() => undefined)
    }
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyThumbs only grows
  }, [keyImages, studyId])
  useEffect(() => () => { Object.values(keyThumbs).forEach((u) => URL.revokeObjectURL(u)) }, [])  // eslint-disable-line react-hooks/exhaustive-deps

  const persistBase = useMemo<Omit<ViewportPersistence, 'seriesDescription'> | null>(() => {
    if (!studyId || shareMode) return null
    return {
      studyId,
      canEdit,
      canEditOthers: user?.role === 'ADMIN',
      keyImages,
      onAddKeyImage: async (req: KeyImageRequest) => { await addKeyImage(studyId, req); await reloadKeyImages() },
      onRemoveKeyImage: async (id: string) => { await deleteKeyImage(studyId, id); await reloadKeyImages() },
    }
  }, [studyId, shareMode, canEdit, user?.role, keyImages, reloadKeyImages])

  // The prior behaves like the current (RadiAnt measures on any study): its measurements and key images
  // are saved with the prior study.
  const priorStudyId = priorDetail?.study.id
  const [priorKeyImages, setPriorKeyImages] = useState<KeyImage[]>([])
  const reloadPriorKeyImages = useCallback(async () => {
    if (!priorStudyId || shareMode) return
    setPriorKeyImages(await listKeyImages(priorStudyId))
  }, [priorStudyId, shareMode])
  useEffect(() => {
    setPriorKeyImages([])
    reloadPriorKeyImages().catch(() => undefined)
  }, [reloadPriorKeyImages])
  const priorPersist = useMemo<Omit<ViewportPersistence, 'seriesDescription'> | null>(() => {
    if (!priorStudyId || shareMode) return null
    return {
      studyId: priorStudyId,
      canEdit,
      canEditOthers: user?.role === 'ADMIN',
      keyImages: priorKeyImages,
      onAddKeyImage: async (req: KeyImageRequest) => { await addKeyImage(priorStudyId, req); await reloadPriorKeyImages() },
      onRemoveKeyImage: async (id: string) => { await deleteKeyImage(priorStudyId, id); await reloadPriorKeyImages() },
    }
  }, [priorStudyId, shareMode, canEdit, user?.role, priorKeyImages, reloadPriorKeyImages])
  const display = useAnnotationsDisplay()
  const [tagsTarget, setTagsTarget] = useState<DicomTagsTarget | null>(null)
  const [sliceWarning, setSliceWarning] = useState(false)
  /** RadiAnt panel ☐ / double-click: the one panel shown full size (others stay loaded, hidden). */
  const [maximizedId, setMaximizedId] = useState<string | null>(null)
  /** Shift+F4 Close all panels: the image area is empty until a series is clicked. */
  const [allClosed, setAllClosed] = useState(false)
  /** Panel header date/time, per panel and series: the image shown when the series opened (RadiAnt). */
  const [paneTimes, setPaneTimes] = useState<Record<string, string>>({})
  /** RadiAnt view toggles (Split screen ▾); like RadiAnt, not remembered across reloads. */
  const [showRail, setShowRail] = useState(true)
  const [showToolbar, setShowToolbar] = useState(true)
  const [distractionFree, setDistractionFree] = useState(false)
  const [tic, setTic] = useState<{ stage: 'error' } | { stage: 'pick'; points: TicPoint[] } | { stage: 'curve'; rows: TicRow[] } | null>(null)
  const [toolsSlot, setToolsSlot] = useState<HTMLElement | null>(null)
  /** Images that arrived after the study was opened (KB note 15 §6). */
  const [newImages, setNewImages] = useState(0)

  // Viewer is a fixed workspace: never let the document scroll (Cornerstone
  // thumbnail temp nodes and other offscreen hosts must not reveal page bg).
  useEffect(() => {
    const html = document.documentElement
    const prevHtml = html.style.overflow
    const prevBody = document.body.style.overflow
    html.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    return () => {
      html.style.overflow = prevHtml
      document.body.style.overflow = prevBody
    }
  }, [])

  const studyPath = useCallback(
    (studyId: string) =>
      shareMode ? `/api/public/shares/me/studies/${studyId}` : `/api/studies/${studyId}`,
    [shareMode],
  )
  const priorsPath = useCallback(
    (studyId: string) =>
      shareMode
        ? `/api/public/shares/me/studies/${studyId}/priors`
        : `/api/studies/${studyId}/priors`,
    [shareMode],
  )
  const loadStudy = useCallback(
    <T,>(path: string) => (shareMode ? shareApi<T>(path) : api<T>(path)),
    [shareMode],
  )

  // Late images (e.g. a contrast series sent after the first one): tell the reader, do not reload under them.
  const openedCount = detail?.study.instanceCount
  useEffect(() => {
    if (!id || shareMode || openedCount == null) return
    setNewImages(0)
    const t = window.setInterval(() => {
      api<StudyDetail>(`/api/studies/${id}`)
        .then((d) => setNewImages(Math.max(0, d.study.instanceCount - openedCount)))
        .catch(() => undefined)
    }, 30000)
    return () => window.clearInterval(t)
  }, [id, shareMode, openedCount])

  useEffect(() => {
    if (!id) return
    let cancelled = false
    loadStudy<StudyDetail>(studyPath(id))
      .then(async (data) => {
        // Pick the image source before any image ID is built (patient shares: cloud only).
        const source: ImageSource = shareMode ? { kind: 'cloud' } : await resolveImageSource(data.study)
        if (cancelled) return
        setImgSource(source)
        setDetail(data)
        const next = buildSlots('1x1', data.series.length)
        setLayout('1x1')
        setSlots(next)
        setActiveSlotId(next[0]?.id ?? 'slot-0')
        // A newly opened study closes the previous study's 3D MPR windows.
        setMprWindows([])
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load study')
      })
    return () => {
      cancelled = true
    }
  }, [id, loadStudy, studyPath, shareMode, sourceAttempt])

  // Hanging protocol: frozen priors in share mode; live priors for staff.
  useEffect(() => {
    if (!id) return
    let cancelled = false
    setPriors([])
    setPriorId(null)
    loadStudy<StudyListItem[]>(priorsPath(id))
      .then((data) => {
        if (cancelled) return
        setPriors(data)
        const auto = defaultPrior(data, detail?.study.modality ?? null)
        if (auto) setPriorId(auto.id)
      })
      .catch(() => {
        /* comparison is optional; never block the read */
      })
    return () => {
      cancelled = true
    }
  }, [id, detail?.study.modality, loadStudy, priorsPath])

  useEffect(() => {
    if (!priorId) {
      setPriorDetail(null)
      return
    }
    let cancelled = false
    loadStudy<StudyDetail>(studyPath(priorId))
      .then(async (data) => {
        const source: ImageSource = shareMode ? { kind: 'cloud' } : await resolveImageSource(data.study)
        if (cancelled) return
        // A prior only on an unreachable hospital server cannot be compared from here.
        setPriorDetail(source.kind === 'unavailable' ? null : data)
      })
      .catch(() => {
        if (!cancelled) setPriorDetail(null)
      })
    return () => {
      cancelled = true
    }
  }, [priorId, loadStudy, studyPath, shareMode])

  /** A prior is open: its series are in the rail and can go into any panel (RadiAnt). */
  const comparing = Boolean(priorId && priorDetail)
  const effectiveLayout: LayoutMode = layout
  /** The study a panel shows: the open prior, or the current study. */
  const studyOf = useCallback((slot: ViewportSlot | undefined): StudyDetail | null => (
    slot?.studyId ? (priorDetail && priorDetail.study.id === slot.studyId ? priorDetail : null) : detail
  ), [detail, priorDetail])
  const studyKeyOf = (d: StudyDetail | null): string | undefined => (d && d !== detail ? d.study.id : undefined)

  // 3D MPR / 3D VR (RadiAnt): a new window for the active panel's series every time (also for the same series).
  const enterMpr = useCallback((kind: 'mpr' | 'vr' = 'mpr') => {
    const slot = slots.find((s) => s.id === activeSlotId)
    const d = studyOf(slot)
    if (!d || !slot || slot.empty) return
    const idx = pickDefaultMprSeriesIdx(d.series, d.study.modality, slot.seriesIdx)
    if (idx < 0) return
    if (mprWindows.length >= MAX_MPR_WINDOWS) { setMprLimit(true); return }
    const series = d.series[idx]
    // RadiAnt: opening MPR on a series whose largest slice gap is more than twice the usual one warns once.
    if (series && isSliceIntervalIrregular(series.instances)) setSliceWarning(true)
    const time = paneTimes[`${slot.id}|${series?.seriesInstanceUid ?? ''}`] ?? ''
    const key = ++mprKeyRef.current
    setMprWindows((w) => [...w, { key, kind, ...(slot.studyId ? { studyId: slot.studyId } : {}), seriesIdx: idx, time, z: key }])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- paneTimes read when opening
  }, [slots, activeSlotId, studyOf, mprWindows.length, paneTimes])
  const closeMprWindow = useCallback((key: number) => setMprWindows((w) => w.filter((x) => x.key !== key)), [])
  const focusMprWindow = useCallback((key: number) => setMprWindows((w) => {
    const top = Math.max(0, ...w.map((x) => x.z))
    return w.map((x) => (x.key === key && x.z !== top ? { ...x, z: top + 1 } : x))
  }), [])

  // RadiAnt keeps the image tools on the toolbar, greyed, while the active panel is empty (Split screen picker,
  // Close all panels). The tools come from the active panel, so the last ones shown are kept as an inert copy.
  const toolsGhostRef = useRef<HTMLElement | null>(null)
  const noActiveImage = allClosed || Boolean(slots.find((s) => s.id === activeSlotId)?.empty)
  useLayoutEffect(() => {
    if (!toolsSlot) return
    const ghost = toolsSlot.querySelector<HTMLElement>(':scope > .tools-ghost')
    const live = [...toolsSlot.children].find((c) => !c.classList.contains('tools-ghost')) as HTMLElement | undefined
    if (live) {
      toolsGhostRef.current = live.cloneNode(true) as HTMLElement
      ghost?.remove()
      return
    }
    if (noActiveImage && !ghost && toolsGhostRef.current) {
      const copy = toolsGhostRef.current.cloneNode(true) as HTMLElement
      copy.classList.add('tools-ghost')
      copy.setAttribute('inert', '')
      copy.setAttribute('aria-hidden', 'true')
      toolsSlot.appendChild(copy)
    }
  })

  /** RadiAnt Split screen picker: columns × rows; series keep their order, new panels are empty, the last is active. */
  const [gridPickerAt, setGridPickerAt] = useState<{ x: number; y: number } | null>(null)
  const splitAnchorRef = useRef<HTMLSpanElement | null>(null)
  const openGridPicker = useCallback(() => {
    const r = splitAnchorRef.current?.querySelector('button')?.getBoundingClientRect()
    setGridPickerAt((cur) => (cur ? null : r ? { x: r.left, y: r.bottom + 2 } : null))
  }, [])
  const pickLayout = useCallback((cols: number, rows: number) => {
    setGridPickerAt(null)
    if (!detail) return
    const r = pickGrid(cols, rows, allClosed ? [] : slotsRef.current)
    setMaximizedId(null)
    setAllClosed(false)
    setLayout(r.layout)
    setSlots(r.slots)
    setActiveSlotId(r.activeId)
  }, [detail, allClosed])

  // Seed / clamp slots when series metadata arrives or shrinks.
  useEffect(() => {
    if (!detail) return
    setSlots((prev) => buildSlots(layout, detail.series.length, prev))
  }, [detail?.series.length, layout, detail])

  const slotsRef = useRef(slots)
  slotsRef.current = slots
  const activeSlot = slots.find((s) => s.id === activeSlotId) ?? slots[0]
  const activeSeriesIdx = activeSlot?.seriesIdx ?? 0
  const activeDetail = studyOf(activeSlot) ?? detail

  const mprEligible = Boolean(
    activeDetail && pickDefaultMprSeriesIdx(activeDetail.series, activeDetail.study.modality) >= 0,
  )

  // Compare = Telerad shortcut for RadiAnt's Ctrl+click on a prior series: current | prior, the prior on the
  // matching series, aligned once by relative position in the stack (Manual sync keeps the offset). After
  // that every panel is a normal panel (any series of either study, any layout). Compare Off: the prior
  // leaves the rail and its panels close.
  const comparedRef = useRef<string | null>(null)
  useEffect(() => {
    if (!detail) return
    const pid = priorDetail?.study.id ?? null
    if (pid === comparedRef.current) return
    comparedRef.current = pid
    setMaximizedId(null)
    setAllClosed(false)
    if (!pid || !priorDetail) {
      const rest = dropStudySlots(slotsRef.current, detail.series.length)
      setSlots(rest)
      setLayout(layoutForCount(rest.length))
      setActiveSlotId((a) => clampActiveId(a, rest))
      return
    }
    const left = slotsRef.current.find((s) => !s.studyId) ?? buildSlots('1x1', detail.series.length)[0]
    const leftSeries = detail.series[left.seriesIdx]
    const matched = Math.max(0, matchPriorSeries(leftSeries, priorDetail.series))
    const leftCount = leftSeries?.instances.length ?? 0
    const priorCount = priorDetail.series[matched]?.instances.length ?? 0
    const frac = leftCount > 1 ? left.instanceIdx / (leftCount - 1) : 0
    const next = compareSlots(slotsRef.current, detail.series.length, pid, matched, priorCount > 1 ? Math.round(frac * (priorCount - 1)) : 0)
    setSlots(next)
    setLayout('1x2')
    setActiveSlotId(next[0].id)
  }, [detail, priorDetail])

  /**
   * Last image shown per pane and series: going back to a series returns to where the reader was
   * (RadiAnt does this; checked 2026-11-27). Unseen series open at the first image.
   */
  const seriesPosRef = useRef(new Map<string, number>())

  const posKey = (slotId: string, studyId: string | undefined, seriesIdx: number, part?: number[]) =>
    `${slotId}|${studyId ?? ''}|${seriesIdx}${part ? `|p${part[0]}` : ''}`

  /** Show a series (of the current study, or of the prior when studyId is given) in a panel. */
  const setSlotSeries = useCallback((slotId: string, seriesIdx: number, studyId?: string) => {
    setSlots((prev) => prev.map((s) => {
      if (s.id !== slotId) return s
      const { wl: _wl, studyId: _old, part: _part, plane: _plane, empty: _empty, ...rest } = s
      void _wl; void _old; void _part; void _plane; void _empty
      return { ...rest, ...(studyId ? { studyId } : {}), seriesIdx, instanceIdx: seriesPosRef.current.get(posKey(slotId, studyId, seriesIdx)) ?? 0 }
    }))
  }, [])

  const setSlotInstance = useCallback((slotId: string, instanceIdx: number) => {
    setSlots((prev) => prev.map((s) => {
      if (s.id !== slotId) return s
      seriesPosRef.current.set(posKey(slotId, s.studyId, s.seriesIdx, s.part), instanceIdx)
      return { ...s, instanceIdx }
    }))
  }, [])

  /** Show a key image (current study) in the active pane, with its window/level. */
  const jumpToKeyImage = useCallback((k: KeyImage) => {
    if (!detail) return
    const seriesIdx = detail.series.findIndex((s) => s.seriesInstanceUid === k.seriesInstanceUid)
    if (seriesIdx < 0) return
    const instanceIdx = Math.max(0, detail.series[seriesIdx].instances.findIndex((i) => i.sopInstanceUid === k.sopInstanceUid))
    if (allClosed) {
      setAllClosed(false)
      setLayout('1x1')
      setSlots([{ id: 'slot-0', seriesIdx, instanceIdx }])
      setActiveSlotId('slot-0')
      return
    }
    const targetId = activeSlot?.id ?? slots[0]?.id ?? 'slot-0'
    const wl = k.windowWidth && k.windowWidth > 0 && k.windowCenter != null
      ? { center: k.windowCenter, width: k.windowWidth, key: `${k.id}:${Date.now()}` }
      : undefined
    setSlots((prev) => prev.map((s) => (s.id === targetId ? { id: s.id, seriesIdx, instanceIdx, ...(wl ? { wl } : {}) } : s)))
    setActiveSlotId(targetId)
  }, [detail, slots, activeSlot, allClosed])

  /** Rail click (RadiAnt): the series goes into the active panel; Ctrl+click opens a new panel. Any study. */
  const onSeriesSelect = useCallback((seriesIdx: number, newPanel = false, studyId?: string) => {
    if (newPanel && !allClosed) {
      // RadiAnt Ctrl+click: the series opens in a new panel (1×1 → 1×2 → 3 → 2×2 → 3 + 2 → 3×2).
      const grown = addSlot(slots, seriesIdx, studyId)
      if (grown) {
        setMaximizedId(null)
        setLayout(layoutForCount(grown.slots.length))
        setSlots(grown.slots)
        setActiveSlotId(grown.activeId)
        return
      }
      // All panels in use: the active panel shows it, like a plain click.
    }
    if (allClosed) {
      // After Close all panels a rail click shows that series in a single panel (RadiAnt).
      setAllClosed(false)
      setLayout('1x1')
      setSlots([{ id: 'slot-0', ...(studyId ? { studyId } : {}), seriesIdx, instanceIdx: 0 }])
      setActiveSlotId('slot-0')
      return
    }
    const targetId = activeSlot?.id ?? slots[0]?.id
    if (!targetId) return
    setSlotSeries(targetId, seriesIdx, studyId)
    setActiveSlotId(targetId)
  }, [detail, priorDetail, activeSlot?.id, slots, setSlotSeries, allClosed])

  // ---------------------------------------------------------------- panels (RadiAnt ☐ / × / Ctrl+F4 / Shift+F4)
  /** Rail drag (RadiAnt): the dropped series replaces the panel's series and the panel becomes active. */
  const dropSeries = useCallback((slotId: string, seriesIdx: number, studyId?: string) => {
    const d = studyId ? (priorDetail?.study.id === studyId ? priorDetail : null) : detail
    if (!d || seriesIdx < 0 || seriesIdx >= d.series.length) return
    setSlotSeries(slotId, seriesIdx, studyId)
    setActiveSlotId(slotId)
  }, [detail, priorDetail, setSlotSeries])

  /** RadiAnt thumbnail tooltip: patient, study, series, series date/time, then how to open in a new panel. */
  const tooltipFor = useCallback((d: StudyDetail) => async (s: SeriesDto): Promise<string> => {
    const when = await seriesDateTime(d, s)
    const name = display.hidePatient ? MASK : (d.study.patientName ?? '').replace(/\^+/g, ' ').trim()
    return [name, d.study.studyDescription ?? '', s.seriesDescription ?? '', when, '',
      'Hold down Ctrl key and click image to open series in new panel.'].join('\n')
  }, [display.hidePatient])
  const currentTooltip = useMemo(() => (detail ? tooltipFor(detail) : undefined), [detail, tooltipFor])
  const priorTooltip = useMemo(() => (priorDetail ? tooltipFor(priorDetail) : undefined), [priorDetail, tooltipFor])

  // ---------------------------------------------------------------- Open multiple series (RadiAnt F4)
  const [openSeriesRows, setOpenSeriesRows] = useState<OpenSeriesRow[] | null>(null)
  const openMultipleSeries = useCallback(() => {
    if (!detail) return
    const studies = railStudyOrder([detail, ...(priorDetail && priorId ? [priorDetail] : [])])
    const pairs = studies.flatMap((d) => d.series.map((s, seriesIdx) => ({ d, s, seriesIdx })))
    const rowOf = ({ d, s, seriesIdx }: (typeof pairs)[number], time: string): OpenSeriesRow => ({
      ...(d !== detail ? { studyId: d.study.id } : {}),
      seriesIdx,
      number: s.seriesNumber != null ? String(s.seriesNumber) : '',
      time,
      modality: s.modality ?? '',
      description: s.seriesDescription ?? '',
      patient: (d.study.patientName ?? '').replace(/\^+/g, ' ').trim(),
    })
    setOpenSeriesRows(pairs.map((p) => rowOf(p, '')))
    // Series date/time from each series' first image header (as the rail tooltip).
    void Promise.all(pairs.map((p) => seriesDateTime(p.d, p.s))).then((times) => {
      setOpenSeriesRows((cur) => (cur ? pairs.map((p, i) => rowOf(p, times[i])) : cur))
    })
  }, [detail, priorDetail, priorId])
  /** RadiAnt Split series (Ctrl+F5) on the active panel; rules in splitSeries.ts. */
  const splitActiveSeries = useCallback(() => {
    if (allClosed) return
    const slot = slots.find((s) => s.id === activeSlotId)
    const series = slotSeriesOf(studyOf(slot), slot)
    if (!slot || !series || slot.plane) return
    const parts = splitParts(series.instances)
    // Indices of the part in the series' own instance list (a split panel shows a part already).
    const toSeries = (p: number[]) => (slot.part ? p.map((i) => slot.part![i]) : p)
    const r = splitSlot(slots, slot.id, parts.map(toSeries), (k) => lowestImage(series.instances, parts[k]) ?? slot.instanceIdx)
    if (!r) return
    setMaximizedId(null)
    setLayout(layoutForCount(r.slots.length))
    setSlots(r.slots)
    setActiveSlotId(r.activeId)
  }, [allClosed, slots, activeSlotId, studyOf])
  // RadiAnt cross reference lines (Ctrl+F12): the active panel's current image plane, drawn in the other panels.
  const panePlanesRef = useRef(new Map<string, ImagePlane | null>())
  const [crossSource, setCrossSource] = useState<ImagePlane | null>(null)
  const activeSlotIdRef = useRef(activeSlotId)
  activeSlotIdRef.current = activeSlotId
  const onPanePlane = useCallback((slotId: string, plane: ImagePlane | null) => {
    panePlanesRef.current.set(slotId, plane)
    if (slotId === activeSlotIdRef.current) setCrossSource(plane)
  }, [])
  useEffect(() => { setCrossSource(panePlanesRef.current.get(activeSlotId) ?? null) }, [activeSlotId])

  /**
   * RadiAnt MPR ▾ Coronal (Ctrl+Alt+1) / Sagittal (Ctrl+Alt+2) / Axial (Ctrl+Alt+3) on the active panel only.
   * Axial goes back to the original images at image 1 (as RadiAnt).
   */
  const activeCanReformat = useMemo(() => {
    const series = slotSeriesOf(activeDetail, activeSlot)
    return Boolean(series && canReformat(series.instances))
  }, [activeDetail, activeSlot])
  const setActivePlane = useCallback((plane: ReformatPlane | null) => {
    if (allClosed || !activeCanReformat) return
    setSlots((prev) => prev.map((s) => {
      if (s.id !== activeSlotId) return s
      const { plane: _old, wl: _wl, ...rest } = s
      void _old; void _wl
      if (!plane) return _old ? { ...rest, instanceIdx: 0 } : s
      return { ...rest, plane }
    }))
  }, [allClosed, activeCanReformat, activeSlotId])
  const openChosenSeries = useCallback((chosen: OpenSeriesRow[]) => {
    setOpenSeriesRows(null)
    const r = slotsForSeries(chosen, slots)
    if (!r) return
    setMaximizedId(null)
    setAllClosed(false)
    setLayout(r.layout)
    setSlots(r.slots)
    setActiveSlotId(r.activeId)
  }, [slots])
  const linuxConsoleKeys = /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)
    ? 'On Linux Ctrl+Alt+F2 / F3 switch the console; use this menu' : undefined
  const closeAllPanels = useCallback(() => {
    setMaximizedId(null)
    setAllClosed(true)
  }, [])
  const closePanel = useCallback((id: string) => {
    if (allClosed) return
    if (slots.length <= 1) { closeAllPanels(); return }
    const next = closeSlot(slots, id, activeSlotId)
    setMaximizedId(null)
    setLayout(layoutForCount(next.slots.length))
    setSlots(next.slots)
    setActiveSlotId(next.activeId)
  }, [allClosed, slots, activeSlotId, closeAllPanels])
  const toggleMaximize = useCallback((id: string) => {
    if (slots.length < 2) return
    setMaximizedId((cur) => (cur === id ? null : id))
    setActiveSlotId(id)
  }, [slots.length])
  useEffect(() => {
    if (maximizedId && !slots.some((s) => s.id === maximizedId)) setMaximizedId(null)
  }, [maximizedId, slots])

  // Header date/time: read once from the image the panel shows (already loaded, never downloaded again).
  const paneTimeKey = (slot: ViewportSlot) => `${slot.id}|${studyOf(slot)?.series[slot.seriesIdx]?.seriesInstanceUid ?? ''}`
  useEffect(() => {
    if (!detail || allClosed) return
    const missing = () => slots.filter((sl) => !sl.empty && paneTimes[paneTimeKey(sl)] === undefined)
    if (!missing().length) return
    const timer = window.setInterval(() => {
      const found: Record<string, string> = {}
      for (const sl of missing()) {
        const imageId = viewportRefs.current[sl.id]?.dicomTagsTarget()?.imageId
        const ds = imageId ? getCachedDataSet(imageId) : null
        // No acquisition/content/series time: RadiAnt shows the study date/time.
        if (ds) found[paneTimeKey(sl)] = formatTicTime(acquisitionDateTime(ds) ?? dicomDateTime(headerText(ds, '00080020'), headerText(ds, '00080030')))
      }
      if (Object.keys(found).length) setPaneTimes((prev) => ({ ...prev, ...found }))
    }, 600)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, slots, paneTimes, allClosed])

  /** ←/→/Home/End in a pane (RadiAnt): previous/next/first/last series of the panel's study, stopping at the ends. */
  const stepSeries = useCallback((slotId: string, step: SeriesStep) => {
    const slot = slots.find((s) => s.id === slotId)
    const d = studyOf(slot)
    if (!d || !slot) return
    const next = seriesStepTarget(slot.seriesIdx, d.series.length, step)
    if (next !== slot.seriesIdx) setSlotSeries(slotId, next, slot.studyId)
  }, [slots, studyOf, setSlotSeries])
  const openPrint = useCallback(() => setPrintOpen(true), [])

  // ---------------------------------------------------------------- series synchronization

  /** Geometry of each visible pane (any study). Recomputed only when a pane's series changes. */
  const paneSeriesKey = !detail || allClosed ? ''
    : slots.map((sl) => `${sl.id}:${sl.studyId ?? ''}:${sl.seriesIdx}:${sl.part ? `${sl.part[0]}+${sl.part.length}` : ''}:${sl.plane ?? ''}`).join('|')
  const syncPanes = useMemo((): { id: string; pane: SyncPane }[] => {
    if (!detail || allClosed) return []
    // A reformatted panel (coronal / sagittal) has no stack geometry: it does not take part in sync.
    return slots.filter((sl) => !sl.plane).flatMap((sl) => {
      const d = studyOf(sl)
      const series = slotSeriesOf(d, sl)
      return d && series ? [{ id: sl.id, pane: syncPaneFromSeries(d.study.studyInstanceUid, d.study.modality, series) }] : []
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on series identity, not on scrolling
  }, [paneSeriesKey, detail, priorDetail])
  const shownSyncMode = displayedMode(sync.mode, syncPanes.map((p) => p.pane))
  const syncBlocked = syncPanes.length < 2

  const syncStateRef = useRef({ sync, syncPanes })
  syncStateRef.current = { sync, syncPanes }
  const handleFor = useCallback((paneId: string): DicomViewportHandle | null | undefined => viewportRefs.current[paneId], [])

  // Last index seen per pane, for Manual (move by the same distance). Reset when a pane changes series:
  // the next scroll aligns it, as in RadiAnt.
  const lastIndexRef = useRef(new Map<string, number>())
  useEffect(() => { lastIndexRef.current.clear() }, [paneSeriesKey])

  const pendingSliceRef = useRef(new Map<string, { from: number; to: number }>())
  const sliceFrameRef = useRef(0)
  useEffect(() => () => { if (sliceFrameRef.current) cancelAnimationFrame(sliceFrameRef.current) }, [])

  /** Apply the latest scroll of each pane once per animation frame (no stutter, no ping-pong). */
  const flushSliceSync = useCallback(() => {
    sliceFrameRef.current = 0
    const { sync: st, syncPanes: panes } = syncStateRef.current
    const pending = pendingSliceRef.current
    pendingSliceRef.current = new Map()
    for (const [sourceId, { from: prev, to: index }] of pending) {
      const last = lastIndexRef.current
      last.set(sourceId, index)
      if (st.mode === 'disabled' || panes.length < 2) continue
      const src = panes.find((p) => p.id === sourceId)
      if (!src) continue
      for (const t of panes) {
        if (t.id === sourceId) continue
        const handle = handleFor(t.id)
        if (!handle) continue
        let target: number | null = null
        if (st.mode === 'auto') {
          if (st.options.slice && sliceLinked(src.pane, t.pane, 'auto')) target = autoSliceTarget(src.pane, index, t.pane)
        } else if (sliceLinked(src.pane, t.pane, 'manual')) {
          const from = last.get(t.id) ?? handle.currentIndex()
          target = manualSliceTarget(src.pane, prev, index, t.pane, from)
        }
        if (target == null) continue
        last.set(t.id, target)
        if (target !== handle.currentIndex()) handle.goToIndex(target)
      }
    }
  }, [handleFor])

  const onSlotProgress = useCallback((sourceId: string, progress: { index: number; previous: number }) => {
    // Several images in one frame: keep where this batch started and where it ended.
    const queued = pendingSliceRef.current.get(sourceId)
    pendingSliceRef.current.set(sourceId, { from: queued ? queued.from : progress.previous, to: progress.index })
    if (!sliceFrameRef.current) sliceFrameRef.current = requestAnimationFrame(flushSliceSync)
  }, [flushSliceSync])

  /** Zoom & pan: same mm per screen pixel and same pan in linked (parallel) panes. */
  const onPaneCamera = useCallback((sourceId: string) => {
    const { sync: st, syncPanes: panes } = syncStateRef.current
    if (st.mode === 'disabled' || !st.options.zoomPan) return
    const src = panes.find((p) => p.id === sourceId)
    const state = handleFor(sourceId)?.cameraState()
    if (!src || !state) return
    for (const t of panes) {
      if (t.id !== sourceId && zoomPanLinked(src.pane, t.pane, st.mode)) handleFor(t.id)?.applyCamera(state)
    }
  }, [handleFor])

  /** Window settings (off by default): panes of the same modality only. */
  const onPaneWindow = useCallback((sourceId: string, w: { center: number; width: number; invert: boolean }) => {
    const { sync: st, syncPanes: panes } = syncStateRef.current
    if (st.mode === 'disabled' || !st.options.window) return
    const src = panes.find((p) => p.id === sourceId)
    if (!src) return
    for (const t of panes) {
      if (t.id !== sourceId && windowLinked(src.pane, t.pane, st.mode)) handleFor(t.id)?.applyWindow(w)
    }
  }, [handleFor])

  const cycleSync = useCallback(() => {
    const panes = syncStateRef.current.syncPanes.map((p) => p.pane)
    if (panes.length < 2) return
    setSync((s) => ({ ...s, mode: nextUsableMode(s.mode, panes) }))
  }, [])
  const toggleSyncOption = useCallback((key: keyof SyncOptions) => {
    setSync((s) => ({ ...s, options: { ...s.options, [key]: !s.options[key] } }))
  }, [])

  // Telerad addition: Compare (current | prior) switches to Manual so both scroll together; the mode
  // the reader had comes back when Compare closes. Saved settings keep the reader's own mode.
  const preCompareModeRef = useRef<SyncMode | null>(null)
  useEffect(() => {
    if (comparing && preCompareModeRef.current == null) {
      preCompareModeRef.current = sync.mode
      setSync((s) => ({ ...s, mode: 'manual' }))
    } else if (!comparing && preCompareModeRef.current != null) {
      const back = preCompareModeRef.current
      preCompareModeRef.current = null
      setSync((s) => ({ ...s, mode: back }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react to Compare opening/closing only
  }, [comparing])
  useEffect(() => {
    const own = preCompareModeRef.current
    saveSyncSettings(own != null ? { ...sync, mode: own } : sync)
  }, [sync])

  // ---------------------------------------------------------------- RadiAnt toolbar (page part)

  const [helpOpen, setHelpOpen] = useState(false)
  const [exportSignal, setExportSignal] = useState(0)
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement))
  const [showLabels, setShowLabels] = useToolbarLabels()
  useEffect(() => {
    const on = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void document.documentElement.requestFullscreen?.().catch(() => {})
  }, [])

  // Distraction free mode (Shift+Alt+Enter): only the images with their overlay text, full screen.
  // RadiAnt leaves it only with Shift+Alt+Enter; a browser also leaves full screen on Esc, and then
  // everything comes back (the toolbar must never stay hidden in a normal window).
  const distractionFreeRef = useRef(distractionFree)
  distractionFreeRef.current = distractionFree
  const toggleDistractionFree = useCallback(() => {
    if (distractionFreeRef.current) {
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
      setDistractionFree(false)
    } else {
      if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {})
      setDistractionFree(true)
    }
  }, [])
  useEffect(() => {
    const on = () => { if (!document.fullscreenElement && distractionFreeRef.current) setDistractionFree(false) }
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  useEffect(() => {
    document.body.classList.toggle('telerad-distraction-free', distractionFree)
    return () => document.body.classList.remove('telerad-distraction-free')
  }, [distractionFree])

  // RadiAnt Annotations ▾: F12, Shift+F12, Alt+F12 for every pane; Ctrl+Alt+T for the active pane's image.
  const showDicomTags = useCallback(() => {
    const handle = viewportRefs.current[activeSlotId]
    const target = handle?.dicomTagsTarget()
    if (target) setTagsTarget(target)
  }, [activeSlotId])
  // RadiAnt Generate time-intensity curve (Ctrl+Shift+E): the ellipse on the image each panel shows,
  // one point per series; fewer than two series → RadiAnt's error.
  const ticBusy = useRef(false)
  const startTimeIntensity = useCallback(async () => {
    if (ticBusy.current) return
    ticBusy.current = true
    try {
      const handles = slotsRef.current.map((sl) => viewportRefs.current[sl.id])
        .filter((h): h is DicomViewportHandle => Boolean(h))
      const points: TicPoint[] = []
      const seen = new Set<string>()
      for (const h of handles) {
        const src = await h.timeIntensitySource().catch(() => null)
        if (!src) continue
        const ds = await loadDataSet(src.imageId).catch(() => null)
        if (!ds) continue
        const pt = pointFromHeader(src, ds)
        const key = `${pt.seriesNumber}|${pt.seriesDescription}|${src.imageId.split('/series/')[1]?.split('/')[0] ?? src.imageId}`
        if (seen.has(key)) continue
        seen.add(key)
        points.push(pt)
      }
      if (points.length < 2) setTic({ stage: 'error' })
      else setTic({ stage: 'pick', points: ticRows(points).map((r) => r.point) })
    } finally {
      ticBusy.current = false
    }
  }, [])
  useEffect(() => {
    const on = () => { void startTimeIntensity() }
    window.addEventListener(TIME_INTENSITY_EVENT, on)
    return () => window.removeEventListener(TIME_INTENSITY_EVENT, on)
  }, [startTimeIntensity])

  const runAnnotationCommand = useCallback((id: ShortcutId) => {
    if (id === 'annot.toggle') toggleAnnotationsDisplay('annotations')
    else if (id === 'annot.crossRef') toggleAnnotationsDisplay('crossRef')
    else if (id === 'annot.hidePatient') toggleAnnotationsDisplay('hidePatient')
    else if (id === 'annot.hideMeasurements') toggleAnnotationsDisplay('hideMeasurements')
    else if (id === 'annot.dicomTags') showDicomTags()
    else if (id === 'measure.timeIntensity') void startTimeIntensity()
    else if (id === 'panel.openMultiple') openMultipleSeries()
    else if (id === 'panel.splitSeries') splitActiveSeries()
    else if (id === 'view.vr3d') { if (activeCanReformat) enterMpr('vr') }
    else if (id === 'mpr.coronal') setActivePlane('coronal')
    else if (id === 'mpr.sagittal') setActivePlane('sagittal')
    else if (id === 'mpr.axial') setActivePlane(null)
    else if (id === 'panel.close') closePanel(activeSlotId)
    else if (id === 'panel.closeAll') closeAllPanels()
  }, [showDicomTags, startTimeIntensity, openMultipleSeries, splitActiveSeries, setActivePlane, enterMpr, activeCanReformat, closePanel, closeAllPanels, activeSlotId])
  const runAnnotationCommandRef = useRef(runAnnotationCommand)
  runAnnotationCommandRef.current = runAnnotationCommand
  const annotationsMenu = (): MenuEntry[] => ANNOTATIONS_MENU.map((id): MenuEntry => {
    if (id === '-') return { kind: 'separator' }
    const sc = getShortcut(id)
    const checked = id === 'annot.toggle' ? display.annotations
      : id === 'annot.crossRef' ? display.crossRef
      : id === 'annot.hidePatient' ? display.hidePatient
        : id === 'annot.hideMeasurements' ? display.hideMeasurements : undefined
    const linux = id === 'annot.dicomTags' && /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)
    return {
      kind: 'item', id, label: sc.label, shortcut: shortcutText(id), checked,
      title: linux ? 'On Ubuntu Ctrl+Alt+T opens a terminal; use this menu entry' : undefined,
      onSelect: () => runAnnotationCommand(id),
    }
  })

  // F8 Worklist, Ctrl+E Export images, F Full screen mode (RadiAnt keys handled for the whole page).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (isPopupMenuOpen() || document.querySelector('[aria-modal="true"]')) return
      const sc = findShortcut(e)
      if (!sc || !PAGE_COMMANDS.has(sc.id)) return
      if (sc.id === 'file.worklist' && shareMode) return
      e.preventDefault() // also keeps F12 from opening the browser's developer tools
      if (sc.id === 'file.worklist') navigate('/worklist')
      else if (sc.id === 'file.export') setExportSignal((n) => n + 1)
      else if (sc.id === 'view.fullscreen') toggleFullscreen()
      else if (sc.id === 'view.seriesBar') setShowRail((v) => !v)
      else if (sc.id === 'view.toolbar') setShowToolbar((v) => !v)
      else if (sc.id === 'view.distractionFree') toggleDistractionFree()
      else runAnnotationCommandRef.current(sc.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, shareMode, toggleFullscreen, toggleDistractionFree])

  if (!detail) {
    return (
      <div className="page">
        {error ? <div className="error">{error}</div> : <p className="muted">Loading study…</p>}
      </div>
    )
  }

  if (imgSource?.kind === 'unavailable') {
    return (
      <ImagesNotHere
        study={detail.study}
        access={imgSource.access}
        onBack={() => navigate(-1)}
        onAvailable={() => setSourceAttempt((n) => n + 1)}
      />
    )
  }

  const study = detail.study
  // Export, print and the MPR volume follow the active panel's study (RadiAnt).
  // Export and print follow the active panel's study (RadiAnt).
  const toolStudy = activeDetail ?? detail
  const exportSeries = slotSeriesOf(activeDetail, activeSlot)
  const exportInstance = exportSeries?.instances?.[activeSlot?.instanceIdx ?? 0] ?? exportSeries?.instances?.[0]
  const railStudies = railStudyOrder([detail, ...(priorDetail && priorId ? [priorDetail] : [])])

  return (
    <ViewerToolsSlotContext.Provider value={toolsSlot}>
      <div className={`viewer-shell${showRail ? '' : ' hide-rail'}${showToolbar ? '' : ' hide-toolbar'}${distractionFree ? ' distraction-free' : ''}`}>
        <MeasurementUndoToast />
        {newImages > 0 && (
          <div className="new-images-notice" role="status">
            New images added to this study ({newImages} more).
            <button type="button" className="btn btn-small" onClick={() => window.location.reload()}>
              Reload to see them
            </button>
          </div>
        )}
        <div className="viewer-topstrip">
          <div className="viewer-topstrip-row">
            <div className="viewer-topstrip-id">
              <strong>{display.hidePatient ? MASK : study.patientName || 'Unknown patient'}</strong>
              {!shareMode && <OrderFlags study={study} />}
              <span className="muted">MRN {display.hidePatient ? MASK : study.patientMrn || '—'}</span>
              <span className="mono muted">{display.hidePatient ? MASK : study.accessionNumber || '—'}</span>
              <span className="muted">{study.modality || '—'}</span>
            </div>
            <div className="viewer-topstrip-meta">
              {!shareMode && (
                <span className={`badge ${study.priority === 'STAT' ? 'stat' : ''}`}>{study.priority}</span>
              )}
              {!shareMode && <span className="badge">{study.status}</span>}
              {!shareMode && study.slaDueAt && (
                <span className={`badge ${study.slaOverdue ? 'breached' : ''}`}>
                  {study.slaOverdue ? 'SLA Breached' : `Due ${new Date(study.slaDueAt).toLocaleString()}`}
                </span>
              )}
              {detail.report?.status === 'SIGNED' && <span className="badge">Report signed</span>}
              {!shareMode && imgSource && (
                <span
                  className={`badge source-badge ${imgSource.kind}`}
                  title={imgSource.kind === 'hospital'
                    ? 'Images load from the hospital server over the hospital network'
                    : 'Images load from the cloud'}
                >
                  {imgSource.kind === 'hospital' ? 'Hospital server' : 'Cloud'}
                </span>
              )}
              {shareMode && <span className="badge">Shared study</span>}
            </div>

            {priors.length > 0 && (
              <div className="viewer-compare">
                <label className="viewer-compare-pick">
                  <span>Compare</span>
                  <select
                    value={priorId ?? ''}
                    onChange={(e) => setPriorId(e.target.value || null)}
                  >
                    <option value="">Off</option>
                    {priors.map((p) => (
                      <option key={p.id} value={p.id}>
                        {formatStudyDate(p.studyDate)} · {p.modality || '—'}
                        {p.studyDescription ? ` · ${p.studyDescription}` : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <div className="viewer-topstrip-actions">
              {!shareMode && (
                <PatientSharePanel
                  studyId={study.id}
                  patientLabel={study.patientName || study.accessionNumber || study.id}
                  compact
                />
              )}
              {shareMode && detail.report?.hasPdf && (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={async () => {
                    try {
                      const blob = await shareBlob(`/api/public/shares/me/studies/${study.id}/report.pdf`)
                      const a = document.createElement('a')
                      a.href = URL.createObjectURL(blob)
                      a.download = `report-${study.id}.pdf`
                      a.click()
                    } catch {
                      /* ignore */
                    }
                  }}
                >
                  Report PDF
                </button>
              )}
              {shareMode ? (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => {
                    clearShareToken()
                    navigate(shareLinkToken ? `/s/${shareLinkToken}` : '/')
                  }}
                >
                  Lock again
                </button>
              ) : (
                <>
                  <a
                    className="btn"
                    href={`/studies/${id}/report`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Report
                  </a>
                </>
              )}
            </div>
          </div>
          {/* Active stack viewport portals its tools here — never over the image. */}
          <div className="viewer-toolbar" role="toolbar" aria-label="Viewer toolbar">
            {!shareMode && (
              <ToolButton icon={IconWorklist} label="Worklist" shortcut={shortcutText('file.worklist')} onClick={() => navigate('/worklist')} />
            )}
            <ViewerExportMenu
              studyId={toolStudy.study.id}
              patientLabel={toolStudy.study.patientName || toolStudy.study.accessionNumber || toolStudy.study.id}
              seriesInstanceUid={exportSeries?.seriesInstanceUid ?? null}
              sopInstanceUid={exportInstance?.sopInstanceUid ?? null}
              allowDicom={!shareMode}
              openSignal={exportSignal}
            />
            <ToolButton icon={IconPrint} label="Print" shortcut={shortcutText('file.print')} onClick={() => setPrintOpen(true)} />
            <ToolbarSeparator />
            {/* RadiAnt: the icon opens the 5 × 5 picker, ▾ the menu (no layout entries in RadiAnt's menu). */}
            <span ref={splitAnchorRef} className="tb-anchor">
            <ToolButton
              icon={IconLayout2x2}
              label="Split screen"
              shortLabel="Layout"
              title="Split screen"
              pressed={Boolean(gridPickerAt)}
              onClick={openGridPicker}
              menu={(): MenuEntry[] => [
                { kind: 'item', id: 'open-multiple', label: 'Open multiple series', shortcut: shortcutText('panel.openMultiple'), onSelect: openMultipleSeries },
                { kind: 'item', id: 'split-series', label: 'Split series', shortcut: shortcutText('panel.splitSeries'), disabled: allClosed, onSelect: splitActiveSeries },
                { kind: 'separator' },
                { kind: 'item', id: 'panel-close', label: 'Close active panel', shortcut: shortcutText('panel.close'), disabled: allClosed, onSelect: () => closePanel(activeSlotId) },
                { kind: 'item', id: 'panel-close-all', label: 'Close all panels', shortcut: shortcutText('panel.closeAll'), disabled: allClosed, onSelect: closeAllPanels },
                { kind: 'separator' },
                { kind: 'item', id: 'series-bar', label: 'Series preview bar', shortcut: shortcutText('view.seriesBar'), checked: showRail, title: linuxConsoleKeys, onSelect: () => setShowRail((v) => !v) },
                { kind: 'item', id: 'toolbar', label: 'Toolbar and statusbar', shortcut: shortcutText('view.toolbar'), checked: showToolbar, title: linuxConsoleKeys, onSelect: () => setShowToolbar((v) => !v) },
                { kind: 'separator' },
                { kind: 'item', id: 'fullscreen', label: 'Full screen mode', shortcut: shortcutText('view.fullscreen'), checked: isFullscreen, onSelect: toggleFullscreen },
                { kind: 'item', id: 'distraction-free', label: 'Distraction free mode', shortcut: shortcutText('view.distractionFree'), checked: distractionFree, onSelect: toggleDistractionFree },
              ]}
              menuLabel="Split screen"
            />
            </span>
            {gridPickerAt && <GridPicker anchor={gridPickerAt} onPick={pickLayout} onClose={() => setGridPickerAt(null)} />}
            <SeriesSyncControl
              shownMode={shownSyncMode}
              options={sync.options}
              blocked={syncBlocked}
              onCycle={cycleSync}
              onToggleOption={toggleSyncOption}
            />
            <ToolButton
              icon={IconAnnotations}
              label="Toggle annotations"
              shortcut={shortcutText('annot.toggle')}
              shortLabel="Annotations"
              pressed={display.annotations}
              onClick={() => toggleAnnotationsDisplay('annotations')}
              menu={annotationsMenu}
              menuLabel="Annotations"
            />
            <ToolbarSeparator />
            {/* Active stack viewport portals its tools here (Browse … Transformations, Cine). */}
            <div ref={setToolsSlot} className="viewer-chrome-tools" />
            {mprEligible && (
              <ToolButton
                icon={IconMpr}
                label="Multiplanar Reconstructions"
                shortLabel="MPR"
                // RadiAnt greys the button for a series that is not a volume (e.g. a Topogram).
                disabled={!activeCanReformat}
                onClick={() => enterMpr('mpr')}
                menu={(): MenuEntry[] => {
                  const plane = activeSlot?.plane ?? null
                  const off = allClosed || !activeCanReformat
                  return [
                    { kind: 'item', id: 'mpr-3d', label: '3D MPR', disabled: !activeCanReformat, onSelect: () => enterMpr('mpr') },
                    { kind: 'separator' },
                    { kind: 'item', id: 'mpr-coronal', label: 'Coronal', shortcut: shortcutText('mpr.coronal'), checked: !off && plane === 'coronal', disabled: off, onSelect: () => setActivePlane('coronal') },
                    { kind: 'item', id: 'mpr-sagittal', label: 'Sagittal', shortcut: shortcutText('mpr.sagittal'), checked: !off && plane === 'sagittal', disabled: off, onSelect: () => setActivePlane('sagittal') },
                    { kind: 'item', id: 'mpr-axial', label: 'Axial', shortcut: shortcutText('mpr.axial'), checked: !off && !plane, disabled: off, onSelect: () => setActivePlane(null) },
                  ]
                }}
                menuLabel="Multiplanar Reconstructions"
              />
            )}
            {mprEligible && (
              <ToolButton
                icon={IconVolume3d}
                label="3D Volume Rendering"
                shortcut={shortcutText('view.vr3d')}
                shortLabel="3D"
                // RadiAnt greys it for a series that is not a volume (X-ray, Topogram).
                disabled={!activeCanReformat}
                onClick={() => enterMpr('vr')}
              />
            )}
            <ToolbarSeparator />
            <ToolButton
              icon={IconHelp}
              label="Online help"
              shortcut={shortcutText('help.online')}
              shortLabel="Help"
              onClick={() => setHelpOpen(true)}
              menu={(): MenuEntry[] => [
                { kind: 'item', id: 'help-online', label: 'Online help', shortcut: shortcutText('help.online'), onSelect: () => setHelpOpen(true) },
                { kind: 'item', id: 'help-keys', label: 'Keyboard shortcuts', shortcut: shortcutText('help.shortcuts'), telerad: true, onSelect: () => setHelpOpen(true) },
                { kind: 'separator' },
                { kind: 'item', id: 'help-labels', label: 'Show button labels', telerad: true, checked: showLabels, onSelect: () => setShowLabels(!showLabels) },
                { kind: 'item', id: 'help-mouse', label: 'Reset mouse buttons', telerad: true, onSelect: resetMouseButtons },
              ]}
              menuLabel="Online help"
            />
            <span className="tb-spacer" />
            <ToolButton
              icon={IconFullscreen}
              label="Full screen mode"
              shortcut={shortcutText('view.fullscreen')}
              shortLabel="Full screen"
              pressed={isFullscreen}
              onClick={toggleFullscreen}
            />
          </div>
          {helpOpen && <ShortcutSheet onClose={() => setHelpOpen(false)} />}
        </div>
        {sliceWarning && (
          <MessageDialog heading="Warning" text={SLICE_INTERVAL_WARNING} onClose={() => setSliceWarning(false)} />
        )}
        {tic?.stage === 'error' && <TicErrorDialog onClose={() => setTic(null)} />}
        {tic?.stage === 'pick' && (
          <TicPickerDialog
            points={tic.points}
            hidePatient={display.hidePatient}
            onOk={(sel) => setTic({ stage: 'curve', rows: ticRows(sel) })}
            onCancel={() => setTic(null)}
          />
        )}
        {tic?.stage === 'curve' && <TicCurveWindow rows={tic.rows} onClose={() => setTic(null)} />}
        {openSeriesRows && (
          <OpenMultipleSeriesDialog
            rows={openSeriesRows}
            hidePatient={display.hidePatient}
            onOk={openChosenSeries}
            onCancel={() => setOpenSeriesRows(null)}
          />
        )}
        {tagsTarget && (
          <DicomTagsWindow target={tagsTarget} allowDownload={!shareMode} onClose={() => setTagsTarget(null)} />
        )}

        <div className="viewer-layout">
          {!showToolbar && !distractionFree && (
            // Ctrl+Alt+F3 never reaches a browser on Linux: pointing at the top edge offers the toolbar back.
            <div className="toolbar-reveal">
              <button type="button" className="btn btn-small" onClick={() => setShowToolbar(true)}>Show toolbar</button>
            </div>
          )}
          <aside className="viewer-series" aria-label="Series">
            {!shareMode && keyImages.length > 0 && (
              <>
                <p className="viewer-series-label">Key images · {keyImages.length}</p>
                <div className="key-image-rail">
                  {keyImages.map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      className="key-image-card"
                      onClick={() => jumpToKeyImage(k)}
                      title={`${k.location ?? 'Key image'}${k.createdByName ? ` · ${k.createdByName}` : ''}`}
                    >
                      {keyThumbs[k.id]
                        ? <img src={keyThumbs[k.id]} alt="" />
                        : <span className="key-image-placeholder">★</span>}
                      <span className="key-image-caption">{k.location ?? 'Key image'}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {/* RadiAnt series bar: the patient, then each study (older first) with its series. */}
            <p className="rail-patient">
              {display.hidePatient ? MASK : (study.patientName || 'Unknown patient').replace(/\^+/g, ' ').trim()}
            </p>
            {railStudies.map((d) => {
              const key = studyKeyOf(d)
              const shown = allClosed ? null
                  : (activeSlot?.studyId === key ? activeSeriesIdx : null)
              return (
                <div key={d.study.id} className="rail-study-block">
                  <StudyRailHeader detail={d} prior={Boolean(key)} />
                  <SeriesRail
                    studyId={key}
                    studyUid={d.study.studyInstanceUid}
                    series={d.series}
                    activeIdx={shown}
                    onSelect={(idx, newPanel) => onSeriesSelect(idx, newPanel, key)}
                    draggable
                    tooltip={key ? priorTooltip : currentTooltip}
                  />
                </div>
              )
            })}
          </aside>

          {allClosed ? (
            // Shift+F4: nothing open; a click on a series in the rail opens it (RadiAnt shows a black area).
            <div className="viewer-panes viewer-panes-empty" aria-label="No panel open" />
          ) : (
            <div className={`viewer-panes ${layoutClassName(maximizedId ? '1x1' : effectiveLayout)}`} style={maximizedId ? undefined : layoutGridStyle(effectiveLayout) as React.CSSProperties}>
              {slots.map((slot, slotIndex) => {
                const slotDetail = studyOf(slot)
                if (!slotDetail) return null
                // Rows with fewer panels (RadiAnt: 4 + 4 + 2 …): those panels are wider.
                const span = maximizedId || !layoutGridStyle(effectiveLayout) ? undefined : panelSpan(effectiveLayout, slotIndex)
                if (slot.empty) {
                  // RadiAnt: an empty panel is black, its header has ☐ / × only; a rail click or drop fills it.
                  return (
                    <ViewportPane
                      key={slot.id}
                      title=""
                      span={span}
                      active={slot.id === activeSlotId}
                      hidden={Boolean(maximizedId && maximizedId !== slot.id)}
                      maximized={maximizedId === slot.id}
                      canMaximize={slots.length > 1}
                      onActivate={() => setActiveSlotId(slot.id)}
                      onToggleMaximize={() => toggleMaximize(slot.id)}
                      onClose={() => closePanel(slot.id)}
                      onDropSeries={(idx, sid) => dropSeries(slot.id, idx, sid)}
                    >
                      <div className="viewport viewport-empty" aria-label="Empty panel" />
                    </ViewportPane>
                  )
                }
                const series = slotDetail.series[slot.seriesIdx]
                const isActive = slot.id === activeSlotId
                const hidden = Boolean(maximizedId && maximizedId !== slot.id)
                return (
                  <ViewportPane
                    key={slot.id}
                    span={span}
                    title={panelHeaderText(
                      display.hidePatient ? MASK : slotDetail.study.patientName,
                      paneTimes[paneTimeKey(slot)] ?? null,
                      series?.seriesDescription || (series ? `Series ${series.seriesNumber ?? slot.seriesIdx + 1}` : ''),
                    )}
                    active={isActive}
                    hidden={hidden}
                    maximized={maximizedId === slot.id}
                    canMaximize={slots.length > 1}
                    onActivate={() => setActiveSlotId(slot.id)}
                    onToggleMaximize={() => toggleMaximize(slot.id)}
                    onClose={() => closePanel(slot.id)}
                    onDropSeries={(idx, sid) => dropSeries(slot.id, idx, sid)}
                  >
                    <SlotViewport
                      detail={slotDetail}
                      slot={slot}
                      active={isActive}
                      showToolbar={isActive}
                      viewportRef={(handle) => { viewportRefs.current[slot.id] = handle }}
                      onInstanceChange={(idx) => setSlotInstance(slot.id, idx)}
                      onProgress={(progress) => onSlotProgress(slot.id, progress)}
                      persist={slot.studyId ? priorPersist : persistBase}
                      onSeriesStep={(step) => stepSeries(slot.id, step)}
                      onPrint={openPrint}
                      onCameraChange={() => onPaneCamera(slot.id)}
                      onWindowChange={(w) => onPaneWindow(slot.id, w)}
                      onToggleSync={cycleSync}
                      crossRef={display.crossRef && !isActive && !maximizedId ? crossSource : null}
                      onPlane={(plane) => onPanePlane(slot.id, plane)}
                    />
                  </ViewportPane>
                )
              })}
            </div>
          )}
        </div>
      </div>
      {/* RadiAnt 3D MPR windows: over the reading layout, which keeps working underneath. */}
      {mprWindows.map((w, n) => {
        const d = w.studyId ? (priorDetail?.study.id === w.studyId ? priorDetail : null) : detail
        const series = d?.series[w.seriesIdx]
        if (!d || !series) return null
        const minimized = mprWindows.slice(0, n).length
        const winTitle = mprWindowTitle(display.hidePatient ? MASK : d.study.patientName ?? '', w.time, series.seriesDescription || `Series ${series.seriesNumber ?? w.seriesIdx + 1}`, w.kind === 'vr' ? '3D VR' : '3D MPR')
        return (
          <MprWindow
            key={w.key}
            title={winTitle}
            size={w.kind === 'vr' ? VR_WINDOW_SIZE : undefined}
            index={n}
            // 51–53 by focus order: below the tags / curve windows (55), menus (60) and dialogs (70).
            z={50 + 1 + [...mprWindows].sort((a, b) => a.z - b.z).findIndex((x) => x.key === w.key)}
            minimizedSlot={minimized}
            onFocus={() => focusMprWindow(w.key)}
            onClose={() => closeMprWindow(w.key)}
          >
            {w.kind === 'vr' ? (
              <VrViewer
                studyUid={d.study.studyInstanceUid}
                seriesUid={series.seriesInstanceUid}
                instances={series.instances.map((i) => ({
                  sopUid: i.sopInstanceUid,
                  numberOfFrames: i.numberOfFrames,
                  imagePositionPatient: i.imagePositionPatient,
                  imageOrientationPatient: i.imageOrientationPatient,
                }))}
                title={winTitle}
                onPrint={(canvas) => setPrintVr({ study: d.study, tiles: [{ label: winTitle, canvas }] })}
              />
            ) : (
            <MprViewer
              studyUid={d.study.studyInstanceUid}
              seriesUid={series.seriesInstanceUid}
              instances={series.instances.map((i) => ({
                sopUid: i.sopInstanceUid,
                numberOfFrames: i.numberOfFrames,
                imagePositionPatient: i.imagePositionPatient,
                imageOrientationPatient: i.imageOrientationPatient,
              }))}
              modality={series.modality || d.study.modality}
              title={winTitle}
              onPrint={(canvas) => setPrintVr({ study: d.study, tiles: [{ label: winTitle, canvas }] })}
              studyId={d.study.id}
            />
            )}
          </MprWindow>
        )
      })}
      {mprLimit && (
        <MessageDialog
          heading="3D MPR"
          text={`Telerad keeps at most ${MAX_MPR_WINDOWS} 3D MPR / 3D VR windows open (each holds the whole volume in memory). Close one to open another.`}
          onClose={() => setMprLimit(false)}
        />
      )}
      <PrintPreviewModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        study={toolStudy.study}
      />
      {printVr && (
        <PrintPreviewModal open onClose={() => setPrintVr(null)} study={printVr.study} tiles={printVr.tiles} />
      )}
    </ViewerToolsSlotContext.Provider>
  )
}

function ViewportPane({
  title,
  span,
  active,
  hidden = false,
  maximized = false,
  canMaximize = false,
  onActivate,
  onToggleMaximize,
  onClose,
  onDropSeries,
  children,
}: {
  /** RadiAnt panel header: "<patient> - <date time> - <series>", with ☐ and ×. */
  title: string
  /** Grid columns this panel spans (a row with fewer panels has wider ones). */
  span?: number
  active: boolean
  hidden?: boolean
  maximized?: boolean
  canMaximize?: boolean
  onActivate: () => void
  onToggleMaximize?: () => void
  onClose?: () => void
  onDropSeries?: (seriesIdx: number, studyId?: string) => void
  children: ReactNode
}) {
  const [dropping, setDropping] = useState(false)
  const accepts = (e: React.DragEvent) => Boolean(onDropSeries) && e.dataTransfer.types.includes(SERIES_DRAG_TYPE)
  return (
    <section
      className={`viewer-pane radiant ${active ? 'active' : ''}${dropping ? ' drop-target' : ''}`}
      style={hidden ? { display: 'none' } : span && span > 1 ? { gridColumn: `span ${span}` } : undefined}
      onMouseDown={onActivate}
      onDragEnter={(e) => { if (accepts(e)) { e.preventDefault(); setDropping(true) } }}
      onDragOver={(e) => { if (accepts(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false) }}
      onDrop={(e) => {
        setDropping(false)
        if (!accepts(e)) return
        e.preventDefault()
        const dragged = decodeSeriesDrag(e.dataTransfer.getData(SERIES_DRAG_TYPE))
        if (dragged) onDropSeries?.(dragged.seriesIdx, dragged.studyId)
      }}
      onDoubleClick={(e) => {
        // RadiAnt: double-click on the image or the header maximises / restores (not while drawing).
        if (!onToggleMaximize || !canMaximize) return
        if ((e.target as HTMLElement).closest('button, .viewport-tools, .popup-menu')) return
        if (toolsState.isInteractingWithTool) return
        onToggleMaximize()
      }}
    >
      <header className="viewer-pane-label viewer-pane-header" title={title}>
        <span className="viewer-pane-title">{title}</span>
        {canMaximize && (
          <button
            type="button"
            className="viewer-pane-btn"
            aria-label={maximized ? 'Restore' : 'Maximize'}
            title={maximized ? 'Restore' : 'Maximize'}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={onToggleMaximize}
          >
            {maximized ? (
              <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="3.5" width="7" height="7" /><path d="M3.5 3.5V1.5h7v7h-2" /></svg>
            ) : (
              <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" /></svg>
            )}
          </button>
        )}
        <button
          type="button"
          className="viewer-pane-btn"
          aria-label="Close panel"
          title="Close panel"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={onClose}
        >
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" /></svg>
        </button>
      </header>
      {children}
    </section>
  )
}

function SlotViewport({
  detail,
  slot,
  active,
  showToolbar,
  viewportRef,
  onInstanceChange,
  onProgress,
  persist,
  onSeriesStep,
  onPrint,
  onCameraChange,
  onWindowChange,
  onToggleSync,
  crossRef = null,
  onPlane,
}: {
  detail: StudyDetail
  slot: ViewportSlot
  persist: Omit<ViewportPersistence, 'seriesDescription'> | null
  active: boolean
  showToolbar: boolean
  viewportRef: Ref<DicomViewportHandle>
  onInstanceChange: (idx: number) => void
  onProgress: (progress: { fraction: number; positionMm: number | null; index: number; previous: number }) => void
  onSeriesStep: (step: SeriesStep) => void
  onPrint: () => void
  onCameraChange: () => void
  onWindowChange: (w: { center: number; width: number; invert: boolean }) => void
  onToggleSync: () => void
  crossRef?: ImagePlane | null
  onPlane?: (plane: ImagePlane | null) => void
}) {
  const study = detail.study
  const series = slotSeriesOf(detail, slot)
  const instance = series?.instances?.[slot.instanceIdx]
  const instances = useMemo(
    () => (series?.instances || []).map((i) => ({
      sopUid: i.sopInstanceUid,
      numberOfFrames: i.numberOfFrames,
      rows: i.rows,
      columns: i.columns,
      transferSyntaxUid: i.transferSyntaxUid,
      imagePositionPatient: i.imagePositionPatient,
      imageOrientationPatient: i.imageOrientationPatient,
    })),
    [series],
  )

  if (!series || !instance) {
    return (
      <div className="viewport">
        <div className="muted" style={{ color: '#94a3b8' }}>No frame available</div>
      </div>
    )
  }

  if (slot.plane) {
    return (
      <ReformatViewport
        key={slot.plane}
        studyUid={study.studyInstanceUid}
        seriesUid={series.seriesInstanceUid}
        instances={instances}
        plane={slot.plane}
        active={active}
        showToolbar={showToolbar}
        onSeriesStep={onSeriesStep}
        crossRef={crossRef}
        onPlane={onPlane}
      />
    )
  }

  return (
    <DicomViewport
      ref={viewportRef}
      studyUid={study.studyInstanceUid}
      seriesUid={series.seriesInstanceUid}
      instances={instances}
      instanceIndex={slot.instanceIdx}
      cineRate={instance.cineRate}
      frameTime={instance.frameTime}
      modality={series.modality || study.modality}
      onInstanceChange={onInstanceChange}
      onProgress={onProgress}
      active={active}
      showToolbar={showToolbar}
      persist={persist ? { ...persist, seriesDescription: series.seriesDescription } : null}
      windowOverride={slot.wl ?? null}
      onSeriesStep={onSeriesStep}
      onPrint={onPrint}
      onCameraChange={onCameraChange}
      onWindowChange={onWindowChange}
      onToggleSync={onToggleSync}
      crossRef={crossRef}
      onPlane={onPlane}
    />
  )
}
