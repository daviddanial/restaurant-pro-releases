import { getEnabledElement, type Types } from '@cornerstonejs/core'
import { CrosshairsTool } from '@cornerstonejs/tools'

/** Cornerstone's crosshair operations (CrosshairsTool.js: DRAG 1, ROTATE 2, SLAB 3). */
const DRAG = 1
const ROTATE = 2

type CrosshairAnnotation = {
  data: { handles: { activeOperation: number | null; rotationPoints?: [unknown, { id: string }][] }; activeViewportIds: string[] }
}

/** Grab radius of the crossing (Cornerstone leaves a gap there, so a click on it is near neither line). */
const CENTRE_GRAB_PX = 14

/**
 * RadiAnt's MPR lines (RadiAnt 2026.1, checked 2026-12-01): grabbing one line anywhere turns both lines round the
 * centre (an oblique cut); grabbing the crossing moves both. Cornerstone shifts a grabbed line and turns it only from
 * the small handles near its ends — here a grab near one line only becomes a turn; the crossing (near both lines)
 * stays a move.
 */
export class RadiantCrosshairsTool extends CrosshairsTool {
  static toolName = 'RadiantCrosshairs'

  _pointNearTool(element: HTMLDivElement, annotation: CrosshairAnnotation, canvasCoords: number[], proximity: number): boolean {
    const { data } = annotation
    // The crossing: move both lines (RadiAnt shows a dot there when hovered).
    const centre = (this as unknown as { toolCenter?: Types.Point3 }).toolCenter
    const viewport = getEnabledElement(element)?.viewport
    if (centre && viewport) {
      const c = viewport.worldToCanvas(centre)
      if (Math.hypot(c[0] - canvasCoords[0], c[1] - canvasCoords[1]) <= Math.max(CENTRE_GRAB_PX, proximity)) {
        const ids = [...new Set((data.handles.rotationPoints ?? []).map((p) => p[1].id))]
        if (ids.length) {
          data.handles.activeOperation = DRAG
          data.activeViewportIds = ids
          ;(this as unknown as { editData: unknown }).editData = { annotation }
          return true
        }
      }
    }
    const near = (CrosshairsTool.prototype as unknown as {
      _pointNearTool: (this: unknown, e: HTMLDivElement, a: CrosshairAnnotation, c: number[], p: number) => boolean
    })._pointNearTool.call(this, element, annotation, canvasCoords, proximity)
    if (near && data.handles.activeOperation === DRAG && data.activeViewportIds.length === 1) {
      data.handles.activeOperation = ROTATE
      return true
    }
    return near
  }
}
