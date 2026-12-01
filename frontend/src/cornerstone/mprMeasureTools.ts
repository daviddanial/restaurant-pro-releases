/**
 * RadiAnt 3D MPR window: Measurements and tools ▾ (RadiAnt 2026.1, P04, 2026-12-01): Length L · Ellipse E ·
 * Rectangle U · Closed polygon G · Open polygon O · Angle A · Arrow Y.
 *  - Drawn on a pane like in the main viewer (green line, red / yellow + ends, values in yellow on dark red; the
 *    ellipse shows "Mean=… SD=… / Max=… Min=… / Area=… cm²", no pixel count).
 *  - A measurement belongs to its pane's slice: scrolling that pane (or turning its plane) removes it, and scrolling
 *    back does not bring it back; scrolling another pane, the window, zoom and the slab thickness keep it (with a MIP
 *    slab RadiAnt recomputes the values on the MIP image). Reset scene (Ctrl+R) removes all.
 *
 * Telerad: every MPR window gets its own copies of the tools (own tool names), so its measurements are never drawn in
 * the main viewer or in another MPR window, and never saved with the study (the main viewer only saves its own tools).
 * Closed / open polygon: not in Telerad yet (the main viewer has no polygon tool either).
 */

import {
  AngleTool,
  ArrowAnnotateTool,
  EllipticalROITool,
  LengthTool,
  RectangleROITool,
  addTool,
  annotation,
  removeTool,
} from '@cornerstonejs/tools'
import { ellipseTextLines, lengthTextLines } from '../measurementStyle'

export type MprMeasure = 'length' | 'ellipse' | 'rectangle' | 'angle' | 'arrow'

/** RadiAnt's menu order, keys and the tools Telerad has. */
export const MPR_MEASURE_MENU: { id: MprMeasure | 'closedPolygon' | 'openPolygon'; label: string; key: string; built: boolean }[] = [
  { id: 'length', label: 'Length', key: 'L', built: true },
  { id: 'ellipse', label: 'Ellipse', key: 'E', built: true },
  { id: 'rectangle', label: 'Rectangle', key: 'U', built: true },
  { id: 'closedPolygon', label: 'Closed polygon', key: 'G', built: false },
  { id: 'openPolygon', label: 'Open polygon', key: 'O', built: false },
  { id: 'angle', label: 'Angle', key: 'A', built: true },
  { id: 'arrow', label: 'Arrow', key: 'Y', built: true },
]
export const MPR_MEASURE_KEYS: Record<string, MprMeasure> = { KeyL: 'length', KeyE: 'ellipse', KeyU: 'rectangle', KeyA: 'angle', KeyY: 'arrow' }

const BASES = {
  length: LengthTool,
  ellipse: EllipticalROITool,
  rectangle: RectangleROITool,
  angle: AngleTool,
  arrow: ArrowAnnotateTool,
} as const

type ToolClass = (typeof BASES)[MprMeasure]

/** This window's tool names, the tool classes to register, and each tool's configuration. */
export function mprMeasureTools(windowId: string): {
  names: Record<MprMeasure, string>
  register: () => void
  unregister: () => void
  config: Record<MprMeasure, Record<string, unknown>>
} {
  const names = {} as Record<MprMeasure, string>
  const classes: ToolClass[] = []
  for (const [kind, Base] of Object.entries(BASES) as [MprMeasure, ToolClass][]) {
    const toolName = `Mpr${kind[0].toUpperCase()}${kind.slice(1)}-${windowId}`
    // Same tool, own name: Cornerstone keys annotations and tool groups by tool name.
    const Own = class extends (Base as unknown as new (...a: unknown[]) => object) {
      static toolName = toolName
    } as unknown as ToolClass
    names[kind] = toolName
    classes.push(Own)
  }
  return {
    names,
    register: () => { for (const c of classes) { try { addTool(c as never) } catch { /* already */ } } },
    unregister: () => { for (const c of classes) { try { removeTool(c as never) } catch { /* not there */ } } },
    config: {
      length: { getTextLines: lengthTextLines },
      ellipse: { getTextLines: mprAreaTextLines },
      rectangle: { getTextLines: mprAreaTextLines },
      angle: {},
      // RadiAnt's arrow has no text; the head is at the release point. (Cornerstone drops an arrow without a label.)
      arrow: { arrowFirst: false, getTextCallback: (done: (s: string) => void) => done(' '), changeTextCallback: (_d: unknown, _e: unknown, done: (s: string) => void) => done(' ') },
    },
  }
}

/** RadiAnt's MPR label: "Mean=… SD=… / Max=… Min=… / Area=… cm²" — no pixel count (the main viewer shows one). */
export function mprAreaTextLines(data: Parameters<typeof ellipseTextLines>[0], targetId: string): string[] | undefined {
  return ellipseTextLines(data, targetId)?.map((l) => l.replace(/ \(\d+ px\)$/, ''))
}

type Ann = { annotationUID?: string; metadata?: { toolName?: string; viewPlaneNormal?: number[] }; data?: { handles?: { points?: number[][] } } }

const allOf = (names: Set<string>): Ann[] =>
  ((annotation.state.getAllAnnotations?.() ?? []) as Ann[]).filter((a) => a.metadata?.toolName && names.has(a.metadata.toolName))

/** Remove every measurement of these tools (Reset scene, window closed). */
export function removeAllOf(toolNames: string[]): number {
  const names = new Set(toolNames)
  const list = allOf(names)
  for (const a of list) if (a.annotationUID) annotation.state.removeAnnotation(a.annotationUID)
  return list.length
}

const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/**
 * A pane left its slice (scroll, or the plane turned): remove the measurements drawn on that slice — the ones whose
 * plane is the old plane (same normal, first point within `tolMm` of it).
 */
export function removeOnPlane(toolNames: string[], plane: { normal: number[]; point: number[] }, tolMm = 0.5): number {
  const names = new Set(toolNames)
  const n = plane.normal
  let removed = 0
  for (const a of allOf(names)) {
    const vn = a.metadata?.viewPlaneNormal
    const p = a.data?.handles?.points?.[0]
    if (!vn || !p || !a.annotationUID) continue
    if (Math.abs(Math.abs(dot(vn, n)) - 1) > 1e-3) continue
    const d = dot([p[0] - plane.point[0], p[1] - plane.point[1], p[2] - plane.point[2]], n)
    if (Math.abs(d) <= tolMm) { annotation.state.removeAnnotation(a.annotationUID); removed++ }
  }
  return removed
}

/** True when the pane shows another slice or another plane than before. */
export function planeChanged(a: { normal: number[]; point: number[] }, b: { normal: number[]; point: number[] }, tolMm = 0.01): boolean {
  if (Math.abs(dot(a.normal, b.normal)) < 1 - 1e-6) return true
  const d = dot([b.point[0] - a.point[0], b.point[1] - a.point[1], b.point[2] - a.point[2]], a.normal)
  return Math.abs(d) > tolMm
}
