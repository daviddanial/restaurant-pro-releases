import { CrossRefLine, useCrossRef } from './CrossRefLine'
import { planeFromModule, type ImagePlane } from '../crossRef'
import { setFlips } from '../cornerstone/flips'
import type { TicSource } from '../timeIntensity'
import { useAnnotationsDisplay } from '../annotationsDisplay'
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import {
  Enums,
  RenderingEngine,
  type Types,
  utilities,
  metaData,
  getRenderingEngine,
  getRenderingEngines,
  eventTarget,
  cache,
} from '@cornerstonejs/core'
import {
  Enums as ToolsEnums,
  ToolGroupManager,
  WindowLevelTool,
  PanTool,
  ZoomTool,
  StackScrollTool,
  LengthTool,
  AngleTool,
  CobbAngleTool,
  EllipticalROITool,
  annotation,
  cancelActiveManipulations,
  utilities as toolUtilities,
} from '@cornerstonejs/tools'
import { buildWadoUriImageId, ensureCornerstoneInit, instanceUrl } from '../cornerstone/initCornerstone'
import { SHARED_ENGINE_ID, acquireSharedEngine, releaseSharedEngine, resizeSharedEngine } from '../cornerstone/sharedEngine'
import { imageAuthHeaders, isHospitalSource } from '../imageSource'
import { DirectionalPrefetcher, countLoaded } from '../cornerstone/directionalPrefetch'
import { StackProbeTool } from '../cornerstone/stackProbeTool'
import {
  type KeyImage,
  type KeyImageRequest,
  deleteMeasurement,
  evictCachedMeasurements,
  restoreCachedMeasurements,
  loadMeasurements,
  locationLabel,
  measurementSummary,
  saveMeasurement,
  serializeAnnotation,
} from '../studyAnnotations'
import {
  fullDynamicWindow,
  presetForKey,
  resolvePresets,
  windowHudText,
  type UserPreset,
  type WindowValues,
} from '../wlPresets'
import { hospitalNameFor, hospitalPresetsFor, loadHospitalPresets, personalPresets, reloadPersonalFromBrowser, setPersonal, syncPersonal, PRESETS_EVENT } from '../wlPresetStore'
import { CustomWindowDialog } from './CustomWindowDialog'
import {
  getClipboard,
  parallel as parallelPlanes,
  placePoints,
  setClipboard,
  subscribeClipboard,
  type ClipItem,
  type Vec3 as ClipVec3,
} from '../measurementClipboard'
import {
  assignTool,
  browseImagesPerPixel,
  getMouseState,
  slotForPointer,
  slotsOf,
  slotsText,
  subscribeMouseState,
  type DragTool,
  type MouseState,
  type Slot,
} from '../mouseBindings'
import { getBearerToken } from '../authToken'
import {
  buildStackPositions,
  hasSpatialPositions,
  type PlaneInstance,
} from '../spatialSync'
import { useViewerToolsSlot } from '../viewerToolsSlot'
import { PopupMenu, isPopupMenuOpen, type MenuEntry } from './PopupMenu'
import { ShortcutSheet } from './ShortcutSheet'
import { ToolButton, ToolbarSeparator } from './ToolButton'
import {
  IconAngle,
  IconCobbAngle,
  IconDeleteMeasurement,
  IconEllipseRoi,
  IconHuProbe,
  IconKeyImage,
  IconKeyImageOn,
  IconLength,
  IconPan,
  IconPause,
  IconPlay,
  IconStackScroll,
  IconTransformations,
  IconWindowLevel,
  IconZoom,
} from '../icons'
import {
  EDIT_MEASUREMENTS_MENU,
  MEASURE_TOOL_MENU,
  TRANSFORMATIONS_MENU,
  ZOOM_MENU,
  BROWSE_MENU,
  findShortcut,
  getShortcut,
  presetKeyFromCode,
  shortcutText,
  shortcutTitle,
  type ShortcutId,
  type SeriesStep,
} from '../viewerShortcuts'
import {
  ellipseTextLines,
  lengthTextLines,
  loadFontSize,
  radiantToolStyle,
  saveFontSize,
  stepFontSize,
  FONT_SIZES,
} from '../measurementStyle'
import { registerDelete, commitPendingDeletes } from '../measurementUndo'

type MenuSource = 'image' | 'measure' | 'transform' | 'zoom' | 'window' | 'browse'

/** Icon of each measurement tool: the Measurements button shows the last one used (RadiAnt). */
const MEASURE_ICONS: Record<MeasureTool, typeof IconLength> = {
  length: IconLength,
  ellipse: IconEllipseRoi,
  angle: IconAngle,
  cobb: IconCobbAngle,
  probe: IconHuProbe,
}
const MENU_LABELS: Record<MenuSource, string> = {
  browse: 'Browse series',
  window: 'Adjust image window',
  image: 'Measurement',
  measure: 'Measurements and tools',
  transform: 'Transformations',
  zoom: 'Zoom',
}
type CtxMenu = { clientX: number; clientY: number; annotationUID?: string; source: MenuSource; keyboard?: boolean }

/** Page-wide request to every mounted pane (Shift+Del "Delete in all visible panels"). */
const VISIBLE_PANES_EVENT = 'telerad:visible-measurements'
/** Ctrl+Shift+D: the source pane sends its selected measurements; every other pane pastes them. */
const DUPLICATE_EVENT = 'telerad:duplicate-panels'
type DuplicateDetail = { source: string; items: ClipItem[] | null; count: number }
type VisiblePanesDetail = { action: 'count' | 'delete'; count: number }

// ------------------------------------------------------------------ window presets (RadiAnt)

/** User presets changed (any pane, another tab, or loaded from the server): every pane reloads its menu (card 5.5). */
function storeUserPresets(next: UserPreset[]) {
  setPersonal(next)
}
const CHIPS_KEY = 'telerad.wlChips'
function loadChipsOn(): boolean {
  try { return window.localStorage.getItem(CHIPS_KEY) === '1' } catch { return false }
}

// ------------------------------------------------------------------ measurement look (RadiAnt)

let measureFontPx = loadFontSize()

function applyMeasurementStyle() {
  const style = annotation.config.style
  const current = style.getDefaultToolStyles() as { global?: Record<string, unknown> } & Record<string, unknown>
  style.setDefaultToolStyles({ ...current, global: { ...(current.global || {}), ...radiantToolStyle(measureFontPx) } } as never)
}

/** Re-draw measurement labels in every viewport on the page (font size changed). */
function redrawAllAnnotations() {
  for (const engine of getRenderingEngines() || []) {
    const ids = engine.getViewports().map((v) => v.id)
    try { toolUtilities.triggerAnnotationRenderForViewportIds(ids) } catch { /* not ready */ }
  }
}

function changeMeasureFont(direction: 1 | -1) {
  const next = stepFontSize(measureFontPx, direction)
  if (next === measureFontPx) return
  measureFontPx = next
  saveFontSize(next)
  applyMeasurementStyle()
  redrawAllAnnotations()
}

export type ViewportInstance = PlaneInstance & {
  sopUid: string
  rows?: number | null
  columns?: number | null
  transferSyntaxUid?: string | null
}

export type StackProgress = {
  fraction: number
  positionMm: number | null
  /** Stack index now shown (series sync uses it). */
  index: number
  /** Stack index shown before this move (Manual sync moves the others by the difference). */
  previous: number
}

/** Zoom & pan as series sync copies it: physical scale (mm per screen pixel) and pan in mm. */
export type CameraSyncState = { mmPerPx: number; pan: [number, number] }
/** Window as series sync copies it. */
export type WindowSyncState = { center: number; width: number; invert: boolean }

type Props = {
  studyUid: string
  seriesUid: string
  instances: ViewportInstance[]
  instanceIndex: number
  cineRate?: number | null
  frameTime?: number | null
  modality?: string | null
  /** For titles when there is no `persist` (prior study pane). */
  seriesDescription?: string | null
  onInstanceChange: (idx: number) => void
  /** Position through the stack after a user-driven move; drives scroll sync. */
  onProgress?: (progress: StackProgress) => void
  /** Only the active pane receives keyboard shortcuts. */
  active?: boolean
  /** When false, do not host tools in the viewer chrome (inactive panes). */
  showToolbar?: boolean
  /** Save measurements and key images with the study (panes of the current study only). */
  persist?: ViewportPersistence | null
  /** Window/level to apply once the image is shown (e.g. after jumping to a key image). */
  windowOverride?: { center: number; width: number; key: string } | null
  /** ←/→/Home/End: show another series in this pane (RadiAnt keys). */
  onSeriesStep?: (step: SeriesStep) => void
  /** Ctrl+P: open the page's print preview. */
  onPrint?: () => void
  /** F5: cycle series synchronization (Auto → Disabled → Manual). */
  onToggleSync?: () => void
  /** The user zoomed or panned this pane (not caused by sync or loading). */
  onCameraChange?: () => void
  /** The user changed this pane's window or Negative (not caused by sync or loading). */
  onWindowChange?: (w: WindowSyncState) => void
  /** RadiAnt cross reference lines: the active panel's image plane, drawn where it cuts this panel. */
  crossRef?: ImagePlane | null
  /** This panel's current image plane (for the cross reference lines of the other panels). */
  onPlane?: (plane: ImagePlane | null) => void
}

export type ViewportPersistence = {
  studyId: string
  seriesDescription?: string | null
  /** Radiologist/admin: may add measurements and key images. */
  canEdit: boolean
  /** Admin: may also change other users' measurements. */
  canEditOthers: boolean
  keyImages: KeyImage[]
  onAddKeyImage: (req: KeyImageRequest) => Promise<void>
  onRemoveKeyImage: (id: string) => Promise<void>
}

/** Changes that alter a measurement's geometry or label (stats recalculation is not a change). */
const SAVE_CHANGE_TYPES = new Set(['HandlesUpdated', 'LabelChange'])
const SAVE_DELAY_MS = 700

type AnnotationLike = {
  annotationUID?: string
  metadata: Record<string, unknown> & { toolName?: string; referencedImageId?: string }
  data: { handles?: unknown; label?: unknown; cachedStats?: Record<string, Record<string, unknown>> }
}

/** JPEG of the viewport as displayed: image canvas plus the SVG measurement layer, max 1024 px. */
async function captureViewport(el: HTMLElement): Promise<string | null> {
  const canvas = el.querySelector('canvas') as HTMLCanvasElement | null
  if (!canvas || !canvas.width || !canvas.height) return null
  const scale = Math.min(1, 1024 / Math.max(canvas.width, canvas.height))
  const out = document.createElement('canvas')
  out.width = Math.round(canvas.width * scale)
  out.height = Math.round(canvas.height * scale)
  const ctx = out.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.drawImage(canvas, 0, 0, out.width, out.height)
  const svg = el.querySelector('svg') as SVGSVGElement | null
  if (svg) {
    const clone = svg.cloneNode(true) as SVGSVGElement
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(el.clientWidth))
    clone.setAttribute('height', String(el.clientHeight))
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' }))
    try {
      const img = new Image()
      await new Promise<void>((resolve) => { img.onload = () => resolve(); img.onerror = () => resolve(); img.src = url })
      if (img.complete && img.naturalWidth > 0) ctx.drawImage(img, 0, 0, out.width, out.height)
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  return out.toDataURL('image/jpeg', 0.88)
}

export type DicomViewportHandle = {
  /** Stack index shown now. */
  currentIndex: () => number
  /**
   * Series sync: show this stack index without echoing onProgress. While an image is loading,
   * only the latest request is kept (no queue of stale slices on slow links).
   */
  goToIndex: (index: number) => void
  cameraState: () => CameraSyncState | null
  applyCamera: (state: CameraSyncState) => void
  applyWindow: (w: WindowSyncState) => void
  /** Annotations ▾ › Show DICOM tags: the image shown now and its RadiAnt-style title. */
  dicomTagsTarget: () => DicomTagsTarget | null
  /** Ctrl+Shift+E: the ellipse on the image shown (the selected one first), with a snapshot of the pane. */
  timeIntensitySource: () => Promise<TicSource | null>
}

/** Measurements and tools ▾ › Advanced tools › Generate time-intensity curve: handled by the page. */
export const TIME_INTENSITY_EVENT = 'telerad:time-intensity'

export type DicomTagsTarget = { imageId: string; title: string; seriesUid: string; sopUid: string }

type MeasureTool = 'length' | 'angle' | 'cobb' | 'ellipse' | 'probe'
/** 'browse' = RadiAnt "Browse series": left-drag up/down steps through the images. */
type Tool = 'browse' | 'wwwc' | 'zoom' | 'pan' | MeasureTool


/** RadiAnt-style transformation label: "R: 90° CW", "R: 180°", "R: 90° CCW", "F: H", "F: V". */
export function transformLabel(rotation: number, flipH: boolean, flipV: boolean): string {
  const r = ((Math.round(rotation) % 360) + 360) % 360
  const parts: string[] = []
  if (r === 90) parts.push('R: 90° CW')
  else if (r === 180) parts.push('R: 180°')
  else if (r === 270) parts.push('R: 90° CCW')
  else if (r !== 0) parts.push(`R: ${r}°`)
  if (flipH) parts.push('F: H')
  if (flipV) parts.push('F: V')
  return parts.join(' · ')
}

/** Measurement tools: drawn with the left button, selectable/deletable afterwards. */
const MEASURE_TOOL_NAMES: Record<MeasureTool, string> = {
  length: LengthTool.toolName,
  angle: AngleTool.toolName,
  cobb: CobbAngleTool.toolName,
  ellipse: EllipticalROITool.toolName,
  probe: StackProbeTool.toolName,
}
const isMeasureTool = (t: Tool): t is MeasureTool => t in MEASURE_TOOL_NAMES

type StackEntry = {
  imageId: string
  instanceIndex: number
  frameIndex: number // 1-based within SOP when multi-frame; else 1
}

type WlState = { center: number; width: number }

// Large single images (CR/DX/MG, ~2000×2000 px and up) are several MB each: show a small
// server-rendered JPEG while the full DICOM downloads, so the reader sees the image at once.
const PREVIEW_MIN_PIXELS = 4_000_000
const PREVIEW_MAX_SIZE = 1024

// The server renders previews from native pixel data and baseline JPEG only.
const PREVIEW_SYNTAXES = new Set([
  '1.2.840.10008.1.2', '1.2.840.10008.1.2.1', '1.2.840.10008.1.2.2', '1.2.840.10008.1.2.4.50',
])

function wantsPreview(inst: ViewportInstance | undefined): inst is ViewportInstance {
  return !!inst && (inst.numberOfFrames || 1) <= 1
    && (inst.rows ?? 0) * (inst.columns ?? 0) >= PREVIEW_MIN_PIXELS
    && (!inst.transferSyntaxUid || PREVIEW_SYNTAXES.has(inst.transferSyntaxUid))
}

const ZOOM_STEP = 1.25
const MIN_ZOOM = 0.1
const MAX_ZOOM = 20

function resolveFps(opts: {
  cineRate?: number | null
  frameTime?: number | null
  modality?: string | null
}): number {
  if (opts.cineRate && opts.cineRate > 0) return Math.min(60, Math.max(1, opts.cineRate))
  if (opts.frameTime && opts.frameTime > 0) return Math.min(60, Math.max(1, 1000 / opts.frameTime))
  if (opts.modality === 'US') return 20
  return 15
}

function buildStack(
  studyUid: string,
  seriesUid: string,
  instances: ViewportInstance[],
): StackEntry[] {
  const stack: StackEntry[] = []
  instances.forEach((inst, instanceIndex) => {
    const frames = Math.max(1, inst.numberOfFrames || 1)
    if (frames > 1) {
      for (let f = 1; f <= frames; f++) {
        stack.push({
          imageId: buildWadoUriImageId(studyUid, seriesUid, inst.sopUid, f),
          instanceIndex,
          frameIndex: f,
        })
      }
    } else {
      stack.push({
        imageId: buildWadoUriImageId(studyUid, seriesUid, inst.sopUid),
        instanceIndex,
        frameIndex: 1,
      })
    }
  })
  return stack
}

function firstStackIndexForInstance(stack: StackEntry[], instanceIndex: number): number {
  const idx = stack.findIndex((e) => e.instanceIndex === instanceIndex)
  return idx >= 0 ? idx : 0
}

/** Fill missing IPP/IOP from the lightweight WADO metadata endpoint (pre-V6 studies). */
async function enrichPlaneFromMetadata(
  instances: ViewportInstance[],
): Promise<ViewportInstance[] | null> {
  const token = getBearerToken()
  const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {}
  const next = instances.map((i) => ({ ...i }))
  let filled = 0
  const concurrency = 6
  for (let start = 0; start < next.length; start += concurrency) {
    const chunk = next.slice(start, start + concurrency)
    await Promise.all(chunk.map(async (inst, offset) => {
      const i = start + offset
      if (inst.imagePositionPatient && inst.imagePositionPatient.length >= 3) return
      // Skip heavy multi-frame cine; spatial sync is for single-frame stacks.
      if ((inst.numberOfFrames || 1) > 1) return
      try {
        const res = await fetch(`/api/dicom/instances/${encodeURIComponent(inst.sopUid)}/metadata`, {
          headers,
        })
        if (!res.ok) return
        const meta = await res.json() as {
          ImagePositionPatient?: number[]
          ImageOrientationPatient?: number[]
          SliceLocation?: number
        }
        if (meta.ImagePositionPatient?.length && meta.ImagePositionPatient.length >= 3) {
          next[i] = { ...next[i], imagePositionPatient: meta.ImagePositionPatient.slice(0, 3) }
          filled++
        }
        if (meta.ImageOrientationPatient?.length && meta.ImageOrientationPatient.length >= 6) {
          next[i] = {
            ...next[i],
            imageOrientationPatient: meta.ImageOrientationPatient.slice(0, 6),
          }
        }
        if (meta.SliceLocation != null && Number.isFinite(meta.SliceLocation)
            && !(next[i].imagePositionPatient && next[i].imagePositionPatient!.length >= 3)) {
          next[i] = { ...next[i], sliceLocation: meta.SliceLocation }
          filled++
        }
      } catch {
        /* ignore per-SOP failures */
      }
    }))
  }
  return filled > 0 ? next : null
}

function applyWl(viewport: Types.IStackViewport, wl: WlState) {
  if (!(wl.width > 0)) return
  const voiRange = utilities.windowLevel.toLowHighRange(wl.width, wl.center)
  viewport.setProperties({ voiRange })
  viewport.render()
}

/**
 * Cornerstone3D stack viewport: WADO-URI DICOM bytes with W/L, zoom, pan, invert,
 * stack scroll, cine, and length measurement (mm when PixelSpacing is present).
 * Finished lengths can be selected and removed (Delete / Backspace, right-click
 * Delete, or the contextual toolbar Delete); Esc cancels an unfinished draw, otherwise deselects.
 */
export const DicomViewport = forwardRef<DicomViewportHandle, Props>(function DicomViewport({
  studyUid,
  seriesUid,
  instances,
  instanceIndex,
  cineRate,
  frameTime,
  modality,
  seriesDescription = null,
  onInstanceChange,
  onProgress,
  active = true,
  showToolbar = true,
  persist = null,
  windowOverride = null,
  onSeriesStep,
  onPrint,
  onCameraChange,
  onWindowChange,
  onToggleSync,
  crossRef = null,
  onPlane,
}: Props, ref) {
  const onToggleSyncRef = useRef(onToggleSync)
  onToggleSyncRef.current = onToggleSync
  const onCameraChangeRef = useRef(onCameraChange)
  onCameraChangeRef.current = onCameraChange
  const onWindowChangeRef = useRef(onWindowChange)
  onWindowChangeRef.current = onWindowChange
  /** Set while this pane applies another pane's zoom/pan or window, so it is not echoed back. */
  const remoteCameraRef = useRef(false)
  const remoteWindowRef = useRef(false)
  const remoteInvertRef = useRef(false)
  const onSeriesStepRef = useRef(onSeriesStep)
  onSeriesStepRef.current = onSeriesStep
  const onPrintRef = useRef(onPrint)
  onPrintRef.current = onPrint
  const toolsSlot = useViewerToolsSlot()
  const reactId = useId().replace(/:/g, '')
  /** All panels of the reading layout share one engine (card 7.1). */
  const renderingEngineId = SHARED_ENGINE_ID
  const viewportId = `telerad-vp-${reactId}`
  const toolGroupId = `telerad-tg-${reactId}`

  const elementRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<RenderingEngine | null>(null)
  const stackRef = useRef<StackEntry[]>([])
  const positionsRef = useRef<(number | null)[]>([])
  const syncingRef = useRef(false)
  /** Index on screen, kept for every move (user, sync or load) so `previous` is always right. */
  const shownIndexRef = useRef<number | null>(null)
  // Background loader: mostly ahead in the scroll direction (see directionalPrefetch).
  const prefetcherRef = useRef(new DirectionalPrefetcher())
  const persistRef = useRef(persist)
  persistRef.current = persist
  const instancesRef = useRef(instances)
  instancesRef.current = instances
  const saveTimersRef = useRef(new Map<string, number>())
  const [saveError, setSaveError] = useState(false)
  // A step (arrow key / wheel) is waiting for its slice to load: further steps are dropped
  // instead of starting more downloads, so scrolling moves at network speed, never freezes
  // and jumps.
  const stepBusyRef = useRef(false)
  const [loadedCount, setLoadedCount] = useState(0)
  const playingRef = useRef(false)
  const invertRef = useRef(false)
  // Read through a ref: the listener is bound once but the callback identity changes.
  const onProgressRef = useRef(onProgress)
  onProgressRef.current = onProgress
  const onInstanceChangeRef = useRef(onInstanceChange)
  onInstanceChangeRef.current = onInstanceChange

  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  // Mouse buttons per tool (RadiAnt), shared by every pane: `tool` is what the left button does.
  const [mouse, setMouse] = useState<MouseState>(getMouseState)
  useEffect(() => subscribeMouseState(setMouse), [])
  const mouseRef = useRef(mouse)
  mouseRef.current = mouse
  const lastMeasure = mouse.measure as MeasureTool
  const leftOwner = mouse.bindings.left
  const tool: Tool = leftOwner === 'measure' ? lastMeasure : leftOwner === 'window' ? 'wwwc' : leftOwner
  /** Left-click on a tool icon or its key: that tool gets the left button. */
  const setTool = useCallback((t: Tool) => {
    if (isMeasureTool(t)) assignTool('left', 'measure', t)
    else assignTool('left', t === 'wwwc' ? 'window' : t)
  }, [])
  const zoomByRef = useRef<(factor: number) => void>(() => {})
  const [invert, setInvert] = useState(false)
  const [wl, setWl] = useState<WlState>({ center: 0, width: 0 })
  /** What set the window last ("D", "F", a preset name) — shown in the HUD while the window still matches. */
  const [wlTag, setWlTag] = useState<(WindowValues & { label: string | null }) | null>(null)
  /** The image's own DICOM window (key 0 "Default window"). */
  const defaultWlRef = useRef<WindowValues | null>(null)
  const [userPresets, setUserPresets] = useState<UserPreset[]>(personalPresets)
  const presetStudyId = persist?.studyId ?? null
  const [hospitalPresets, setHospitalPresets] = useState<UserPreset[]>(() => hospitalPresetsFor(presetStudyId))
  const [chipsOn, setChipsOn] = useState(loadChipsOn)
  const [customDialog, setCustomDialog] = useState<{ presets: boolean } | null>(null)
  const wlRef = useRef(wl)
  wlRef.current = wl
  /** Last Negative state applied, so only a real change is reported to series sync. */
  const lastInvertRef = useRef(false)
  const [stackIndex, setStackIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [fps, setFps] = useState(() => resolveFps({ cineRate, frameTime, modality }))
  const [zoomLevel, setZoomLevel] = useState(1)
  const [rotation, setRotation] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [flippedV, setFlippedV] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [selectedCount, setSelectedCount] = useState(0)
  const [ctxMenu, setCtxMenu] = useState<CtxMenu | null>(null)
  const ctxMenuRef = useRef<CtxMenu | null>(null)
  ctxMenuRef.current = ctxMenu

  const stackKey = useMemo(
    () => instances.map((i) => `${i.sopUid}:${i.numberOfFrames}`).join('|'),
    [instances],
  )
  const stack = useMemo(
    () => buildStack(studyUid, seriesUid, instances),
    // stackKey captures SOP/frame identity; ignore new array refs with same content
    // eslint-disable-next-line react-hooks/exhaustive-deps -- instances covered by stackKey
    [studyUid, seriesUid, stackKey],
  )
  stackRef.current = stack

  // imageId <-> (SOP, frame), to save measurements against the image and redraw them later.
  const stackLookup = useMemo(() => {
    const byImageId = new Map<string, { sop: string; frame: number; instanceIndex: number; multiFrame: boolean }>()
    const byKey = new Map<string, string>()
    for (const e of stack) {
      const inst = instances[e.instanceIndex]
      if (!inst) continue
      const multiFrame = (inst.numberOfFrames || 1) > 1
      byImageId.set(e.imageId, { sop: inst.sopUid, frame: e.frameIndex, instanceIndex: e.instanceIndex, multiFrame })
      byKey.set(`${inst.sopUid}#${e.frameIndex}`, e.imageId)
    }
    return { byImageId, byKey }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- instances covered by stack identity
  }, [stack])
  const stackLookupRef = useRef(stackLookup)
  stackLookupRef.current = stackLookup

  const planeKey = useMemo(
    () => instances.map((i) => {
      const ipp = i.imagePositionPatient?.join(',') ?? ''
      const iop = i.imageOrientationPatient?.join(',') ?? ''
      return `${i.sopUid}:${ipp}:${iop}`
    }).join('|'),
    [instances],
  )
  const [enrichment, setEnrichment] = useState<{ key: string; planes: ViewportInstance[] } | null>(null)
  const enrichedPlanes = enrichment?.key === stackKey ? enrichment.planes : null
  const stackPositions = useMemo(
    () => buildStackPositions(enrichedPlanes ?? instances),
    [planeKey, enrichedPlanes, instances],
  )
  positionsRef.current = stackPositions

  const hasMultiFrame = instances.some((i) => (i.numberOfFrames || 1) > 1)
  const presets = useMemo(() => resolvePresets(modality, userPresets, hospitalPresets), [modality, userPresets, hospitalPresets])
  useEffect(() => {
    const reload = () => { setUserPresets(personalPresets()); setHospitalPresets(hospitalPresetsFor(presetStudyId)) }
    const onStorage = (e: StorageEvent) => { if (e.key === 'telerad.wlPresets') reloadPersonalFromBrowser() }
    window.addEventListener(PRESETS_EVENT, reload)
    window.addEventListener('storage', onStorage)
    // Card 5.5: the user's own presets from the server, and the presets of this study's hospital.
    if (presetStudyId) { void syncPersonal(); void loadHospitalPresets(presetStudyId) }
    reload()
    return () => { window.removeEventListener(PRESETS_EVENT, reload); window.removeEventListener('storage', onStorage) }
  }, [presetStudyId])
  const display = useAnnotationsDisplay()
  const current = stack[stackIndex]
  const counterLabel = current
    ? hasMultiFrame
      ? `${stackIndex + 1} / ${stack.length}`
      : `${current.instanceIndex + 1} / ${instances.length}`
    : '—'

  const getViewport = useCallback((): Types.IStackViewport | null => {
    const engine = engineRef.current ?? getRenderingEngine(renderingEngineId)
    if (!engine) return null
    return engine.getViewport(viewportId) as Types.IStackViewport
  }, [renderingEngineId, viewportId])

  // RadiAnt cross reference lines: this panel's image plane, and the active panel's line over it.
  const ownPlane = useCallback((): ImagePlane | null => {
    const imageId = getViewport()?.getCurrentImageId()
    if (!imageId) return null
    return planeFromModule(metaData.get('imagePlaneModule', imageId) as Parameters<typeof planeFromModule>[0], studyUid)
  }, [getViewport, studyUid])
  const crossSeg = useCrossRef({ elementRef, ready, getViewport, ownPlane, source: crossRef, onPlane })

  /** Apply the mouse bindings (RadiAnt slots) to this pane's Cornerstone tools. */
  const applyBindings = useCallback((m: MouseState) => {
    const tg = ToolGroupManager.getToolGroup(toolGroupId)
    if (!tg) return
    const { Primary, Secondary, Auxiliary } = ToolsEnums.MouseBindings
    const { Shift, Alt, Ctrl } = ToolsEnums.KeyboardBindings

    // Switching tools mid-draw (e.g. an angle still waiting for its 3rd point) must drop the
    // half-drawn measurement, or the next tool's clicks would keep extending it.
    const el = elementRef.current
    for (const name of Object.values(MEASURE_TOOL_NAMES)) {
      const inst = tg.getToolInstance(name) as {
        editData?: { newAnnotation?: boolean; annotation?: { annotationUID?: string } }
        cancel?: (element: HTMLDivElement) => unknown
      } | undefined
      if (!el || !inst?.editData?.newAnnotation) continue
      const uid = inst.editData.annotation?.annotationUID
      try { inst.cancel?.(el) } catch { /* ignore */ }
      try { cancelActiveManipulations(el) } catch { /* ignore */ }
      if (uid) annotation.state.removeAnnotation(uid)
    }

    const measureName = MEASURE_TOOL_NAMES[m.measure as MeasureTool]
    const nameFor = (t: DragTool): string | null =>
      t === 'browse' ? null // our own guarded drag handler
        : t === 'window' ? WindowLevelTool.toolName
          : t === 'pan' ? PanTool.toolName
            : t === 'zoom' ? ZoomTool.toolName
              : measureName
    const gesture: Record<Slot, { mouseButton: number; modifierKey?: number }> = {
      left: { mouseButton: Primary },
      middle: { mouseButton: Auxiliary },
      right: { mouseButton: Secondary },
      band1: { mouseButton: Primary, modifierKey: Alt },
      band2: { mouseButton: Primary, modifierKey: Shift },
    }
    const perTool = new Map<string, { mouseButton: number; modifierKey?: number }[]>()
    for (const slot of Object.keys(gesture) as Slot[]) {
      const name = nameFor(m.bindings[slot])
      if (!name) continue
      perTool.set(name, [...(perTool.get(name) ?? []), gesture[slot]])
    }
    // RadiAnt: Ctrl+left-drag always adjusts the window.
    perTool.set(WindowLevelTool.toolName, [...(perTool.get(WindowLevelTool.toolName) ?? []), { mouseButton: Primary, modifierKey: Ctrl }])

    for (const name of [WindowLevelTool.toolName, ZoomTool.toolName, PanTool.toolName, ...Object.values(MEASURE_TOOL_NAMES), StackScrollTool.toolName]) {
      try { tg.setToolPassive(name, { removeAllBindings: true }) } catch { /* not added yet */ }
    }
    for (const [name, bindings] of perTool) {
      tg.setToolActive(name, { bindings: bindings as never })
    }
    // Passive (not Enabled) so finished measurements stay clickable for selection/delete
    // while another tool owns the buttons.
    for (const name of Object.values(MEASURE_TOOL_NAMES)) {
      if (perTool.has(name)) continue
      try { tg.setToolPassive(name) } catch { /* ignore */ }
    }
  }, [toolGroupId])

  // Bootstrap engine + tool group once
  useEffect(() => {
    let cancelled = false
    let resizeObs: ResizeObserver | null = null

    async function setup() {
      const el = elementRef.current
      if (!el) return
      try {
        setLoading(true)
        setError(null)
        await ensureCornerstoneInit()
        if (cancelled) return

        // Leftovers from a StrictMode remount
        const existingTg = ToolGroupManager.getToolGroup(toolGroupId)
        if (existingTg) ToolGroupManager.destroyToolGroup(toolGroupId)

        // The shared engine of the reading layout: this panel only adds its own viewport (card 7.1).
        const engine = acquireSharedEngine(viewportId)
        engineRef.current = engine

        engine.enableElement({
          viewportId,
          element: el,
          type: Enums.ViewportType.STACK,
        })

        const tg = ToolGroupManager.createToolGroup(toolGroupId)!
        tg.addTool(WindowLevelTool.toolName)
        tg.addTool(PanTool.toolName)
        tg.addTool(ZoomTool.toolName)
        tg.addTool(StackScrollTool.toolName)
        // Same Esc behaviour for every measurement tool: only abort a draw in progress.
        const measureConfig = {
          actions: {
            cancelInProgress: {
              // Cornerstone keyboard path (element-focused). Only abort new draws.
              method(element: HTMLDivElement) {
                const self = this as {
                  editData?: { newAnnotation?: boolean; annotation?: { annotationUID?: string } }
                  cancel?: (el: HTMLDivElement) => string | undefined
                }
                if (!self.editData?.newAnnotation) return
                const uid = self.editData.annotation?.annotationUID
                self.cancel?.(element)
                if (uid) annotation.state.removeAnnotation(uid)
              },
              bindings: [{ key: 'Escape' }],
            },
          },
        }
        applyMeasurementStyle()
        for (const name of Object.values(MEASURE_TOOL_NAMES)) {
          // RadiAnt label text on the image: "3.33 cm"; "Mean=… SD=…" / "Max=… Min=…" / "Area=… cm² (… px)".
          const textLines = name === LengthTool.toolName ? { getTextLines: lengthTextLines }
            : name === EllipticalROITool.toolName ? { getTextLines: ellipseTextLines }
              : {}
          tg.addTool(name, { ...measureConfig, ...textLines })
        }
        tg.addViewport(viewportId, renderingEngineId)

        tg.setToolActive(WindowLevelTool.toolName, {
          bindings: [{ mouseButton: ToolsEnums.MouseBindings.Primary }],
        })
        tg.setToolActive(PanTool.toolName, {
          bindings: [{ mouseButton: ToolsEnums.MouseBindings.Auxiliary }],
        })
        tg.setToolActive(ZoomTool.toolName, {
          bindings: [{ mouseButton: ToolsEnums.MouseBindings.Secondary }],
        })

        const onNewImage = (evt: Event) => {
          const detail = (evt as CustomEvent).detail as {
            imageIdIndex?: number
          }
          const idx = detail?.imageIdIndex
          if (idx != null) prefetcherRef.current.setCurrent(idx)
          if (idx != null && syncingRef.current) shownIndexRef.current = idx
          if (idx == null || syncingRef.current) return
          const entry = stackRef.current[idx]
          if (!entry) return
          setStackIndex(idx)
          onInstanceChangeRef.current(entry.instanceIndex)
          const total = stackRef.current.length
          const fraction = total > 1 ? idx / (total - 1) : 0
          const positionMm = positionsRef.current[idx] ?? null
          const previous = shownIndexRef.current ?? idx
          shownIndexRef.current = idx
          onProgressRef.current?.({ fraction, positionMm, index: idx, previous })

          const vp = getViewport()
          if (vp) {
            const props = vp.getProperties()
            if (props.voiRange) {
              const { windowWidth, windowCenter } = utilities.windowLevel.toWindowLevel(
                props.voiRange.lower,
                props.voiRange.upper,
              )
              setWl({ center: windowCenter, width: windowWidth })
            }
          }
        }

        const onVoi = (evt: Event) => {
          const detail = (evt as CustomEvent).detail as {
            range?: { lower: number; upper: number }
          }
          if (!detail?.range) return
          const { windowWidth, windowCenter } = utilities.windowLevel.toWindowLevel(
            detail.range.lower,
            detail.range.upper,
          )
          setWl({ center: windowCenter, width: windowWidth })
          if (!remoteWindowRef.current && !syncingRef.current) {
            onWindowChangeRef.current?.({ center: windowCenter, width: windowWidth, invert: invertRef.current })
          }
        }

        const onCamera = () => {
          const vp = getViewport()
          if (!vp) return
          setZoomLevel(readMagnificationRef.current(vp))
          if (!remoteCameraRef.current && !syncingRef.current) onCameraChangeRef.current?.()
        }

        el.addEventListener(Enums.Events.STACK_NEW_IMAGE, onNewImage)
        el.addEventListener(Enums.Events.VOI_MODIFIED, onVoi)
        el.addEventListener(Enums.Events.CAMERA_MODIFIED, onCamera)

        // Keep the camera on resize (maximise / restore, layout changes): the view stays as the user left it
        // and a restore brings back exactly the same zoom and pan. The first fit comes from resetCamera on load.
        // A pane hidden while another one is maximised has size 0: skip that.
        const refreshZoomLabel = () => {
          const vp = getViewport()
          if (vp) setZoomLevel(readMagnificationRef.current(vp))
        }
        resizeObs = new ResizeObserver(() => {
          if (!el.clientWidth || !el.clientHeight) return
          resizeSharedEngine(refreshZoomLabel)
        })
        resizeObs.observe(el)

        if (!cancelled) setReady(true)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Viewer init failed')
          setLoading(false)
        }
      }
    }

    setup()

    return () => {
      cancelled = true
      resizeObs?.disconnect()
      try {
        ToolGroupManager.destroyToolGroup(toolGroupId)
      } catch {
        /* ignore */
      }
      // Take this panel's viewport out of the shared engine (the engine stays for the other panels).
      releaseSharedEngine(viewportId)
      engineRef.current = null
      setReady(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once per viewport ids
  }, [renderingEngineId, viewportId, toolGroupId])

  // Load / reload stack when series UIDs or instance list change
  useEffect(() => {
    if (!ready) return
    let cancelled = false
    let fullImageShown = false
    let preview: string | null = null
    const dropPreview = () => {
      if (preview) URL.revokeObjectURL(preview)
      preview = null
      setPreviewUrl(null)
    }

    function loadPreview(inst: ViewportInstance) {
      const url = `${instanceUrl(studyUid, seriesUid, encodeURIComponent(inst.sopUid))}/frames/1?maxSize=${PREVIEW_MAX_SIZE}`
      fetch(url, { headers: imageAuthHeaders(url) })
        .then((res) => (res.ok ? res.blob() : null))
        .then((blob) => {
          if (!blob || cancelled || fullImageShown) return
          preview = URL.createObjectURL(blob)
          setPreviewUrl(preview)
        })
        .catch(() => { /* preview is optional; the full image still loads */ })
    }

    async function loadStack() {
      const viewport = getViewport()
      if (!viewport || stack.length === 0) {
        setError('No images in series')
        setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      setPlaying(false)
      playingRef.current = false
      setFps(resolveFps({ cineRate, frameTime, modality }))

      try {
        const startIdx = firstStackIndexForInstance(stack, instanceIndex)
        const startInstance = instances[stack[startIdx]?.instanceIndex ?? 0]
        if (wantsPreview(startInstance)) loadPreview(startInstance)
        syncingRef.current = true
        await viewport.setStack(stack.map((s) => s.imageId), startIdx)
        fullImageShown = true
        dropPreview()
        viewport.resetCamera()
        if (invertRef.current) {
          viewport.setProperties({ invert: true })
        }
        viewport.render()
        if (cancelled) return
        setStackIndex(startIdx)
        const props = viewport.getProperties()
        if (props.voiRange) {
          const { windowWidth, windowCenter } = utilities.windowLevel.toWindowLevel(
            props.voiRange.lower,
            props.voiRange.upper,
          )
          setWl({ center: windowCenter, width: windowWidth })
          defaultWlRef.current = { center: windowCenter, width: windowWidth }
          setWlTag({ label: 'D', center: windowCenter, width: windowWidth })
        }
        setLoading(false)

        // Fetch the rest of the series in the background, nearest slices first, so scrolling
        // reads from memory instead of waiting on the network one image at a time.
        const el = elementRef.current
        if (stack.length > 1) prefetcherRef.current.start(stack.map((s) => s.imageId), startIdx)

        // For studies ingested before plane tags were stored, fill from WADO metadata.
        // (Cloud only: index rows from the hospital server already carry the plane tags.)
        if (!hasSpatialPositions(positionsRef.current) && instances.length > 0 && instances.length <= 256
            && !isHospitalSource(studyUid)) {
          const key = stackKey
          void enrichPlaneFromMetadata(instances).then((next) => {
            if (!cancelled && next) setEnrichment({ key, planes: next })
          })
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load DICOM stack')
          setLoading(false)
        }
      } finally {
        syncingRef.current = false
      }
    }

    loadStack()
    return () => {
      cancelled = true
      dropPreview()
      const el = elementRef.current
      prefetcherRef.current.stop()
    }
  }, [ready, studyUid, seriesUid, stack, stackKey, cineRate, frameTime, modality, getViewport, instances])
  // intentionally omit instanceIndex — jump handled below

  // Jump when parent selects a different instance (series click / external)
  useEffect(() => {
    if (!ready) return
    const entry = stack[stackIndex]
    if (entry && entry.instanceIndex === instanceIndex) return
    const target = firstStackIndexForInstance(stack, instanceIndex)
    const viewport = getViewport()
    if (!viewport || stack.length === 0) return
    syncingRef.current = true
    viewport.setImageIdIndex(target).finally(() => {
      syncingRef.current = false
      setStackIndex(target)
    })
  }, [instanceIndex, ready, stack, stackIndex, getViewport])

  useEffect(() => {
    if (!ready) return
    applyBindings(mouse)
  }, [mouse, ready, applyBindings])

  useEffect(() => {
    invertRef.current = invert
    const remote = remoteInvertRef.current
    remoteInvertRef.current = false
    const viewport = getViewport()
    if (!viewport) return
    // The VOI event this raises is not a window change by the user.
    const prev = remoteWindowRef.current
    remoteWindowRef.current = true
    viewport.setProperties({ invert })
    viewport.render()
    remoteWindowRef.current = prev
    if (invert === lastInvertRef.current) return
    lastInvertRef.current = invert
    const w = wlRef.current
    if (!remote && !syncingRef.current && w.width > 0) onWindowChangeRef.current?.({ center: w.center, width: w.width, invert })
  }, [invert, getViewport])

  // Cine playback across the stack
  useEffect(() => {
    playingRef.current = playing
    if (!playing || stack.length < 2) return
    const intervalMs = Math.max(16, Math.round(1000 / fps))
    const id = window.setInterval(() => {
      const viewport = getViewport()
      if (!viewport) return
      const cur = viewport.getCurrentImageIdIndex()
      const next = cur >= stack.length - 1 ? 0 : cur + 1
      viewport.setImageIdIndex(next)
    }, intervalMs)
    return () => window.clearInterval(id)
  }, [playing, fps, stack.length, getViewport])

  const stepFrame = useCallback((delta: number, wrap = true) => {
    const viewport = getViewport()
    if (!viewport || stack.length === 0) return
    const cur = viewport.getCurrentImageIdIndex()
    let next = cur + delta
    if (!wrap) next = Math.min(stack.length - 1, Math.max(0, next))
    if (next === cur) return
    if (next < 0) next = stack.length - 1
    if (next >= stack.length) next = 0
    if (stepBusyRef.current) return
    stepBusyRef.current = true
    // Safety valve: never block stepping for long if a load hangs.
    const release = window.setTimeout(() => { stepBusyRef.current = false }, 8000)
    viewport.setImageIdIndex(next)
      .catch(() => { /* failed slice: allow stepping past it */ })
      .finally(() => { window.clearTimeout(release); stepBusyRef.current = false })
  }, [getViewport, stack.length])

  // Mouse wheel: same guarded step as the arrow keys (replaces Cornerstone's StackScrollTool,
  // which starts a new download for every wheel notch).
  useEffect(() => {
    const el = elementRef.current
    if (!el || !ready) return
    let acc = 0
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        // RadiAnt: Ctrl+wheel zooms (also a trackpad pinch).
        e.preventDefault()
        zoomByRef.current(e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP)
        return
      }
      e.preventDefault()
      acc += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY // Firefox reports lines
      if (Math.abs(acc) < 40) return // trackpads send many tiny deltas
      const dir = acc > 0 ? 1 : -1
      acc = 0
      stepFrame(dir, false)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [ready, stepFrame])

  // Browse series (B): left-drag up/down steps through the images. Uses the same guarded step as the
  // wheel (one image request at a time, so slow links do not queue hundreds of downloads); the
  // latest target wins once the pending image arrives.
  useEffect(() => {
    const el = elementRef.current
    if (!el || !ready) return
    let drag: { lastY: number; lastT: number; images: number; startIndex: number; pointerId: number } | null = null
    let target = -1
    let busy = false
    const go = () => {
      const viewport = getViewport()
      if (!viewport || busy || target < 0) return
      if (viewport.getCurrentImageIdIndex() === target) return
      busy = true
      const want = target
      viewport.setImageIdIndex(want)
        .catch(() => { /* failed slice: keep browsing */ })
        .finally(() => { busy = false; if (target !== want) go() })
    }
    const onDown = (e: PointerEvent) => {
      if (e.button === 2) { rightPressRef.current = { x: e.clientX, y: e.clientY }; rightDraggedRef.current = false }
      const slot = slotForPointer(e)
      if (!slot || slot === 'ctrlWindow' || mouseRef.current.bindings[slot] !== 'browse') return
      const viewport = getViewport()
      if (!viewport) return
      drag = { lastY: e.clientY, lastT: e.timeStamp, images: 0, startIndex: viewport.getCurrentImageIdIndex(), pointerId: e.pointerId }
      try { el.setPointerCapture(e.pointerId) } catch { /* ignore */ }
    }
    const onMove = (e: PointerEvent) => {
      const rp = rightPressRef.current
      if (rp && Math.hypot(e.clientX - rp.x, e.clientY - rp.y) > 4) rightDraggedRef.current = true
      if (!drag || e.pointerId !== drag.pointerId) return
      const n = stackRef.current.length
      if (n === 0) return
      // RadiAnt: dragging down goes forward; sideways does nothing; faster drags cover more images.
      const dy = e.clientY - drag.lastY
      const dt = Math.max(1, e.timeStamp - drag.lastT)
      drag.images += dy * browseImagesPerPixel((Math.abs(dy) / dt) * 1000)
      drag.lastY = e.clientY
      drag.lastT = e.timeStamp
      target = Math.min(n - 1, Math.max(0, drag.startIndex + Math.round(drag.images)))
      go()
    }
    const onUp = (e: PointerEvent) => {
      if (e.button === 2) {
        rightPressRef.current = null
        const pending = pendingMenuRef.current
        pendingMenuRef.current = null
        if (pending && !rightDraggedRef.current) openMeasurementMenuRef.current(pending.x, pending.y)
        if (pending) rightDraggedRef.current = false
      }
      if (!drag || e.pointerId !== drag.pointerId) return
      drag = null
      try { el.releasePointerCapture(e.pointerId) } catch { /* ignore */ }
    }
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    return () => {
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
    }
  }, [ready, getViewport])

  // How much of the series is in memory, for the loading bar.
  useEffect(() => {
    const ids = stack.map((s) => s.imageId)
    if (!ready || ids.length < 2) { setLoadedCount(ids.length); return }
    const tick = () => { const n = countLoaded(ids); setLoadedCount(n); return n >= ids.length }
    if (tick()) return
    const id = window.setInterval(() => { if (tick()) window.clearInterval(id) }, 500)
    return () => window.clearInterval(id)
  }, [ready, stack])

  const rightPressRef = useRef<{ x: number; y: number } | null>(null)
  const pendingMenuRef = useRef<{ x: number; y: number } | null>(null)
  const openMeasurementMenuRef = useRef<(x: number, y: number) => void>(() => {})
  /** A right-drag (zoom, pan, drawing…) must not end in the right-click menu. */
  const rightDraggedRef = useRef(false)

  // ---------------------------------------------------------------- series sync handle

  const pendingIndexRef = useRef<number | null>(null)
  const movingRef = useRef(false)

  const goToIndex = useCallback((index: number) => {
    pendingIndexRef.current = index
    if (movingRef.current) return // the latest request is taken when the current image arrives
    const run = () => {
      const viewport = getViewport()
      const target = pendingIndexRef.current
      pendingIndexRef.current = null
      const total = stackRef.current.length
      if (!viewport || target == null || total === 0) return
      const t = Math.min(total - 1, Math.max(0, target))
      if (t === viewport.getCurrentImageIdIndex()) return
      movingRef.current = true
      syncingRef.current = true
      viewport.setImageIdIndex(t)
        .catch(() => { /* failed slice: next request may succeed */ })
        .finally(() => {
          syncingRef.current = false
          movingRef.current = false
          setStackIndex(t)
          const entry = stackRef.current[t]
          if (entry) onInstanceChangeRef.current(entry.instanceIndex)
          if (pendingIndexRef.current != null) run()
        })
    }
    run()
  }, [getViewport])

  const currentIndex = useCallback(() => getViewport()?.getCurrentImageIdIndex() ?? 0, [getViewport])

  const cameraState = useCallback((): CameraSyncState | null => {
    const viewport = getViewport()
    const el = elementRef.current
    if (!viewport || !el?.clientHeight) return null
    const cam = viewport.getCamera()
    if (!cam.parallelScale) return null
    const pan = viewport.getPan() as unknown as number[]
    return { mmPerPx: (2 * cam.parallelScale) / el.clientHeight, pan: [pan[0] ?? 0, pan[1] ?? 0] }
  }, [getViewport])

  /** Same physical scale (mm per screen pixel) and the same pan in mm (RadiAnt: same anatomy). */
  const applyCamera = useCallback((state: CameraSyncState) => {
    const viewport = getViewport()
    const el = elementRef.current
    if (!viewport || !el?.clientHeight) return
    remoteCameraRef.current = true
    try {
      viewport.setCamera({ parallelScale: (state.mmPerPx * el.clientHeight) / 2 })
      viewport.setPan(state.pan as unknown as Types.Point2)
      viewport.render()
    } finally {
      remoteCameraRef.current = false
    }
    setZoomLevel(readMagnificationRef.current(viewport))
  }, [getViewport])

  const applyWindow = useCallback((w: WindowSyncState) => {
    const viewport = getViewport()
    if (!viewport) return
    remoteWindowRef.current = true
    try {
      applyWl(viewport, { center: w.center, width: w.width })
    } finally {
      remoteWindowRef.current = false
    }
    setWl({ center: w.center, width: w.width })
    if (w.invert !== invertRef.current) {
      remoteInvertRef.current = true
      setInvert(w.invert)
    }
  }, [getViewport])

  const dicomTagsTarget = useCallback((): DicomTagsTarget | null => {
    const imageId = getViewport()?.getCurrentImageId()
    const where = imageId ? stackLookupRef.current.byImageId.get(imageId) : undefined
    if (!imageId || !where) return null
    const desc = persistRef.current?.seriesDescription ?? seriesDescription
    return { imageId, title: locationLabel(desc, where.instanceIndex + 1, where.frame, where.multiFrame), seriesUid, sopUid: where.sop }
  }, [getViewport, seriesDescription, seriesUid])

  const timeIntensitySource = useCallback(async (): Promise<TicSource | null> => {
    const el = elementRef.current
    const imageId = getViewport()?.getCurrentImageId()
    const where = imageId ? stackLookupRef.current.byImageId.get(imageId) : undefined
    if (!el || !imageId || !where) return null
    const onImage = (annotation.state.getAnnotations(EllipticalROITool.toolName, el) || [])
      .filter((a) => a.metadata?.referencedImageId === imageId && a.annotationUID)
    if (!onImage.length) return null
    const selected = new Set(annotation.selection.getAnnotationsSelected())
    const ann = onImage.find((a) => selected.has(a.annotationUID!)) ?? onImage[0]
    const stats = Object.values((ann.data as { cachedStats?: Record<string, { mean?: unknown }> }).cachedStats ?? {})
      .find((v) => typeof v?.mean === 'number')
    if (!stats) return null
    return { imageId, mean: stats.mean as number, imageNumber: where.instanceIndex + 1, snapshot: await captureViewport(el) }
  }, [getViewport])

  useImperativeHandle(ref, () => ({ currentIndex, goToIndex, cameraState, applyCamera, applyWindow, dicomTagsTarget, timeIntensitySource }),
    [currentIndex, goToIndex, cameraState, applyCamera, applyWindow, dicomTagsTarget, timeIntensitySource])

  /**
   * Magnification as RadiAnt means it: screen pixels per image pixel (100% = 1:1), using physical
   * pixels so it matches on scaled displays.
   */
  const readMagnification = useCallback((viewport: Types.IStackViewport): number => {
    const el = elementRef.current
    const cam = viewport.getCamera()
    const spacing = viewport.getImageData()?.spacing
    const rowMm = spacing?.[1] || 1
    if (!el || !cam.parallelScale || !el.clientHeight) return viewport.getZoom()
    return (el.clientHeight * window.devicePixelRatio * rowMm) / (2 * cam.parallelScale)
  }, [])

  const readMagnificationRef = useRef(readMagnification)
  readMagnificationRef.current = readMagnification

  const zoomBy = useCallback((factor: number) => {
    const viewport = getViewport()
    if (!viewport) return
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, viewport.getZoom() * factor))
    viewport.setZoom(next)
    viewport.render()
    setZoomLevel(readMagnification(viewport))
  }, [getViewport, readMagnification])

  zoomByRef.current = zoomBy

  /** Zoom ▾ 100% / 200% / 400% / 800% (Ctrl+1–4): image pixels to screen pixels, centre kept. */
  const setMagnification = useCallback((factor: number) => {
    const viewport = getViewport()
    const el = elementRef.current
    const rowMm = viewport?.getImageData()?.spacing?.[1] || 1
    if (!viewport || !el?.clientHeight) return
    viewport.setCamera({ parallelScale: (el.clientHeight * window.devicePixelRatio * rowMm) / (2 * factor) })
    viewport.render()
    setZoomLevel(readMagnification(viewport))
  }, [getViewport, readMagnification])

  const fitToWindow = useCallback(() => {
    const viewport = getViewport()
    if (!viewport) return
    viewport.resetCamera()
    viewport.render()
    setZoomLevel(readMagnification(viewport))
  }, [getViewport, readMagnification])

  /** Rotation and flips as the viewport has them now. */
  const readPresentation = useCallback((viewport: Types.IStackViewport) => {
    const p = viewport.getViewPresentation({ rotation: true, flipHorizontal: true, flipVertical: true })
    return {
      rotation: ((Math.round(p.rotation ?? viewport.getRotation()) % 360) + 360) % 360,
      flipH: Boolean(p.flipHorizontal),
      flipV: Boolean(p.flipVertical),
    }
  }, [])


  const applyPresentation = useCallback((viewport: Types.IStackViewport, rotation: number, flipH: boolean, flipV: boolean) => {
    // Flipped both ways is a 180° rotation; show it that way, as RadiAnt does ("R: 180°").
    let r = rotation
    if (flipH && flipV) { r += 180; flipH = false; flipV = false }
    r = ((r % 360) + 360) % 360
    setFlips(viewport, flipH, flipV)
    viewport.setViewPresentation({ rotation: r })
    viewport.render()
    // Show what the viewport really has, not what was asked for.
    const p = viewport.getViewPresentation({ rotation: true, flipHorizontal: true, flipVertical: true })
    setRotation(((Math.round(p.rotation ?? r) % 360) + 360) % 360)
    setFlipped(Boolean(p.flipHorizontal))
    setFlippedV(Boolean(p.flipVertical))
  }, [])

  /** Positive = clockwise (Ctrl+] in RadiAnt), negative = counter-clockwise (Ctrl+[). */
  const rotateBy = useCallback((degrees: number) => {
    const viewport = getViewport()
    if (!viewport) return
    const p = readPresentation(viewport)
    applyPresentation(viewport, p.rotation + degrees, p.flipH, p.flipV)
  }, [getViewport, readPresentation, applyPresentation])

  const toggleFlip = useCallback((axis: 'h' | 'v' = 'h') => {
    const viewport = getViewport()
    if (!viewport) return
    const p = readPresentation(viewport)
    applyPresentation(viewport, p.rotation, axis === 'h' ? !p.flipH : p.flipH, axis === 'v' ? !p.flipV : p.flipV)
  }, [getViewport, readPresentation, applyPresentation])

  /** Clear transformations (Ctrl+Shift+\): rotation and flips only; window and zoom stay. */
  const clearTransformations = useCallback(() => {
    const viewport = getViewport()
    if (!viewport) return
    applyPresentation(viewport, 0, false, false)
  }, [getViewport, applyPresentation])

  const resetView = useCallback(() => {
    const viewport = getViewport()
    if (!viewport) return
    viewport.resetCamera()
    viewport.resetProperties()
    setFlips(viewport, false, false)
    viewport.setViewPresentation({ rotation: 0 })
    viewport.resetCamera() // fit again after un-flipping
    viewport.render()
    setInvert(false)
    setRotation(0)
    setFlipped(false)
    setFlippedV(false)
    setZoomLevel(readMagnification(viewport))
    const props = viewport.getProperties()
    if (props.voiRange) {
      const { windowWidth, windowCenter } = utilities.windowLevel.toWindowLevel(
        props.voiRange.lower,
        props.voiRange.upper,
      )
      setWl({ center: windowCenter, width: windowWidth })
      setWlTag({ label: 'D', center: windowCenter, width: windowWidth })
    }
  }, [getViewport, readMagnification])

  const refreshAnnotations = useCallback(() => {
    const viewport = getViewport()
    viewport?.render()
    try {
      toolUtilities.triggerAnnotationRenderForViewportIds([viewportId])
    } catch {
      /* viewport may not be ready */
    }
    setSelectedCount(annotation.selection.getAnnotationsSelectedCount())
  }, [getViewport, viewportId])

  const deleteAnnotationUids = useCallback((requested: string[]) => {
    // Other users' saved measurements are read-only.
    const uids = requested.filter((uid) => !annotation.locking.isAnnotationLocked(uid))
    if (uids.length === 0) return false
    const p = persistRef.current
    for (const uid of uids) {
      annotation.state.removeAnnotation(uid)
      const timer = saveTimersRef.current.get(uid)
      if (timer) { window.clearTimeout(timer); saveTimersRef.current.delete(uid) }
      if (p?.canEdit) {
        deleteMeasurement(p.studyId, uid).catch((e) => {
          console.warn('[telerad] could not delete measurement', e)
          setSaveError(true)
        })
      }
    }
    annotation.selection.deselectAnnotation()
    setCtxMenu(null)
    refreshAnnotations()
    setSelectedCount(0)
    return true
  }, [refreshAnnotations])

  const deleteSelectedMeasurements = useCallback(() => {
    return deleteAnnotationUids(annotation.selection.getAnnotationsSelected())
  }, [deleteAnnotationUids])


  // ---------------------------------------------------------------- saved measurements

  const saveNow = useCallback(async (uid: string, attempt = 0) => {
    const p = persistRef.current
    const ann = annotation.state.getAnnotation(uid) as unknown as AnnotationLike | undefined
    if (!p?.canEdit || !ann?.metadata?.toolName || !ann.metadata.referencedImageId) return
    const where = stackLookupRef.current.byImageId.get(ann.metadata.referencedImageId)
    if (!where) return
    const summary = measurementSummary(ann.metadata.toolName, ann.data.cachedStats)
    // A copy on a slice that is not shown gets its values only when that slice is drawn (then it is saved
    // again, "StatsUpdated" below): waiting for them only delays the save.
    const onShownImage = getViewport()?.getCurrentImageId() === ann.metadata.referencedImageId
    if (summary == null && attempt < 3 && onShownImage) {
      // Statistics are computed on the next render; try again shortly.
      const t = window.setTimeout(() => { void saveNow(uid, attempt + 1) }, SAVE_DELAY_MS)
      saveTimersRef.current.set(uid, t)
      return
    }
    try {
      await saveMeasurement(p.studyId, uid, {
        seriesInstanceUid: seriesUid,
        sopInstanceUid: where.sop,
        frameNumber: where.frame,
        toolName: ann.metadata.toolName,
        data: serializeAnnotation(ann),
        summary,
        location: locationLabel(p.seriesDescription, where.instanceIndex + 1, where.frame, where.multiFrame),
        groupId: typeof (ann.metadata as { groupId?: unknown }).groupId === 'string' ? (ann.metadata as { groupId?: string }).groupId : null,
      })
      setSaveError(false)
    } catch (e) {
      console.warn('[telerad] could not save measurement', e)
      setSaveError(true)
    }
  }, [seriesUid, getViewport])

  const scheduleSave = useCallback((uid: string) => {
    const timers = saveTimersRef.current
    const prev = timers.get(uid)
    if (prev) window.clearTimeout(prev)
    timers.set(uid, window.setTimeout(() => { timers.delete(uid); void saveNow(uid) }, SAVE_DELAY_MS))
  }, [saveNow])

  // Save finished / edited measurements of this stack.
  useEffect(() => {
    if (!persist?.canEdit) return
    const measureNames = new Set(Object.values(MEASURE_TOOL_NAMES))
    const onEvent = (evt: Event) => {
      const d = (evt as CustomEvent).detail as { annotation?: AnnotationLike; changeType?: string }
      const ann = d?.annotation
      if (!ann?.annotationUID || !ann.metadata?.toolName || !measureNames.has(ann.metadata.toolName)) return
      const imageId = ann.metadata.referencedImageId
      if (!imageId || !stackLookupRef.current.byImageId.has(imageId)) return
      if (annotation.locking.isAnnotationLocked(ann.annotationUID)) return
      const uid = ann.annotationUID
      if (evt.type === ToolsEnums.Events.ANNOTATION_MODIFIED && !SAVE_CHANGE_TYPES.has(d.changeType ?? '')) {
        // Values computed for the first time (a duplicated copy on a slice not shown before):
        // store them if the saved row has none yet.
        if (d.changeType !== 'StatsUpdated' || !persistRef.current) return
        void loadMeasurements(persistRef.current.studyId).then((rows) => {
          const row = rows.get(uid)
          if (row && !row.summary && measurementSummary(ann.metadata.toolName!, ann.data.cachedStats) != null) scheduleSave(uid)
        }).catch(() => {})
        return
      }
      scheduleSave(uid)
    }
    eventTarget.addEventListener(ToolsEnums.Events.ANNOTATION_COMPLETED, onEvent)
    eventTarget.addEventListener(ToolsEnums.Events.ANNOTATION_MODIFIED, onEvent)
    return () => {
      eventTarget.removeEventListener(ToolsEnums.Events.ANNOTATION_COMPLETED, onEvent)
      eventTarget.removeEventListener(ToolsEnums.Events.ANNOTATION_MODIFIED, onEvent)
    }
  }, [persist?.canEdit, scheduleSave])

  // Flush pending saves when the viewport goes away (series change, leaving the study).
  useEffect(() => () => {
    for (const [uid, t] of saveTimersRef.current) { window.clearTimeout(t); void saveNow(uid) }
    saveTimersRef.current.clear()
  }, [saveNow])

  // ---------------------------------------------------------------- bulk delete (Edit measurements ›)

  /** This pane's measurements whose image passes the filter: deletable ones and locked (other users') ones. */
  const findMeasurements = useCallback((imageFilter: (imageId: string) => boolean, skip?: Set<string>) => {
    const names = new Set(Object.values(MEASURE_TOOL_NAMES))
    const unlocked: string[] = []
    let locked = 0
    for (const a of annotation.state.getAllAnnotations()) {
      const uid = a.annotationUID
      const meta = a.metadata as { toolName?: string; referencedImageId?: string } | undefined
      if (!uid || !meta?.toolName || !names.has(meta.toolName)) continue
      if (!meta.referencedImageId || !imageFilter(meta.referencedImageId)) continue
      if (skip?.has(uid)) continue
      skip?.add(uid)
      if (annotation.locking.isAnnotationLocked(uid)) locked++
      else unlocked.push(uid)
    }
    return { unlocked, locked }
  }, [])

  const currentImageId = useCallback((): string | undefined => {
    try { return getViewport()?.getCurrentImageId() } catch { return undefined }
  }, [getViewport])

  const onCurrentImage = useCallback((skip?: Set<string>) => {
    const id = currentImageId()
    return id ? findMeasurements((imageId) => imageId === id, skip) : { unlocked: [], locked: 0 }
  }, [currentImageId, findMeasurements])

  const inThisSeries = useCallback(() => {
    const lookup = stackLookupRef.current.byImageId
    return findMeasurements((imageId) => lookup.has(imageId))
  }, [findMeasurements])

  const scheduleSaveRef = useRef(scheduleSave)
  scheduleSaveRef.current = scheduleSave

  /**
   * RadiAnt deletes at once with no confirmation. Telerad does the same on screen, and shows
   * "N measurements deleted · Undo" for 10 s before deleting them on the server.
   */
  const bulkDelete = useCallback((uids: string[], kept: number) => {
    const el = elementRef.current
    const anns = uids
      .map((uid) => annotation.state.getAnnotation(uid))
      .filter((a): a is NonNullable<typeof a> => Boolean(a?.annotationUID))
    if (anns.length === 0 && kept === 0) return
    const p = persistRef.current
    const studyId = p?.canEdit ? p.studyId : null
    const ids = anns.map((a) => a.annotationUID!)
    for (const uid of ids) {
      annotation.selection.deselectAnnotation(uid)
      annotation.state.removeAnnotation(uid)
      const timer = saveTimersRef.current.get(uid)
      if (timer) { window.clearTimeout(timer); saveTimersRef.current.delete(uid) }
    }
    const evicted = studyId ? evictCachedMeasurements(studyId, ids) : Promise.resolve([])
    setCtxMenu(null)
    refreshAnnotations()
    registerDelete({
      count: anns.length,
      kept,
      commit: () => {
        if (!studyId) return
        for (const uid of ids) {
          deleteMeasurement(studyId, uid).catch((e) => {
            console.warn('[telerad] could not delete measurement', e)
            setSaveError(true)
          })
        }
      },
      restore: () => {
        for (const a of anns) {
          const group = el ?? (a.metadata as { FrameOfReferenceUID?: string }).FrameOfReferenceUID
          if (!group) continue
          // Recompute statistics (and so the label) when it is drawn again.
          a.invalidated = true
          try { annotation.state.addAnnotation(a, group) } catch { /* pane gone */ }
        }
        refreshAnnotations()
        if (!studyId) return
        void evicted.then(async (rows) => {
          await restoreCachedMeasurements(studyId, rows)
          // Deleted before their first save reached the server: save them now.
          const saved = new Set(rows.map((r) => r.id))
          for (const uid of ids) if (!saved.has(uid)) scheduleSaveRef.current(uid)
        })
      },
    })
  }, [refreshAnnotations])

  // A pane that goes away cannot put measurements back: settle any pending Undo.
  useEffect(() => () => commitPendingDeletes(), [])

  // Shift+Del / menu: every mounted pane answers for the image it currently shows.
  useEffect(() => {
    const onRequest = (evt: Event) => {
      const d = (evt as CustomEvent<VisiblePanesDetail & { seen: Set<string> }>).detail
      if (!d) return
      const found = onCurrentImage(d.seen)
      if (d.action === 'count') d.count += found.unlocked.length
      else bulkDelete(found.unlocked, found.locked)
    }
    window.addEventListener(VISIBLE_PANES_EVENT, onRequest)
    return () => window.removeEventListener(VISIBLE_PANES_EVENT, onRequest)
  }, [onCurrentImage, bulkDelete])

  // Redraw the study's saved measurements on this stack once it is shown.
  useEffect(() => {
    const p = persistRef.current
    const el = elementRef.current
    if (!ready || loading || !p || !el || stack.length === 0) return
    let cancelled = false
    loadMeasurements(p.studyId).then((rows) => {
      if (cancelled) return
      let added = 0
      for (const m of rows.values()) {
        const imageId = stackLookupRef.current.byKey.get(`${m.sopInstanceUid}#${m.frameNumber}`)
        if (!imageId || annotation.state.getAnnotation(m.id)) continue
        let saved: { metadata?: Record<string, unknown>; data?: Record<string, unknown> }
        try { saved = JSON.parse(m.data) } catch { continue }
        const ann = {
          annotationUID: m.id,
          highlighted: false,
          invalidated: true,
          isLocked: false,
          isVisible: true,
          metadata: { ...(saved.metadata || {}), toolName: m.toolName, referencedImageId: imageId },
          data: { ...(saved.data || {}), cachedStats: {} },
        }
        try {
          annotation.state.addAnnotation(ann as never, el)
        } catch {
          continue
        }
        if (!p.canEdit || (!m.mine && !p.canEditOthers)) annotation.locking.setAnnotationLocked(m.id, true)
        added++
      }
      if (added) refreshAnnotations()
    }).catch((e) => console.warn('[telerad] could not load saved measurements', e))
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- persist read via ref; reload per stack/study
  }, [ready, loading, stack, persist?.studyId, refreshAnnotations])

  // ---------------------------------------------------------------- key images

  const currentEntry = stack[stackIndex]
  const currentSop = currentEntry ? instances[currentEntry.instanceIndex]?.sopUid : undefined
  const currentKeyImage = persist && currentSop
    ? persist.keyImages.find((k) => k.sopInstanceUid === currentSop && k.frameNumber === currentEntry!.frameIndex)
    : undefined
  const [keyBusy, setKeyBusy] = useState(false)

  const toggleKeyImage = useCallback(async () => {
    const p = persistRef.current
    const el = elementRef.current
    const entry = stackRef.current[stackIndex]
    if (!p?.canEdit || !el || !entry || keyBusy) return
    const inst = instancesRef.current[entry.instanceIndex]
    if (!inst) return
    setKeyBusy(true)
    try {
      const existing = p.keyImages.find((k) => k.sopInstanceUid === inst.sopUid && k.frameNumber === entry.frameIndex)
      if (existing) {
        if (existing.mine || p.canEditOthers) await p.onRemoveKeyImage(existing.id)
      } else {
        const snapshot = await captureViewport(el).catch(() => null)
        await p.onAddKeyImage({
          seriesInstanceUid: seriesUid,
          sopInstanceUid: inst.sopUid,
          frameNumber: entry.frameIndex,
          windowCenter: wl.width > 0 ? wl.center : null,
          windowWidth: wl.width > 0 ? wl.width : null,
          location: locationLabel(p.seriesDescription, entry.instanceIndex + 1, entry.frameIndex, (inst.numberOfFrames || 1) > 1),
          snapshotDataUrl: snapshot,
        })
      }
      setSaveError(false)
    } catch (e) {
      console.warn('[telerad] key image failed', e)
      setSaveError(true)
    } finally {
      setKeyBusy(false)
    }
  }, [stackIndex, keyBusy, seriesUid, wl])
  const toggleKeyImageRef = useRef(toggleKeyImage)
  toggleKeyImageRef.current = toggleKeyImage

  // Apply a requested window/level (jump to key image) once the image is on screen.
  useEffect(() => {
    if (!windowOverride || !ready || loading || !(windowOverride.width > 0)) return
    const viewport = getViewport()
    if (!viewport) return
    applyWl(viewport, windowOverride)
    setWl({ center: windowOverride.center, width: windowOverride.width })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-apply only for a new request
  }, [windowOverride?.key, ready, loading, getViewport])

  /** Esc: drop an unfinished length draw without leaving a stub annotation.
   *  Returns true only when a *new* in-progress annotation was discarded — never
   *  for modify/select of a finished measurement (that must fall through to Delete). */
  const cancelUnfinishedMeasurement = useCallback(() => {
    const el = elementRef.current
    if (!el) return false
    const tg = ToolGroupManager.getToolGroup(toolGroupId)
    const drawing = Object.values(MEASURE_TOOL_NAMES)
      .map((name) => tg?.getToolInstance(name) as { editData?: { newAnnotation?: boolean } } | undefined)
      .find((t) => t?.editData?.newAnnotation)
    const lengthTool = drawing as {
      isDrawing?: boolean
      editData?: {
        newAnnotation?: boolean
        annotation?: { annotationUID?: string }
      }
      cancel?: (element: HTMLDivElement) => string | undefined
    } | undefined

    // Finished measurements keep editData briefly while selected/moved; only a
    // brand-new draw (newAnnotation) is "unfinished".
    const wasNew = Boolean(lengthTool?.editData?.newAnnotation)
    if (!wasNew) return false

    const pendingUid = lengthTool?.editData?.annotation?.annotationUID
    try {
      lengthTool?.cancel?.(el)
    } catch {
      /* ignore */
    }
    try {
      cancelActiveManipulations(el)
    } catch {
      /* ignore */
    }

    if (pendingUid) {
      annotation.state.removeAnnotation(pendingUid)
    }
    refreshAnnotations()
    return true
  }, [toolGroupId, refreshAnnotations])

  useEffect(() => {
    function onSelectionChange() {
      setSelectedCount(annotation.selection.getAnnotationsSelectedCount())
    }
    eventTarget.addEventListener(ToolsEnums.Events.ANNOTATION_SELECTION_CHANGE, onSelectionChange)
    return () => {
      eventTarget.removeEventListener(ToolsEnums.Events.ANNOTATION_SELECTION_CHANGE, onSelectionChange)
    }
  }, [])

  /** Right-click on a measurement: select it and show its menu (Telerad). */
  const openMeasurementMenu = useCallback((clientX: number, clientY: number) => {
    const el = elementRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const canvasPoint: [number, number] = [clientX - rect.left, clientY - rect.top]
    try {
      // RadiAnt: right-click on a measurement selects it. No menu on empty image (RadiAnt shows a
      // series picker there; separate card).
      const near = toolUtilities.getAnnotationNearPoint(el, canvasPoint, 12)
      if (!near?.annotationUID) {
        setCtxMenu(null)
        return
      }
      annotation.selection.setAnnotationSelected(near.annotationUID, true)
      setSelectedCount(1)
      setCtxMenu({ clientX, clientY, annotationUID: near.annotationUID, source: 'image' })
      getViewport()?.render()
    } catch {
      setCtxMenu(null)
    }
  }, [getViewport])
  openMeasurementMenuRef.current = openMeasurementMenu

  const onAnnotationContextMenu = useCallback((e: ReactMouseEvent<HTMLDivElement>) => {
    e.preventDefault()
    e.stopPropagation()
    // Linux sends contextmenu when the right button goes down: decide on release (a drag gets no menu).
    if (rightPressRef.current) { pendingMenuRef.current = { x: e.clientX, y: e.clientY }; return }
    if (rightDraggedRef.current) { rightDraggedRef.current = false; return }
    openMeasurementMenu(e.clientX, e.clientY)
  }, [openMeasurementMenu])

  // ---------------------------------------------------------------- copy / paste (RadiAnt Ctrl+C / Ctrl+Shift+C / Ctrl+V)

  const [clipCount, setClipCount] = useState(() => getClipboard().length)
  useEffect(() => subscribeClipboard(() => setClipCount(getClipboard().length)), [])

  /** Plane normal and origin of an image from its DICOM plane tags. */
  const planeOf = (imageId: string): { normal: ClipVec3 | null; origin: ClipVec3 | null } => {
    const p = metaData.get('imagePlaneModule', imageId) as {
      rowCosines?: number[]; columnCosines?: number[]; imagePositionPatient?: number[]
    } | undefined
    const r = p?.rowCosines
    const c = p?.columnCosines
    const origin = p?.imagePositionPatient && p.imagePositionPatient.length >= 3
      ? [p.imagePositionPatient[0], p.imagePositionPatient[1], p.imagePositionPatient[2]] as ClipVec3 : null
    if (!r || !c || r.length < 3 || c.length < 3) return { normal: null, origin }
    const n: ClipVec3 = [r[1] * c[2] - r[2] * c[1], r[2] * c[0] - r[0] * c[2], r[0] * c[1] - r[1] * c[0]]
    const len = Math.hypot(n[0], n[1], n[2])
    return { normal: len > 1e-9 ? [n[0] / len, n[1] / len, n[2] / len] : null, origin }
  }

  /** Clipboard items from these annotations (world + pixel positions). */
  const toClipItems = useCallback((uids: string[]): ClipItem[] => {
    const out: ClipItem[] = []
    for (const uid of uids) {
      const a = annotation.state.getAnnotation(uid) as unknown as {
        metadata: Record<string, unknown> & { toolName?: string; referencedImageId?: string }
        data: { handles?: Record<string, unknown> & { points?: number[][] }; label?: string }
      } | undefined
      const imageId = a?.metadata.referencedImageId
      const pts = a?.data.handles?.points
      if (!a?.metadata.toolName || !imageId || !pts?.length) continue
      const { referencedImageId: _r, ...metadata } = a.metadata
      void _r
      const { points: _p, ...handles } = a.data.handles ?? {}
      void _p
      let image: [number, number][]
      try { image = pts.map((p) => utilities.worldToImageCoords(imageId, p as Types.Point3) as [number, number]) } catch { continue }
      out.push({
        toolName: a.metadata.toolName,
        metadata,
        handles,
        label: typeof a.data.label === 'string' ? a.data.label : '',
        world: pts.map((p) => [p[0], p[1], p[2]] as ClipVec3),
        image,
        studyUid,
        normal: planeOf(imageId).normal,
      })
    }
    return out
  }, [studyUid])

  const copySelected = useCallback((): boolean => {
    const names = new Set(Object.values(MEASURE_TOOL_NAMES))
    const uids = annotation.selection.getAnnotationsSelected().filter((uid) =>
      names.has(((annotation.state.getAnnotation(uid)?.metadata ?? {}) as { toolName?: string }).toolName ?? ''))
    const clip = toClipItems(uids)
    if (!clip.length) return false
    setClipboard(clip)
    return true
  }, [toClipItems])

  /** Selected measurements of this pane as clipboard items (for Duplicate in other panels). */
  const selectedItems = useCallback((): ClipItem[] => {
    const names = new Set(Object.values(MEASURE_TOOL_NAMES))
    const lookup = stackLookupRef.current.byImageId
    const uids = annotation.selection.getAnnotationsSelected().filter((uid) => {
      const m = (annotation.state.getAnnotation(uid)?.metadata ?? {}) as { toolName?: string; referencedImageId?: string }
      return names.has(m.toolName ?? '') && Boolean(m.referencedImageId && lookup.has(m.referencedImageId))
    })
    return toClipItems(uids)
  }, [toClipItems])

  const selectedItemsRef = useRef(selectedItems)
  selectedItemsRef.current = selectedItems

  /** Other panes (count = how many would receive a duplicate). */
  const otherPanes = useCallback((items: ClipItem[] | null): number => {
    const detail: DuplicateDetail = { source: viewportId, items, count: 0 }
    window.dispatchEvent(new CustomEvent(DUPLICATE_EVENT, { detail }))
    return detail.count
  }, [viewportId])

  const uidsOnCurrentImage = useCallback((): string[] => {
    const id = getViewport()?.getCurrentImageId()
    const names = new Set(Object.values(MEASURE_TOOL_NAMES))
    if (!id) return []
    return annotation.state.getAllAnnotations()
      .filter((a) => a.annotationUID && names.has((a.metadata as { toolName?: string }).toolName ?? '')
        && (a.metadata as { referencedImageId?: string }).referencedImageId === id)
      .map((a) => a.annotationUID!)
  }, [getViewport])

  /**
   * Put clipboard items on one image of this pane (paste, duplicate). Same patient position for
   * parallel planes of the same study, otherwise same pixel position; `skipNonParallel` drops images of
   * another orientation (a localiser inside the series). Returns the new annotation ids.
   */
  const placeOnImage = useCallback((
    imageId: string,
    items: ClipItem[],
    opts: { select: boolean; groupId?: string; skipNonParallel?: boolean },
  ): string[] => {
    const el = elementRef.current
    const viewport = getViewport()
    if (!el || !viewport) return []
    const { normal, origin } = planeOf(imageId)
    const cam = viewport.getCamera()
    const added: string[] = []
    for (const item of items) {
      if (opts.skipNonParallel && item.normal && normal && !parallelPlanes(item.normal, normal)) continue
      let points: ClipVec3[]
      try {
        points = placePoints(item, {
          studyUid,
          normal,
          origin,
          imageToWorld: (ij) => utilities.imageToWorldCoords(imageId, ij as Types.Point2) as ClipVec3,
        })
      } catch { continue }
      const uid = utilities.uuidv4()
      const handles = { ...item.handles, points, activeHandleIndex: null } as Record<string, unknown>
      const tb = handles.textBox as Record<string, unknown> | undefined
      if (tb) handles.textBox = { ...tb, hasMoved: false } // let the label find its own place
      const ann = {
        annotationUID: uid,
        highlighted: false,
        invalidated: true,
        isLocked: false,
        isVisible: true,
        metadata: {
          ...item.metadata,
          ...(opts.groupId ? { groupId: opts.groupId } : {}),
          toolName: item.toolName,
          referencedImageId: imageId,
          viewPlaneNormal: cam.viewPlaneNormal,
          viewUp: cam.viewUp,
        },
        data: { handles, label: item.label, cachedStats: {} },
      }
      try { annotation.state.addAnnotation(ann as never, el) } catch { continue }
      if (opts.select) annotation.selection.setAnnotationSelected(uid, true, true)
      added.push(uid)
    }
    return added
  }, [getViewport, studyUid])

  const uidsOnCurrentImageRef = useRef(uidsOnCurrentImage)
  uidsOnCurrentImageRef.current = uidsOnCurrentImage

  /** Paste onto the image this pane shows; the copies are selected and saved like new drawings. */
  const pasteMeasurements = useCallback((fromItems?: ClipItem[]): boolean => {
    const clip = fromItems ?? getClipboard()
    const imageId = getViewport()?.getCurrentImageId()
    if (!clip.length || !imageId) return false
    annotation.selection.deselectAnnotation()
    const added = placeOnImage(imageId, clip, { select: true })
    if (!added.length) return false
    refreshAnnotations()
    if (persistRef.current?.canEdit) for (const uid of added) scheduleSaveRef.current(uid)
    return true
  }, [getViewport, placeOnImage, refreshAnnotations])

  /** The selected measurement(s) of this image, or the only one on it (RadiAnt Shift+Alt+D source). */
  const duplicateSourceUids = useCallback((): string[] => {
    const names = new Set(Object.values(MEASURE_TOOL_NAMES))
    const current = getViewport()?.getCurrentImageId()
    const sel = annotation.selection.getAnnotationsSelected().filter((uid) => {
      const m = (annotation.state.getAnnotation(uid)?.metadata ?? {}) as { toolName?: string; referencedImageId?: string }
      return names.has(m.toolName ?? '') && m.referencedImageId === current
    })
    if (sel.length) return sel
    const uids = uidsOnCurrentImageRef.current()
    return uids.length === 1 ? uids : []
  }, [getViewport])
  const duplicateSource = useCallback((): ClipItem[] => toClipItems(duplicateSourceUids()), [toClipItems, duplicateSourceUids])

  /**
   * RadiAnt Duplicate in all images of the series (Shift+Alt+D): the measurement is copied onto every
   * other image of the series at the same patient position, each with its own values, no message.
   * The copies share a group id (one line in the report) and are saved like new drawings.
   */
  const duplicateInSeries = useCallback((): boolean => {
    const sourceUids = duplicateSourceUids()
    const items = toClipItems(sourceUids)
    const viewport = getViewport()
    const current = viewport?.getCurrentImageId()
    if (!items.length || !current) return false
    const groupId = utilities.uuidv4()
    // The source joins the group: the report shows it once with "copied to N images".
    for (const uid of sourceUids) {
      const a = annotation.state.getAnnotation(uid)
      if (!a || annotation.locking.isAnnotationLocked(uid)) continue
      ;(a.metadata as unknown as Record<string, unknown>).groupId = groupId
      if (persistRef.current?.canEdit) scheduleSaveRef.current(uid)
    }
    const added: string[] = []
    for (const entry of stackRef.current) {
      if (entry.imageId === current) continue
      added.push(...placeOnImage(entry.imageId, items, { select: false, groupId, skipNonParallel: true }))
    }
    if (!added.length) return false
    refreshAnnotations()
    if (persistRef.current?.canEdit) for (const uid of added) scheduleSaveRef.current(uid)
    return true
  }, [duplicateSourceUids, toClipItems, getViewport, placeOnImage, refreshAnnotations])

  // RadiAnt Duplicate in other panels: paste onto the image each other pane shows (same rules as Paste:
  // same patient position for parallel planes of the same study, otherwise same pixel position).
  useEffect(() => {
    const onDup = (evt: Event) => {
      const d = (evt as CustomEvent<DuplicateDetail>).detail
      if (!d || d.source === viewportId) return
      d.count++
      if (d.items?.length) pasteMeasurementsRef.current(d.items)
    }
    window.addEventListener(DUPLICATE_EVENT, onDup)
    return () => window.removeEventListener(DUPLICATE_EVENT, onDup)
  }, [viewportId])
  const pasteMeasurementsRef = useRef(pasteMeasurements)
  pasteMeasurementsRef.current = pasteMeasurements

  // ---------------------------------------------------------------- commands (keys + menus)

  const selectedDeletable = useCallback(() => {
    const names = new Set(Object.values(MEASURE_TOOL_NAMES))
    const sel = annotation.selection.getAnnotationsSelected()
    let locked = 0
    const unlocked: string[] = []
    for (const uid of sel) {
      const a = annotation.state.getAnnotation(uid)
      if (!a || !names.has((a.metadata as { toolName?: string }).toolName ?? '')) continue
      if (annotation.locking.isAnnotationLocked(uid)) locked++
      else unlocked.push(uid)
    }
    return { unlocked, locked }
  }, [])

  const visiblePanes = useCallback((action: 'count' | 'delete') => {
    const detail = { action, count: 0, seen: new Set<string>() }
    window.dispatchEvent(new CustomEvent(VISIBLE_PANES_EVENT, { detail }))
    return detail.count
  }, [])

  /** Run a viewer command. Returns false when it does not apply (the key keeps its browser default). */
  const runCommand = useCallback((id: ShortcutId, presetKey?: number | null): boolean => {
    switch (id) {
      case 'wl.default': {
        const d = defaultWlRef.current
        if (!d) return true
        applyWindowRef.current(d, 'D')
        return true
      }
      case 'wl.full': {
        const viewport = getViewport()
        const imageId = viewport?.getCurrentImageId()
        const img = imageId ? cache.getImage(imageId) : undefined
        if (!img) return true
        let min = img.minPixelValue
        let max = img.maxPixelValue
        // Stored values → modality values (HU) unless the loader already scaled them.
        const scaled = Boolean((img as { preScale?: { scaled?: boolean } }).preScale?.scaled)
        if (!scaled) {
          const slope = img.slope || 1
          const intercept = img.intercept || 0
          ;[min, max] = [min * slope + intercept, max * slope + intercept].sort((x, y) => x - y)
        }
        applyWindowRef.current(fullDynamicWindow(min, max), 'F')
        return true
      }
      case 'wl.preset': {
        const p = presetKey != null ? presetForKey(presetsRef.current, presetKey) : undefined
        // RadiAnt: a key with no preset (8, 9 on CT) does nothing.
        if (p) applyWindowRef.current({ center: p.center, width: p.width }, p.showLabel ? p.name : null)
        return true
      }
      case 'wl.custom': setCustomDialog({ presets: false }); return true
      case 'tool.browse': setTool('browse'); return true
      case 'tool.wwwc': setTool('wwwc'); return true
      case 'tool.zoom': setTool('zoom'); return true
      case 'tool.pan': setTool('pan'); return true
      case 'tool.length': setTool('length'); return true
      case 'tool.ellipse': setTool('ellipse'); return true
      case 'tool.angle': setTool('angle'); return true
      case 'tool.cobb': setTool('cobb'); return true
      case 'tool.probe': setTool('probe'); return true
      case 'measure.deleteSelected': return deleteSelectedMeasurements()
      case 'measure.deleteImage': { const r = onCurrentImage(); bulkDelete(r.unlocked, r.locked); return true }
      case 'measure.deleteSeries': { const r = inThisSeries(); bulkDelete(r.unlocked, r.locked); return true }
      case 'measure.deleteVisible': visiblePanes('delete'); return true
      case 'measure.fontSmaller': changeMeasureFont(-1); return true
      case 'measure.fontLarger': changeMeasureFont(1); return true
      // Nothing selected: Ctrl+C keeps the browser's copy (RadiAnt copies the image; not built yet).
      case 'measure.copySelected': return copySelected()
      case 'measure.copyAll': {
        // Every measurement on this image, other users' too (copying never changes them).
        const all = toClipItems(uidsOnCurrentImage())
        if (all.length) setClipboard(all)
        return true // never let Ctrl+Shift+C open the DevTools inspector over the viewer
      }
      case 'measure.paste':
        if (!persistRef.current?.canEdit && persistRef.current) return false
        return pasteMeasurements()
      case 'measure.duplicatePanels': {
        const items = selectedItems()
        if (items.length) otherPanes(items)
        return true // Chrome's Ctrl+Shift+D (bookmark all tabs) must not open over the viewer
      }
      case 'measure.duplicateSeries':
        duplicateInSeries()
        return true
      case 'nav.nextImage': stepFrame(1); return true
      case 'nav.prevImage': stepFrame(-1); return true
      // RadiAnt: Page Down / Page Up skip 10 images and wrap around like the arrows.
      case 'nav.skipForward': stepFrame(10); return true
      case 'nav.skipBack': stepFrame(-10); return true
      case 'nav.nextSeries':
      case 'nav.prevSeries':
      case 'nav.firstSeries':
      case 'nav.lastSeries': {
        const step = ({ 'nav.nextSeries': 'next', 'nav.prevSeries': 'prev', 'nav.firstSeries': 'first', 'nav.lastSeries': 'last' } as const)[id]
        if (!onSeriesStepRef.current) return false
        onSeriesStepRef.current(step)
        return true
      }
      case 'nav.cine':
        if (!hasMultiFrame) return false
        setPlaying((v) => !v)
        return true
      case 'view.invert': setInvert((v) => !v); return true
      case 'view.reset': resetView(); return true
      case 'transform.rotateCcw': rotateBy(-90); return true
      case 'transform.rotateCw': rotateBy(90); return true
      case 'transform.rotate180': rotateBy(180); return true
      case 'transform.flipH': toggleFlip('h'); return true
      case 'transform.flipV': toggleFlip('v'); return true
      case 'transform.clear': clearTransformations(); return true
      case 'zoom.fill': fitToWindow(); return true
      case 'zoom.100': setMagnification(1); return true
      case 'zoom.200': setMagnification(2); return true
      case 'zoom.400': setMagnification(4); return true
      case 'zoom.800': setMagnification(8); return true
      case 'zoom.in': zoomBy(ZOOM_STEP); return true
      case 'zoom.out': zoomBy(1 / ZOOM_STEP); return true
      case 'sync.toggle':
        // Viewer only: F5 never reloads the page here (RadiAnt); without panes to link it does nothing.
        onToggleSyncRef.current?.()
        return true
      case 'file.print':
        if (!onPrintRef.current) return false
        onPrintRef.current()
        return true
      case 'help.online':
      case 'help.shortcuts':
        setHelpOpen(true)
        return true
      case 'view.keyImage': void toggleKeyImageRef.current(); return true
      default:
        return false // page-level commands (worklist, export, full screen) are handled by the page
    }
  }, [deleteSelectedMeasurements, onCurrentImage, inThisSeries, bulkDelete, visiblePanes, stepFrame, hasMultiFrame,
    copySelected, toClipItems, pasteMeasurements, uidsOnCurrentImage, selectedItems, otherPanes, duplicateInSeries,
    resetView, zoomBy, fitToWindow, setMagnification, rotateBy, toggleFlip, clearTransformations])
  const presetsRef = useRef(presets)
  presetsRef.current = presets
  const applyWindowRef = useRef<(w: WindowValues, label: string | null) => void>(() => {})
  const runCommandRef = useRef(runCommand)
  runCommandRef.current = runCommand

  /** Edit measurements › entries. Entries that cannot apply are greyed, never hidden (same shape as RadiAnt). */
  const buildEditMenu = useCallback((): MenuEntry[] => {
    const NOT_YET = 'Coming in a later update'
    const othersOnly = 'Only measurements by other users here (read-only)'
    const sel = selectedDeletable()
    const img = onCurrentImage()
    const series = inThisSeries()
    const visible = visiblePanes('count')
    const state = (n: number, locked: number, none: string) =>
      n > 0 ? {} : { disabled: true, title: locked > 0 ? othersOnly : none }
    const enabled: Partial<Record<ShortcutId, { disabled?: boolean; title?: string }>> = {
      'measure.copySelected': sel.unlocked.length + sel.locked > 0 ? {} : { disabled: true, title: 'No measurement selected' },
      'measure.copyAll': uidsOnCurrentImage().length > 0 ? {} : { disabled: true, title: 'No measurements on this image' },
      'measure.paste': getClipboard().length === 0 ? { disabled: true, title: 'Nothing copied yet' }
        : persistRef.current && !persistRef.current.canEdit ? { disabled: true, title: 'Read-only: measurements cannot be added' } : {},
      'measure.duplicatePanels': otherPanes(null) === 0 ? { disabled: true, title: 'Needs two or more panels' }
        : selectedItems().length === 0 ? { disabled: true, title: 'No measurement selected' } : {},
      'measure.duplicateSeries': stack.length < 2 ? { disabled: true, title: 'Only one image in this series' }
        : duplicateSource().length === 0 ? { disabled: true, title: 'Select a measurement (or have exactly one on this image)' } : {},
      'measure.deleteSelected': state(sel.unlocked.length, sel.locked, 'No measurement selected'),
      'measure.deleteImage': state(img.unlocked.length, img.locked, 'No measurements on this image'),
      'measure.deleteSeries': state(series.unlocked.length, series.locked, 'No measurements in this series'),
      'measure.deleteVisible': visible > 0 ? {} : { disabled: true, title: 'No measurements on the images shown' },
      'measure.fontSmaller': measureFontPx <= FONT_SIZES[0] ? { disabled: true, title: 'Smallest size' } : {},
      'measure.fontLarger': measureFontPx >= FONT_SIZES[FONT_SIZES.length - 1] ? { disabled: true, title: 'Largest size' } : {},
    }
    return EDIT_MEASUREMENTS_MENU.map((id, i): MenuEntry => id === '-'
      ? { kind: 'separator' }
      : {
          kind: 'item',
          id: `${id}-${i}`,
          label: getShortcut(id).label,
          shortcut: shortcutText(id),
          ...enabled[id],
          onSelect: () => { runCommandRef.current(id) },
        })
  }, [selectedDeletable, onCurrentImage, inThisSeries, visiblePanes, uidsOnCurrentImage, clipCount, otherPanes, selectedItems,
    duplicateSource, stack.length])

  const commandItem = useCallback((id: ShortcutId, key: string, extra: Partial<MenuEntry & { kind: 'item' }> = {}): MenuEntry => ({
    kind: 'item',
    id: key,
    label: getShortcut(id).label,
    shortcut: shortcutText(id),
    telerad: getShortcut(id).telerad,
    ...extra,
    onSelect: () => { runCommandRef.current(id) },
  }), [])

  const tableItems = useCallback((table: readonly (ShortcutId | '-')[]): MenuEntry[] =>
    table.map((id, i): MenuEntry => (id === '-' ? { kind: 'separator' } : commandItem(id, `${id}-${i}`))), [commandItem])

  /** RadiAnt "Adjust image window" ▾: Default, Full dynamic, ─, presets with keys, ─, Negative, ─, Custom window. */
  const windowMenuItems = (): MenuEntry[] => {
    const tagMatches = (label: string) => wlTag?.label === label
      && Math.abs(wlTag.center - wl.center) < 0.01 && Math.abs(wlTag.width - wl.width) < 0.01
    const presetItems: MenuEntry[] = presets.map((p) => ({
      kind: 'item',
      id: `wl-${p.id}`,
      label: p.name,
      shortcut: p.key != null ? String(p.key) : '',
      checked: activePreset?.id === p.id,
      onSelect: () => applyWindowPreset({ center: p.center, width: p.width }, p.showLabel ? p.name : null),
    }))
    return [
      commandItem('wl.default', 'wl-default', { checked: tagMatches('D') }),
      commandItem('wl.full', 'wl-full', { checked: tagMatches('F') }),
      ...(presetItems.length ? [{ kind: 'separator' } as MenuEntry, ...presetItems] : []),
      { kind: 'separator' },
      { ...commandItem('view.invert', 'wl-negative', { checked: invert }), shortcut: 'F11' } as MenuEntry,
      { kind: 'separator' },
      commandItem('wl.custom', 'wl-custom'),
      {
        kind: 'item',
        id: 'wl-save',
        label: 'Save current window as preset…',
        telerad: true,
        disabled: !(wl.width > 0),
        onSelect: () => setCustomDialog({ presets: true }),
      },
      {
        kind: 'item',
        id: 'wl-chips',
        label: 'Show preset buttons',
        telerad: true,
        checked: chipsOn,
        onSelect: () => {
          const next = !chipsOn
          setChipsOn(next)
          try { window.localStorage.setItem(CHIPS_KEY, next ? '1' : '0') } catch { /* blocked */ }
        },
      },
    ]
  }

  const menuItems = useCallback((source: MenuSource): MenuEntry[] => {
    if (source === 'window') return windowMenuItemsRef.current()
    if (source === 'browse') return tableItems(BROWSE_MENU)
    if (source === 'transform') {
      return [...tableItems(TRANSFORMATIONS_MENU), { kind: 'separator' }, commandItem('view.reset', 'view-reset')]
    }
    if (source === 'zoom') return tableItems(ZOOM_MENU)
    const edit: MenuEntry = { kind: 'submenu', id: 'edit-measurements', label: 'Edit measurements', items: buildEditMenu() }
    const advanced: MenuEntry = {
      kind: 'submenu', id: 'advanced-tools', label: 'Advanced tools',
      items: [{
        kind: 'item', id: 'measure.timeIntensity', label: getShortcut('measure.timeIntensity').label,
        shortcut: shortcutText('measure.timeIntensity'),
        onSelect: () => { window.dispatchEvent(new CustomEvent(TIME_INTENSITY_EVENT)) },
      }],
    }
    if (source === 'image') {
      // Telerad keeps a small menu on a measurement (RadiAnt shows a tool-specific one here).
      const sel = selectedDeletable()
      return [
        {
          kind: 'item',
          id: 'ctx-delete',
          label: getShortcut('measure.deleteSelected').label,
          shortcut: shortcutText('measure.deleteSelected'),
          disabled: sel.unlocked.length === 0,
          title: sel.unlocked.length === 0 ? 'Measurements by other users are read-only' : undefined,
          onSelect: () => { runCommandRef.current('measure.deleteSelected') },
        },
        edit,
      ]
    }
    // Measurements and tools ▾ (RadiAnt toolbar button #13), tools Telerad has, RadiAnt order.
    const tools: MenuEntry[] = MEASURE_TOOL_MENU.map((id) => {
      const sc = getShortcut(id)
      return {
        kind: 'item',
        id,
        label: sc.label,
        shortcut: shortcutText(id),
        telerad: sc.telerad,
        checked: `tool.${tool}` === id,
        onSelect: () => { runCommandRef.current(id) },
      }
    })
    return [...tools, { kind: 'separator' }, edit, advanced]
  }, [buildEditMenu, selectedDeletable, tool, tableItems])

  const windowMenuItemsRef = useRef(windowMenuItems)
  windowMenuItemsRef.current = windowMenuItems

  useEffect(() => {
    if (!active) return
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable) {
        return
      }
      // An open menu or modal dialog (Print preview, Share…) owns the keyboard (↑ ↓ Enter Esc).
      if (isPopupMenuOpen() || document.querySelector('[aria-modal="true"]')) return
      if (e.key === 'Escape' || e.key === 'Esc') {
        e.preventDefault()
        e.stopPropagation()
        if (ctxMenuRef.current) {
          setCtxMenu(null)
          return
        }
        // RadiAnt 2026.1 (checked 2026-11-28): Esc cancels a drawing in progress, otherwise it only
        // deselects. It never deletes a measurement (Del does).
        if (cancelUnfinishedMeasurement()) return
        if (annotation.selection.getAnnotationsSelectedCount() > 0) {
          annotation.selection.deselectAnnotation()
          refreshAnnotations()
        }
        return
      }
      // One table for every key (viewerShortcuts.ts). Modifiers must match exactly, so Ctrl+C no
      // longer selects the Cobb tool and Ctrl+Del is not plain Del.
      const shortcut = findShortcut(e)
      if (!shortcut) return
      if (runCommandRef.current(shortcut.id, presetKeyFromCode(e.code))) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    // Alt+left-drag draws the measurement (RadiAnt purple); a lone Alt must not open the browser menu bar.
    const onKeyUp = (e: KeyboardEvent) => { if (e.key === 'Alt') e.preventDefault() }
    // Capture so Esc still reaches us while Cornerstone is mid-draw, and so Ctrl+Shift+- / + are
    // taken before the browser zooms the page.
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keyup', onKeyUp, true)
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('keyup', onKeyUp, true) }
  }, [
    active,
    cancelUnfinishedMeasurement,
    refreshAnnotations,
  ])

  /** Apply a window from a preset / key / dialog; `label` is what the HUD shows ("D", "F", name, or none). */
  function applyWindowPreset(next: WindowValues, label: string | null) {
    const viewport = getViewport()
    if (!viewport || !(next.width > 0)) return
    setWlTag({ ...next, label })
    applyWl(viewport, next)
    setWl(next)
  }
  applyWindowRef.current = applyWindowPreset

  const activePreset = presets.find((p) => Math.abs(p.center - wl.center) < 0.01 && Math.abs(p.width - wl.width) < 0.01)

  const keyCombo = (id: ShortcutId) => shortcutText(id)
  const MeasureIcon = MEASURE_ICONS[lastMeasure]
  const measureId = `tool.${lastMeasure}` as ShortcutId

  // RadiAnt toolbar order for the active pane (buttons #9–#15); page-level buttons sit around it.
  const tools = showToolbar ? (
    <div className="viewport-tools" role="group" aria-label="Image tools">
      <ToolButton
        icon={IconStackScroll}
        label={getShortcut('tool.browse').label}
        shortcut={keyCombo('tool.browse')}
        shortLabel="Browse"
        pressed={tool === 'browse'}
        onClick={() => setTool('browse')}
        glyphSlots={slotsOf(mouse.bindings, 'browse')}
        srExtra={slotsText(mouse.bindings, 'browse')}
        onAssign={(slot) => assignTool(slot, 'browse')}
        menu={() => menuItems('browse')}
        menuLabel="Browse series menu"
      />
      <ToolButton
        icon={IconWindowLevel}
        label={getShortcut('tool.wwwc').label}
        shortcut={keyCombo('tool.wwwc')}
        shortLabel="Window"
        pressed={tool === 'wwwc'}
        onClick={() => setTool('wwwc')}
        glyphSlots={slotsOf(mouse.bindings, 'window')}
        srExtra={slotsText(mouse.bindings, 'window')}
        onAssign={(slot) => assignTool(slot, 'window')}
        menu={() => menuItems('window')}
        menuLabel="Adjust image window"
      />
      <ToolButton
        icon={IconPan}
        label={getShortcut('tool.pan').label}
        shortcut={keyCombo('tool.pan')}
        shortLabel="Pan"
        pressed={tool === 'pan'}
        onClick={() => setTool('pan')}
        glyphSlots={slotsOf(mouse.bindings, 'pan')}
        srExtra={slotsText(mouse.bindings, 'pan')}
        onAssign={(slot) => assignTool(slot, 'pan')}
      />
      <ToolButton
        icon={IconZoom}
        label={getShortcut('tool.zoom').label}
        shortcut={keyCombo('tool.zoom')}
        shortLabel="Zoom"
        pressed={tool === 'zoom'}
        onClick={() => setTool('zoom')}
        glyphSlots={slotsOf(mouse.bindings, 'zoom')}
        srExtra={slotsText(mouse.bindings, 'zoom')}
        onAssign={(slot) => assignTool(slot, 'zoom')}
        menu={() => menuItems('zoom')}
        menuLabel="Zoom"
      />
      <ToolButton
        icon={MeasureIcon}
        label="Measurements and tools"
        title={`Measurements and tools: ${getShortcut(measureId).label} (${keyCombo(measureId)})`}
        shortLabel={getShortcut(measureId).label}
        pressed={isMeasureTool(tool)}
        onClick={() => setTool(lastMeasure)}
        glyphSlots={slotsOf(mouse.bindings, 'measure')}
        srExtra={slotsText(mouse.bindings, 'measure')}
        onAssign={(slot) => assignTool(slot, 'measure')}
        menu={() => menuItems('measure')}
        menuLabel="Measurements and tools"
      />
      <ToolbarSeparator />
      <ToolButton
        icon={IconTransformations}
        label="Transformations"
        shortLabel="Rotate/flip"
        pressed={rotation !== 0 || flipped || flippedV ? true : undefined}
        iconOpensMenu
        menu={() => menuItems('transform')}
        menuLabel="Transformations"
      />
      {hasMultiFrame && (
        <>
          <ToolButton
            icon={playing ? IconPause : IconPlay}
            label="Cine"
            shortcut="Space"
            pressed={playing}
            onClick={() => setPlaying((p) => !p)}
          />
          <label className="cine-fps" title="Frames per second">
            <span>{Math.round(fps)} fps</span>
            <input
              type="range"
              min={5}
              max={40}
              step={1}
              value={Math.round(fps)}
              onChange={(e) => setFps(Number(e.target.value))}
            />
          </label>
        </>
      )}
      <ToolbarSeparator />
      {persist?.canEdit && (
        <ToolButton
          icon={currentKeyImage ? IconKeyImageOn : IconKeyImage}
          label={currentKeyImage ? 'Unmark key image' : 'Mark key image'}
          shortcut={keyCombo('view.keyImage')}
          shortLabel="Key image"
          pressed={Boolean(currentKeyImage)}
          disabled={keyBusy}
          onClick={() => { void toggleKeyImage() }}
        />
      )}
      {selectedCount > 0 && (
        <ToolButton
          icon={IconDeleteMeasurement}
          label={getShortcut('measure.deleteSelected').label}
          shortcut={keyCombo('measure.deleteSelected')}
          shortLabel="Delete"
          onClick={() => deleteSelectedMeasurements()}
        />
      )}
      {chipsOn && <div className="wl-presets" role="group" aria-label="Window/level presets">
        {presets.map((p) => {
          const on = activePreset?.id === p.id
          return (
            <button
              key={p.id}
              type="button"
              className={`wl-preset ${on ? 'on' : ''}`}
              aria-pressed={on}
              onClick={() => applyWindowPreset({ center: p.center, width: p.width }, p.showLabel ? p.name : null)}
            >
              {p.name}
            </button>
          )
        })}
      </div>}
      <span className="badge" title="Image in series">{counterLabel}</span>
    </div>
  ) : null

  return (
    <div className={`viewport${display.hideMeasurements ? ' hide-measurements' : ''}`}>
      <div
        ref={elementRef}
        className="viewport-canvas cs-viewport"
        tabIndex={0}
        onContextMenu={onAnnotationContextMenu}
      />
      <CrossRefLine seg={crossSeg} />
      {previewUrl && loading && (
        <>
          <img
            className="viewport-preview"
            src={previewUrl}
            alt=""
            onLoad={(e) => { e.currentTarget.dataset.loaded = '1' }}
          />
          <span className="viewport-preview-badge">Preview · loading full image…</span>
        </>
      )}
      {loading && !previewUrl && <div className="viewport-overlay muted">Loading DICOM…</div>}
      {!loading && stack.length > 1 && loadedCount < stack.length && (
        <div className="viewport-loadbar" title="Images of this series downloaded so far">
          <div className="viewport-loadbar-fill" style={{ width: `${(100 * loadedCount) / stack.length}%` }} />
          <span>Loaded {loadedCount} / {stack.length}</span>
        </div>
      )}
      {error && <div className="viewport-overlay error">{error}</div>}
      <div className="viewport-hud">
        {display.annotations && <>
        <div>{wl.width > 0 ? windowHudText(wl, wlTag, invert) : 'WL: DICOM'}</div>
        <div>
          Zoom {Math.round(zoomLevel * 100)}%
          {transformLabel(rotation, flipped, flippedV) ? ` · ${transformLabel(rotation, flipped, flippedV)}` : ''}
        </div>
        <div>{counterLabel}</div>
        {playing && <div>Cine {Math.round(fps)} fps</div>}
        {currentKeyImage && <div className="hud-key">★ Key image</div>}
        </>}
        {/* Not an annotation: a save failure stays visible with F12 too. */}
        {saveError && <div className="hud-warn">⚠ Not saved — check connection</div>}
      </div>
      {ctxMenu && (
        <PopupMenu
          items={menuItems(ctxMenu.source)}
          x={ctxMenu.clientX}
          y={ctxMenu.clientY}
          label={MENU_LABELS[ctxMenu.source]}
          focusFirst={ctxMenu.keyboard}
          onClose={() => setCtxMenu(null)}
        />
      )}
      {helpOpen && <ShortcutSheet onClose={() => setHelpOpen(false)} />}
      {customDialog && (
        <CustomWindowDialog
          initial={wl.width > 0 ? wl : (defaultWlRef.current ?? { center: 40, width: 400 })}
          modality={modality}
          userPresets={userPresets}
          hospitalPresets={hospitalPresets}
          hospitalName={hospitalNameFor(presetStudyId)}
          showPresets={customDialog.presets}
          onApply={(w) => applyWindowPreset(w, null)}
          onPresetsChange={(next) => { setUserPresets(next); storeUserPresets(next) }}
          onClose={() => setCustomDialog(null)}
        />
      )}
      {tools && toolsSlot ? createPortal(tools, toolsSlot) : null}
    </div>
  )
})
