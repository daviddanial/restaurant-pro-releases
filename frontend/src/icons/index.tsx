/**
 * Telerad toolbar icons (RadiAnt-familiar metaphors, original artwork).
 * 24×24 grid, stroke = currentColor, so colour comes from CSS. From the Trello icon pack (telerad-toolbar-icons.zip). Keys in the comments are informative only; viewerShortcuts.ts is the source of truth.
 */
import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function base({ size = 20, ...rest }: IconProps) {
  return {
    xmlns: 'http://www.w3.org/2000/svg', width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
    stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const,
    'aria-hidden': true, focusable: false, ...rest,
  }
}

/** Browse series (B) */
export function IconStackScroll(props: IconProps) {
  return <svg {...base(props)}><path d="M5 7v11.5A1.5 1.5 0 0 0 6.5 20H17" /><rect x="8" y="3.5" width="12.5" height="13" rx="1.5" /><path d="M14.25 6.5v7M12.25 8.5l2-2 2 2M12.25 11.5l2 2 2-2" /></svg>
}

/** Adjust image window (W) */
export function IconWindowLevel(props: IconProps) {
  return <svg {...base(props)}><circle cx="12" cy="12" r="8.5" /><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" stroke="none" /></svg>
}

/** Zoom image (Z) */
export function IconZoom(props: IconProps) {
  return <svg {...base(props)}><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.3 15.3 20.5 20.5" /></svg>
}

/** Pan image (M) */
export function IconPan(props: IconProps) {
  return <svg {...base(props)}><path d="M12 3v18M3 12h18M9.5 5.5 12 3l2.5 2.5M9.5 18.5 12 21l2.5-2.5M5.5 9.5 3 12l2.5 2.5M18.5 9.5 21 12l-2.5 2.5" /></svg>
}

/** Length (L) */
export function IconLength(props: IconProps) {
  return <svg {...base(props)}><path d="M5 19 19 5M3.6 17.6l2.8 2.8M17.6 3.6l2.8 2.8M9.2 13.4l1.4 1.4M13.4 9.2l1.4 1.4" /></svg>
}

/** Ellipse (E) */
export function IconEllipseRoi(props: IconProps) {
  return <svg {...base(props)}><ellipse cx="12" cy="12" rx="9" ry="6.2" /><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" /></svg>
}

/** Angle (A) */
export function IconAngle(props: IconProps) {
  return <svg {...base(props)}><path d="M20 19H5l9-14" /><path d="M11 19a6 6 0 0 0-2.75-5.05" /></svg>
}

/** Cobb angle (C) */
export function IconCobbAngle(props: IconProps) {
  return <svg {...base(props)}><path d="M3 5l9 3M3 19l9-3" /><path d="M12 8l8.5 2.8M12 16l8.5-2.8" strokeDasharray="2 2.2" /><path d="M16.6 9.6a5.4 5.4 0 0 0 0 4.8" /></svg>
}

/** HU probe (Telerad) (H) */
export function IconHuProbe(props: IconProps) {
  return <svg {...base(props)}><circle cx="9" cy="9" r="5" /><path d="M9 2v3M9 13v3M2 9h3M13 9h3" /><circle cx="9" cy="9" r="1.1" fill="currentColor" stroke="none" /><path strokeWidth="1.5" d="M13.5 15.5v5.5M17 15.5v5.5M13.5 18.25H17M18.8 15.5v3.6a1.6 1.6 0 0 0 3.2 0v-3.6" /></svg>
}

/** Open polygon (not built yet) (O) */
export function IconOpenPolygon(props: IconProps) {
  return <svg {...base(props)}><path d="M4 18l4-9 6 4 6-8" /><circle cx="4" cy="18" r="1.4" fill="currentColor" stroke="none" /><circle cx="8" cy="9" r="1.4" fill="currentColor" stroke="none" /><circle cx="14" cy="13" r="1.4" fill="currentColor" stroke="none" /><circle cx="20" cy="5" r="1.4" fill="currentColor" stroke="none" /></svg>
}

/** Deviation (not built yet) (D) */
export function IconDeviation(props: IconProps) {
  return <svg {...base(props)}><path d="M3 18.5h18" /><path d="M12 18.5V8" strokeDasharray="2 2.2" /><circle cx="12" cy="6" r="2" /><path d="M10 16.5h2v2" /></svg>
}

/** Arrow (not built yet) (Y) */
export function IconArrow(props: IconProps) {
  return <svg {...base(props)}><path d="M5 19 18.5 5.5M10.5 5H19v8.5" /></svg>
}

/** Pencil (not built yet) (P) */
export function IconPencil(props: IconProps) {
  return <svg {...base(props)}><path d="M15.5 4.5l4 4L9 19H5v-4z" /><path d="M13 7l4 4" /></svg>
}

/** 3D Cursor (not built yet) (Q) */
export function Icon3DCursor(props: IconProps) {
  return <svg {...base(props)}><path d="M12 12V3.5M12 12l7.5 4.5M12 12l-7.5 4.5" /><circle cx="12" cy="12" r="2.2" /><path d="M10 5.5 12 3.5l2 2" /></svg>
}

/** Negative (F11) */
export function IconInvert(props: IconProps) {
  return <svg {...base(props)}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="M20 4v14a2 2 0 0 1-2 2H4z" fill="currentColor" stroke="none" /></svg>
}

/** Zoom out (Ctrl+-) */
export function IconZoomOut(props: IconProps) {
  return <svg {...base(props)}><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.3 15.3 20.5 20.5M7.5 10.5h6" /></svg>
}

/** Fit (0) */
export function IconFit(props: IconProps) {
  return <svg {...base(props)}><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /><rect x="8.5" y="8.5" width="7" height="7" rx="1" /></svg>
}

/** Zoom in (Ctrl++) */
export function IconZoomIn(props: IconProps) {
  return <svg {...base(props)}><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.3 15.3 20.5 20.5M7.5 10.5h6M10.5 7.5v6" /></svg>
}

/** Rotate 90° CCW (Ctrl+]) */
export function IconRotateLeft(props: IconProps) {
  return <svg {...base(props)}><path d="M4.5 13a7.5 7.5 0 1 0 2.2-5.3L4 10.5" /><path d="M4 5.5v5h5" /></svg>
}

/** Rotate 90° CW (Ctrl+[) */
export function IconRotateRight(props: IconProps) {
  return <svg {...base(props)}><g transform="matrix(-1 0 0 1 24 0)"><path d="M4.5 13a7.5 7.5 0 1 0 2.2-5.3L4 10.5" /><path d="M4 5.5v5h5" /></g></svg>
}

/** Flip horizontal (Ctrl+Shift+[) */
export function IconFlipHorizontal(props: IconProps) {
  return <svg {...base(props)}><path d="M12 3v18" strokeDasharray="2 2.2" /><path d="M9 7 3 17h6z" /><path d="M15 7l6 10h-6z" fill="currentColor" stroke="none" /></svg>
}

/** Clear transformations (Ctrl+Shift+\) */
export function IconReset(props: IconProps) {
  return <svg {...base(props)}><path d="M4.5 13a7.5 7.5 0 1 0 2.2-5.3L4 10.5" /><path d="M4 5.5v5h5" /><circle cx="12" cy="13" r="1.6" fill="currentColor" stroke="none" /></svg>
}

/** Previous image (Up) */
export function IconPrevImage(props: IconProps) {
  return <svg {...base(props)}><path d="M6 4.5h12M6 15l6-6 6 6" /></svg>
}

/** Next image (Down) */
export function IconNextImage(props: IconProps) {
  return <svg {...base(props)}><path d="M6 19.5h12M6 9l6 6 6-6" /></svg>
}

/** Cine (Space) */
export function IconPlay(props: IconProps) {
  return <svg {...base(props)}><path d="M7 4.5v15l12-7.5z" /></svg>
}

/** Cine (playing) (Space) */
export function IconPause(props: IconProps) {
  return <svg {...base(props)}><path d="M8 5v14M16 5v14" /></svg>
}

/** Mark key image (K) */
export function IconKeyImage(props: IconProps) {
  return <svg {...base(props)}><path d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9z" /></svg>
}

/** Key image (marked) (K) */
export function IconKeyImageOn(props: IconProps) {
  return <svg {...base(props)}><path d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9z" fill="currentColor" /></svg>
}

/** Delete selected measurement (Del) */
export function IconDeleteMeasurement(props: IconProps) {
  return <svg {...base(props)}><path d="M14.5 4.2l5.3 5.3-9.3 9.3H6.3L3.7 16.2a1.6 1.6 0 0 1 0-2.3z" /><path d="M9.4 9.3l5.3 5.3M13 18.8h7.5" /></svg>
}

/** Split screen 1×1 (F4) */
export function IconLayout1x1(props: IconProps) {
  return <svg {...base(props)}><rect x="3.5" y="4.5" width="17" height="15" rx="1.5" /></svg>
}

/** Split screen 1×2 */
export function IconLayout1x2(props: IconProps) {
  return <svg {...base(props)}><rect x="3.5" y="4.5" width="17" height="15" rx="1.5" /><path d="M12 4.5v15" /></svg>
}

/** Split screen 2×2 */
export function IconLayout2x2(props: IconProps) {
  return <svg {...base(props)}><rect x="3.5" y="4.5" width="17" height="15" rx="1.5" /><path d="M12 4.5v15M3.5 12h17" /></svg>
}

/** Multiplanar Reconstructions */
export function IconMpr(props: IconProps) {
  return <svg {...base(props)}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M12 12l8-4.5M12 12v9M12 12 4 7.5" /></svg>
}

/** Toggle series synchronization (F5) */
export function IconSyncScroll(props: IconProps) {
  return <svg {...base(props)}><rect x="2.5" y="5" width="7" height="14" rx="1.2" /><rect x="14.5" y="5" width="7" height="14" rx="1.2" /><path d="M9.5 12h5" /><path d="M6 9.5v5M18 9.5v5M4.8 10.7 6 9.5l1.2 1.2M4.8 13.3 6 14.5l1.2-1.2M16.8 10.7 18 9.5l1.2 1.2M16.8 13.3 18 14.5l1.2-1.2" /></svg>
}

/** Export images (Ctrl+E) */
export function IconExport(props: IconProps) {
  return <svg {...base(props)}><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8M4 14v5a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-5" /></svg>
}

/** Print (Ctrl+P) */
export function IconPrint(props: IconProps) {
  return <svg {...base(props)}><path d="M7 9V3.5h10V9M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2" /><rect x="7" y="14" width="10" height="6.5" rx=".5" /></svg>
}

/** Settings (gear), as the 3D window's Settings ▾ */
export function IconSettings(props: IconProps) {
  return <svg {...base(props)}><circle cx="12" cy="12" r="3" /><path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" /><circle cx="12" cy="12" r="6.6" /></svg>
}

/** Copy selected (Ctrl+C) */
export function IconCopyMeasurement(props: IconProps) {
  return <svg {...base(props)}><rect x="8.5" y="8.5" width="12" height="12" rx="1.5" /><path d="M15.5 8.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5" /><ellipse cx="14.5" cy="14.5" rx="3" ry="2" /></svg>
}

/** Paste (Ctrl+V) */
export function IconPasteMeasurement(props: IconProps) {
  return <svg {...base(props)}><path d="M8.5 5H6.5A1.5 1.5 0 0 0 5 6.5v13A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-13A1.5 1.5 0 0 0 17.5 5h-2" /><rect x="8.5" y="3" width="7" height="4" rx="1" /><ellipse cx="12" cy="14" rx="3.5" ry="2.4" /></svg>
}

/** Duplicate in other panels (Ctrl+Shift+D) */
export function IconDuplicatePanels(props: IconProps) {
  return <svg {...base(props)}><rect x="2.5" y="7" width="8" height="13" rx="1.2" /><rect x="13.5" y="7" width="8" height="13" rx="1.2" /><ellipse cx="6.5" cy="13.5" rx="2.2" ry="1.6" /><ellipse cx="17.5" cy="13.5" rx="2.2" ry="1.6" strokeDasharray="2 2.2" /><path d="M6.5 5a5.5 3 0 0 1 11 0" /><path d="M15.4 3.6 17.5 5l.9-2.3" /></svg>
}

/** Duplicate in all images of the series (Shift+Alt+D) */
export function IconDuplicateSeries(props: IconProps) {
  return <svg {...base(props)}><path d="M4 7v12.5A1.5 1.5 0 0 0 5.5 21H17" /><path d="M7 4.5v12.5A1.5 1.5 0 0 0 8.5 18.5H20" opacity=".55" /><rect x="10" y="2.5" width="11" height="13" rx="1.5" /><ellipse cx="15.5" cy="9" rx="3" ry="2.1" /></svg>
}

/** Delete all in current image (Ctrl+Del) */
export function IconDeleteImage(props: IconProps) {
  return <svg {...base(props)}><path d="M4 6.5h16M9.5 6.5V4.5h5v2M6 6.5l1 13A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5l1-13M10 10.5v6.5M14 10.5v6.5" /></svg>
}

/** Decrease font size (Ctrl+Shift+-) */
export function IconFontSmaller(props: IconProps) {
  return <svg {...base(props)}><path d="M3 19 8 6l5 13M5 14.5h6M15.5 12.5h6" /></svg>
}

/** Increase font size (Ctrl+Shift++) */
export function IconFontLarger(props: IconProps) {
  return <svg {...base(props)}><path d="M3 19 8 6l5 13M5 14.5h6M15.5 12.5h6M18.5 9.5v6" /></svg>
}

/** Values across slices / phases (HU table, time–density curve) */
export function IconValuesCurve(props: IconProps) {
  return <svg {...base(props)}><path d="M4 3.5V20h16.5" /><path d="M7 16.5l3.2-6.5 3 3.5 3.3-7 3 4" /><circle cx="10.2" cy="10" r="1" fill="currentColor" stroke="none" /><circle cx="13.2" cy="13.5" r="1" fill="currentColor" stroke="none" /><circle cx="16.5" cy="6.5" r="1" fill="currentColor" stroke="none" /></svg>
}

/** Local archive → Telerad worklist (F8) */
export function IconWorklist(props: IconProps) {
  return <svg {...base(props)}><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.75" cy="6" r="1.1" fill="currentColor" stroke="none" /><circle cx="4.75" cy="12" r="1.1" fill="currentColor" stroke="none" /><circle cx="4.75" cy="18" r="1.1" fill="currentColor" stroke="none" /></svg>
}

/** Search and download studies from PACS locations (later) (Ctrl+F) */
export function IconPacsDownload(props: IconProps) {
  return <svg {...base(props)}><path d="M12 3.5V15M7.5 10.5 12 15l4.5-4.5M4 14v5a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-5" /></svg>
}

/** Toggle annotations (F12) */
export function IconAnnotations(props: IconProps) {
  return <svg {...base(props)}><path d="M8 17.5 12 7l4 10.5M9.4 14h5.2" /><path d="M3 7V3h4M17 3h4v4M21 17v4h-4M7 21H3v-4" /></svg>
}

/** Transformations */
export function IconTransformations(props: IconProps) {
  return <svg {...base(props)}><path d="M5.5 9.5A7.5 7.5 0 0 1 18.2 6.8" /><path d="M18.8 3.2v3.9h-3.9" /><path d="M11 21H5.5l5.5-8z" /><path d="M13 21h5.5L13 13z" fill="currentColor" stroke="none" /></svg>
}

/** 3D Volume Rendering (F3) */
export function IconVolume3d(props: IconProps) {
  return <svg {...base(props)}><circle cx="12" cy="12" r="8.5" /><ellipse cx="12" cy="12" rx="8.5" ry="3.3" /><ellipse cx="12" cy="12" rx="3.3" ry="8.5" /></svg>
}

/** Subtraction (later) (/) */
export function IconSubtraction(props: IconProps) {
  return <svg {...base(props)}><rect x="3" y="3" width="12" height="12" rx="1.5" /><path d="M9 21h10.5a1.5 1.5 0 0 0 1.5-1.5V9" /><path d="M6 9h6" /></svg>
}

/** Online help (F1) */
export function IconHelp(props: IconProps) {
  return <svg {...base(props)}><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.4" /><circle cx="12" cy="17" r="1" fill="currentColor" stroke="none" /></svg>
}

/** Full screen mode (F) */
export function IconFullscreen(props: IconProps) {
  return <svg {...base(props)}><path d="M4 9V4h5M4 4l5.5 5.5M20 9V4h-5M20 4l-5.5 5.5M4 15v5h5M4 20l5.5-5.5M20 15v5h-5M20 20l-5.5-5.5" /></svg>
}

/** Rectangle (not built yet) (U) */
export function IconRectangleRoi(props: IconProps) {
  return <svg {...base(props)}><rect x="4" y="6" width="16" height="12" rx=".8" /><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" /></svg>
}

/** Closed polygon (not built yet) (G) */
export function IconClosedPolygon(props: IconProps) {
  return <svg {...base(props)}><path d="M5 17 7 7l8-2 5 7-6 7z" /><circle cx="5" cy="17" r="1.4" fill="currentColor" stroke="none" /><circle cx="7" cy="7" r="1.4" fill="currentColor" stroke="none" /><circle cx="15" cy="5" r="1.4" fill="currentColor" stroke="none" /><circle cx="20" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="14" cy="19" r="1.4" fill="currentColor" stroke="none" /></svg>
}

export const TOOLBAR_ICONS = {
  'stack-scroll': IconStackScroll,
  'window-level': IconWindowLevel,
  'zoom': IconZoom,
  'pan': IconPan,
  'length': IconLength,
  'ellipse-roi': IconEllipseRoi,
  'angle': IconAngle,
  'cobb-angle': IconCobbAngle,
  'hu-probe': IconHuProbe,
  'open-polygon': IconOpenPolygon,
  'deviation': IconDeviation,
  'arrow': IconArrow,
  'pencil': IconPencil,
  '3d-cursor': Icon3DCursor,
  'invert': IconInvert,
  'zoom-out': IconZoomOut,
  'fit': IconFit,
  'zoom-in': IconZoomIn,
  'rotate-left': IconRotateLeft,
  'rotate-right': IconRotateRight,
  'flip-horizontal': IconFlipHorizontal,
  'reset': IconReset,
  'prev-image': IconPrevImage,
  'next-image': IconNextImage,
  'play': IconPlay,
  'pause': IconPause,
  'key-image': IconKeyImage,
  'key-image-on': IconKeyImageOn,
  'delete-measurement': IconDeleteMeasurement,
  'layout-1x1': IconLayout1x1,
  'layout-1x2': IconLayout1x2,
  'layout-2x2': IconLayout2x2,
  'mpr': IconMpr,
  'sync-scroll': IconSyncScroll,
  'export': IconExport,
  'print': IconPrint,
  'copy-measurement': IconCopyMeasurement,
  'paste-measurement': IconPasteMeasurement,
  'duplicate-panels': IconDuplicatePanels,
  'duplicate-series': IconDuplicateSeries,
  'delete-image': IconDeleteImage,
  'font-smaller': IconFontSmaller,
  'font-larger': IconFontLarger,
  'values-curve': IconValuesCurve,
  'worklist': IconWorklist,
  'pacs-download': IconPacsDownload,
  'annotations': IconAnnotations,
  'transformations': IconTransformations,
  'volume-3d': IconVolume3d,
  'subtraction': IconSubtraction,
  'help': IconHelp,
  'fullscreen': IconFullscreen,
  'rectangle-roi': IconRectangleRoi,
  'closed-polygon': IconClosedPolygon,
} as const

export type ToolbarIconId = keyof typeof TOOLBAR_ICONS
