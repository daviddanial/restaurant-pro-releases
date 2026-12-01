import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  Enums,
  RenderingEngine,
  cache,
  setVolumesForViewports,
  volumeLoader,
  type Types,
} from '@cornerstonejs/core'
import vtkAnnotatedCubeActor from '@kitware/vtk.js/Rendering/Core/AnnotatedCubeActor'
import vtkOrientationMarkerWidget from '@kitware/vtk.js/Interaction/Widgets/OrientationMarkerWidget'
import {
  Enums as ToolsEnums,
  PanTool,
  PlanarRotateTool,
  ToolGroupManager,
  ZoomTool,
} from '@cornerstonejs/tools'
import { ensureCornerstoneInit } from '../cornerstone/initCornerstone'
import { buildVolumeImageIds, type MprInstance } from './MprViewer'
import { ToolButton } from './ToolButton'
import type { MenuEntry } from './PopupMenu'
import {
  IconAnnotations,
  IconExport,
  IconFullscreen,
  IconLength,
  IconPan,
  IconPencil,
  IconPrint,
  IconSettings,
  IconReset,
  IconRotateLeft,
  IconTransformations,
  IconVolume3d,
  IconWindowLevel,
  IconZoom,
} from '../icons'
import { DEFAULT_3D_PRESET, RADIANT_3D_PRESETS, find3DPreset, toViewportPreset, type Radiant3DPreset } from '../vrPresets'
import { CUBE_FACES, VR_VIEWS, anglesText, rewindowPoints, vrAngles } from '../vrView'
import { dragRotation, rotateCamera, type V3 } from '../mprRotate'
import { orientationLetters } from '../reformat'
import {
  EMPTY_HISTORY, activeCuts, canRedo, canUndo, clearHistory, cutSlice, polygonMask, pushStep, redo, undo,
  type Cut, type Pt, type ScalpelHistory,
} from '../vrScalpel'
import {
  nextIndex, previousIndex, saveImageName, snapshotFileName, snapshotsFromJson, snapshotsToJson,
  type SnapshotCamera, type VrSnapshot,
} from '../vrSnapshots'
import { canvasToBlob, downloadBlob } from '../viewerCapture'
import { PROGRESSIVE_OPTIONS, PROGRESSIVE_SETTLE_MS, interactiveSampleMultiplier, loadProgressive, saveProgressive, type Progressive } from '../vrSettings'
import { SURFACE_OPACITY, distToSegment, distanceMm, lengthLabel, opacityAt, pickOnRay, viewTurned } from '../vrMeasure'

type LeftTool = 'rotate3d' | 'roll' | 'pan' | 'zoom' | 'window' | 'scalpel' | 'length' | 'arrow'
type Measure = { id: number; kind: 'length' | 'arrow'; a: V3; b: V3 }
/** One wheel step (as Ctrl+wheel in the panels). */
const WHEEL_ZOOM = 1.25
/** Drop a cut copy: the volume and its slice images. */
function dropLocalVolume(id: string) {
  const vol = cache.getVolume(id) as unknown as { imageIds?: string[] } | undefined
  const ids = vol?.imageIds ?? []
  try { cache.removeVolumeLoadObject(id) } catch { /* ignore */ }
  for (const imageId of ids) { try { cache.removeImageLoadObject(imageId, { force: true }) } catch { /* ignore */ } }
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]
/** The view-plane normal for a new eye direction, with the sign convention the camera already uses. */
function normalFor(cam: { viewPlaneNormal?: unknown; position?: unknown; focalPoint?: unknown }, eye: V3): V3 {
  const n = cam.viewPlaneNormal as V3 | undefined
  const p = cam.position as V3 | undefined
  const f = cam.focalPoint as V3 | undefined
  const towardEye = n && p && f ? (n[0] * (p[0] - f[0]) + n[1] * (p[1] - f[1]) + n[2] * (p[2] - f[2])) >= 0 : true
  return towardEye ? eye : scale(eye, -1)
}

/**
 * RadiAnt 3D VR window (F3), as RadiAnt 2026.1 (P04, 2026-12-01): opens from the front with the Angio preset;
 * overlay "VR" top-left, "WL: 287 WW: 332" bottom-left, "L-R: 0.0° S-I: 0.0° Roll: 0.0°" bottom-right, orientation
 * letters, and an orientation cube top-right (A/P red, R/L blue, S/I green). Toolbar in RadiAnt's order; tools that
 * come with later cards (save, print, snapshots, scalpel, measurements, settings) are shown greyed.
 */
export function VrViewer({ studyUid, seriesUid, instances, title, onPrint }: {
  studyUid: string
  seriesUid: string
  instances: MprInstance[]
  /** The window title (Save image and snapshot file names follow it, as RadiAnt). */
  title: string
  /** Print (Ctrl+P): Telerad's print preview with the 3D image. */
  onPrint?: (canvas: HTMLCanvasElement) => void
}) {
  const reactId = useId().replace(/:/g, '')
  const engineId = `telerad-vr-re-${reactId}`
  const viewportId = `telerad-vr-vp-${reactId}`
  const toolGroupId = `telerad-vr-tg-${reactId}`
  const volumeId = `cornerstoneStreamingImageVolume:vr-${reactId}`
  /** This window's own copy of the volume once something is cut (the main viewer and MPR windows stay whole). */
  const cutVolumeId = `vr-cut-${reactId}`
  const shownVolRef = useRef(volumeId)
  /** A 3D snapshot's camera, applied once the view kind (3D / MIP) it needs is shown. */
  const pendingCamRef = useRef<SnapshotCamera | null>(null)
  const elementRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<RenderingEngine | null>(null)
  const [ready, setReady] = useState(false)
  const [volumeReady, setVolumeReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [presetName, setPresetName] = useState(DEFAULT_3D_PRESET)
  const preset = find3DPreset(presetName)
  const [win, setWin] = useState<{ wl: number; ww: number }>({ wl: preset.wl, ww: preset.ww })
  const [leftTool, setLeftTool] = useState<LeftTool>('rotate3d')
  const [showOverlay, setShowOverlay] = useState(true)
  const [hud, setHud] = useState<{ angles: string; letters: ReturnType<typeof orientationLetters> | null }>({ angles: anglesText({ lr: 0, si: 0, roll: 0 }), letters: null })

  const imageIds = useMemo(() => buildVolumeImageIds(studyUid, seriesUid, instances), [studyUid, seriesUid, instances])
  const imageKey = imageIds.join('|')
  const getViewport = useCallback(() => engineRef.current?.getViewport(viewportId) as Types.IVolumeViewport | undefined, [viewportId])

  // Engine, 3D viewport, tools (Pan, Zoom, Roll; orientation cube).
  useEffect(() => {
    let cancelled = false
    let resizeObs: ResizeObserver | null = null
    const el = elementRef.current
    ;(async () => {
      try {
        await ensureCornerstoneInit()
        if (cancelled || !el) return
        const engine = new RenderingEngine(engineId)
        engineRef.current = engine
        engine.enableElement({
          viewportId,
          element: el,
          type: Enums.ViewportType.VOLUME_3D,
          defaultOptions: { orientation: Enums.OrientationAxis.CORONAL, background: [0, 0, 0] as Types.Point3 },
        })
        const tg = ToolGroupManager.createToolGroup(toolGroupId)!
        tg.addTool(PanTool.toolName)
        tg.addTool(ZoomTool.toolName)
        tg.addTool(PlanarRotateTool.toolName)
        tg.addViewport(viewportId, engineId)
        resizeObs = new ResizeObserver(() => { if (el.clientWidth && el.clientHeight) engine.resize(true, true) })
        resizeObs.observe(el)
        if (!cancelled) setReady(true)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '3D failed')
      }
    })()
    return () => {
      cancelled = true
      resizeObs?.disconnect()
      try { ToolGroupManager.destroyToolGroup(toolGroupId) } catch { /* ignore */ }
      try { engineRef.current?.destroy() } catch { /* ignore */ }
      engineRef.current = null
      try { cache.removeVolumeLoadObject(volumeId) } catch { /* ignore */ }
      dropLocalVolume(cutVolumeId)
      cutDataRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one engine per window
  }, [])

  /**
   * RadiAnt's orientation cube, top-right (A/P red, R/L blue, S/I green, white letters). Built here because
   * Cornerstone's OrientationMarkerTool only looks at the first rendering engine of the page, and every Telerad panel
   * and window has its own.
   */
  const addOrientationCube = useCallback(() => {
    const engine = engineRef.current
    const vp = getViewport() as (Types.IVolumeViewport & {
      getRenderer: () => unknown
      addWidget?: (id: string, w: unknown) => void
    }) | undefined
    if (!engine || !vp) return
    try {
      const actor = vtkAnnotatedCubeActor.newInstance()
      actor.setDefaultStyle({ fontStyle: 'normal', fontFamily: 'Times New Roman', fontColor: 'white', fontSizeScale: (r: number) => r / 1.6, faceColor: '#822a2a', edgeThickness: 0.02, edgeColor: 'black', resolution: 400 } as never)
      actor.setXPlusFaceProperty(CUBE_FACES.xPlus as never)
      actor.setXMinusFaceProperty(CUBE_FACES.xMinus as never)
      actor.setYPlusFaceProperty(CUBE_FACES.yPlus as never)
      actor.setYMinusFaceProperty(CUBE_FACES.yMinus as never)
      actor.setZPlusFaceProperty(CUBE_FACES.zPlus as never)
      actor.setZMinusFaceProperty(CUBE_FACES.zMinus as never)
      const renderWindow = (engine as unknown as { getOffscreenMultiRenderWindow: (id: string) => { getRenderWindow: () => { getInteractor: () => unknown; render: () => void } } })
        .getOffscreenMultiRenderWindow(viewportId).getRenderWindow()
      const widget = vtkOrientationMarkerWidget.newInstance({ actor, interactor: renderWindow.getInteractor(), parentRenderer: vp.getRenderer() } as never)
      widget.setEnabled(true)
      widget.setViewportCorner('TOP_RIGHT' as never)
      widget.setViewportSize(0.12)
      widget.setMinPixelSize(56)
      widget.setMaxPixelSize(90)
      widget.updateMarkerOrientation()
      vp.addWidget?.('telerad-vr-cube', widget)
      renderWindow.render()
      vp.render()
    } catch { /* the cube is optional */ }
  }, [getViewport, viewportId])

  /** Look at the volume from `eye` (unit, focal → eye) with `up`, keeping the distance and zoom. */
  const setView = useCallback((eye: V3, up: V3) => {
    const vp = getViewport()
    if (!vp) return
    const cam = vp.getCamera()
    if (!cam.focalPoint || !cam.position) return
    const f = cam.focalPoint as unknown as V3
    const dist = Math.hypot(...sub(cam.position as unknown as V3, f)) || 500
    vp.setCamera({ position: add(f, scale(eye, dist)) as Types.Point3, viewUp: up as Types.Point3, focalPoint: f as Types.Point3, viewPlaneNormal: normalFor(cam, eye) as Types.Point3 })
    vp.render()
  }, [getViewport])

  /** Put a stored camera back (3D snapshots). */
  const applyCamera = useCallback((c: SnapshotCamera) => {
    const vp = getViewport()
    if (!vp) return
    vp.setCamera({
      position: c.position as Types.Point3, focalPoint: c.focalPoint as Types.Point3, viewUp: c.viewUp as Types.Point3,
      ...(c.viewPlaneNormal ? { viewPlaneNormal: c.viewPlaneNormal as Types.Point3 } : {}),
      ...(c.parallelScale ? { parallelScale: c.parallelScale } : {}),
    })
    vp.render()
  }, [getViewport])

  // Volume: RadiAnt opens from the front (anterior view, head up).
  useEffect(() => {
    if (!ready) return
    let cancelled = false
    ;(async () => {
      const engine = engineRef.current
      if (!engine) return
      if (imageIds.length < 8) { setError('Not enough slices for 3D'); return }
      try {
        try { cache.removeVolumeLoadObject(volumeId) } catch { /* ignore */ }
        const volume = await volumeLoader.createAndCacheVolume(volumeId, { imageIds })
        if ('load' in volume && typeof volume.load === 'function') (volume as { load: () => void }).load()
        if (cancelled) return
        await setVolumesForViewports(engine, [{ volumeId }], [viewportId])
        const vp = getViewport()
        vp?.resetCamera()
        setView(VR_VIEWS[0].eye, VR_VIEWS[0].up)
        addOrientationCube()
        setVolumeReady(true)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load the volume')
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the image list
  }, [ready, imageKey])

  // The view kind: a 3D view for the VR presets; for the MIP presets an orthographic view that projects the brightest
  // voxel through the whole volume (Cornerstone's 3D view does not draw MIP). 3D rotate turns either camera, so the
  // MIP stays rotatable as in RadiAnt. Switching keeps the view direction; the cube is put back.
  const viewKind = preset.kind === 'MIP' ? 'mip' : '3d'
  const shownKindRef = useRef<'3d' | 'mip'>('3d')
  const [kindReady, setKindReady] = useState(0)
  useEffect(() => {
    if (!volumeReady || viewKind === shownKindRef.current) return
    let cancelled = false
    ;(async () => {
      const engine = engineRef.current
      const el = elementRef.current
      const old = getViewport()?.getCamera()
      if (!engine || !el) return
      const tg = ToolGroupManager.getToolGroup(toolGroupId)
      try { tg?.removeViewports(engineId, viewportId) } catch { /* ignore */ }
      try { engine.disableElement(viewportId) } catch { /* ignore */ }
      engine.enableElement({
        viewportId,
        element: el,
        type: viewKind === 'mip' ? Enums.ViewportType.ORTHOGRAPHIC : Enums.ViewportType.VOLUME_3D,
        defaultOptions: { orientation: Enums.OrientationAxis.CORONAL, background: [0, 0, 0] as Types.Point3 },
      })
      const shown = shownVolRef.current
      await setVolumesForViewports(engine, [viewKind === 'mip'
        ? { volumeId: shown, blendMode: Enums.BlendModes.MAXIMUM_INTENSITY_BLEND, slabThickness: 10000 }
        : { volumeId: shown }], [viewportId])
      if (cancelled) return
      tg?.addViewport(viewportId, engineId)
      getViewport()?.resetCamera()
      if (old?.position && old.focalPoint && old.viewUp) {
        const eye = sub(old.position as unknown as V3, old.focalPoint as unknown as V3)
        const l = Math.hypot(...eye) || 1
        setView(scale(eye, 1 / l), old.viewUp as unknown as V3)
      }
      addOrientationCube()
      if (pendingCamRef.current) { applyCamera(pendingCamRef.current); pendingCamRef.current = null }
      shownKindRef.current = viewKind
      setKindReady((n) => n + 1)
    })().catch(() => {})
    return () => { cancelled = true }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- applyCamera only reads the viewport
  }, [volumeReady, viewKind, getViewport, setView, addOrientationCube, engineId, viewportId, toolGroupId])

  // ── Scalpel (S) ──────────────────────────────────────────────────────────────────────────────────────────────
  const [area, setArea] = useState<Pt[] | null>(null)
  const [history, setHistory] = useState<ScalpelHistory>(EMPTY_HISTORY)
  const appliedRef = useRef<Cut[]>([])
  const cutDataRef = useRef<{ data: Int16Array | Float32Array | Uint16Array | Uint8Array; fill: number } | null>(null)

  /** Show another volume in the 3D view, keeping the camera and the preset. */
  const showVolume = useCallback(async (id: string) => {
    const engine = engineRef.current
    const cam = getViewport()?.getCamera()
    if (!engine || shownVolRef.current === id) return
    await setVolumesForViewports(engine, [shownKindRef.current === 'mip'
      ? { volumeId: id, blendMode: Enums.BlendModes.MAXIMUM_INTENSITY_BLEND, slabThickness: 10000 }
      : { volumeId: id }], [viewportId])
    shownVolRef.current = id
    if (cam) getViewport()?.setCamera(cam)
    setKindReady((n) => n + 1)
  }, [getViewport, viewportId])

  // The volume follows the cuts in effect: new cuts are applied on top; after an undo it is rebuilt from the
  // original; with no cuts the original volume is shown again and the copy dropped.
  useEffect(() => {
    if (!volumeReady) return
    const cuts = activeCuts(history)
    const applied = appliedRef.current
    if (cuts.length === applied.length && cuts.every((c, i) => c === applied[i])) return
    ;(async () => {
      const orig = cache.getVolume(volumeId) as unknown as {
        dimensions: Types.Point3; spacing: Types.Point3; origin: Types.Point3; direction: Types.Mat3; metadata: never
        imageIds: string[]; voxelManager: { getCompleteScalarDataArray: () => ArrayLike<number>; getRange?: () => [number, number] }
      } | undefined
      if (!orig) return
      if (!cuts.length) {
        await showVolume(volumeId)
        dropLocalVolume(cutVolumeId)
        cutDataRef.current = null
        appliedRef.current = []
        return
      }
      const [nx, ny, nz] = orig.dimensions
      const slice = nx * ny
      let todo = cuts
      if (!cutDataRef.current) {
        const data = orig.voxelManager.getCompleteScalarDataArray() as Int16Array
        const fill = orig.voxelManager.getRange?.()[0] ?? -3024
        dropLocalVolume(cutVolumeId)
        volumeLoader.createLocalVolume(cutVolumeId, {
          metadata: orig.metadata, dimensions: orig.dimensions, spacing: orig.spacing, origin: orig.origin, direction: orig.direction, scalarData: data,
        })
        cutDataRef.current = { data, fill }
      } else if (applied.length <= cuts.length && applied.every((c, i) => c === cuts[i])) {
        todo = cuts.slice(applied.length)
      } else {
        // Back to the original voxels, then all cuts again.
        const { data } = cutDataRef.current
        for (let k = 0; k < nz; k++) {
          const src = (cache.getImage(orig.imageIds[k]) as unknown as { voxelManager?: { getScalarData: () => ArrayLike<number> } } | undefined)?.voxelManager?.getScalarData()
          if (src) data.set(src as never, k * slice)
        }
      }
      const { data, fill } = cutDataRef.current
      const local = cache.getVolume(cutVolumeId) as unknown as { vtkOpenGLTexture: { setUpdatedFrame: (k: number) => void; modified: () => void } } | undefined
      const rebuilt = todo === cuts && applied.length > 0
      for (let k = 0; k < nz; k++) {
        const view = data.subarray(k * slice, (k + 1) * slice)
        let changed = rebuilt
        for (const c of todo) changed = cutSlice(view, nx, ny, k, c, fill) || changed
        if (changed) local?.vtkOpenGLTexture.setUpdatedFrame(k)
      }
      appliedRef.current = cuts
      if (shownVolRef.current !== cutVolumeId) await showVolume(cutVolumeId)
      else getViewport()?.render()
    })().catch((err) => setError(err instanceof Error ? err.message : 'Cut failed'))
  }, [volumeReady, history, volumeId, cutVolumeId, showVolume, getViewport])

  /** Cut inside (Del) / Cut outside (Enter): through the whole depth along the view direction. */
  const cutArea = (mode: Cut['mode']) => {
    const vp = getViewport()
    const el = elementRef.current
    const vol = cache.getVolume(volumeId) as unknown as { imageData?: { indexToWorld: (ijk: number[]) => number[] } } | undefined
    if (!area || !vp || !el || !vol?.imageData) return
    const w = el.clientWidth
    const h = el.clientHeight
    const at = (ijk: number[]) => vp.worldToCanvas(vol.imageData!.indexToWorld(ijk) as Types.Point3) as unknown as Pt
    const o = at([0, 0, 0])
    const step = (ijk: number[]): Pt => { const p = at(ijk); return [(p[0] - o[0]) / 100, (p[1] - o[1]) / 100] }
    const cut: Cut = { mode, mask: polygonMask(area, w, h), w, h, proj: { o, di: step([100, 0, 0]), dj: step([0, 100, 0]), dk: step([0, 0, 100]) } }
    setArea(null)
    setHistory((hst) => pushStep(hst, { kind: 'cut', cut }))
  }
  /** Restore volume (Ctrl+Alt+0) — also part of Reset scene; a step of the history, as RadiAnt. */
  const restoreVolume = () => setHistory((h) => (activeCuts(h).length ? pushStep(h, { kind: 'restore' }) : h))

  // ── Settings ▾: progressive rendering ──────────────────────────────────────────────────────────────────────
  const [progressive, setProgressive] = useState<Progressive>(() => loadProgressive())
  const settleRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const coarseRef = useRef(false)
  const setSampling = (m: number) => {
    const vp = getViewport() as (Types.IVolumeViewport & { setSampleDistanceMultiplier?: (n: number) => void }) | undefined
    if (!vp || shownKindRef.current !== '3d') return
    try { vp.setSampleDistanceMultiplier?.(m) } catch { /* ignore */ }
  }
  /** The mouse moves the view: rays take longer steps until it stops (Favor resolution: never). */
  const interacting = () => {
    if (settleRef.current) { clearTimeout(settleRef.current); settleRef.current = null }
    const m = interactiveSampleMultiplier(progressive)
    if (m > 1 && !coarseRef.current) { coarseRef.current = true; setSampling(m) }
  }
  const settle = () => {
    if (settleRef.current) clearTimeout(settleRef.current)
    settleRef.current = setTimeout(() => {
      settleRef.current = null
      if (!coarseRef.current) return
      coarseRef.current = false
      setSampling(1)
      getViewport()?.render()
    }, PROGRESSIVE_SETTLE_MS)
  }
  const chooseProgressive = (p: Progressive) => { setProgressive(p); saveProgressive(p) }
  // The wheel listener is added once; it calls the current functions through these.
  const interactingRef = useRef(interacting)
  const settleFnRef = useRef(settle)
  interactingRef.current = interacting
  settleFnRef.current = settle
  useEffect(() => () => { if (settleRef.current) clearTimeout(settleRef.current) }, [])

  // ── Measurements and tools: Length (L), Arrow (Y) ──────────────────────────────────────────────────────────
  const [measures, setMeasures] = useState<Measure[]>([])
  const [selected, setSelected] = useState<number | null>(null)
  const [drawing, setDrawing] = useState<{ kind: 'length' | 'arrow'; a: [number, number]; b: [number, number] } | null>(null)
  const orientRef = useRef<{ dir: V3; up: V3 } | null>(null)
  const measureIdRef = useRef(1)
  const toCanvas = (p: V3): [number, number] | null => {
    const v = getViewport()
    return v ? (v.worldToCanvas(p as Types.Point3) as unknown as [number, number]) : null
  }
  /** The point on the visible surface under a canvas position (MIP: the brightest point on the ray). */
  const pickSurface = (x: number, y: number): V3 | null => {
    const vp = getViewport()
    const cam = vp?.getCamera()
    const vol = cache.getVolume(volumeId) as unknown as {
      dimensions: number[]; spacing: number[]; imageIds: string[]
      imageData?: { worldToIndex: (w: number[], out?: number[]) => number[] }
    } | undefined
    if (!vp || !cam?.position || !cam.focalPoint || !vol?.imageData) return null
    const onPlane = vp.canvasToWorld([x, y]) as unknown as V3
    const look = sub(cam.focalPoint as unknown as V3, cam.position as unknown as V3)
    const dir = scale(look, 1 / (Math.hypot(...look) || 1))
    const [nx, ny, nz] = vol.dimensions
    const half = Math.hypot(nx * vol.spacing[0], ny * vol.spacing[1], nz * vol.spacing[2])
    const step = Math.max(0.25, Math.min(...vol.spacing) / 2)
    const cut = cutDataRef.current?.data
    const slices = new Map<number, ArrayLike<number> | undefined>()
    const slice = (k: number) => {
      if (!slices.has(k)) slices.set(k, (cache.getImage(vol.imageIds[k]) as unknown as { voxelManager?: { getScalarData: () => ArrayLike<number> } } | undefined)?.voxelManager?.getScalarData())
      return slices.get(k)
    }
    const sample = (p: V3): number | null => {
      const ijk = vol.imageData!.worldToIndex([...p], [0, 0, 0])
      const i = Math.round(ijk[0]); const j = Math.round(ijk[1]); const k = Math.round(ijk[2])
      if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return null
      if (cut) return cut[i + nx * (j + ny * k)]
      const sd = slice(k)
      return sd ? sd[i + nx * j] : null
    }
    const curve = rewindowPoints(preset.opacity ?? [], preset, win)
    const visible = preset.kind === 'MIP' ? 'max' as const : (v: number) => opacityAt(curve, v) >= SURFACE_OPACITY
    return pickOnRay(add(onPlane, scale(dir, -half)), dir, step, Math.ceil((2 * half) / step), sample, visible) ?? onPlane
  }
  const measureAt = (x: number, y: number): number | null => {
    for (const m of [...measures].reverse()) {
      const a = toCanvas(m.a)
      const b = toCanvas(m.b)
      if (a && b && distToSegment([x, y], a, b) <= 6) return m.id
    }
    return null
  }

  // ── Save image / Copy to clipboard / Print ─────────────────────────────────────────────────────────────────
  const saveCountRef = useRef(0)
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), 2500); return () => clearTimeout(t) }, [notice])
  /** The 3D view as on screen, overlay text and cube included (RadiAnt's Save image). */
  const captureView = (): HTMLCanvasElement | null => {
    const host = elementRef.current
    const src = host?.querySelector('canvas')
    const pane = host?.parentElement
    if (!host || !src || !pane || src.width < 2) return null
    const out = document.createElement('canvas')
    out.width = src.width
    out.height = src.height
    const ctx = out.getContext('2d')
    if (!ctx) return null
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, out.width, out.height)
    ctx.drawImage(src, 0, 0)
    const box = src.getBoundingClientRect()
    const k = src.width / (box.width || 1)
    ctx.textBaseline = 'top'
    for (const span of pane.querySelectorAll<HTMLElement>(':scope > .mpr-pane-label, :scope > .mpr-pane-wl, :scope > .vr-angles, :scope > .mpr-letter')) {
      const r = span.getBoundingClientRect()
      const st = getComputedStyle(span)
      ctx.font = `${st.fontWeight} ${parseFloat(st.fontSize) * k}px ${st.fontFamily}`
      ctx.fillStyle = st.color
      ctx.shadowColor = 'rgba(0,0,0,0.9)'
      ctx.shadowBlur = 2 * k
      ctx.fillText(span.textContent ?? '', (r.left - box.left + parseFloat(st.paddingLeft || '0')) * k, (r.top - box.top + parseFloat(st.paddingTop || '0')) * k)
    }
    ctx.shadowBlur = 0
    for (const m of measures) {
      const a = toCanvas(m.a)
      const b = toCanvas(m.b)
      if (!a || !b) continue
      drawMeasure(ctx, m.kind, [a[0] * k, a[1] * k], [b[0] * k, b[1] * k], m.kind === 'length' ? lengthLabel(distanceMm(m.a, m.b)) : null, k)
    }
    return out
  }
  const saveImage = async () => {
    const c = captureView()
    if (!c) return
    downloadBlob(await canvasToBlob(c, 'jpeg', 0.92), saveImageName(title, saveCountRef.current++))
  }
  const copyImage = async () => {
    const c = captureView()
    if (!c) return
    try {
      const blob = await canvasToBlob(c, 'png')
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      setNotice('Image copied to the clipboard')
    } catch {
      setNotice('The browser did not allow copying the image')
    }
  }
  const printImage = () => { const c = captureView(); if (c) onPrint?.(c) }

  // ── 3D snapshots ───────────────────────────────────────────────────────────────────────────────────────────
  const [snapshots, setSnapshots] = useState<VrSnapshot[]>([])
  const [current, setCurrent] = useState(-1)
  const [snapPanel, setSnapPanel] = useState(false)
  const fileRef = useRef<HTMLInputElement | null>(null)
  const takeSnapshot = () => {
    const cam = getViewport()?.getCamera()
    if (!cam?.position || !cam.focalPoint || !cam.viewUp) return
    const camera: SnapshotCamera = {
      position: [...cam.position], focalPoint: [...cam.focalPoint], viewUp: [...cam.viewUp],
      viewPlaneNormal: cam.viewPlaneNormal ? [...cam.viewPlaneNormal] : undefined, parallelScale: cam.parallelScale,
    }
    setSnapshots((list) => { setCurrent(list.length); return [...list, { camera, presetName, win, cuts: activeCuts(history) }] })
  }
  /** Show a snapshot: view, preset, window and cuts (the cuts as one undoable step). */
  const goSnapshot = (i: number) => {
    const s = snapshots[i]
    if (!s) return
    setCurrent(i)
    setArea(null)
    setPresetName(s.presetName)
    setWin(s.win)
    setHistory((h) => {
      const now = activeCuts(h)
      const same = now.length === s.cuts.length && now.every((c, n) => c === s.cuts[n])
      return same ? h : pushStep(h, { kind: 'restore', cuts: s.cuts })
    })
    const needKind = find3DPreset(s.presetName).kind === 'MIP' ? 'mip' : '3d'
    if (needKind === shownKindRef.current) applyCamera(s.camera)
    else pendingCamRef.current = s.camera
  }
  const deleteSnapshot = () => {
    if (current < 0) return
    setSnapshots((list) => list.filter((_, n) => n !== current))
    setCurrent((c) => Math.min(c, snapshots.length - 2))
  }
  const saveSnapshots = () => {
    if (!snapshots.length) return
    downloadBlob(new Blob([snapshotsToJson(snapshots, seriesUid)], { type: 'application/json' }), snapshotFileName(title))
  }
  const loadSnapshots = async (file: File) => {
    try {
      const r = snapshotsFromJson(await file.text())
      if (r.seriesUid && r.seriesUid !== seriesUid) throw new Error('These 3D snapshots belong to another series')
      setSnapshots(r.snapshots)
      setCurrent(-1)
      setSnapPanel(true)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not read the file')
    }
  }
  const openLoad = () => fileRef.current?.click()

  // Preset at the current window: the colour / opacity curve, or the MIP window (Inverse: dark on white).
  useEffect(() => {
    if (!volumeReady || viewKind !== shownKindRef.current) return
    const vp = getViewport() as (Types.IVolumeViewport & { setBlendMode?: (m: Enums.BlendModes) => void }) | undefined
    if (!vp) return
    try {
      if (preset.kind === 'MIP') {
        vp.setProperties({ voiRange: { lower: win.wl - win.ww / 2, upper: win.wl + win.ww / 2 }, invert: Boolean(preset.inverse) })
      } else {
        const moved: Radiant3DPreset = {
          ...preset,
          opacity: rewindowPoints(preset.opacity ?? [], preset, win),
          color: rewindowPoints(preset.color ?? [], preset, win),
        }
        vp.setProperties({ preset: toViewportPreset(moved) as never })
      }
      // RadiAnt: black background; MIP B/W Inverse dark on white.
      const bg = preset.inverse ? 1 : 0
      try { (vp as unknown as { getRenderer: () => { setBackground: (r: number, g: number, b: number) => void } }).getRenderer().setBackground(bg, bg, bg) } catch { /* ignore */ }
      vp.render()
    } catch { /* ignore */ }
  }, [volumeReady, viewKind, kindReady, preset, win, getViewport])

  // Left button: Roll / Pan / Zoom are Cornerstone tools; 3D rotate and Adjust window are the drags below.
  useEffect(() => {
    if (!ready) return
    const tg = ToolGroupManager.getToolGroup(toolGroupId)
    if (!tg) return
    const { Primary, Secondary, Auxiliary } = ToolsEnums.MouseBindings
    for (const t of [PanTool, ZoomTool, PlanarRotateTool]) {
      try { tg.setToolPassive(t.toolName, { removeAllBindings: true }) } catch { /* ignore */ }
    }
    const left = leftTool === 'roll' ? PlanarRotateTool.toolName : leftTool === 'pan' ? PanTool.toolName : leftTool === 'zoom' ? ZoomTool.toolName : null
    const per = new Map<string, { mouseButton: number }[]>()
    const addB = (n: string, b: { mouseButton: number }) => per.set(n, [...(per.get(n) ?? []), b])
    if (left) addB(left, { mouseButton: Primary })
    addB(ZoomTool.toolName, { mouseButton: Secondary })
    addB(PanTool.toolName, { mouseButton: Auxiliary })
    for (const [n, b] of per) tg.setToolActive(n, { bindings: b as never })
  }, [ready, leftTool, toolGroupId])

  /** 3D rotate (R) at one radian per 360 px (RadiAnt: 200 px right → L-R −31.8°), and Adjust window (W). */
  const startDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.shiftKey || e.ctrlKey || e.altKey) return
    if (leftTool === 'scalpel') {
      const el = elementRef.current
      if (!el) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const pts: Pt[] = [[e.clientX - r.left, e.clientY - r.top]]
      setArea([...pts])
      const move = (ev: PointerEvent) => { pts.push([ev.clientX - r.left, ev.clientY - r.top]); setArea([...pts]) }
      const up = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        setArea(pts.length >= 3 ? [...pts] : null)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      return
    }
    if (leftTool === 'length' || leftTool === 'arrow') {
      const el = elementRef.current
      if (!el) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const a: [number, number] = [e.clientX - r.left, e.clientY - r.top]
      const hit = measureAt(a[0], a[1])
      if (hit !== null) { setSelected(hit); return }
      setSelected(null)
      const kind = leftTool
      let b = a
      const move = (ev: PointerEvent) => { b = [ev.clientX - r.left, ev.clientY - r.top]; setDrawing({ kind, a, b }) }
      const up = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        setDrawing(null)
        // RadiAnt: press – drag – release; a click without dragging draws nothing.
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 3) return
        const pa = pickSurface(a[0], a[1])
        const pb = pickSurface(b[0], b[1])
        if (!pa || !pb) return
        const id = measureIdRef.current++
        setMeasures((list) => [...list, { id, kind, a: pa, b: pb }])
        setSelected(id)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      return
    }
    if (leftTool !== 'rotate3d' && leftTool !== 'window') return
    let last = { x: e.clientX, y: e.clientY }
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - last.x
      const dy = ev.clientY - last.y
      last = { x: ev.clientX, y: ev.clientY }
      if (leftTool === 'window') {
        // RadiAnt: right 100 px → WW +50, down 100 px → WL −50 (half a unit per pixel).
        setWin((w) => ({ wl: w.wl - dy * 0.5, ww: Math.max(1, w.ww + dx * 0.5) }))
        return
      }
      const vp = getViewport()
      const cam = vp?.getCamera()
      if (!vp || !cam?.position || !cam.focalPoint || !cam.viewUp || !cam.viewPlaneNormal) return
      const r = dragRotation({ viewUp: cam.viewUp as unknown as V3, viewPlaneNormal: cam.viewPlaneNormal as unknown as V3 }, dx, dy)
      if (!r) return
      const f = cam.focalPoint as unknown as V3
      const t = rotateCamera({ position: cam.position as unknown as V3, focalPoint: f, viewUp: cam.viewUp as unknown as V3, viewPlaneNormal: cam.viewPlaneNormal as unknown as V3 }, f, r.axis, r.angle)
      vp.setCamera({ position: t.position as Types.Point3, viewUp: t.viewUp as Types.Point3, focalPoint: f as Types.Point3, viewPlaneNormal: t.viewPlaneNormal as Types.Point3 })
      vp.render()
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // Wheel zooms the 3D view (card 8.4): up = closer, 1.25 per step as Ctrl+wheel in the panels; Ctrl+wheel the same.
  useEffect(() => {
    const el = elementRef.current
    if (!el || !volumeReady) return
    let acc = 0
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      acc += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY
      if (Math.abs(acc) < 40) return // trackpads send many small steps
      const zoomIn = acc < 0
      acc = 0
      const vp = getViewport() as (Types.IVolumeViewport & { getZoom?: () => number; setZoom?: (z: number) => void }) | undefined
      if (!vp?.getZoom || !vp.setZoom) return
      interactingRef.current()
      vp.setZoom(vp.getZoom() * (zoomIn ? WHEEL_ZOOM : 1 / WHEEL_ZOOM))
      vp.render()
      settleFnRef.current()
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [volumeReady, getViewport])

  // Overlay: angles and letters follow the camera.
  useEffect(() => {
    const el = elementRef.current
    if (!el || !volumeReady) return
    let frame = 0
    const compute = () => {
      frame = 0
      const vp = getViewport()
      const cam = vp?.getCamera()
      if (!vp || !cam?.position || !cam.focalPoint || !cam.viewUp) return
      const eye = sub(cam.position as unknown as V3, cam.focalPoint as unknown as V3)
      const f = cam.focalPoint as unknown as number[]
      const el2 = Math.hypot(...eye) || 1
      const orient = { dir: scale(eye, 1 / el2), up: [...cam.viewUp] as V3 }
      if (orientRef.current && viewTurned(orientRef.current, orient)) { setMeasures((m) => (m.length ? [] : m)); setSelected(null) }
      orientRef.current = orient
      setHud({ angles: anglesText(vrAngles(eye, cam.viewUp as unknown as V3)), letters: orientationLetters(f, (p) => vp.worldToCanvas(p as Types.Point3) as unknown as number[]) })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(compute) }
    el.addEventListener(Enums.Events.CAMERA_MODIFIED, schedule)
    el.addEventListener(Enums.Events.IMAGE_RENDERED, schedule)
    schedule()
    return () => {
      if (frame) cancelAnimationFrame(frame)
      el.removeEventListener(Enums.Events.CAMERA_MODIFIED, schedule)
      el.removeEventListener(Enums.Events.IMAGE_RENDERED, schedule)
    }
  }, [volumeReady, getViewport])

  const choosePreset = (name: string) => { const p = find3DPreset(name); setPresetName(p.name); setWin({ wl: p.wl, ww: p.ww }) }
  const resetScene = () => {
    setArea(null)
    restoreVolume()
    setWin({ wl: preset.wl, ww: preset.ww })
    getViewport()?.resetCamera()
    setView(VR_VIEWS[0].eye, VR_VIEWS[0].up)
  }
  const fitVolume = () => {
    const vp = getViewport()
    const cam = vp?.getCamera()
    if (!vp || !cam?.position || !cam.focalPoint || !cam.viewUp) return
    const eye = sub(cam.position as unknown as V3, cam.focalPoint as unknown as V3)
    const l = Math.hypot(...eye) || 1
    const up = cam.viewUp as unknown as V3
    vp.resetCamera()
    setView(scale(eye, 1 / l), up)
  }
  const goView = (key: number) => { const v = VR_VIEWS.find((x) => x.key === key); if (v) setView(v.eye, v.up) }
  const toggleFullScreen = () => {
    const el = elementRef.current?.closest('.mpr-window') as HTMLElement | null
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void el?.requestFullscreen?.().catch(() => {})
  }

  // Keys of this window (RadiAnt 3D VR): R T M Z W tools, 1–6 views, Ctrl+R reset, Ctrl+0 fit, 0 default window, F12.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement
    if (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') return
    const plain = !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey
    if (area && plain && (e.key === 'Delete' || e.key === 'Enter' || e.key === 'Escape')) {
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') setArea(null)
      else cutArea(e.key === 'Delete' ? 'inside' : 'outside')
      return
    }
    const ctrlOnly = e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey
    if (ctrlOnly && e.code === 'KeyE') { e.preventDefault(); void saveImage(); return }
    if (ctrlOnly && e.code === 'KeyP') { e.preventDefault(); printImage(); return }
    if (ctrlOnly && e.code === 'KeyC' && !window.getSelection()?.toString()) { e.preventDefault(); void copyImage(); return }
    if (ctrlOnly && e.key === 'F3') { e.preventDefault(); openLoad(); return }
    if (e.shiftKey && !e.ctrlKey && !e.altKey && e.key === 'F3') { e.preventDefault(); saveSnapshots(); return }
    if (!e.ctrlKey && !e.altKey && !e.shiftKey && e.key === 'F3') { e.preventDefault(); setSnapPanel((v) => !v); return }
    if (!e.ctrlKey && !e.altKey && !e.metaKey && e.code === 'KeyK') { e.preventDefault(); takeSnapshot(); return }
    if (!e.ctrlKey && !e.altKey && !e.metaKey && (e.key === ']' || e.key === '[')) {
      e.preventDefault()
      const i = e.key === ']' ? nextIndex(current, snapshots.length) : previousIndex(current, snapshots.length)
      if (i >= 0) goSnapshot(i)
      return
    }
    if (ctrlOnly && e.code === 'KeyZ') { e.preventDefault(); setHistory(undo); return }
    if (ctrlOnly && e.code === 'KeyY') { e.preventDefault(); setHistory(redo); return }
    if (e.ctrlKey && e.altKey && !e.shiftKey && (e.code === 'Digit0' || e.code === 'Numpad0')) { e.preventDefault(); restoreVolume(); return }
    if (e.ctrlKey && e.altKey && e.shiftKey && e.code === 'KeyZ') { e.preventDefault(); setHistory(clearHistory); return }
    if (!area && plain && e.key === 'Delete' && selected !== null) { e.preventDefault(); setMeasures((m) => m.filter((x) => x.id !== selected)); setSelected(null); return }
    const tools: Record<string, LeftTool> = { KeyR: 'rotate3d', KeyT: 'roll', KeyM: 'pan', KeyZ: 'zoom', KeyW: 'window', KeyS: 'scalpel', KeyL: 'length', KeyY: 'arrow' }
    if (plain && tools[e.code]) { e.preventDefault(); setLeftTool(tools[e.code]); return }
    if (e.ctrlKey && !e.altKey && !e.shiftKey && e.code === 'KeyR') { e.preventDefault(); resetScene(); return }
    if (e.ctrlKey && !e.altKey && !e.shiftKey && (e.code === 'Digit0' || e.code === 'Numpad0')) { e.preventDefault(); fitVolume(); return }
    if (plain && e.key === 'F12') { e.preventDefault(); setShowOverlay((v) => !v); return }
    const digit = /^(Digit|Numpad)([0-6])$/.exec(e.code)
    if (plain && digit) {
      e.preventDefault()
      const n = Number(digit[2])
      if (n === 0) setWin({ wl: preset.wl, ww: preset.ww })
      else goView(n)
    }
  }

  const soon = (label: string, icon: typeof IconPan, card: string, key?: string) => (
    <ToolButton icon={icon} label={label} shortcut={key} disabled title={`${label}${key ? ` (${key})` : ''} — not in Telerad yet (card ${card})`} onClick={() => {}} />
  )
  const toolBtn = (tool: LeftTool, icon: typeof IconPan, label: string, key: string, menu?: () => MenuEntry[]) => (
    <ToolButton icon={icon} label={label} shortcut={key} pressed={leftTool === tool} onClick={() => setLeftTool(tool)} menu={menu} menuLabel={label} />
  )
  const viewsMenu = (): MenuEntry[] => VR_VIEWS.map((v) => ({ kind: 'item', id: `vr-view-${v.key}`, label: v.label, shortcut: String(v.key), onSelect: () => goView(v.key) }))
  const presetsMenu = (): MenuEntry[] => RADIANT_3D_PRESETS.map((p) => ({ kind: 'item', id: `vr-preset-${p.name}`, label: p.name, checked: p.name === presetName, onSelect: () => choosePreset(p.name) }))

  return (
    <div className={`mpr-root vr-root vr-tool-${leftTool}`} tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="mpr-toolbar">
        {/* RadiAnt 3D VR toolbar order. */}
        <ToolButton icon={IconReset} label="Reset scene" shortcut="Ctrl+R" onClick={resetScene} />
        <span className="mpr-tb-sep" />
        <ToolButton icon={IconExport} label="Save image" shortcut="Ctrl+E" onClick={() => void saveImage()} menuLabel="Save" menu={(): MenuEntry[] => [
          { kind: 'item', id: 'vr-save-image', label: 'Save image', shortcut: 'Ctrl+E', onSelect: () => void saveImage() },
          { kind: 'submenu', id: 'vr-export-movie', label: 'Export movie', disabled: true, items: [] },
          { kind: 'separator' },
          { kind: 'item', id: 'vr-copy', label: 'Copy to clipboard', shortcut: 'Ctrl+C', onSelect: () => void copyImage() },
          { kind: 'separator' },
          { kind: 'item', id: 'vr-stl', label: 'Save 3D model as STL', disabled: true, onSelect: () => {} },
        ]} />
        <ToolButton icon={IconPrint} label="Print" shortcut="Ctrl+P" onClick={printImage} disabled={!onPrint} />
        <span className="mpr-tb-sep" />
        <ToolButton icon={IconVolume3d} label="3D snapshots" shortcut="F3" pressed={snapPanel} onClick={() => setSnapPanel((v) => !v)} menuLabel="3D snapshots" menu={(): MenuEntry[] => [
          { kind: 'item', id: 'vr-snap-panel', label: '3D snapshots', shortcut: 'F3', checked: snapPanel, onSelect: () => setSnapPanel((v) => !v) },
          { kind: 'separator' },
          { kind: 'item', id: 'vr-snap-take', label: 'Take snapshot', shortcut: 'K', onSelect: takeSnapshot },
          { kind: 'item', id: 'vr-snap-next', label: 'Next', shortcut: ']', disabled: !snapshots.length, onSelect: () => goSnapshot(nextIndex(current, snapshots.length)) },
          { kind: 'item', id: 'vr-snap-prev', label: 'Previous', shortcut: '[', disabled: !snapshots.length, onSelect: () => goSnapshot(previousIndex(current, snapshots.length)) },
          { kind: 'separator' },
          { kind: 'item', id: 'vr-snap-load', label: 'Load', shortcut: 'Ctrl+F3', onSelect: openLoad },
          { kind: 'item', id: 'vr-snap-save', label: 'Save', shortcut: 'Shift+F3', disabled: !snapshots.length, onSelect: saveSnapshots },
        ]} />
        <ToolButton icon={IconAnnotations} label="Toggle annotations" shortcut="F12" pressed={showOverlay} onClick={() => setShowOverlay((v) => !v)} />
        <span className="mpr-tb-sep" />
        {toolBtn('rotate3d', IconTransformations, '3D rotate', 'R', viewsMenu)}
        {toolBtn('roll', IconRotateLeft, 'Roll', 'T')}
        {toolBtn('pan', IconPan, 'Pan', 'M')}
        {toolBtn('zoom', IconZoom, 'Zoom', 'Z', () => [{ kind: 'item', id: 'vr-fit', label: 'Fit volume', shortcut: 'Ctrl+0', onSelect: fitVolume }])}
        {toolBtn('window', IconWindowLevel, 'Adjust window', 'W', () => [{ kind: 'item', id: 'vr-default-window', label: 'Default window', shortcut: '0', checked: win.wl === preset.wl && win.ww === preset.ww, onSelect: () => setWin({ wl: preset.wl, ww: preset.ww }) }])}
        {toolBtn('scalpel', IconPencil, 'Scalpel', 'S', (): MenuEntry[] => [
          { kind: 'item', id: 'vr-restore', label: 'Restore volume', shortcut: 'Ctrl+Alt+0', disabled: !activeCuts(history).length, onSelect: restoreVolume },
          { kind: 'separator' },
          { kind: 'item', id: 'vr-undo', label: 'Undo', shortcut: 'Ctrl+Z', disabled: !canUndo(history), onSelect: () => setHistory(undo) },
          { kind: 'item', id: 'vr-redo', label: 'Redo', shortcut: 'Ctrl+Y', disabled: !canRedo(history), onSelect: () => setHistory(redo) },
          { kind: 'item', id: 'vr-clear-history', label: 'Clear history', shortcut: 'Ctrl+Shift+Alt+Z', disabled: !canUndo(history) && !canRedo(history), onSelect: () => setHistory(clearHistory) },
        ])}
        <span className="mpr-tb-sep" />
        <ToolButton icon={IconLength} label="Measurements and tools" pressed={leftTool === 'length' || leftTool === 'arrow'}
          onClick={() => setLeftTool(leftTool === 'arrow' ? 'arrow' : 'length')} menuLabel="Measurements and tools" menu={(): MenuEntry[] => [
            { kind: 'item', id: 'vr-length', label: 'Length', shortcut: 'L', checked: leftTool === 'length', onSelect: () => setLeftTool('length') },
            { kind: 'item', id: 'vr-arrow', label: 'Arrow', shortcut: 'Y', checked: leftTool === 'arrow', onSelect: () => setLeftTool('arrow') },
          ]} />
        <span className="mpr-tb-sep" />
        <ToolButton icon={IconVolume3d} label="3D presets" iconOpensMenu menu={presetsMenu} menuLabel="3D presets" />
        <ToolButton icon={IconSettings} label="Settings" iconOpensMenu menuLabel="Settings" menu={(): MenuEntry[] => [
          { kind: 'item', id: 'vr-gpu', label: 'GPU (WebGL)', checked: true, title: 'Telerad renders 3D with the GPU (WebGL)', onSelect: () => {} },
          { kind: 'separator' },
          { kind: 'submenu', id: 'vr-progressive', label: 'Progressive rendering', items: PROGRESSIVE_OPTIONS.map((o) => (
            { kind: 'item' as const, id: `vr-prog-${o.id}`, label: o.label, checked: progressive === o.id, onSelect: () => chooseProgressive(o.id) })) },
        ]} />
        <span className="tb-spacer" />
        {error && <span className="error">{error}</span>}
        <ToolButton icon={IconFullscreen} label="Full screen mode" onClick={toggleFullScreen} />
      </div>
      <div
        className="vr-pane"
        onPointerDownCapture={(e) => {
          // Any drag that turns, moves, zooms or re-windows the view (not drawing an area or a measurement).
          if (!(e.button === 0 && (leftTool === 'scalpel' || leftTool === 'length' || leftTool === 'arrow'))) {
            interacting()
            const up = () => { window.removeEventListener('pointerup', up); settle() }
            window.addEventListener('pointerup', up)
          }
          startDrag(e)
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div ref={elementRef} className="viewport mpr-canvas vr-canvas" />
        {showOverlay && volumeReady && (<>
          <span className="mpr-pane-label">{preset.kind}</span>
          <span className="mpr-pane-wl">WL: {Math.round(win.wl)} WW: {Math.round(win.ww)}</span>
          <span className="vr-angles">{hud.angles}</span>
          {hud.letters && (<>
            <span className="mpr-letter top">{hud.letters.top}</span>
            <span className="mpr-letter bottom">{hud.letters.bottom}</span>
            <span className="mpr-letter left">{hud.letters.left}</span>
            <span className="mpr-letter right">{hud.letters.right}</span>
          </>)}
        </>)}
        {(measures.length > 0 || drawing) && (
          <svg className="vr-measures" aria-hidden="true">
            {measures.map((m) => {
              const a = toCanvas(m.a)
              const b = toCanvas(m.b)
              return a && b ? <MeasureSvg key={m.id} kind={m.kind} a={a} b={b} selected={m.id === selected} label={m.kind === 'length' ? lengthLabel(distanceMm(m.a, m.b)) : null} ends={[m.a, m.b]} /> : null
            })}
            {drawing && <MeasureSvg kind={drawing.kind} a={drawing.a} b={drawing.b} selected label={null} />}
          </svg>
        )}
        {area && (
          <svg className="vr-scalpel-area" aria-hidden="true">
            <polygon points={area.map((p) => p.join(',')).join(' ')} />
          </svg>
        )}
        {area && area.length >= 3 && (
          <div className="vr-scalpel-bar" role="toolbar" aria-label="Scalpel" onPointerDownCapture={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => cutArea('inside')}>Cut inside<small>Del</small></button>
            <button type="button" onClick={() => cutArea('outside')}>Cut outside<small>Enter</small></button>
            <button type="button" onClick={() => setArea(null)}>Clear area<small>Esc</small></button>
          </div>
        )}
        {!volumeReady && !error && <span className="vr-loading">Loading volume…</span>}
        {notice && <span className="vr-notice" role="status">{notice}</span>}
        {snapPanel && (
          <div className="vr-snapshots" role="dialog" aria-label="3D snapshots" onPointerDownCapture={(e) => e.stopPropagation()}>
            <ul role="listbox" aria-label="Snapshots">
              {snapshots.map((_, n) => (
                <li key={n} role="option" aria-selected={n === current} className={n === current ? 'selected' : undefined} onClick={() => goSnapshot(n)}>{n + 1}</li>
              ))}
            </ul>
            <button type="button" disabled title="Movie settings — not in Telerad yet (card 8.8)">Movie settings</button>
            <div className="vr-snapshots-row">
              <button type="button" onClick={takeSnapshot}>Add</button>
              <button type="button" onClick={deleteSnapshot} disabled={current < 0}>Delete</button>
            </div>
            <div className="vr-snapshots-row">
              <button type="button" onClick={openLoad}>Load</button>
              <button type="button" onClick={saveSnapshots} disabled={!snapshots.length}>Save</button>
            </div>
          </div>
        )}
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void loadSnapshots(f) }} />
      </div>
    </div>
  )
}

const GREEN = '#1aff1a'
const YELLOW = '#ffee00'
const LABEL_BG = '#7a1010'
/** Arrow head points at b (RadiAnt: a small head at the release point). */
function arrowHead(a: [number, number], b: [number, number], size = 9): [number, number][] {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0])
  return [b, [b[0] - size * Math.cos(ang - 0.45), b[1] - size * Math.sin(ang - 0.45)], [b[0] - size * Math.cos(ang + 0.45), b[1] - size * Math.sin(ang + 0.45)]]
}

/** RadiAnt's 3D measurement look: green line; Length with a red + at the start, a yellow + at the end and the value
 *  in yellow on a dark-red box; Arrow with a head, and yellow dots at both ends while selected. */
function MeasureSvg({ kind, a, b, selected, label, ends }: { kind: 'length' | 'arrow'; a: [number, number]; b: [number, number]; selected: boolean; label: string | null; ends?: [V3, V3] }) {
  const plus = (p: [number, number], c: string) => <path d={`M${p[0] - 5} ${p[1]}h10M${p[0]} ${p[1] - 5}v10`} stroke={c} strokeWidth={1.5} />
  return (
    <g className={selected ? 'selected' : undefined} data-ends={ends?.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join(';')}>
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={GREEN} strokeWidth={kind === 'arrow' ? 2 : 1.5} />
      {kind === 'arrow' && <polygon points={arrowHead(a, b).map((p) => p.join(',')).join(' ')} fill={GREEN} />}
      {kind === 'length' && (<>{plus(a, '#ff3030')}{plus(b, YELLOW)}</>)}
      {kind === 'arrow' && selected && (<><circle cx={a[0]} cy={a[1]} r={4} fill={YELLOW} opacity={0.6} /><circle cx={b[0]} cy={b[1]} r={4} fill={YELLOW} /></>)}
      {label && (
        <g transform={`translate(${b[0] + 6} ${b[1] - 9})`}>
          <rect width={label.length * 7 + 8} height={18} fill={LABEL_BG} opacity={0.9} />
          <text x={4} y={13} fill={YELLOW} fontSize={13} fontFamily="Tahoma, Verdana, sans-serif">{label}</text>
        </g>
      )}
    </g>
  )
}

/** The same look drawn into a saved image (Save image / Copy / Print). */
function drawMeasure(ctx: CanvasRenderingContext2D, kind: 'length' | 'arrow', a: [number, number], b: [number, number], label: string | null, k: number) {
  ctx.save()
  ctx.strokeStyle = GREEN
  ctx.lineWidth = (kind === 'arrow' ? 2 : 1.5) * k
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke()
  if (kind === 'arrow') {
    const h = arrowHead(a, b, 9 * k)
    ctx.fillStyle = GREEN
    ctx.beginPath(); ctx.moveTo(h[0][0], h[0][1]); ctx.lineTo(h[1][0], h[1][1]); ctx.lineTo(h[2][0], h[2][1]); ctx.closePath(); ctx.fill()
  } else {
    const plus = (p: [number, number], c: string) => { ctx.strokeStyle = c; ctx.lineWidth = 1.5 * k; ctx.beginPath(); ctx.moveTo(p[0] - 5 * k, p[1]); ctx.lineTo(p[0] + 5 * k, p[1]); ctx.moveTo(p[0], p[1] - 5 * k); ctx.lineTo(p[0], p[1] + 5 * k); ctx.stroke() }
    plus(a, '#ff3030'); plus(b, YELLOW)
  }
  if (label) {
    ctx.font = `${13 * k}px Tahoma, Verdana, sans-serif`
    const w = ctx.measureText(label).width + 8 * k
    ctx.globalAlpha = 0.9
    ctx.fillStyle = LABEL_BG
    ctx.fillRect(b[0] + 6 * k, b[1] - 9 * k, w, 18 * k)
    ctx.globalAlpha = 1
    ctx.fillStyle = YELLOW
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(label, b[0] + 10 * k, b[1] + 4 * k)
  }
  ctx.restore()
}
