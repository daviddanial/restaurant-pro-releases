import { OrderFlags } from '../components/OrderFlags'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { seriesStepTarget, type SeriesStep } from '../viewerShortcuts'
import {
  autoSliceTarget,
  displayedMode,
  loadSyncSettings,
  manualSliceTarget,
  nextMode,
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
import {
  IconAnnotations,
  IconFullscreen,
  IconHelp,
  IconLayout1x1,
  IconLayout1x2,
  IconLayout2x2,
  IconMpr,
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
import { PatientSharePanel } from '../components/PatientSharePanel'
import { PrintPreviewModal } from '../components/PrintPreviewModal'
import { SeriesThumbnail } from '../components/SeriesThumbnail'
import { ViewerExportMenu } from '../components/ViewerExportMenu'
import { clearShareToken, shareApi, shareBlob } from '../shareApi'
import { resolveImageSource, type ImageSource } from '../imageSource'
import { pickDefaultMprSeriesIdx, seriesSupportsMpr } from '../mprEligibility'
import { defaultPrior, formatInterval, formatStudyDate, matchPriorSeries } from '../priors'
import type { SeriesDto, StudyDetail, StudyListItem } from '../types'
import {
  LAYOUT_OPTIONS,
  buildSlots,
  clampActiveId,
  addSlot,
  closeSlot,
  layoutClassName,
  layoutForCount,
  panelHeaderText,
  type LayoutMode,
  type ViewportSlot,
} from '../viewportLayout'
import { ViewerToolsSlotContext } from '../viewerToolsSlot'

type SeriesRailProps = {
  studyUid: string
  series: SeriesDto[]
  activeIdx: number | null
  /** newPanel: Ctrl+click (RadiAnt) opens the series in a new panel. */
  onSelect: (idx: number, newPanel?: boolean) => void
  /** Thumbnails can be dragged onto a panel (current study, normal layout). */
  draggable?: boolean
  /** RadiAnt thumbnail tooltip; built when the pointer enters a thumbnail. */
  tooltip?: (s: SeriesDto) => Promise<string>
}

/** Drag data type for a series index dragged from the rail. */
const SERIES_DRAG_TYPE = 'application/x-telerad-series'

function SeriesRail({ studyUid, series, activeIdx, onSelect, draggable = false, tooltip }: SeriesRailProps) {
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
              e.dataTransfer.setData(SERIES_DRAG_TYPE, String(idx))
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
  const [mprMode, setMprMode] = useState(false)
  const [linkViews, setLinkViews] = useState(true)
  const [mprSeriesIdx, setMprSeriesIdx] = useState(0)
  const [printOpen, setPrintOpen] = useState(false)

  const [priors, setPriors] = useState<StudyListItem[]>([])
  const [priorId, setPriorId] = useState<string | null>(null)
  const [priorDetail, setPriorDetail] = useState<StudyDetail | null>(null)
  const [priorSeriesIdx, setPriorSeriesIdx] = useState(0)
  const [priorInstanceIdx, setPriorInstanceIdx] = useState(0)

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
  const priorViewport = useRef<DicomViewportHandle>(null)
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
  /** Series MPR was last opened on (warn once per opening; StrictMode runs effects twice). */
  const sliceWarnedRef = useRef<string | null>(null)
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
        setMprMode(false)
        setMprSeriesIdx(pickDefaultMprSeriesIdx(data.series, data.study.modality))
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
    setPriorSeriesIdx(0)
    setPriorInstanceIdx(0)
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

  const comparing = Boolean(priorId && priorDetail) && !mprMode
  // Prior compare always uses a dedicated 1×2 (current | prior). Same-study multi
  // layouts apply only when Compare is Off. MPR replaces the stack grid entirely.
  const effectiveLayout: LayoutMode = comparing ? '1x2' : layout

  const enterMpr = useCallback(() => {
    if (!detail) return
    const preferred = slots.find((s) => s.id === activeSlotId)?.seriesIdx
    const idx = pickDefaultMprSeriesIdx(detail.series, detail.study.modality, preferred)
    if (idx < 0) return
    setPriorId(null)
    setMprSeriesIdx(idx)
    setMprMode(true)
  }, [detail, slots, activeSlotId])

  const exitMpr = useCallback(() => {
    setMprMode(false)
  }, [])

  const applyLayout = useCallback((next: LayoutMode) => {
    if (!detail || mprMode) return
    setMaximizedId(null)
    setAllClosed(false)
    setLayout(next)
    setSlots((prev) => {
      const built = buildSlots(next, detail.series.length, prev)
      setActiveSlotId((id) => clampActiveId(id, built))
      return built
    })
  }, [detail, mprMode])

  // Seed / clamp slots when series metadata arrives or shrinks.
  useEffect(() => {
    if (!detail || comparing || mprMode) return
    setSlots((prev) => buildSlots(layout, detail.series.length, prev))
  }, [detail?.series.length, layout, comparing, detail, mprMode])

  const slotsRef = useRef(slots)
  slotsRef.current = slots
  const activeSlot = slots.find((s) => s.id === activeSlotId) ?? slots[0]
  const activeSeriesIdx = activeSlot?.seriesIdx ?? 0
  const mprSeries = detail?.series?.[mprSeriesIdx]

  // RadiAnt: opening 3D MPR (and 3D VR, our MPR's 4th pane) on a series whose largest slice gap is more
  // than twice the usual one shows "The slice interval is not regular…" once; no badge afterwards.
  useEffect(() => {
    if (!mprMode || !mprSeries) { sliceWarnedRef.current = null; return }
    const key = mprSeries.seriesInstanceUid
    if (sliceWarnedRef.current === key) return
    sliceWarnedRef.current = key
    if (isSliceIntervalIrregular(mprSeries.instances)) setSliceWarning(true)
  }, [mprMode, mprSeries])

  const mprEligible = Boolean(
    detail && pickDefaultMprSeriesIdx(detail.series, detail.study.modality) >= 0,
  )

  // Pair prior series to the series shown in the left (first) slot while comparing.
  const compareSeriesIdx = comparing ? (slots[0]?.seriesIdx ?? 0) : activeSeriesIdx
  const compareSeries = detail?.series?.[compareSeriesIdx]

  useEffect(() => {
    if (!priorDetail || !compareSeries) return
    const matched = matchPriorSeries(compareSeries, priorDetail.series)
    if (matched < 0) return
    setPriorSeriesIdx(matched)
    // Align the prior once by relative position in the stack (Telerad); Manual sync keeps it.
    const left = slotsRef.current[0]
    const leftCount = compareSeries.instances.length
    const priorCount = priorDetail.series[matched]?.instances.length ?? 0
    const frac = left && leftCount > 1 ? left.instanceIdx / (leftCount - 1) : 0
    setPriorInstanceIdx(priorCount > 1 ? Math.round(frac * (priorCount - 1)) : 0)
  }, [compareSeries, priorDetail])

  /**
   * Last image shown per pane and series: going back to a series returns to where the reader was
   * (RadiAnt does this; checked 2026-11-27). Unseen series open at the first image.
   */
  const seriesPosRef = useRef(new Map<string, number>())

  const setSlotSeries = useCallback((slotId: string, seriesIdx: number) => {
    setSlots((prev) => prev.map((s) => (
      s.id === slotId ? { ...s, seriesIdx, instanceIdx: seriesPosRef.current.get(`${slotId}|${seriesIdx}`) ?? 0 } : s
    )))
  }, [])

  const setSlotInstance = useCallback((slotId: string, instanceIdx: number) => {
    setSlots((prev) => prev.map((s) => {
      if (s.id !== slotId) return s
      seriesPosRef.current.set(`${slotId}|${s.seriesIdx}`, instanceIdx)
      return { ...s, instanceIdx }
    }))
  }, [])

  /** Show a key image in the active pane (left pane when comparing), with its window/level. */
  const jumpToKeyImage = useCallback((k: KeyImage) => {
    if (!detail) return
    const seriesIdx = detail.series.findIndex((s) => s.seriesInstanceUid === k.seriesInstanceUid)
    if (seriesIdx < 0) return
    const instanceIdx = Math.max(0, detail.series[seriesIdx].instances.findIndex((i) => i.sopInstanceUid === k.sopInstanceUid))
    if (mprMode) setMprMode(false)
    const targetId = comparing ? (slots[0]?.id ?? 'slot-0') : (activeSlot?.id ?? slots[0]?.id ?? 'slot-0')
    const wl = k.windowWidth && k.windowWidth > 0 && k.windowCenter != null
      ? { center: k.windowCenter, width: k.windowWidth, key: `${k.id}:${Date.now()}` }
      : undefined
    setSlots((prev) => prev.map((s) => (s.id === targetId ? { ...s, seriesIdx, instanceIdx, wl } : s)))
    setActiveSlotId(targetId)
  }, [detail, mprMode, comparing, slots, activeSlot])

  const onSeriesSelect = useCallback((seriesIdx: number, newPanel = false) => {
    if (mprMode) {
      if (!detail || !seriesSupportsMpr(detail.series[seriesIdx], detail.study.modality)) return
      setMprSeriesIdx(seriesIdx)
      return
    }
    if (comparing) {
      const leftId = slots[0]?.id ?? 'slot-0'
      setSlotSeries(leftId, seriesIdx)
      setActiveSlotId(leftId)
      return
    }
    if (newPanel && !allClosed && !mprMode && !comparing) {
      // RadiAnt Ctrl+click: the series opens in a new panel (1×1 → 1×2 → 3 → 2×2 → 3 + 2 → 3×2).
      const grown = addSlot(slots, seriesIdx)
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
      setSlots([{ id: 'slot-0', seriesIdx, instanceIdx: 0 }])
      setActiveSlotId('slot-0')
      return
    }
    const targetId = activeSlot?.id ?? slots[0]?.id
    if (!targetId) return
    setSlotSeries(targetId, seriesIdx)
    setActiveSlotId(targetId)
  }, [mprMode, detail, comparing, activeSlot?.id, slots, setSlotSeries, allClosed])

  // ---------------------------------------------------------------- panels (RadiAnt ☐ / × / Ctrl+F4 / Shift+F4)
  /** Rail drag (RadiAnt): the dropped series replaces the panel's series and the panel becomes active. */
  const dropSeries = useCallback((slotId: string, seriesIdx: number) => {
    if (!detail || seriesIdx < 0 || seriesIdx >= detail.series.length) return
    setSlotSeries(slotId, seriesIdx)
    setActiveSlotId(slotId)
  }, [detail, setSlotSeries])

  /** RadiAnt thumbnail tooltip: patient, study, series, series date/time, then how to open in a new panel. */
  const seriesTooltip = useCallback(async (s: SeriesDto): Promise<string> => {
    const first = s.instances[0]
    let when = ''
    if (first && detail) {
      const ds = await loadDataSet(buildWadoUriImageId(detail.study.studyInstanceUid, s.seriesInstanceUid, first.sopInstanceUid)).catch(() => null)
      if (ds) when = formatTicTime(dicomDateTime(headerText(ds, '00080021'), headerText(ds, '00080031')) ?? acquisitionDateTime(ds))
    }
    const name = display.hidePatient ? MASK : (detail?.study.patientName ?? '').replace(/\^+/g, ' ').trim()
    return [name, detail?.study.studyDescription ?? '', s.seriesDescription ?? '', when, '',
      'Hold down Ctrl key and click image to open series in new panel.'].join('\n')
  }, [detail, display.hidePatient])
  const panelsEditable = !comparing && !mprMode
  const linuxConsoleKeys = /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)
    ? 'On Linux Ctrl+Alt+F2 / F3 switch the console; use this menu' : undefined
  const closeAllPanels = useCallback(() => {
    if (!panelsEditable) return
    setMaximizedId(null)
    setAllClosed(true)
  }, [panelsEditable])
  const closePanel = useCallback((id: string) => {
    if (!panelsEditable || allClosed) return
    if (slots.length <= 1) { closeAllPanels(); return }
    const next = closeSlot(slots, id, activeSlotId)
    setMaximizedId(null)
    setLayout(layoutForCount(next.slots.length))
    setSlots(next.slots)
    setActiveSlotId(next.activeId)
  }, [panelsEditable, allClosed, slots, activeSlotId, closeAllPanels])
  const toggleMaximize = useCallback((id: string) => {
    if (!panelsEditable || slots.length < 2) return
    setMaximizedId((cur) => (cur === id ? null : id))
    setActiveSlotId(id)
  }, [panelsEditable, slots.length])
  useEffect(() => { if (!panelsEditable) setMaximizedId(null) }, [panelsEditable])
  useEffect(() => {
    if (maximizedId && !slots.some((s) => s.id === maximizedId)) setMaximizedId(null)
  }, [maximizedId, slots])

  // Header date/time: read once from the image the panel shows (already loaded, never downloaded again).
  const paneTimeKey = (slot: ViewportSlot) => `${slot.id}|${detail?.series[slot.seriesIdx]?.seriesInstanceUid ?? ''}`
  useEffect(() => {
    if (!detail || !panelsEditable || allClosed) return
    const missing = () => slots.filter((sl) => paneTimes[paneTimeKey(sl)] === undefined)
    if (!missing().length) return
    const timer = window.setInterval(() => {
      const found: Record<string, string> = {}
      for (const sl of missing()) {
        const imageId = viewportRefs.current[sl.id]?.dicomTagsTarget()?.imageId
        const ds = imageId ? getCachedDataSet(imageId) : null
        if (ds) found[paneTimeKey(sl)] = formatTicTime(acquisitionDateTime(ds))
      }
      if (Object.keys(found).length) setPaneTimes((prev) => ({ ...prev, ...found }))
    }, 600)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detail, slots, paneTimes, panelsEditable, allClosed])

  /** ←/→/Home/End in a pane (RadiAnt): previous/next/first/last series, stopping at the ends. */
  const priorPosRef = useRef(new Map<number, number>())
  const stepSeries = useCallback((slotId: string, step: SeriesStep) => {
    if (slotId === 'prior') {
      const count = priorDetail?.series.length ?? 0
      const next = seriesStepTarget(priorSeriesIdx, count, step)
      if (next === priorSeriesIdx) return
      priorPosRef.current.set(priorSeriesIdx, priorInstanceIdx)
      setPriorSeriesIdx(next)
      setPriorInstanceIdx(priorPosRef.current.get(next) ?? 0)
      return
    }
    const slot = slots.find((s) => s.id === slotId)
    if (!detail || !slot) return
    const next = seriesStepTarget(slot.seriesIdx, detail.series.length, step)
    if (next !== slot.seriesIdx) setSlotSeries(slotId, next)
  }, [detail, priorDetail, priorSeriesIdx, priorInstanceIdx, slots, setSlotSeries])
  const openPrint = useCallback(() => setPrintOpen(true), [])

  // ---------------------------------------------------------------- series synchronization

  /** Geometry of each visible pane (current | prior when comparing). Recomputed only when a pane's series changes. */
  const paneSeriesKey = !detail || mprMode ? ''
    : comparing ? `${slots[0]?.id}:${slots[0]?.seriesIdx}|prior:${priorSeriesIdx}`
      : slots.map((sl) => `${sl.id}:${sl.seriesIdx}`).join('|')
  const syncPanes = useMemo((): { id: string; pane: SyncPane }[] => {
    if (!detail || mprMode) return []
    const own = (id: string, seriesIdx: number) => {
      const series = detail.series[seriesIdx]
      return series ? [{ id, pane: syncPaneFromSeries(detail.study.studyInstanceUid, detail.study.modality, series) }] : []
    }
    if (comparing && priorDetail) {
      const left = slots[0]
      const prior = priorDetail.series[priorSeriesIdx]
      return [
        ...(left ? own(left.id, left.seriesIdx) : []),
        ...(prior ? [{ id: 'prior', pane: syncPaneFromSeries(priorDetail.study.studyInstanceUid, priorDetail.study.modality, prior) }] : []),
      ]
    }
    return slots.flatMap((sl) => own(sl.id, sl.seriesIdx))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on series identity, not on scrolling
  }, [paneSeriesKey, detail, priorDetail])
  const shownSyncMode = displayedMode(sync.mode, syncPanes.map((p) => p.pane))
  const syncBlocked = syncPanes.length < 2

  const syncStateRef = useRef({ sync, syncPanes })
  syncStateRef.current = { sync, syncPanes }
  const handleFor = useCallback((paneId: string): DicomViewportHandle | null | undefined =>
    (paneId === 'prior' ? priorViewport.current : viewportRefs.current[paneId]), [])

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
    if (syncStateRef.current.syncPanes.length < 2) return
    setSync((s) => ({ ...s, mode: nextMode(s.mode) }))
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
    if (mprMode) return
    const handle = activeSlotId === 'prior' ? priorViewport.current : viewportRefs.current[activeSlotId]
    const target = handle?.dicomTagsTarget()
    if (target) setTagsTarget(target)
  }, [mprMode, activeSlotId])
  // RadiAnt Generate time-intensity curve (Ctrl+Shift+E): the ellipse on the image each panel shows,
  // one point per series; fewer than two series → RadiAnt's error.
  const ticBusy = useRef(false)
  const startTimeIntensity = useCallback(async () => {
    if (ticBusy.current) return
    ticBusy.current = true
    try {
      const handles = [...Object.values(viewportRefs.current), priorViewport.current]
        .filter((h): h is DicomViewportHandle => Boolean(h))
      const points: TicPoint[] = []
      const seen = new Set<string>()
      for (const h of mprMode ? [] : handles) {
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
  }, [mprMode])
  useEffect(() => {
    const on = () => { void startTimeIntensity() }
    window.addEventListener(TIME_INTENSITY_EVENT, on)
    return () => window.removeEventListener(TIME_INTENSITY_EVENT, on)
  }, [startTimeIntensity])

  const runAnnotationCommand = useCallback((id: ShortcutId) => {
    if (id === 'annot.toggle') toggleAnnotationsDisplay('annotations')
    else if (id === 'annot.hidePatient') toggleAnnotationsDisplay('hidePatient')
    else if (id === 'annot.hideMeasurements') toggleAnnotationsDisplay('hideMeasurements')
    else if (id === 'annot.dicomTags') showDicomTags()
    else if (id === 'measure.timeIntensity') void startTimeIntensity()
    else if (id === 'panel.close') closePanel(activeSlotId)
    else if (id === 'panel.closeAll') closeAllPanels()
  }, [showDicomTags, startTimeIntensity, closePanel, closeAllPanels, activeSlotId])
  const runAnnotationCommandRef = useRef(runAnnotationCommand)
  runAnnotationCommandRef.current = runAnnotationCommand
  const annotationsMenu = (): MenuEntry[] => ANNOTATIONS_MENU.map((id): MenuEntry => {
    if (id === '-') return { kind: 'separator' }
    const sc = getShortcut(id)
    const checked = id === 'annot.toggle' ? display.annotations
      : id === 'annot.hidePatient' ? display.hidePatient
        : id === 'annot.hideMeasurements' ? display.hideMeasurements : undefined
    const linux = id === 'annot.dicomTags' && /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent)
    return {
      kind: 'item', id, label: sc.label, shortcut: shortcutText(id), checked,
      disabled: id === 'annot.dicomTags' && mprMode,
      title: id === 'annot.dicomTags' && mprMode ? 'Exit MPR to see the tags of an image'
        : linux ? 'On Ubuntu Ctrl+Alt+T opens a terminal; use this menu entry' : undefined,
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
  const priorStudy = priorDetail?.study
  const interval = priorStudy ? formatInterval(priorStudy.studyDate, study.studyDate) : null
  const priorSeries = priorDetail?.series?.[priorSeriesIdx]
  const priorInstance = priorSeries?.instances?.[priorInstanceIdx]
  const priorViewportInstances = (priorSeries?.instances || []).map((i) => ({
    sopUid: i.sopInstanceUid,
    numberOfFrames: i.numberOfFrames,
    rows: i.rows,
    columns: i.columns,
    transferSyntaxUid: i.transferSyntaxUid,
    imagePositionPatient: i.imagePositionPatient,
    imageOrientationPatient: i.imageOrientationPatient,
  }))


  const exportSeries = mprMode
    ? mprSeries
    : comparing
      ? (activeSlotId === 'prior' ? priorSeries : compareSeries)
      : detail.series[activeSeriesIdx]
  const exportInstance = exportSeries?.instances?.[
    mprMode
      ? 0
      : comparing && activeSlotId === 'prior'
        ? priorInstanceIdx
        : (activeSlot?.instanceIdx ?? 0)
  ] ?? exportSeries?.instances?.[0]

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

            {priors.length > 0 && !mprMode && (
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
              studyId={study.id}
              patientLabel={study.patientName || study.accessionNumber || study.id}
              seriesInstanceUid={exportSeries?.seriesInstanceUid ?? null}
              sopInstanceUid={exportInstance?.sopInstanceUid ?? null}
              allowDicom={!shareMode}
              openSignal={exportSignal}
            />
            <ToolButton icon={IconPrint} label="Print" shortcut={shortcutText('file.print')} onClick={() => setPrintOpen(true)} />
            <ToolbarSeparator />
            <ToolButton
              icon={effectiveLayout === '2x2' ? IconLayout2x2 : effectiveLayout === '1x2' ? IconLayout1x2 : IconLayout1x1}
              label="Split screen"
              shortLabel="Layout"
              disabled={mprMode}
              title={mprMode ? 'Exit MPR to change layout' : comparing ? 'Split screen (Compare uses 1×2; turn Compare off to change)' : 'Split screen'}
              iconOpensMenu
              menu={(): MenuEntry[] => [
                ...LAYOUT_OPTIONS.map((opt): MenuEntry => ({
                  kind: 'item',
                  id: `layout-${opt.id}`,
                  label: opt.title,
                  shortcut: opt.label,
                  checked: effectiveLayout === opt.id,
                  disabled: comparing && opt.id !== '1x2',
                  onSelect: () => { if (!comparing) applyLayout(opt.id) },
                })),
                { kind: 'separator' },
                { kind: 'item', id: 'panel-close', label: 'Close active panel', shortcut: shortcutText('panel.close'), disabled: !panelsEditable || allClosed, onSelect: () => closePanel(activeSlotId) },
                { kind: 'item', id: 'panel-close-all', label: 'Close all panels', shortcut: shortcutText('panel.closeAll'), disabled: !panelsEditable || allClosed, onSelect: closeAllPanels },
                { kind: 'separator' },
                { kind: 'item', id: 'series-bar', label: 'Series preview bar', shortcut: shortcutText('view.seriesBar'), checked: showRail, title: linuxConsoleKeys, onSelect: () => setShowRail((v) => !v) },
                { kind: 'item', id: 'toolbar', label: 'Toolbar and statusbar', shortcut: shortcutText('view.toolbar'), checked: showToolbar, title: linuxConsoleKeys, onSelect: () => setShowToolbar((v) => !v) },
                { kind: 'separator' },
                { kind: 'item', id: 'fullscreen', label: 'Full screen mode', shortcut: shortcutText('view.fullscreen'), checked: isFullscreen, onSelect: toggleFullscreen },
                { kind: 'item', id: 'distraction-free', label: 'Distraction free mode', shortcut: shortcutText('view.distractionFree'), checked: distractionFree, onSelect: toggleDistractionFree },
              ]}
              menuLabel="Split screen"
            />
            {mprMode ? (
              <label className="viewer-compare-sync">
                <input
                  type="checkbox"
                  checked={linkViews}
                  onChange={(e) => setLinkViews(e.target.checked)}
                />
                Link views
              </label>
            ) : (
              <SeriesSyncControl
                shownMode={shownSyncMode}
                options={sync.options}
                blocked={syncBlocked}
                onCycle={cycleSync}
                onToggleOption={toggleSyncOption}
              />
            )}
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
                pressed={mprMode}
                onClick={() => (mprMode ? exitMpr() : enterMpr())}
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
            <p className="viewer-series-label">
              {mprMode
                ? 'Series → MPR volume'
                : comparing
                  ? `Current · ${formatStudyDate(study.studyDate)}`
                  : slots.length > 1
                    ? 'Series → active pane'
                    : 'Series'}
            </p>
            <SeriesRail
              studyUid={study.studyInstanceUid}
              series={detail.series}
              activeIdx={mprMode ? mprSeriesIdx : comparing ? compareSeriesIdx : activeSeriesIdx}
              onSelect={onSeriesSelect}
              draggable={panelsEditable}
              tooltip={seriesTooltip}
            />
            {comparing && priorDetail && priorStudy && (
              <>
                <p className="viewer-series-label prior">
                  Prior · {formatStudyDate(priorStudy.studyDate)}
                </p>
                <SeriesRail
                  studyUid={priorStudy.studyInstanceUid}
                  series={priorDetail.series}
                  activeIdx={priorSeriesIdx}
                  onSelect={(idx) => { setPriorSeriesIdx(idx); setPriorInstanceIdx(0) }}
                />
              </>
            )}
          </aside>

          {mprMode && mprSeries ? (
            <MprViewer
              key={`${study.studyInstanceUid}:${mprSeries.seriesInstanceUid}`}
              studyUid={study.studyInstanceUid}
              seriesUid={mprSeries.seriesInstanceUid}
              instances={mprSeries.instances.map((i) => ({
                sopUid: i.sopInstanceUid,
                numberOfFrames: i.numberOfFrames,
                imagePositionPatient: i.imagePositionPatient,
                imageOrientationPatient: i.imageOrientationPatient,
              }))}
              modality={mprSeries.modality || study.modality}
              linkViews={linkViews}
            />
          ) : comparing && priorStudy ? (
            <div className={`viewer-panes ${layoutClassName('1x2')}`}>
              <ViewportPane
                label={(
                  <>
                    <span className="viewer-pane-tag current">Current</span>
                    {formatStudyDate(study.studyDate)}
                    {compareSeries?.seriesDescription ? ` · ${compareSeries.seriesDescription}` : ''}
                  </>
                )}
                active={activeSlotId === (slots[0]?.id ?? 'slot-0')}
                onActivate={() => setActiveSlotId(slots[0]?.id ?? 'slot-0')}
              >
                <SlotViewport
                  detail={detail}
                  slot={slots[0] ?? { id: 'slot-0', seriesIdx: 0, instanceIdx: 0 }}
                  active={activeSlotId === (slots[0]?.id ?? 'slot-0')}
                  showToolbar={activeSlotId === (slots[0]?.id ?? 'slot-0')}
                  viewportRef={(handle) => {
                    const sid = slots[0]?.id ?? 'slot-0'
                    viewportRefs.current[sid] = handle
                  }}
                  onInstanceChange={(idx) => setSlotInstance(slots[0]?.id ?? 'slot-0', idx)}
                  onProgress={(progress) => onSlotProgress(slots[0]?.id ?? 'slot-0', progress)}
                  persist={persistBase}
                  onSeriesStep={(step) => stepSeries(slots[0]?.id ?? 'slot-0', step)}
                  onPrint={openPrint}
                  onCameraChange={() => onPaneCamera(slots[0]?.id ?? 'slot-0')}
                  onWindowChange={(w) => onPaneWindow(slots[0]?.id ?? 'slot-0', w)}
                  onToggleSync={cycleSync}
                />
              </ViewportPane>
              <ViewportPane
                label={(
                  <>
                    <span className="viewer-pane-tag prior">Prior</span>
                    {formatStudyDate(priorStudy.studyDate)}
                    {interval ? ` · ${interval}` : ''}
                    {priorSeries?.seriesDescription ? ` · ${priorSeries.seriesDescription}` : ''}
                  </>
                )}
                active={activeSlotId === 'prior'}
                onActivate={() => setActiveSlotId('prior')}
              >
                {priorSeries && priorInstance ? (
                  <DicomViewport
                    ref={priorViewport}
                    studyUid={priorStudy.studyInstanceUid}
                    seriesUid={priorSeries.seriesInstanceUid}
                    instances={priorViewportInstances}
                    instanceIndex={priorInstanceIdx}
                    cineRate={priorInstance.cineRate}
                    frameTime={priorInstance.frameTime}
                    modality={priorSeries.modality || priorStudy.modality}
                    seriesDescription={priorSeries.seriesDescription}
                    onInstanceChange={setPriorInstanceIdx}
                    onProgress={(progress) => onSlotProgress('prior', progress)}
                    active={activeSlotId === 'prior'}
                    showToolbar={activeSlotId === 'prior'}
                    onSeriesStep={(step) => stepSeries('prior', step)}
                    onPrint={openPrint}
                    onCameraChange={() => onPaneCamera('prior')}
                    onWindowChange={(w) => onPaneWindow('prior', w)}
                    onToggleSync={cycleSync}
                  />
                ) : (
                  <div className="viewport">
                    <div className="muted" style={{ color: '#94a3b8' }}>Loading prior…</div>
                  </div>
                )}
              </ViewportPane>
            </div>
          ) : allClosed ? (
            // Shift+F4: nothing open; a click on a series in the rail opens it (RadiAnt shows a black area).
            <div className="viewer-panes viewer-panes-empty" aria-label="No panel open" />
          ) : (
            <div className={`viewer-panes ${layoutClassName(maximizedId ? '1x1' : effectiveLayout)}`}>
              {slots.map((slot) => {
                const series = detail.series[slot.seriesIdx]
                const isActive = slot.id === activeSlotId
                const hidden = Boolean(maximizedId && maximizedId !== slot.id)
                return (
                  <ViewportPane
                    key={slot.id}
                    title={panelHeaderText(
                      display.hidePatient ? MASK : study.patientName,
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
                    onDropSeries={(idx) => dropSeries(slot.id, idx)}
                  >
                    <SlotViewport
                      detail={detail}
                      slot={slot}
                      active={isActive}
                      showToolbar={isActive}
                      viewportRef={(handle) => { viewportRefs.current[slot.id] = handle }}
                      onInstanceChange={(idx) => setSlotInstance(slot.id, idx)}
                      onProgress={(progress) => onSlotProgress(slot.id, progress)}
                      persist={persistBase}
                      onSeriesStep={(step) => stepSeries(slot.id, step)}
                      onPrint={openPrint}
                      onCameraChange={() => onPaneCamera(slot.id)}
                      onWindowChange={(w) => onPaneWindow(slot.id, w)}
                      onToggleSync={cycleSync}
                    />
                  </ViewportPane>
                )
              })}
            </div>
          )}
        </div>
      </div>
      <PrintPreviewModal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        study={study}
      />
    </ViewerToolsSlotContext.Provider>
  )
}

function ViewportPane({
  label,
  title,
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
  /** Compare panes keep their Current / Prior label. */
  label?: ReactNode
  /** RadiAnt panel header: "<patient> - <date time> - <series>", with ☐ and ×. */
  title?: string
  active: boolean
  hidden?: boolean
  maximized?: boolean
  canMaximize?: boolean
  onActivate: () => void
  onToggleMaximize?: () => void
  onClose?: () => void
  onDropSeries?: (seriesIdx: number) => void
  children: ReactNode
}) {
  const radiant = title !== undefined
  const [dropping, setDropping] = useState(false)
  const accepts = (e: React.DragEvent) => Boolean(onDropSeries) && e.dataTransfer.types.includes(SERIES_DRAG_TYPE)
  return (
    <section
      className={`viewer-pane ${active ? 'active' : ''}${radiant ? ' radiant' : ''}${dropping ? ' drop-target' : ''}`}
      style={hidden ? { display: 'none' } : undefined}
      onMouseDown={onActivate}
      onDragEnter={(e) => { if (accepts(e)) { e.preventDefault(); setDropping(true) } }}
      onDragOver={(e) => { if (accepts(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false) }}
      onDrop={(e) => {
        setDropping(false)
        if (!accepts(e)) return
        e.preventDefault()
        const idx = Number(e.dataTransfer.getData(SERIES_DRAG_TYPE))
        if (Number.isInteger(idx)) onDropSeries?.(idx)
      }}
      onDoubleClick={(e) => {
        // RadiAnt: double-click on the image or the header maximises / restores (not while drawing).
        if (!onToggleMaximize || !canMaximize) return
        if ((e.target as HTMLElement).closest('button, .viewport-tools, .popup-menu')) return
        if (toolsState.isInteractingWithTool) return
        onToggleMaximize()
      }}
    >
      {radiant ? (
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
      ) : (
        <header className="viewer-pane-label">{label}</header>
      )}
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
}) {
  const study = detail.study
  const series = detail.series[slot.seriesIdx]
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
    />
  )
}
