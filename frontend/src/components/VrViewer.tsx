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

type LeftTool = 'rotate3d' | 'roll' | 'pan' | 'zoom' | 'window'
/** One wheel step (as Ctrl+wheel in the panels). */
const WHEEL_ZOOM = 1.25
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
export function VrViewer({ studyUid, seriesUid, instances }: { studyUid: string; seriesUid: string; instances: MprInstance[] }) {
  const reactId = useId().replace(/:/g, '')
  const engineId = `telerad-vr-re-${reactId}`
  const viewportId = `telerad-vr-vp-${reactId}`
  const toolGroupId = `telerad-vr-tg-${reactId}`
  const volumeId = `cornerstoneStreamingImageVolume:vr-${reactId}`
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
      await setVolumesForViewports(engine, [viewKind === 'mip'
        ? { volumeId, blendMode: Enums.BlendModes.MAXIMUM_INTENSITY_BLEND, slabThickness: 10000 }
        : { volumeId }], [viewportId])
      if (cancelled) return
      tg?.addViewport(viewportId, engineId)
      getViewport()?.resetCamera()
      if (old?.position && old.focalPoint && old.viewUp) {
        const eye = sub(old.position as unknown as V3, old.focalPoint as unknown as V3)
        const l = Math.hypot(...eye) || 1
        setView(scale(eye, 1 / l), old.viewUp as unknown as V3)
      }
      addOrientationCube()
      shownKindRef.current = viewKind
      setKindReady((n) => n + 1)
    })().catch(() => {})
    return () => { cancelled = true }
  }, [volumeReady, viewKind, getViewport, setView, addOrientationCube, engineId, viewportId, volumeId, toolGroupId])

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
      vp.setZoom(vp.getZoom() * (zoomIn ? WHEEL_ZOOM : 1 / WHEEL_ZOOM))
      vp.render()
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
    const tools: Record<string, LeftTool> = { KeyR: 'rotate3d', KeyT: 'roll', KeyM: 'pan', KeyZ: 'zoom', KeyW: 'window' }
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
        {soon('Save image', IconExport, '8.6', 'Ctrl+E')}
        {soon('Print', IconPrint, '8.6', 'Ctrl+P')}
        <span className="mpr-tb-sep" />
        {soon('3D snapshots', IconVolume3d, '8.6', 'F3')}
        <ToolButton icon={IconAnnotations} label="Toggle annotations" shortcut="F12" pressed={showOverlay} onClick={() => setShowOverlay((v) => !v)} />
        <span className="mpr-tb-sep" />
        {toolBtn('rotate3d', IconTransformations, '3D rotate', 'R', viewsMenu)}
        {toolBtn('roll', IconRotateLeft, 'Roll', 'T')}
        {toolBtn('pan', IconPan, 'Pan', 'M')}
        {toolBtn('zoom', IconZoom, 'Zoom', 'Z', () => [{ kind: 'item', id: 'vr-fit', label: 'Fit volume', shortcut: 'Ctrl+0', onSelect: fitVolume }])}
        {toolBtn('window', IconWindowLevel, 'Adjust window', 'W', () => [{ kind: 'item', id: 'vr-default-window', label: 'Default window', shortcut: '0', checked: win.wl === preset.wl && win.ww === preset.ww, onSelect: () => setWin({ wl: preset.wl, ww: preset.ww }) }])}
        {soon('Scalpel', IconPencil, '8.5', 'S')}
        <span className="mpr-tb-sep" />
        {soon('Measurements and tools', IconLength, '3D measurements')}
        <span className="mpr-tb-sep" />
        <ToolButton icon={IconVolume3d} label="3D presets" iconOpensMenu menu={presetsMenu} menuLabel="3D presets" />
        <span className="tb-spacer" />
        {error && <span className="error">{error}</span>}
        <ToolButton icon={IconFullscreen} label="Full screen mode" onClick={toggleFullScreen} />
      </div>
      <div className="vr-pane" onPointerDownCapture={startDrag} onContextMenu={(e) => e.preventDefault()}>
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
        {!volumeReady && !error && <span className="vr-loading">Loading volume…</span>}
      </div>
    </div>
  )
}
