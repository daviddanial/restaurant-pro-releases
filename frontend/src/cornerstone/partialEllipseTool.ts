import { EllipticalROITool, utilities as toolUtilities } from '@cornerstonejs/tools'

type Index3 = number[]
type Stats = Record<string, unknown> & { statsArray?: { name: string; value: number }[]; area?: number }

/**
 * Ellipse ROI whose statistics also work when the ellipse runs past the image edge.
 *
 * Cornerstone skips the whole calculation when any corner of the ellipse's box is outside the image
 * (no label at all). RadiAnt 2026.1 (checked on P04, 2026-11-27) shows the values of the part inside the
 * image, and the area of that part: 8025 inside pixels → "Area=20.93 cm² (8025 px)". This tool clamps the
 * box to the image and, when it had to, reports the inside area (inside pixels × pixel size).
 * Same tool name, so saved measurements and every existing reference keep working.
 */
export class PartialEllipticalROITool extends EllipticalROITool {
  static toolName = EllipticalROITool.toolName

  constructor(...args: ConstructorParameters<typeof EllipticalROITool>) {
    super(...args)
    // These are instance properties set by the parent constructor; wrap them here.
    const self = this as unknown as {
      _isInsideVolume: (a: Index3, b: Index3, dims: number[]) => boolean
      _calculateCachedStats: (annotation: { data: { cachedStats: Record<string, Stats> } }, viewport: unknown, engine: unknown) => unknown
      _throttledCalculateCachedStats: unknown
      getTargetImageData: (targetId: string) => { imageData?: { getSpacing: () => number[] } } | undefined
    }
    let clamped = false

    self._isInsideVolume = (a, b, dims) => {
      // Entirely outside on one side → nothing to measure.
      for (let k = 0; k < 2; k++) {
        if (Math.max(a[k], b[k]) < 0 || Math.min(a[k], b[k]) > dims[k] - 1) return false
      }
      for (const p of [a, b]) {
        for (let k = 0; k < 3; k++) {
          const c = Math.min(Math.max(p[k], 0), dims[k] - 1)
          if (c !== p[k]) { clamped = true; p[k] = c }
        }
      }
      return true
    }

    const original = self._calculateCachedStats
    self._calculateCachedStats = (annotation, viewport, engine) => {
      clamped = false
      const result = original(annotation, viewport, engine)
      if (clamped) {
        for (const [targetId, stats] of Object.entries(annotation.data.cachedStats || {})) {
          const count = stats?.statsArray?.find((s) => s.name === 'count')?.value
          const spacing = self.getTargetImageData(targetId)?.imageData?.getSpacing()
          if (typeof count === 'number' && spacing) stats.area = count * spacing[0] * spacing[1]
        }
      }
      return result
    }
    self._throttledCalculateCachedStats = toolUtilities.throttle(self._calculateCachedStats as never, 100, { trailing: true })
  }
}
