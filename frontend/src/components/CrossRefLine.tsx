import { useEffect, useRef, useState, type RefObject } from 'react'
import { Enums, type Types } from '@cornerstonejs/core'
import { CROSS_REF_COLOR, crossSegment, planeNormal, sameSpace, type ImagePlane } from '../crossRef'

type Seg = [number, number, number, number]

/**
 * RadiAnt cross reference lines for one panel: reports the panel's own current image plane (so the page can give the
 * active panel's plane to the others) and, when given the active panel's plane, the canvas segment where it cuts this
 * panel. Recomputed when the panel draws or its camera changes (scroll, zoom, pan).
 */
export function useCrossRef({ elementRef, ready, getViewport, ownPlane, source, onPlane }: {
  elementRef: RefObject<HTMLDivElement | null>
  ready: boolean
  getViewport: () => { worldToCanvas: (p: Types.Point3) => Types.Point2 } | null | undefined
  ownPlane: () => ImagePlane | null
  source: ImagePlane | null
  onPlane?: (p: ImagePlane | null) => void
}): Seg | null {
  const [seg, setSeg] = useState<Seg | null>(null)
  const ownRef = useRef(ownPlane)
  ownRef.current = ownPlane
  const onPlaneRef = useRef(onPlane)
  onPlaneRef.current = onPlane
  const lastReported = useRef('')

  useEffect(() => {
    const el = elementRef.current
    if (!el || !ready) return
    let frame = 0
    const compute = () => {
      frame = 0
      const own = ownRef.current()
      const key = own ? JSON.stringify([own.origin, own.row, own.col, own.width, own.height]) : ''
      if (key !== lastReported.current) {
        lastReported.current = key
        onPlaneRef.current?.(own)
      }
      const vp = getViewport()
      if (!source || !own || !vp || !sameSpace(source, own)) { setSeg(null); return }
      const s = crossSegment(source, own.origin, planeNormal(own))
      if (!s) { setSeg(null); return }
      const a = vp.worldToCanvas(s[0] as Types.Point3)
      const b = vp.worldToCanvas(s[1] as Types.Point3)
      const next: Seg = [a[0], a[1], b[0], b[1]]
      setSeg((cur) => (cur && cur.every((v, i) => Math.abs(v - next[i]) < 0.25) ? cur : next))
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(compute) }
    el.addEventListener(Enums.Events.IMAGE_RENDERED, schedule)
    el.addEventListener(Enums.Events.CAMERA_MODIFIED, schedule)
    schedule()
    return () => {
      if (frame) cancelAnimationFrame(frame)
      el.removeEventListener(Enums.Events.IMAGE_RENDERED, schedule)
      el.removeEventListener(Enums.Events.CAMERA_MODIFIED, schedule)
    }
  }, [elementRef, ready, getViewport, source])

  return seg
}

/** The line, drawn over the image (never catches the mouse). */
export function CrossRefLine({ seg }: { seg: Seg | null }) {
  if (!seg) return null
  return (
    <svg className="cross-ref-line" aria-hidden="true">
      <line x1={seg[0]} y1={seg[1]} x2={seg[2]} y2={seg[3]} stroke={CROSS_REF_COLOR} strokeWidth={1} />
    </svg>
  )
}
