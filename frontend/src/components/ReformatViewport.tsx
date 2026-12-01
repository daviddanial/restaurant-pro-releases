import { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Enums,
  RenderingEngine,
  metaData,
  cache,
  setVolumesForViewports,
  utilities,
  volumeLoader,
  type Types,
} from '@cornerstonejs/core'
import {
  Enums as ToolsEnums,
  PanTool,
  StackScrollTool,
  ToolGroupManager,
  WindowLevelTool,
  ZoomTool,
} from '@cornerstonejs/tools'
import { ensureCornerstoneInit } from '../cornerstone/initCornerstone'
import { SHARED_ENGINE_ID, acquireSharedEngine, releaseSharedEngine, resizeSharedEngine } from '../cornerstone/sharedEngine'
import { buildVolumeImageIds, type MprInstance } from './MprViewer'
import { ToolButton } from './ToolButton'
import { IconPan, IconStackScroll, IconWindowLevel, IconZoom } from '../icons'
import { ViewerToolsSlotContext } from '../viewerToolsSlot'
import { isPopupMenuOpen } from './PopupMenu'
import { findShortcut, getShortcut, shortcutText, type SeriesStep } from '../viewerShortcuts'
import {
  assignTool,
  getMouseState,
  slotsOf,
  slotsText,
  subscribeMouseState,
  type DragTool,
  type MouseState,
  type Slot,
} from '../mouseBindings'
import { orientationLetters, sliceSpacingAlong, volumeAlignedOrientation, type ReformatPlane } from '../reformat'
import { useAnnotationsDisplay } from '../annotationsDisplay'
import { CrossRefLine, useCrossRef } from './CrossRefLine'
import { planeFromView, type ImagePlane, type V3 } from '../crossRef'

/** Ctrl+wheel zoom step, as the stack panels. */
const ZOOM_STEP = 1.25

/**
 * RadiAnt in-panel reformat (MPR ▾ Coronal Ctrl+Alt+1 / Sagittal Ctrl+Alt+2; Axial Ctrl+Alt+3 goes back), as
 * RadiAnt 2026.1 does it (P04, 2026-11-30): the panel shows the series as coronal / sagittal slices, one per pixel
 * row / column (Liver_Delay 512 × 732 → 512 coronal, 732 sagittal), opening on the middle slice; the header stays.
 *
 * Telerad: one Cornerstone volume viewport. Wheel / ↑ ↓ / PageUp PageDown (10) scroll; ← → Home End change the
 * series (and leave the reformat), as RadiAnt; the mouse buttons
 * follow the shared RadiAnt bindings for Browse, Window, Pan and Zoom (Ctrl+left = window). Measurements, key images,
 * export and sync stay on the original images (Axial).
 */
export function ReformatViewport({ studyUid, seriesUid, instances, plane, active, showToolbar, onSeriesStep, crossRef = null, onPlane }: {
  studyUid: string
  seriesUid: string
  instances: MprInstance[]
  plane: ReformatPlane
  active: boolean
  showToolbar: boolean
  /** ← → Home End: previous / next / first / last series, which also leaves the reformat (RadiAnt). */
  onSeriesStep?: (step: SeriesStep) => void
  /** RadiAnt cross reference lines: the active panel's plane drawn here, and this panel's own plane reported. */
  crossRef?: ImagePlane | null
  onPlane?: (plane: ImagePlane | null) => void
}) {
  const reactId = useId().replace(/:/g, '')
  /** The reading layout's shared engine (card 7.1). */
  const engineId = SHARED_ENGINE_ID
  const viewportId = `telerad-reformat-vp-${reactId}`
  const toolGroupId = `telerad-reformat-tg-${reactId}`
  const volumeId = `cornerstoneStreamingImageVolume:reformat-${reactId}`
  const elementRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<RenderingEngine | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hud, setHud] = useState<{ index: number; count: number; wl: string; spacing: string; letters: ReturnType<typeof orientationLetters> } | null>(null)
  const [mouse, setMouse] = useState<MouseState>(getMouseState)
  useEffect(() => subscribeMouseState(setMouse), [])
  const toolsSlot = useContext(ViewerToolsSlotContext)
  const display = useAnnotationsDisplay()

  const imageIds = useMemo(() => buildVolumeImageIds(studyUid, seriesUid, instances), [studyUid, seriesUid, instances])
  const imageKey = imageIds.join('|')

  const getViewport = useCallback(
    () => engineRef.current?.getViewport(viewportId) as Types.IVolumeViewport | undefined,
    [viewportId],
  )

  // Cross reference lines: the slice this panel shows covers the whole volume, through the camera's focal point.
  const ownPlane = useCallback((): ImagePlane | null => {
    const vp = getViewport()
    const vol = cache.getVolume(volumeId) as unknown as { dimensions?: number[]; spacing?: number[]; origin?: number[]; direction?: number[] } | undefined
    if (!vp || !vol?.dimensions || !vol.spacing || !vol.origin || !vol.direction) return null
    const cam = vp.getCamera()
    if (!cam.focalPoint || !cam.viewUp || !cam.viewPlaneNormal) return null
    const d = Array.from(vol.direction)
    const corners: V3[] = []
    for (const i of [0, vol.dimensions[0] - 1]) for (const j of [0, vol.dimensions[1] - 1]) for (const k of [0, vol.dimensions[2] - 1]) {
      const a = [i * vol.spacing[0], j * vol.spacing[1], k * vol.spacing[2]]
      corners.push([0, 1, 2].map((r) => vol.origin![r] + a[0] * d[r] + a[1] * d[3 + r] + a[2] * d[6 + r]) as V3)
    }
    const m = metaData.get('imagePlaneModule', imageIds[0]) as { frameOfReferenceUID?: string } | undefined
    return planeFromView(cam.focalPoint as unknown as V3, cam.viewUp as unknown as V3, cam.viewPlaneNormal as unknown as V3, corners,
      { frameOfReferenceUid: m?.frameOfReferenceUID ?? null, studyUid })
  }, [getViewport, volumeId, imageIds, studyUid])
  const crossSeg = useCrossRef({ elementRef, ready, getViewport, ownPlane, source: crossRef, onPlane })

  /** Overlay: Im n/N, window, slice spacing (RadiAnt "T: 0.5mm"), orientation letters. */
  const refreshHud = useCallback(() => {
    const vp = getViewport()
    if (!vp) return
    try {
      const count = vp.getNumberOfSlices()
      const index = vp.getSliceIndex()
      const voi = (vp.getProperties() as { voiRange?: { lower: number; upper: number } }).voiRange
      // Same conversion as the stack panels (DICOM linear VOI), so 90/190 reads 90/190.
      const w = voi ? utilities.windowLevel.toWindowLevel(voi.lower, voi.upper) : null
      const wl = w ? `WL: ${Math.round(w.windowCenter)} WW: ${Math.round(w.windowWidth)}` : ''
      const cam = vp.getCamera()
      const vol = cache.getVolume(volumeId)
      const spacing = vol && cam.viewPlaneNormal ? sliceSpacingAlong(vol.direction as unknown as number[], vol.spacing as unknown as number[], cam.viewPlaneNormal as unknown as number[]) : null
      const toCanvas = (p: number[]) => vp.worldToCanvas(p as Types.Point3) as unknown as number[]
      const fp = cam.focalPoint as unknown as number[]
      setHud({
        index,
        count,
        wl,
        spacing: spacing != null ? `T: ${spacing.toFixed(1)}mm` : '',
        letters: fp ? orientationLetters(fp, toCanvas) : orientationLetters([0, 0, 0], () => [0, 0]),
      })
    } catch { /* volume not ready yet */ }
  }, [getViewport, volumeId])

  // Engine, viewport and tools (once per pane).
  useEffect(() => {
    let cancelled = false
    let resizeObs: ResizeObserver | null = null
    const el = elementRef.current
    const onChange = () => refreshHud()
    ;(async () => {
      try {
        await ensureCornerstoneInit()
        if (cancelled || !el) return
        const engine = acquireSharedEngine(viewportId)
        engineRef.current = engine
        engine.enableElement({
          viewportId,
          element: el,
          type: Enums.ViewportType.ORTHOGRAPHIC,
          defaultOptions: {
            orientation: plane === 'coronal' ? Enums.OrientationAxis.CORONAL : Enums.OrientationAxis.SAGITTAL,
            background: [0, 0, 0] as Types.Point3,
          },
        })
        const tg = ToolGroupManager.createToolGroup(toolGroupId)!
        // Browse drag: down = next slice (Cornerstone's direction already). The wheel is handled below.
        for (const t of [WindowLevelTool, PanTool, ZoomTool, StackScrollTool]) tg.addTool(t.toolName)
        tg.addViewport(viewportId, engineId)
        el.addEventListener(Enums.Events.CAMERA_MODIFIED, onChange)
        el.addEventListener(Enums.Events.VOI_MODIFIED, onChange)
        el.addEventListener(Enums.Events.IMAGE_RENDERED, onChange)
        resizeObs = new ResizeObserver(() => {
          if (el.clientWidth && el.clientHeight) resizeSharedEngine()
        })
        resizeObs.observe(el)
        if (!cancelled) setReady(true)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Reformat failed')
      }
    })()
    return () => {
      cancelled = true
      resizeObs?.disconnect()
      el?.removeEventListener(Enums.Events.CAMERA_MODIFIED, onChange)
      el?.removeEventListener(Enums.Events.VOI_MODIFIED, onChange)
      el?.removeEventListener(Enums.Events.IMAGE_RENDERED, onChange)
      try { ToolGroupManager.destroyToolGroup(toolGroupId) } catch { /* ignore */ }
      releaseSharedEngine(viewportId)
      engineRef.current = null
      try { cache.removeVolumeLoadObject(volumeId) } catch { /* ignore */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one viewport per pane; plane changes remount (key)
  }, [])

  // Volume: the panel opens on the middle slice (Cornerstone's reset camera = centre of the volume, as RadiAnt).
  useEffect(() => {
    if (!ready) return
    let cancelled = false
    ;(async () => {
      const engine = engineRef.current
      if (!engine) return
      if (imageIds.length < 2) { setError('Not enough slices to reformat this series'); return }
      try {
        setError(null)
        try { cache.removeVolumeLoadObject(volumeId) } catch { /* ignore */ }
        const volume = await volumeLoader.createAndCacheVolume(volumeId, { imageIds })
        if ('load' in volume && typeof volume.load === 'function') (volume as { load: () => void }).load()
        if (cancelled) return
        await setVolumesForViewports(engine, [{ volumeId }], [viewportId])
        const vp = getViewport()
        // Slice along the volume's own rows / columns (RadiAnt), not the room axes: a tilted series keeps
        // one coronal slice per pixel row.
        const o = volumeAlignedOrientation(Array.from(volume.direction as unknown as number[]), plane)
        vp?.resetCamera()
        // setOrientation also fits the view; a later resetCamera() would bring back the room axes.
        if (vp && o) vp.setOrientation(o as never)
        vp?.render()
        // RadiAnt opens on slice floor(N/2) + 1 (257/512, 367/732).
        if (vp) {
          try {
            const n = vp.getNumberOfSlices()
            const delta = Math.floor(n / 2) - vp.getSliceIndex()
            if (delta) utilities.scroll(vp as never, { delta })
          } catch { /* ignore */ }
        }
        refreshHud()
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load the volume')
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the image list
  }, [ready, imageKey])

  // Mouse buttons: the shared RadiAnt bindings (Browse = scroll by dragging), wheel scrolls, Ctrl+left = window.
  useEffect(() => {
    if (!ready) return
    const tg = ToolGroupManager.getToolGroup(toolGroupId)
    if (!tg) return
    const { Primary, Secondary, Auxiliary } = ToolsEnums.MouseBindings
    const { Shift, Alt, Ctrl } = ToolsEnums.KeyboardBindings
    const gesture: Record<Slot, { mouseButton: number; modifierKey?: number }> = {
      left: { mouseButton: Primary },
      middle: { mouseButton: Auxiliary },
      right: { mouseButton: Secondary },
      band1: { mouseButton: Primary, modifierKey: Alt },
      band2: { mouseButton: Primary, modifierKey: Shift },
    }
    const nameFor: Partial<Record<DragTool, string>> = {
      browse: StackScrollTool.toolName,
      window: WindowLevelTool.toolName,
      pan: PanTool.toolName,
      zoom: ZoomTool.toolName,
    }
    const perTool = new Map<string, { mouseButton: number; modifierKey?: number }[]>()
    perTool.set(WindowLevelTool.toolName, [{ mouseButton: Primary, modifierKey: Ctrl }])
    for (const slot of Object.keys(gesture) as Slot[]) {
      const name = nameFor[mouse.bindings[slot]]
      if (name) perTool.set(name, [...(perTool.get(name) ?? []), gesture[slot]])
    }
    for (const t of [WindowLevelTool, PanTool, ZoomTool, StackScrollTool]) {
      try { tg.setToolPassive(t.toolName, { removeAllBindings: true }) } catch { /* ignore */ }
    }
    for (const [name, bindings] of perTool) tg.setToolActive(name, { bindings: bindings as never })
  }, [ready, mouse, toolGroupId])

  const scrollBy = useCallback((delta: number) => {
    const vp = getViewport()
    if (!vp) return
    try { utilities.scroll(vp as never, { delta }) } catch { /* ignore */ }
  }, [getViewport])

  // Wheel as the stack panels: down = next slice (one per notch), Ctrl+wheel zooms (RadiAnt).
  useEffect(() => {
    const el = elementRef.current
    if (!el || !ready) return
    let acc = 0
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const vp = getViewport()
      if (!vp) return
      if (e.ctrlKey || e.metaKey) {
        const cam = vp.getCamera()
        if (cam.parallelScale) {
          vp.setCamera({ parallelScale: cam.parallelScale * (e.deltaY < 0 ? 1 / ZOOM_STEP : ZOOM_STEP) })
          vp.render()
        }
        return
      }
      acc += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY // Firefox reports lines
      if (Math.abs(acc) < 40) return // trackpads send many tiny deltas
      const dir = acc > 0 ? 1 : -1
      acc = 0
      scrollBy(dir)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [ready, getViewport, scrollBy])

  // ↑ ↓ PageUp PageDown in the active panel; ← → Home End change the series (RadiAnt keys).
  const seriesStepRef = useRef(onSeriesStep)
  seriesStepRef.current = onSeriesStep
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      if (isPopupMenuOpen() || document.querySelector('[aria-modal="true"]')) return
      const sc = findShortcut(e)
      const series: SeriesStep | null = sc?.id === 'nav.prevSeries' ? 'prev' : sc?.id === 'nav.nextSeries' ? 'next'
        : sc?.id === 'nav.firstSeries' ? 'first' : sc?.id === 'nav.lastSeries' ? 'last' : null
      if (series) { e.preventDefault(); seriesStepRef.current?.(series); return }
      const step = sc?.id === 'nav.prevImage' ? -1 : sc?.id === 'nav.nextImage' ? 1
        : sc?.id === 'nav.skipBack' ? -10 : sc?.id === 'nav.skipForward' ? 10 : 0
      if (step) { e.preventDefault(); scrollBy(step) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active, scrollBy])

  const toolButton = (tool: DragTool, icon: typeof IconPan, id: 'tool.browse' | 'tool.wwwc' | 'tool.pan' | 'tool.zoom', short: string) => (
    <ToolButton
      icon={icon}
      label={getShortcut(id).label}
      shortcut={shortcutText(id)}
      shortLabel={short}
      pressed={mouse.bindings.left === tool}
      onClick={() => assignTool('left', tool)}
      glyphSlots={slotsOf(mouse.bindings, tool)}
      srExtra={slotsText(mouse.bindings, tool)}
      onAssign={(slot) => assignTool(slot, tool)}
    />
  )
  const tools = showToolbar && toolsSlot ? createPortal(
    <div className="viewport-tools" role="group" aria-label="Image tools">
      {toolButton('browse', IconStackScroll, 'tool.browse', 'Browse')}
      {toolButton('window', IconWindowLevel, 'tool.wwwc', 'Window')}
      {toolButton('pan', IconPan, 'tool.pan', 'Pan')}
      {toolButton('zoom', IconZoom, 'tool.zoom', 'Zoom')}
    </div>,
    toolsSlot,
  ) : null

  return (
    <div className="viewport reformat-viewport" onContextMenu={(e) => e.preventDefault()}>
      <div ref={elementRef} className="viewport-canvas cs-viewport" data-plane={plane} />
      <CrossRefLine seg={crossSeg} />
      {hud && display.annotations && (
        <>
          <div className="viewport-hud">
            {hud.wl && <div>{hud.wl}</div>}
            <div>{hud.index + 1} / {hud.count}</div>
          </div>
          <div className="viewport-hud reformat-hud reformat-hud-bl">{hud.spacing}</div>
          <span className="reformat-letter top">{hud.letters.top}</span>
          <span className="reformat-letter bottom">{hud.letters.bottom}</span>
          <span className="reformat-letter left">{hud.letters.left}</span>
          <span className="reformat-letter right">{hud.letters.right}</span>
        </>
      )}
      {!hud && !error && <div className="reformat-hud reformat-loading">Creating MPR series…</div>}
      {error && <div className="reformat-hud reformat-loading">{error}</div>}
      {tools}
    </div>
  )
}
