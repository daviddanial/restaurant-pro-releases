/**
 * RadiAnt 3D MPR "3D rotate (R)" (RadiAnt 2026.1, P04 Liver_Delay, 2026-12-01): dragging sideways in a pane turns the
 * planes round that pane's screen-vertical axis (dragging up / down: round its screen-horizontal axis), about the
 * crosshair centre. The plane whose normal is that axis keeps its view (RadiAnt: a sideways drag in the sagittal
 * pane turned the sagittal and coronal planes; the axial image stayed upright, only its lines turned). Rate measured
 * on RadiAnt: 80 px → 12.7°, 160 px → 25.5°, i.e. one radian per 360 screen pixels.
 */

export type V3 = [number, number, number]
export type Cam = { position: V3; focalPoint: V3; viewUp: V3; viewPlaneNormal: V3 }

export const RADIANS_PER_PIXEL = 1 / 360

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/** Rodrigues: vector `v` turned by `angle` (radians) round the unit `axis`. */
export function rotateVector(v: V3, axis: V3, angle: number): V3 {
  const k = norm(axis)
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)))
}

/** A point turned round the axis through `center`. */
export function rotatePoint(p: V3, center: V3, axis: V3, angle: number): V3 {
  return add(center, rotateVector(sub(p, center), axis, angle))
}

/** A camera turned round the axis through `center` (position, focal point, view-up and normal). */
export function rotateCamera(cam: Cam, center: V3, axis: V3, angle: number): Cam {
  return {
    position: rotatePoint(cam.position, center, axis, angle),
    focalPoint: rotatePoint(cam.focalPoint, center, axis, angle),
    viewUp: norm(rotateVector(cam.viewUp, axis, angle)),
    viewPlaneNormal: norm(rotateVector(cam.viewPlaneNormal, axis, angle)),
  }
}

/** Screen axes of a pane: up and right in world space (right = up × normal, as Cornerstone draws it). */
export function screenAxes(cam: Pick<Cam, 'viewUp' | 'viewPlaneNormal'>): { up: V3; right: V3 } {
  const up = norm(cam.viewUp)
  return { up, right: norm(cross(up, cam.viewPlaneNormal)) }
}

/**
 * The turn for a drag of (dx, dy) screen pixels in a pane: sideways turns round the screen-up axis, up/down round
 * the screen-right axis. Returns the world axis and the angle (radians), or null for no movement.
 */
export function dragRotation(cam: Pick<Cam, 'viewUp' | 'viewPlaneNormal'>, dx: number, dy: number): { axis: V3; angle: number } | null {
  const len = Math.hypot(dx, dy)
  if (len < 1e-9) return null
  const { up, right } = screenAxes(cam)
  // Axis ⟂ to the movement in the screen; sign as RadiAnt (drag right in the sagittal pane: the axial pane's
  // sagittal line 90° → 77.3°; drag down: the coronal pane's axial line 0° → −12.7°, image y down).
  const axis = norm(add(scale(up, -dx), scale(right, -dy)))
  return { axis, angle: len * RADIANS_PER_PIXEL }
}

/** True when a pane's normal lies along the axis (that pane keeps its view, RadiAnt). */
export function normalAlong(normal: V3, axis: V3): boolean {
  return Math.abs(dot(norm(normal), norm(axis))) > 0.999
}
