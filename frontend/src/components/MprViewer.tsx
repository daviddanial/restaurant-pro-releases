import { DEFAULT_3D_PRESET, RADIANT_3D_PRESETS, find3DPreset, presetOverlay, toViewportPreset } from '../vrPresets'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  Enums,
  RenderingEngine,
  setVolumesForViewports,
  volumeLoader,
  cache,
  utilities,
  type Types,
} from '@cornerstonejs/core'
import {
  Enums as ToolsEnums,
  ToolGroupManager,
  WindowLevelTool,
  PanTool,
  ZoomTool,
  StackScrollTool,
  PlanarRotateTool,
  TrackballRotateTool,
  annotation as csAnnotation,
} from '@cornerstonejs/tools'
import { MPR_MEASURE_KEYS, MPR_MEASURE_MENU, mprMeasureTools, planeChanged, removeAllOf, removeOnPlane, type MprMeasure } from '../cornerstone/mprMeasureTools'
import { captureElement } from '../domCapture'
import { saveImageName } from '../vrSnapshots'
import { canvasToBlob, downloadBlob } from '../viewerCapture'
import { PROGRESSIVE_OPTIONS, PROGRESSIVE_SETTLE_MS, interactiveSampleMultiplier, loadProgressive, saveProgressive, type Progressive } from '../vrSettings'
import { buildWadoUriImageId, ensureCornerstoneInit } from '../cornerstone/initCornerstone'
import {
  positionAlongNormal,
  sliceNormalFromOrientation,
} from '../spatialSync'
import { fullDynamicWindow, presetForKey, resolvePresets } from '../wlPresets'
import { PRESETS_EVENT, hospitalPresetsFor, loadHospitalPresets, personalPresets, syncPersonal } from '../wlPresetStore'
import { DEFAULT_MPR_LAYOUT, MPR_LAYOUTS, PANE_COLORS, mprGrid, mprWindowText, nextMprLayout, paneArea, type MprLayout, type MprPane } from '../mprLayout'
import { orientationLetters } from '../reformat'
import { RadiantCrosshairsTool } from '../cornerstone/radiantCrosshairsTool'
import { dragRotation, normalAlong, rotateCamera, type V3 } from '../mprRotate'
import { ToolButton } from './ToolButton'
import { IconFullscreen, IconLayout2x2, IconPan, IconReset, IconStackScroll, IconWindowLevel, IconZoom, Icon3DCursor, IconVolume3d, IconRotateLeft, IconTransformations, IconExport, IconPrint, IconLength, IconSettings } from '../icons'
import { MPR_THICKNESS, THICK_MENU, dragThickness, mmPerPixel, nextThickMode, setThickMode, thicknessLabel, type ThickMode, type Thickness } from '../mprThickness'
import type { MenuEntry } from './PopupMenu'

export type MprInstance = {
  sopUid: string
  numberOfFrames: number
  imagePositionPatient?: number[] | null
  imageOrientationPatient?: number[] | null
}

export type FourthMode = 'mip' | 'vr'

type Props = {
  studyUid: string
  seriesUid: string
  instances: MprInstance[]
  modality?: string | null
  /** Initial "Link views" (CrosshairsTool links the three planes; 4th pane follows that center). */
  linkViews?: boolean
  /** The window title (Save image file names follow it, as RadiAnt). */
  title?: string
  /** Telerad study id: the presets of the study's hospital (card 5.5). */
  studyId?: string
  /** Print (Ctrl+P) / Print all (Ctrl+Shift+P): Telerad's print preview with the image. */
  onPrint?: (canvas: HTMLCanvasElement) => void
}

/** RadiAnt plane colours (squares and reference lines). */
const PLANE_COLORS = PANE_COLORS

const DEFAULT_SLAB_MM = 10
const SLAB_OPTIONS_MM = [5, 10, 20] as const

/**
 * Build wadouri imageIds for single-frame instances, sorted along the stack
 * normal when ImagePositionPatient is present.
 */
export function buildVolumeImageIds(
  studyUid: string,
  seriesUid: string,
  instances: MprInstance[],
): string[] {
  const singles = instances.filter((i) => (i.numberOfFrames || 1) <= 1)
  let normal: [number, number, number] | null = null
  for (const inst of singles) {
    if (inst.imageOrientationPatient && inst.imageOrientationPatient.length >= 6) {
      normal = sliceNormalFromOrientation(inst.imageOrientationPatient)
      if (normal) break
    }
  }

  const ranked = singles.map((inst, order) => {
    let pos = order
    if (normal && inst.imagePositionPatient && inst.imagePositionPatient.length >= 3) {
      const p = positionAlongNormal(inst.imagePositionPatient, normal)
      if (p != null) pos = p
    }
    return { inst, pos, order }
  })
  ranked.sort((a, b) => a.pos - b.pos || a.order - b.order)
  return ranked.map(({ inst }) => buildWadoUriImageId(studyUid, seriesUid, inst.sopUid))
}

function cameraDistance(cam: Types.ICamera): number {
  const p = cam.position
  const f = cam.focalPoint
  if (!p || !f) return 400
  return Math.hypot(p[0] - f[0], p[1] - f[1], p[2] - f[2]) || 400
}

/** Move an orthographic/volume camera so its focal point matches `world`, keeping view direction. */
function aimCameraAt(
  viewport: Types.IVolumeViewport,
  world: Types.Point3,
) {
  const cam = viewport.getCamera()
  const normal = cam.viewPlaneNormal
  if (!normal || !cam.position) {
    viewport.setCamera({ ...cam, focalPoint: world })
    viewport.render()
    return
  }
  const dist = cameraDistance(cam)
  const position: Types.Point3 = [
    world[0] - normal[0] * dist,
    world[1] - normal[1] * dist,
    world[2] - normal[2] * dist,
  ]
  viewport.setCamera({ ...cam, focalPoint: world, position })
  viewport.render()
}

/**
 * RadiAnt-style 2×2 MPR: axial / sagittal / coronal + 4th pane (MIP or VR),
 * sharing one streaming volume. Crosshairs link the three planes; the 4th
 * follows that center (MIP slab / VR orbit target).
 */
export function MprViewer({
  studyUid,
  seriesUid,
  instances,
  modality,
  linkViews: initialLinkViews = true,
  title = '3D MPR',
  onPrint,
  studyId,
}: Props) {
  // "Link views" lives in this view's own toolbar (the MPR window), not in the main viewer's.
  const [linkViews, setLinkViews] = useState(initialLinkViews)
  const reactId = useId().replace(/:/g, '')
  const renderingEngineId = `telerad-mpr-re-${reactId}`
  const planeToolGroupId = `telerad-mpr-planes-${reactId}`
  const fourthToolGroupId = `telerad-mpr-fourth-${reactId}`
  const volumeId = `cornerstoneStreamingImageVolume:mpr-${reactId}`
  /** This window's own measurement tools (own names: never shown in the main viewer or saved with the study). */
  const measureTools = useMemo(() => mprMeasureTools(reactId), [reactId])
  const measureNames = useMemo(() => Object.values(measureTools.names), [measureTools])

  const viewportIds = useMemo(() => ({
    axial: `mpr-axial-${reactId}`,
    sagittal: `mpr-sagittal-${reactId}`,
    coronal: `mpr-coronal-${reactId}`,
    fourth: `mpr-fourth-${reactId}`,
  }), [reactId])

  const axialRef = useRef<HTMLDivElement | null>(null)
  const sagittalRef = useRef<HTMLDivElement | null>(null)
  const coronalRef = useRef<HTMLDivElement | null>(null)
  const fourthRef = useRef<HTMLDivElement | null>(null)
  const engineRef = useRef<RenderingEngine | null>(null)
  const fourthModeRef = useRef<FourthMode>('mip')
  const linkViewsRef = useRef(linkViews)
  linkViewsRef.current = linkViews
  const slabMmRef = useRef(DEFAULT_SLAB_MM)
  const syncingFourthRef = useRef(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [volumeReady, setVolumeReady] = useState(false)
  const [fourthMode, setFourthMode] = useState<FourthMode>('mip')
  const [slabMm, setSlabMm] = useState(DEFAULT_SLAB_MM)
  const [vrPreset, setVrPreset] = useState<string>(DEFAULT_3D_PRESET)

  fourthModeRef.current = fourthMode
  slabMmRef.current = slabMm

  // RadiAnt panes: layout ▾ / F4, the active pane (white dot), one pane maximised (double-click / Enter).
  const [layout, setLayout] = useState<MprLayout>(DEFAULT_MPR_LAYOUT)
  const [maximized, setMaximized] = useState<MprPane | null>(null)
  const [active, setActive] = useState<MprPane>('sagittal')
  type PaneHud = { wl: { center: number; width: number } | null; letters: ReturnType<typeof orientationLetters> | null }
  const [hud, setHud] = useState<Partial<Record<MprPane, PaneHud>>>({})
  const defaultWlRef = useRef<Partial<Record<MprPane, { center: number; width: number }>>>({})
  const show3d = layout === 'quad3d'

  // RadiAnt MPR toolbar: the left-button tool (B, M, Z, W, H), Axes (F3), Negative (F11), thickness per pane.
  type LeftTool = 'rotate3d' | 'roll' | 'browse' | 'pan' | 'zoom' | 'window' | 'thickness' | MprMeasure
  const [leftTool, setLeftTool] = useState<LeftTool>('browse')
  const [invert, setInvert] = useState(false)
  type PlanePane = 'axial' | 'sagittal' | 'coronal'
  const [thick, setThick] = useState<Record<PlanePane, Thickness>>({ axial: MPR_THICKNESS, sagittal: MPR_THICKNESS, coronal: MPR_THICKNESS })
  const isPlane = (p: MprPane): p is PlanePane => p !== 'fourth'

  const imageIds = useMemo(
    () => buildVolumeImageIds(studyUid, seriesUid, instances),
    [studyUid, seriesUid, instances],
  )
  const imageKey = imageIds.join('|')
  // RadiAnt shows the same nine 3D presets for CT and MR.
  const showVrPresets = fourthMode === 'vr'

  const planeIds = useMemo(
    () => [viewportIds.axial, viewportIds.sagittal, viewportIds.coronal],
    [viewportIds],
  )

  const syncFourthToPlanes = useCallback(() => {
    if (!linkViewsRef.current || syncingFourthRef.current) return
    const engine = engineRef.current
    if (!engine) return
    const axial = engine.getViewport(viewportIds.axial) as Types.IVolumeViewport | undefined
    const fourth = engine.getViewport(viewportIds.fourth) as Types.IVolumeViewport | undefined
    if (!axial || !fourth) return
    const world = axial.getCamera().focalPoint
    if (!world) return
    syncingFourthRef.current = true
    try {
      aimCameraAt(fourth, world as Types.Point3)
    } finally {
      syncingFourthRef.current = false
    }
  }, [viewportIds])

  // Mount rendering engine + plane tool group (3 planes). Fourth configured after volume load / mode change.
  useEffect(() => {
    let cancelled = false
    let resizeObs: ResizeObserver | null = null
    let onCamera: EventListener | null = null

    async function setup() {
      try {
        await ensureCornerstoneInit()
        if (cancelled) return
        const axialEl = axialRef.current
        const sagEl = sagittalRef.current
        const corEl = coronalRef.current
        const fourthEl = fourthRef.current
        if (!axialEl || !sagEl || !corEl || !fourthEl) return

        const engine = new RenderingEngine(renderingEngineId)
        engineRef.current = engine

        engine.setViewports([
          {
            viewportId: viewportIds.axial,
            type: Enums.ViewportType.ORTHOGRAPHIC,
            element: axialEl,
            defaultOptions: {
              orientation: Enums.OrientationAxis.AXIAL,
              background: [0.05, 0.07, 0.1] as Types.Point3,
            },
          },
          {
            viewportId: viewportIds.sagittal,
            type: Enums.ViewportType.ORTHOGRAPHIC,
            element: sagEl,
            defaultOptions: {
              orientation: Enums.OrientationAxis.SAGITTAL,
              background: [0.05, 0.07, 0.1] as Types.Point3,
            },
          },
          {
            viewportId: viewportIds.coronal,
            type: Enums.ViewportType.ORTHOGRAPHIC,
            element: corEl,
            defaultOptions: {
              orientation: Enums.OrientationAxis.CORONAL,
              background: [0.05, 0.07, 0.1] as Types.Point3,
            },
          },
          {
            // Start as MIP orthographic; VR swaps this element to VOLUME_3D.
            viewportId: viewportIds.fourth,
            type: Enums.ViewportType.ORTHOGRAPHIC,
            element: fourthEl,
            defaultOptions: {
              orientation: Enums.OrientationAxis.AXIAL,
              background: [0.05, 0.07, 0.1] as Types.Point3,
            },
          },
        ])

        measureTools.register()
        const planeTg = ToolGroupManager.createToolGroup(planeToolGroupId)
        if (!planeTg) throw new Error('Failed to create MPR plane tool group')
        for (const kind of Object.keys(measureTools.names) as MprMeasure[]) planeTg.addTool(measureTools.names[kind], measureTools.config[kind])
        // RadiAnt's arrow has no text box.
        csAnnotation.config.style.setToolGroupToolStyles(planeToolGroupId, { [measureTools.names.arrow]: { textBoxVisibility: false } } as never)
        planeTg.addTool(WindowLevelTool.toolName)
        planeTg.addTool(PanTool.toolName)
        planeTg.addTool(ZoomTool.toolName)
        planeTg.addTool(StackScrollTool.toolName)
        planeTg.addTool(PlanarRotateTool.toolName)
        planeTg.addTool(RadiantCrosshairsTool.toolName, {
          getReferenceLineColor: (viewportId: string) => {
            if (viewportId.includes('axial')) return PLANE_COLORS.axial
            if (viewportId.includes('sagittal')) return PLANE_COLORS.sagittal
            return PLANE_COLORS.coronal
          },
          getReferenceLineControllable: () => true,
          getReferenceLineDraggableRotatable: () => true,
          // RadiAnt: the slab of a MIP / MinIP / Avg pane shows as dashed lines in the other panes.
          getReferenceLineSlabThicknessControlsOn: () => true,
        })
        for (const id of planeIds) {
          planeTg.addViewport(id, renderingEngineId)
        }
        planeTg.setToolActive(StackScrollTool.toolName, {
          bindings: [{ mouseButton: ToolsEnums.MouseBindings.Wheel }],
        })
        planeTg.setToolActive(WindowLevelTool.toolName, {
          bindings: [{ mouseButton: ToolsEnums.MouseBindings.Primary }],
        })
        planeTg.setToolActive(PanTool.toolName, {
          bindings: [{ mouseButton: ToolsEnums.MouseBindings.Auxiliary }],
        })
        planeTg.setToolActive(ZoomTool.toolName, {
          bindings: [{ mouseButton: ToolsEnums.MouseBindings.Secondary }],
        })

        const fourthTg = ToolGroupManager.createToolGroup(fourthToolGroupId)
        if (!fourthTg) throw new Error('Failed to create MPR fourth tool group')
        fourthTg.addTool(WindowLevelTool.toolName)
        fourthTg.addTool(PanTool.toolName)
        fourthTg.addTool(ZoomTool.toolName)
        fourthTg.addTool(StackScrollTool.toolName)
        fourthTg.addTool(TrackballRotateTool.toolName)
        fourthTg.addViewport(viewportIds.fourth, renderingEngineId)

        onCamera = () => {
          if (!linkViewsRef.current) return
          syncFourthToPlanes()
        }
        axialEl.addEventListener(Enums.Events.CAMERA_MODIFIED, onCamera)
        sagEl.addEventListener(Enums.Events.CAMERA_MODIFIED, onCamera)
        corEl.addEventListener(Enums.Events.CAMERA_MODIFIED, onCamera)

        resizeObs = new ResizeObserver(() => {
          // Hidden (minimised window) → nothing to draw; resizing the window keeps zoom, pan and slices.
          if (![axialEl, sagEl, corEl, fourthEl].some((e) => e.clientWidth && e.clientHeight)) return
          engine.resize(true, true)
        })
        resizeObs.observe(axialEl)
        resizeObs.observe(sagEl)
        resizeObs.observe(corEl)
        resizeObs.observe(fourthEl)

        if (!cancelled) setReady(true)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'MPR init failed')
          setLoading(false)
        }
      }
    }

    setup()
    return () => {
      cancelled = true
      resizeObs?.disconnect()
      const axialEl = axialRef.current
      const sagEl = sagittalRef.current
      const corEl = coronalRef.current
      if (onCamera && axialEl) axialEl.removeEventListener(Enums.Events.CAMERA_MODIFIED, onCamera)
      if (onCamera && sagEl) sagEl.removeEventListener(Enums.Events.CAMERA_MODIFIED, onCamera)
      if (onCamera && corEl) corEl.removeEventListener(Enums.Events.CAMERA_MODIFIED, onCamera)
      try { ToolGroupManager.destroyToolGroup(planeToolGroupId) } catch { /* ignore */ }
      try { ToolGroupManager.destroyToolGroup(fourthToolGroupId) } catch { /* ignore */ }
      removeAllOf(measureNames)
      measureTools.unregister()
      try { engineRef.current?.destroy() } catch { /* ignore */ }
      engineRef.current = null
      try { cache.removeVolumeLoadObject(volumeId) } catch { /* ignore */ }
      setReady(false)
      setVolumeReady(false)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- measureTools is fixed per window
  }, [renderingEngineId, planeToolGroupId, fourthToolGroupId, volumeId, viewportIds, planeIds, syncFourthToPlanes])

  const applyFourthMode = useCallback(async (mode: FourthMode, slab: number, preset: string) => {
    const engine = engineRef.current
    const fourthEl = fourthRef.current
    if (!engine || !fourthEl) return

    const fourthTg = ToolGroupManager.getToolGroup(fourthToolGroupId)
    try {
      fourthTg?.removeViewports(renderingEngineId, viewportIds.fourth)
    } catch { /* ignore */ }

    try {
      engine.disableElement(viewportIds.fourth)
    } catch { /* ignore */ }

    // RadiAnt's "MIP B/W" / "MIP B/W Inverse" 3D presets: a front projection through the whole body
    // (Cornerstone's free-rotating 3D view does not render MIP), window 350/700, inverse dark on white.
    const p3Mip = mode === 'vr' && find3DPreset(preset).kind === 'MIP' ? find3DPreset(preset) : null
    if (mode === 'mip' || p3Mip) {
      engine.enableElement({
        viewportId: viewportIds.fourth,
        type: Enums.ViewportType.ORTHOGRAPHIC,
        element: fourthEl,
        defaultOptions: {
          orientation: p3Mip ? Enums.OrientationAxis.CORONAL : Enums.OrientationAxis.AXIAL,
          background: (p3Mip ? (p3Mip.inverse ? [1, 1, 1] : [0, 0, 0]) : [0.05, 0.07, 0.1]) as Types.Point3,
        },
      })
      const thickness = p3Mip ? 10000 : slab
      await setVolumesForViewports(
        engine,
        [{
          volumeId,
          blendMode: Enums.BlendModes.MAXIMUM_INTENSITY_BLEND,
          slabThickness: thickness,
        }],
        [viewportIds.fourth],
      )
      const vp = engine.getViewport(viewportIds.fourth) as Types.IVolumeViewport & {
        setBlendMode?: (mode: typeof Enums.BlendModes.MAXIMUM_INTENSITY_BLEND, uids?: string[], immediate?: boolean) => void
        setSlabThickness?: (thickness: number, uids?: string[]) => void
      }
      vp.setBlendMode?.(Enums.BlendModes.MAXIMUM_INTENSITY_BLEND)
      vp.setSlabThickness?.(thickness)
      vp.resetCamera()
      if (p3Mip) {
        vp.setProperties({ voiRange: { lower: p3Mip.wl - p3Mip.ww / 2, upper: p3Mip.wl + p3Mip.ww / 2 }, invert: Boolean(p3Mip.inverse) })
      }
      fourthTg?.addViewport(viewportIds.fourth, renderingEngineId)
      fourthTg?.setToolActive(StackScrollTool.toolName, {
        bindings: [{ mouseButton: ToolsEnums.MouseBindings.Wheel }],
      })
      fourthTg?.setToolActive(WindowLevelTool.toolName, {
        bindings: [{ mouseButton: ToolsEnums.MouseBindings.Primary }],
      })
      fourthTg?.setToolActive(PanTool.toolName, {
        bindings: [{ mouseButton: ToolsEnums.MouseBindings.Auxiliary }],
      })
      fourthTg?.setToolActive(ZoomTool.toolName, {
        bindings: [{ mouseButton: ToolsEnums.MouseBindings.Secondary }],
      })
      try { fourthTg?.setToolDisabled(TrackballRotateTool.toolName) } catch { /* ignore */ }
      vp.render()
    } else {
      // RadiAnt 3D presets: VR presets are colour/opacity curves around their window; the MIP presets
      // project the brightest voxel (MIP B/W Inverse: dark on white).
      const p3 = find3DPreset(preset)
      engine.enableElement({
        viewportId: viewportIds.fourth,
        type: Enums.ViewportType.VOLUME_3D,
        element: fourthEl,
        defaultOptions: {
          // RadiAnt opens 3D from the front (anterior view, head up).
          orientation: Enums.OrientationAxis.CORONAL,
          background: (p3.inverse ? [1, 1, 1] : [0, 0, 0]) as Types.Point3,
        },
      })
      await setVolumesForViewports(engine, [{ volumeId }], [viewportIds.fourth])
      const vp = engine.getViewport(viewportIds.fourth) as Types.IVolumeViewport & {
        setBlendMode?: (mode: Enums.BlendModes, uids?: string[], immediate?: boolean) => void
        setSlabThickness?: (thickness: number, uids?: string[]) => void
      }
      vp.setProperties({ preset: toViewportPreset(p3) as never })
      vp.setBlendMode?.(Enums.BlendModes.COMPOSITE)
      vp.resetCamera()
      fourthTg?.addViewport(viewportIds.fourth, renderingEngineId)
      // Look at the patient from the front (RadiAnt's first 3D view): the coronal default looks from behind
      // (the CT table was in front in Skin B/W), so turn the camera round the focal point.
      const cam = vp.getCamera()
      if (cam.position && cam.focalPoint && cam.viewPlaneNormal) {
        const f = cam.focalPoint
        const pos = cam.position
        vp.setCamera({
          position: [2 * f[0] - pos[0], 2 * f[1] - pos[1], 2 * f[2] - pos[2]] as Types.Point3,
          viewPlaneNormal: [-cam.viewPlaneNormal[0], -cam.viewPlaneNormal[1], -cam.viewPlaneNormal[2]] as Types.Point3,
        })
      }
      fourthTg?.setToolActive(TrackballRotateTool.toolName, {
        bindings: [{ mouseButton: ToolsEnums.MouseBindings.Primary }],
      })
      fourthTg?.setToolActive(ZoomTool.toolName, {
        bindings: [{ mouseButton: ToolsEnums.MouseBindings.Secondary }],
      })
      fourthTg?.setToolActive(PanTool.toolName, {
        bindings: [{ mouseButton: ToolsEnums.MouseBindings.Auxiliary }],
      })
      try { fourthTg?.setToolDisabled(StackScrollTool.toolName) } catch { /* ignore */ }
      try { fourthTg?.setToolDisabled(WindowLevelTool.toolName) } catch { /* ignore */ }
      vp.render()
    }

    if (linkViewsRef.current) syncFourthToPlanes()
  }, [fourthToolGroupId, renderingEngineId, viewportIds, volumeId, syncFourthToPlanes])

  // Load volume onto the three planes, then configure the 4th pane.
  useEffect(() => {
    if (!ready) return
    let cancelled = false

    async function loadVolume() {
      const engine = engineRef.current
      if (!engine) return
      if (imageIds.length < 2) {
        setError('Not enough slices to build an MPR volume')
        setLoading(false)
        return
      }

      setLoading(true)
      setError(null)
      setVolumeReady(false)

      try {
        try { cache.removeVolumeLoadObject(volumeId) } catch { /* ignore */ }

        const volume = await volumeLoader.createAndCacheVolume(volumeId, { imageIds })
        if ('load' in volume && typeof volume.load === 'function') {
          ;(volume as { load: () => void }).load()
        }

        await setVolumesForViewports(engine, [{ volumeId }], planeIds)
        for (const id of planeIds) {
          const vp = engine.getViewport(id) as Types.IVolumeViewport
          vp.resetCamera()
          vp.render()
        }

        if (cancelled) return
        setVolumeReady(true)
        setLoading(false)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load MPR volume')
          setLoading(false)
        }
      }
    }

    loadVolume()
    return () => { cancelled = true }
    // Keyed on the image list's content: the page re-renders with a new (equal) array, which must not reload
    // the volume under the open panes (that broke the crosshairs: "reading '0'" in getSliceRange).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, imageKey, volumeId, planeIds])

  // Live switch MIP ↔ VR / slab / VR preset after volume is up (only while the 3D layout shows that pane).
  useEffect(() => {
    if (!volumeReady || !show3d) return
    let cancelled = false
    ;(async () => {
      try {
        await applyFourthMode(fourthMode, slabMm, vrPreset)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to update 4th pane')
        }
      }
    })()
    return () => { cancelled = true }
  }, [volumeReady, show3d, fourthMode, slabMm, vrPreset, applyFourthMode])

  // Mouse buttons as RadiAnt: left = the chosen tool, middle = window, right = zoom, Shift+left = pan,
  // Ctrl+left = window. The wheel is handled below. Axes (F3) shows / hides the crosshair lines.
  useEffect(() => {
    if (!ready) return
    const tg = ToolGroupManager.getToolGroup(planeToolGroupId)
    if (!tg) return
    const { Primary, Secondary, Auxiliary } = ToolsEnums.MouseBindings
    const { Shift, Ctrl } = ToolsEnums.KeyboardBindings
    const left: Record<LeftTool, string | null> = {
      rotate3d: null, roll: PlanarRotateTool.toolName, browse: StackScrollTool.toolName, pan: PanTool.toolName, zoom: ZoomTool.toolName, window: WindowLevelTool.toolName, thickness: null,
      ...measureTools.names,
    }
    const per = new Map<string, { mouseButton: number; modifierKey?: number }[]>()
    const add = (name: string, b: { mouseButton: number; modifierKey?: number }) => per.set(name, [...(per.get(name) ?? []), b])
    const l = left[leftTool]
    if (l) add(l, { mouseButton: Primary })
    add(WindowLevelTool.toolName, { mouseButton: Auxiliary })
    add(WindowLevelTool.toolName, { mouseButton: Primary, modifierKey: Ctrl })
    add(ZoomTool.toolName, { mouseButton: Secondary })
    add(PanTool.toolName, { mouseButton: Primary, modifierKey: Shift })
    // Measurement tools stay passive when not chosen: their measurements can still be selected and edited.
    for (const name of [WindowLevelTool.toolName, PanTool.toolName, ZoomTool.toolName, StackScrollTool.toolName, PlanarRotateTool.toolName, ...measureNames]) {
      try { tg.setToolPassive(name, { removeAllBindings: true }) } catch { /* ignore */ }
    }
    for (const [name, bindings] of per) tg.setToolActive(name, { bindings: bindings as never })
    // The lines stay grabbable whatever the left tool is (RadiAnt): passive, not bound to a button.
    if (linkViews) {
      tg.setToolPassive(RadiantCrosshairsTool.toolName)
      syncFourthToPlanes()
    } else {
      tg.setToolDisabled(RadiantCrosshairsTool.toolName)
    }
  }, [linkViews, leftTool, ready, planeToolGroupId, syncFourthToPlanes, measureTools, measureNames])

  // RadiAnt: a measurement belongs to its pane's slice — scrolling that pane or turning its plane removes it.
  useEffect(() => {
    if (!volumeReady) return
    const engine = engineRef.current
    if (!engine) return
    const planeOf = (id: string) => {
      const cam = (engine.getViewport(id) as Types.IVolumeViewport | undefined)?.getCamera()
      return cam?.viewPlaneNormal && cam.focalPoint ? { normal: [...cam.viewPlaneNormal], point: [...cam.focalPoint] } : null
    }
    const last = new Map<string, { normal: number[]; point: number[] }>()
    const offs: (() => void)[] = []
    for (const id of planeIds) {
      const p = planeOf(id)
      if (p) last.set(id, p)
      const el = (engine.getViewport(id) as { element?: HTMLDivElement } | undefined)?.element
      if (!el) continue
      const on = () => {
        const now = planeOf(id)
        const before = last.get(id)
        if (!now) return
        if (before && planeChanged(before, now) && removeOnPlane(measureNames, before) > 0) {
          try { engine.getViewport(id)?.render() } catch { /* ignore */ }
        }
        last.set(id, now)
      }
      el.addEventListener(Enums.Events.CAMERA_MODIFIED, on)
      offs.push(() => el.removeEventListener(Enums.Events.CAMERA_MODIFIED, on))
    }
    return () => { for (const off of offs) off() }
  }, [volumeReady, planeIds, measureNames])

  // Wheel as RadiAnt: down = next slice, Ctrl+wheel zooms.
  useEffect(() => {
    if (!volumeReady) return
    const engine = engineRef.current
    const entries: [HTMLDivElement | null, string][] = [
      [axialRef.current, viewportIds.axial], [sagittalRef.current, viewportIds.sagittal], [coronalRef.current, viewportIds.coronal],
    ]
    const offs: (() => void)[] = []
    for (const [el, id] of entries) {
      if (!el || !engine) continue
      let acc = 0
      const onWheel = (e: WheelEvent) => {
        e.preventDefault()
        e.stopPropagation()
        const vp = engine.getViewport(id) as Types.IVolumeViewport | undefined
        if (!vp) return
        if (e.ctrlKey || e.metaKey) {
          const cam = vp.getCamera()
          if (cam.parallelScale) { vp.setCamera({ parallelScale: cam.parallelScale * (e.deltaY < 0 ? 0.8 : 1.25) }); vp.render() }
          return
        }
        acc += e.deltaMode === 1 ? e.deltaY * 40 : e.deltaY
        if (Math.abs(acc) < 40) return
        const dir = acc > 0 ? 1 : -1
        acc = 0
        try { utilities.scroll(vp as never, { delta: dir }) } catch { /* ignore */ }
      }
      el.addEventListener('wheel', onWheel, { passive: false, capture: true })
      offs.push(() => el.removeEventListener('wheel', onWheel, { capture: true } as never))
    }
    return () => { for (const off of offs) off() }
  }, [volumeReady, viewportIds])

  // Thickness per pane (RadiAnt: MPR / MIP / MinIP / Avg with the slab in mm).
  useEffect(() => {
    if (!volumeReady) return
    const engine = engineRef.current
    if (!engine) return
    const blend: Record<ThickMode, Enums.BlendModes> = {
      mpr: Enums.BlendModes.COMPOSITE,
      mip: Enums.BlendModes.MAXIMUM_INTENSITY_BLEND,
      minip: Enums.BlendModes.MINIMUM_INTENSITY_BLEND,
      avg: Enums.BlendModes.AVERAGE_INTENSITY_BLEND,
    }
    for (const pane of ['axial', 'sagittal', 'coronal'] as PlanePane[]) {
      const vp = engine.getViewport(viewportIds[pane]) as Types.IVolumeViewport & {
        setBlendMode?: (m: Enums.BlendModes, uids?: string[], immediate?: boolean) => void
        setSlabThickness?: (t: number, uids?: string[]) => void
        resetSlabThickness?: () => void
      } | undefined
      if (!vp) continue
      const t = thick[pane]
      try {
        vp.setBlendMode?.(blend[t.mode])
        if (t.mode === 'mpr') vp.resetSlabThickness?.()
        else vp.setSlabThickness?.(t.mm)
        vp.render()
      } catch { /* ignore */ }
    }
  }, [volumeReady, thick, viewportIds])

  // Window: RadiAnt changes all three panes together (and Negative).
  useEffect(() => {
    if (!volumeReady) return
    const engine = engineRef.current
    if (!engine) return
    let syncing = false
    const els: [HTMLDivElement | null, string][] = [
      [axialRef.current, viewportIds.axial], [sagittalRef.current, viewportIds.sagittal], [coronalRef.current, viewportIds.coronal],
    ]
    const offs: (() => void)[] = []
    for (const [el, id] of els) {
      if (!el) continue
      const on = () => {
        if (syncing) return
        const src = engine.getViewport(id) as Types.IVolumeViewport | undefined
        const voi = (src?.getProperties() as { voiRange?: { lower: number; upper: number } } | undefined)?.voiRange
        if (!voi) return
        syncing = true
        try {
          for (const [, other] of els) {
            if (other === id) continue
            const vp = engine.getViewport(other) as Types.IVolumeViewport | undefined
            const cur = (vp?.getProperties() as { voiRange?: { lower: number; upper: number } } | undefined)?.voiRange
            if (!vp || (cur && cur.lower === voi.lower && cur.upper === voi.upper)) continue
            vp.setProperties({ voiRange: voi })
            vp.render()
          }
        } finally { syncing = false }
      }
      el.addEventListener(Enums.Events.VOI_MODIFIED, on)
      offs.push(() => el.removeEventListener(Enums.Events.VOI_MODIFIED, on))
    }
    return () => { for (const off of offs) off() }
  }, [volumeReady, viewportIds])

  useEffect(() => {
    if (!volumeReady) return
    const engine = engineRef.current
    for (const id of planeIds) {
      const vp = engine?.getViewport(id) as Types.IVolumeViewport | undefined
      if (!vp) continue
      try { vp.setProperties({ invert }); vp.render() } catch { /* ignore */ }
    }
  }, [volumeReady, invert, planeIds])

  /** Window for all three panes (presets, Default, Full dynamic). */
  const setWindowAll = useCallback((center: number, width: number) => {
    const engine = engineRef.current
    if (!engine || !(width > 0)) return
    const voiRange = utilities.windowLevel.toLowHighRange(width, center)
    for (const id of planeIds) {
      const vp = engine.getViewport(id) as Types.IVolumeViewport | undefined
      if (!vp) continue
      vp.setProperties({ voiRange })
      vp.render()
    }
  }, [planeIds])

  const defaultWindow = useCallback(() => {
    const d = defaultWlRef.current.axial ?? defaultWlRef.current.sagittal
    if (d) setWindowAll(d.center, d.width)
  }, [setWindowAll])

  const fullDynamic = useCallback(() => {
    const vol = cache.getVolume(volumeId) as unknown as {
      voxelManager?: { getRange?: () => [number, number] }
      imageData?: { getPointData: () => { getScalars: () => { getRange: () => [number, number] } } }
    } | undefined
    let range: [number, number] | null = null
    try { range = vol?.voxelManager?.getRange?.() ?? vol?.imageData?.getPointData().getScalars().getRange() ?? null } catch { range = null }
    if (!range) return
    const w = fullDynamicWindow(range[0], range[1])
    setWindowAll(w.center, w.width)
  }, [volumeId, setWindowAll])

  /** Reset scene (Ctrl+R): centre, zoom, pan, default window, Negative off, every pane back to MPR. */
  const resetScene = useCallback(() => {
    const engine = engineRef.current
    if (!engine) return
    removeAllOf(measureNames)
    for (const id of planeIds) {
      const vp = engine.getViewport(id) as Types.IVolumeViewport | undefined
      try { vp?.resetCamera(); vp?.render() } catch { /* ignore */ }
    }
    setThick({ axial: MPR_THICKNESS, sagittal: MPR_THICKNESS, coronal: MPR_THICKNESS })
    setInvert(false)
    defaultWindow()
    syncFourthToPlanes()
  }, [planeIds, defaultWindow, syncFourthToPlanes, measureNames])

  /** Zoom ▾ Fill viewport (Ctrl+0): the active pane fits again, same slice. */
  const fillViewport = useCallback(() => {
    if (!isPlane(active)) return
    const vp = engineRef.current?.getViewport(viewportIds[active]) as (Types.IVolumeViewport & { setZoom?: (z: number) => void; setPan?: (p: [number, number]) => void }) | undefined
    try { vp?.setZoom?.(1); vp?.setPan?.([0, 0]); vp?.render() } catch { /* ignore */ }
  }, [active, viewportIds])

  const changeThick = useCallback((pane: MprPane, f: (t: Thickness) => Thickness) => {
    if (!isPlane(pane)) return
    setThick((all) => ({ ...all, [pane]: f(all[pane]) }))
  }, [])

  /** Thickness tool (H): drag up thicker, down thinner, a tenth of the pixel per screen pixel (RadiAnt). */
  const thickDrag = useRef<{ pane: PlanePane; y: number; start: Thickness; perPx: number } | null>(null)
  const startThicknessDrag = (pane: MprPane, e: React.PointerEvent) => {
    if (leftTool !== 'thickness' || e.button !== 0 || e.shiftKey || e.ctrlKey || e.altKey || !isPlane(pane)) return
    const vol = cache.getVolume(volumeId) as unknown as { spacing?: number[] } | undefined
    const pixel = vol?.spacing ? Math.min(vol.spacing[0], vol.spacing[1]) : 1
    thickDrag.current = { pane, y: e.clientY, start: thick[pane], perPx: mmPerPixel(pixel) }
    const move = (ev: PointerEvent) => {
      const d = thickDrag.current
      if (!d) return
      const next = dragThickness(d.start, ev.clientY - d.y, d.perPx)
      setThick((all) => ({ ...all, [d.pane]: next }))
    }
    const up = () => { thickDrag.current = null; window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  /**
   * 3D rotate (R): dragging turns the planes round the pane's screen axis ⟂ to the movement, about the crosshair
   * centre, one radian per 360 px (RadiAnt); the plane whose normal is that axis keeps its view.
   */
  const startRotateDrag = (pane: MprPane, e: React.PointerEvent) => {
    if (leftTool !== 'rotate3d' || e.button !== 0 || e.shiftKey || e.ctrlKey || e.altKey || !isPlane(pane)) return
    const engine = engineRef.current
    if (!engine) return
    let last = { x: e.clientX, y: e.clientY }
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - last.x
      const dy = ev.clientY - last.y
      last = { x: ev.clientX, y: ev.clientY }
      const src = engine.getViewport(viewportIds[pane]) as Types.IVolumeViewport | undefined
      if (!src) return
      const cam = src.getCamera()
      if (!cam.viewUp || !cam.viewPlaneNormal) return
      const r = dragRotation({ viewUp: cam.viewUp as unknown as V3, viewPlaneNormal: cam.viewPlaneNormal as unknown as V3 }, dx, dy)
      if (!r) return
      const tool = ToolGroupManager.getToolGroup(planeToolGroupId)?.getToolInstance(RadiantCrosshairsTool.toolName) as { toolCenter?: number[] } | undefined
      const center = (tool?.toolCenter ?? cam.focalPoint) as unknown as V3
      const ids: string[] = []
      for (const id of planeIds) {
        const vp = engine.getViewport(id) as Types.IVolumeViewport | undefined
        const c = vp?.getCamera()
        if (!vp || !c?.position || !c.focalPoint || !c.viewUp || !c.viewPlaneNormal) continue
        if (normalAlong(c.viewPlaneNormal as unknown as V3, r.axis)) continue
        const t = rotateCamera({
          position: c.position as unknown as V3, focalPoint: c.focalPoint as unknown as V3,
          viewUp: c.viewUp as unknown as V3, viewPlaneNormal: c.viewPlaneNormal as unknown as V3,
        }, center, r.axis, r.angle)
        vp.setCamera({ position: t.position as Types.Point3, focalPoint: t.focalPoint as Types.Point3, viewUp: t.viewUp as Types.Point3, viewPlaneNormal: t.viewPlaneNormal as Types.Point3 })
        ids.push(id)
      }
      engine.renderViewports(ids)
    }
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const toggleFullScreen = () => {
    const el = document.fullscreenElement ? null : (document.querySelector(`[data-mpr="${reactId}"]`)?.closest('.mpr-window') as HTMLElement | null)
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void el?.requestFullscreen?.().catch(() => {})
  }

  // Overlay per pane (RadiAnt): window bottom-left ("[D]" while it is the image's own), orientation letters.
  useEffect(() => {
    if (!volumeReady) return
    const els: Partial<Record<MprPane, HTMLDivElement | null>> = {
      axial: axialRef.current, sagittal: sagittalRef.current, coronal: coronalRef.current, fourth: fourthRef.current,
    }
    let frame = 0
    const compute = () => {
      frame = 0
      const engine = engineRef.current
      if (!engine) return
      const next: Partial<Record<MprPane, PaneHud>> = {}
      for (const pane of Object.keys(els) as MprPane[]) {
        const vp = engine.getViewport(viewportIds[pane]) as Types.IVolumeViewport | undefined
        if (!vp) continue
        try {
          const voi = (vp.getProperties() as { voiRange?: { lower: number; upper: number } }).voiRange
          const w = voi ? utilities.windowLevel.toWindowLevel(voi.lower, voi.upper) : null
          const wl = w ? { center: w.windowCenter, width: w.windowWidth } : null
          if (wl && !defaultWlRef.current[pane]) defaultWlRef.current[pane] = wl
          const cam = vp.getCamera()
          const fp = cam.focalPoint as unknown as number[] | undefined
          const letters = fp && pane !== 'fourth'
            ? orientationLetters(fp, (pt) => vp.worldToCanvas(pt as Types.Point3) as unknown as number[])
            : null
          next[pane] = { wl, letters }
        } catch { /* pane not ready */ }
      }
      setHud(next)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(compute) }
    const events = [Enums.Events.CAMERA_MODIFIED, Enums.Events.VOI_MODIFIED, Enums.Events.IMAGE_RENDERED]
    for (const el of Object.values(els)) for (const ev of events) el?.addEventListener(ev, schedule)
    schedule()
    return () => {
      if (frame) cancelAnimationFrame(frame)
      for (const el of Object.values(els)) for (const ev of events) el?.removeEventListener(ev, schedule)
    }
  }, [volumeReady, viewportIds])

  // ── Save ▾ / Print ▾ (RadiAnt): the active pane, or all panes in one image, as on screen ─────────────────────
  const panesRef = useRef<HTMLDivElement | null>(null)
  const saveCountRef = useRef(0)
  const [notice, setNotice] = useState<string | null>(null)
  useEffect(() => { if (!notice) return; const t = setTimeout(() => setNotice(null), 2500); return () => clearTimeout(t) }, [notice])
  const capture = async (all: boolean): Promise<HTMLCanvasElement | null> => {
    const root = panesRef.current
    const el = all ? root : root?.querySelector<HTMLElement>(`[data-pane="${active}"]`)
    return el ? captureElement(el, { skip: (x) => x.classList.contains('mpr-notice') }) : null
  }
  const saveImage = async (all: boolean) => {
    const c = await capture(all)
    if (c) downloadBlob(await canvasToBlob(c, 'jpeg', 0.92), saveImageName(title, saveCountRef.current++))
  }
  const copyImage = async (all: boolean) => {
    const c = await capture(all)
    if (!c) return
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': await canvasToBlob(c, 'png') })])
      setNotice(all ? 'All images copied to the clipboard' : 'Image copied to the clipboard')
    } catch {
      setNotice('The browser did not allow copying the image')
    }
  }
  const printImage = async (all: boolean) => { const c = await capture(all); if (c) onPrint?.(c) }
  const deleteSelected = () => {
    const names = new Set(measureNames)
    const sel = (csAnnotation.selection.getAnnotationsSelected?.() ?? []) as string[]
    let n = 0
    for (const uid of sel) {
      const a = csAnnotation.state.getAnnotation(uid) as { metadata?: { toolName?: string } } | undefined
      if (a?.metadata?.toolName && names.has(a.metadata.toolName)) { csAnnotation.state.removeAnnotation(uid); n++ }
    }
    if (n) for (const id of planeIds) { try { engineRef.current?.getViewport(id)?.render() } catch { /* ignore */ } }
    return n > 0
  }

  // ── Settings ▾: progressive rendering of the 3D pane (as the 3D VR window; one choice for both) ───────────
  const [progressive, setProgressive] = useState<Progressive>(() => loadProgressive())
  const settleRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const coarseRef = useRef(false)
  const setFourthSampling = (m: number) => {
    const vp = engineRef.current?.getViewport(viewportIds.fourth) as { type?: string; setSampleDistanceMultiplier?: (n: number) => void } | undefined
    if (vp?.type !== Enums.ViewportType.VOLUME_3D) return
    try { vp.setSampleDistanceMultiplier?.(m) } catch { /* ignore */ }
  }
  const fourthInteracting = () => {
    if (settleRef.current) { clearTimeout(settleRef.current); settleRef.current = null }
    const m = interactiveSampleMultiplier(progressive)
    if (m > 1 && !coarseRef.current) { coarseRef.current = true; setFourthSampling(m) }
    const up = () => {
      window.removeEventListener('pointerup', up)
      settleRef.current = setTimeout(() => {
        settleRef.current = null
        if (!coarseRef.current) return
        coarseRef.current = false
        setFourthSampling(1)
        try { engineRef.current?.getViewport(viewportIds.fourth)?.render() } catch { /* ignore */ }
      }, PROGRESSIVE_SETTLE_MS)
    }
    window.addEventListener('pointerup', up)
  }
  useEffect(() => () => { if (settleRef.current) clearTimeout(settleRef.current) }, [])
  const settingsMenu = (): MenuEntry[] => [
    { kind: 'item', id: 'mpr-gpu', label: 'GPU (WebGL)', checked: true, title: 'Telerad renders with the GPU (WebGL)', onSelect: () => {} },
    { kind: 'separator' },
    { kind: 'submenu', id: 'mpr-progressive', label: 'Progressive rendering', items: PROGRESSIVE_OPTIONS.map((o) => (
      { kind: 'item' as const, id: `mpr-prog-${o.id}`, label: o.label, checked: progressive === o.id, onSelect: () => { setProgressive(o.id); saveProgressive(o.id) } })) },
  ]
  const lastMeasureRef = useRef<MprMeasure>('length')
  const isMeasure = (t: LeftTool): t is MprMeasure => t in measureTools.names
  if (isMeasure(leftTool)) lastMeasureRef.current = leftTool
  const measureMenu = (): MenuEntry[] => MPR_MEASURE_MENU.map((m): MenuEntry => ({
    kind: 'item', id: `mpr-measure-${m.id}`, label: m.label, shortcut: m.key, checked: leftTool === m.id, disabled: !m.built,
    title: m.built ? undefined : `${m.label} — not in Telerad yet`,
    onSelect: () => { if (m.built) setLeftTool(m.id as MprMeasure) },
  }))

  // Keys of this window (RadiAnt MPR): F4 next layout, Enter maximise, F2 next thickness mode, F3 axes,
  // Ctrl+R reset scene, B M Z W H tools, 0 default window, 1 full dynamic, 2–9 presets, F11 negative, Ctrl+0 fill.
  const onKeyDown = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement
    if (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') return
    const plain = !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey
    const ctrlOnly = e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey
    const shiftOnly = e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey
    if (ctrlOnly && e.code === 'KeyE') { e.preventDefault(); void saveImage(false); return }
    if (shiftOnly && e.code === 'KeyE') { e.preventDefault(); void saveImage(true); return }
    if (ctrlOnly && e.code === 'KeyC' && !window.getSelection()?.toString()) { e.preventDefault(); void copyImage(false); return }
    if (shiftOnly && e.code === 'KeyC') { e.preventDefault(); void copyImage(true); return }
    if (ctrlOnly && e.code === 'KeyP') { e.preventDefault(); void printImage(false); return }
    if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === 'KeyP') { e.preventDefault(); void printImage(true); return }
    if (plain && (e.key === 'Delete' || e.key === 'Backspace') && deleteSelected()) { e.preventDefault(); return }
    if (plain && MPR_MEASURE_KEYS[e.code]) { e.preventDefault(); setLeftTool(MPR_MEASURE_KEYS[e.code]); return }
    const tools: Record<string, LeftTool> = { KeyR: 'rotate3d', KeyT: 'roll', KeyB: 'browse', KeyM: 'pan', KeyZ: 'zoom', KeyW: 'window', KeyH: 'thickness' }
    if (plain && tools[e.code]) { e.preventDefault(); setLeftTool(tools[e.code]); return }
    if (plain && e.key === 'F2') { e.preventDefault(); changeThick(active, nextThickMode); return }
    if (plain && e.key === 'F3') { e.preventDefault(); setLinkViews((v) => !v); return }
    if (plain && e.key === 'F11') { e.preventDefault(); setInvert((v) => !v); return }
    if (e.ctrlKey && !e.altKey && !e.shiftKey && e.code === 'KeyR') { e.preventDefault(); resetScene(); return }
    if (e.ctrlKey && !e.altKey && !e.shiftKey && (e.code === 'Digit0' || e.code === 'Numpad0')) { e.preventDefault(); fillViewport(); return }
    const digit = /^(Digit|Numpad)(\d)$/.exec(e.code)
    if (plain && digit) {
      e.preventDefault()
      const n = Number(digit[2])
      if (n === 0) defaultWindow()
      else if (n === 1) fullDynamic()
      else { const p = presetForKey(windowPresets, n); if (p) setWindowAll(p.center, p.width) }
      return
    }
    if (t.tagName === 'BUTTON') return
    if (e.key === 'F4' && plain) {
      e.preventDefault()
      setMaximized(null)
      setLayout((l) => nextMprLayout(l))
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
      e.preventDefault()
      setMaximized((m) => (m ? null : active))
    }
  }
  const layoutMenu = (): MenuEntry[] => [
    ...MPR_LAYOUTS.map((l): MenuEntry => ({
      kind: 'item', id: `mpr-layout-${l.id}`, label: l.label, checked: layout === l.id, telerad: l.telerad,
      onSelect: () => { setMaximized(null); setLayout(l.id) },
    })),
    { kind: 'separator' },
    { kind: 'item', id: 'mpr-next-layout', label: 'Next layout', shortcut: 'F4', onSelect: () => { setMaximized(null); setLayout((l) => nextMprLayout(l)) } },
    { kind: 'separator' },
    { kind: 'item', id: 'mpr-maximize', label: 'Maximize viewport', shortcut: 'Enter', checked: Boolean(maximized), onSelect: () => setMaximized((m) => (m ? null : active)) },
  ]

  // Window presets: RadiAnt's, the study's hospital's and the user's own (card 5.5).
  const [presetTick, setPresetTick] = useState(0)
  useEffect(() => {
    const on = () => setPresetTick((n) => n + 1)
    window.addEventListener(PRESETS_EVENT, on)
    void syncPersonal()
    void loadHospitalPresets(studyId)
    return () => window.removeEventListener(PRESETS_EVENT, on)
  }, [studyId])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- presetTick: the store changed
  const windowPresets = useMemo(() => resolvePresets(modality, personalPresets(), hospitalPresetsFor(studyId)), [modality, studyId, presetTick])
  const windowMenu = (): MenuEntry[] => [
    { kind: 'item', id: 'mpr-wl-default', label: 'Default window', shortcut: '0', onSelect: defaultWindow },
    { kind: 'item', id: 'mpr-wl-full', label: 'Full dynamic', shortcut: '1', onSelect: fullDynamic },
    ...windowPresets.map((p): MenuEntry => ({
      kind: 'item', id: `mpr-wl-${p.id}`, label: p.name, shortcut: p.key != null ? String(p.key) : undefined, onSelect: () => setWindowAll(p.center, p.width),
    })),
    { kind: 'separator' },
    { kind: 'item', id: 'mpr-wl-negative', label: 'Negative', shortcut: 'F11', checked: invert, onSelect: () => setInvert((v) => !v) },
  ]
  const thickMenu = (): MenuEntry[] => {
    const cur = isPlane(active) ? thick[active].mode : null
    return [
      ...THICK_MENU.map((m): MenuEntry => ({
        kind: 'item', id: `mpr-thick-${m.mode}`, label: m.label, checked: cur === m.mode, disabled: !cur,
        onSelect: () => changeThick(active, (t) => setThickMode(t, m.mode)),
      })),
      { kind: 'separator' },
      { kind: 'item', id: 'mpr-thick-next', label: 'Next mode', shortcut: 'F2', disabled: !cur, onSelect: () => changeThick(active, nextThickMode) },
    ]
  }
  const toolBtn = (tool: LeftTool, icon: typeof IconPan, label: string, key: string, menu?: () => MenuEntry[]) => (
    <ToolButton
      icon={icon}
      label={label}
      shortcut={key}
      pressed={leftTool === tool}
      onClick={() => setLeftTool(tool)}
      menu={menu}
      menuLabel={label}
    />
  )

  const fourthLabel = fourthMode === 'mip'
    ? `MIP ${slabMm} mm`
    : (() => { const p = find3DPreset(vrPreset); const o = presetOverlay(p); return `${o.label} · ${p.name} · ${o.window}` })()

  const grid = mprGrid(layout, maximized)
  const PANES: { pane: MprPane; ref: React.MutableRefObject<HTMLDivElement | null> }[] = [
    { pane: 'axial', ref: axialRef }, { pane: 'sagittal', ref: sagittalRef }, { pane: 'coronal', ref: coronalRef }, { pane: 'fourth', ref: fourthRef },
  ]

  return (
    <div className={`mpr-root mpr-tool-${leftTool}`} tabIndex={-1} onKeyDown={onKeyDown} data-mpr={reactId}>
      <div className="mpr-toolbar">
        {/* RadiAnt MPR toolbar order: reset │ layout, axes │ browse, pan, zoom, window, thickness │ … full screen. */}
        <ToolButton icon={IconReset} label="Reset scene" shortcut="Ctrl+R" onClick={resetScene} />
        <span className="mpr-tb-sep" />
        <ToolButton icon={IconExport} label="Save image" shortcut="Ctrl+E" onClick={() => void saveImage(false)} menuLabel="Save" menu={(): MenuEntry[] => [
          { kind: 'item', id: 'mpr-save', label: 'Save image', shortcut: 'Ctrl+E', onSelect: () => void saveImage(false) },
          { kind: 'item', id: 'mpr-save-all', label: 'Save all images', shortcut: 'Shift+E', onSelect: () => void saveImage(true) },
          { kind: 'separator' },
          { kind: 'item', id: 'mpr-copy', label: 'Copy to clipboard', shortcut: 'Ctrl+C', onSelect: () => void copyImage(false) },
          { kind: 'item', id: 'mpr-copy-all', label: 'Copy all to clipboard', shortcut: 'Shift+C', onSelect: () => void copyImage(true) },
        ]} />
        <ToolButton icon={IconPrint} label="Print" shortcut="Ctrl+P" disabled={!onPrint} onClick={() => void printImage(false)} menuLabel="Print" menu={(): MenuEntry[] => [
          { kind: 'item', id: 'mpr-print', label: 'Print', shortcut: 'Ctrl+P', onSelect: () => void printImage(false) },
          { kind: 'item', id: 'mpr-print-all', label: 'Print all', shortcut: 'Ctrl+Shift+P', onSelect: () => void printImage(true) },
        ]} />
        <span className="mpr-tb-sep" />
        <ToolButton icon={IconLayout2x2} label="Layout" iconOpensMenu menu={layoutMenu} menuLabel="Layout" />
        <ToolButton
          icon={Icon3DCursor}
          label="Axes"
          shortcut="F3"
          pressed={linkViews}
          onClick={() => setLinkViews((v) => !v)}
          menu={() => [{ kind: 'item', id: 'mpr-axes', label: 'Axes', shortcut: 'F3', checked: linkViews, onSelect: () => setLinkViews((v) => !v) }]}
          menuLabel="Axes"
        />
        <span className="mpr-tb-sep" />
        {toolBtn('rotate3d', IconTransformations, '3D rotate', 'R')}
        {toolBtn('roll', IconRotateLeft, 'Roll', 'T')}
        {toolBtn('browse', IconStackScroll, 'Browse', 'B')}
        {toolBtn('pan', IconPan, 'Pan', 'M')}
        {toolBtn('zoom', IconZoom, 'Zoom', 'Z', () => [{ kind: 'item', id: 'mpr-fill', label: 'Fill viewport', shortcut: 'Ctrl+0', onSelect: fillViewport }])}
        {toolBtn('window', IconWindowLevel, 'Adjust window', 'W', windowMenu)}
        {toolBtn('thickness', IconVolume3d, 'Thickness', 'H', thickMenu)}
        <span className="mpr-tb-sep" />
        <ToolButton icon={IconLength} label="Measurements and tools" pressed={isMeasure(leftTool)} onClick={() => setLeftTool(lastMeasureRef.current)} menu={measureMenu} menuLabel="Measurements and tools" />
        <span className="mpr-tb-sep" />
        <ToolButton icon={IconSettings} label="Settings" iconOpensMenu menu={settingsMenu} menuLabel="Settings" />
        <span className="mpr-tb-sep" />

        {show3d && (<>
        <div className="mpr-presets" role="group" aria-label="4th pane mode">
          <button
            type="button"
            className={fourthMode === 'mip' ? 'on' : undefined}
            onClick={() => setFourthMode('mip')}
          >
            MIP
          </button>
          <button
            type="button"
            className={fourthMode === 'vr' ? 'on' : undefined}
            onClick={() => setFourthMode('vr')}
          >
            VR
          </button>
        </div>

        {fourthMode === 'mip' && (
          <label className="mpr-slab">
            Slab
            <select
              value={slabMm}
              onChange={(e) => setSlabMm(Number(e.target.value))}
            >
              {SLAB_OPTIONS_MM.map((mm) => (
                <option key={mm} value={mm}>{mm} mm</option>
              ))}
            </select>
          </label>
        )}

        {fourthMode === 'vr' && showVrPresets && (
          <label className="mpr-slab">
            3D presets
            <select aria-label="3D presets" value={vrPreset} onChange={(e) => setVrPreset(e.target.value)}>
              {RADIANT_3D_PRESETS.map((p) => (
                <option key={p.name} value={p.name}>{p.name}</option>
              ))}
            </select>
          </label>
        )}

        </>)}

        {loading && <span className="muted">Loading volume…</span>}
        {error && <span className="error">{error}</span>}
        <span className="tb-spacer" />
        <ToolButton icon={IconFullscreen} label="Full screen mode" onClick={toggleFullScreen} />
      </div>

      {notice && <span className="vr-notice mpr-notice" role="status">{notice}</span>}
      <div
        ref={panesRef}
        className="viewer-panes layout-mpr-radiant"
        style={{ gridTemplateAreas: grid.areas, gridTemplateColumns: `repeat(${grid.columns}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${grid.rows}, minmax(0, 1fr))` }}
      >
        {PANES.map(({ pane, ref }) => {
          const h = hud[pane]
          const label = isPlane(pane) ? thicknessLabel(thick[pane]) : fourthLabel
          return (
            <section
              key={pane}
              className={`viewer-pane mpr-pane mpr-${pane}${active === pane ? ' active' : ''}`}
              style={{ gridArea: paneArea(pane), display: grid.shown.includes(pane) ? undefined : 'none' }}
              onPointerDownCapture={(e) => { setActive(pane); if (pane === 'fourth') fourthInteracting(); startThicknessDrag(pane, e); startRotateDrag(pane, e) }}
              onDoubleClick={() => setMaximized((m) => (m ? null : pane))}
              data-pane={pane}
            >
              <div className="viewport mpr-canvas" ref={ref} onContextMenu={(e) => e.preventDefault()} />
              <span className="mpr-pane-label">{label}</span>
              <span className="mpr-pane-square" style={{ background: PLANE_COLORS[pane] }} aria-label={`${pane}${active === pane ? ' (active)' : ''}`}>
                {active === pane && <span className="mpr-pane-dot" />}
              </span>
              {h?.wl && <span className="mpr-pane-wl">{mprWindowText(h.wl, defaultWlRef.current[pane] ?? null)}</span>}
              {h?.letters && (<>
                <span className="mpr-letter top">{h.letters.top}</span>
                <span className="mpr-letter bottom">{h.letters.bottom}</span>
                <span className="mpr-letter left">{h.letters.left}</span>
                <span className="mpr-letter right">{h.letters.right}</span>
              </>)}
            </section>
          )
        })}
      </div>
    </div>
  )
}
