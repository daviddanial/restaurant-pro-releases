/**
 * RadiAnt 3D VR window (F3) overlay and views (RadiAnt 2026.1, P04 Liver_Delay, 2026-12-01):
 *  - Bottom-right "L-R: 0.0° S-I: 0.0° Roll: 0.0°" from the front. 3D rotate ▾ Anterior 1 · Posterior 2 · Left 3 ·
 *    Right 4 · Superior 5 · Inferior 6: Left → "L-R: 90.0°", Superior → "S-I: 90.0°".
 *  - Dragging 200 px right with 3D rotate → "L-R: -31.8°"; then 200 px down → "S-I: 31.8°" (one radian per 360 px).
 *  - Top-right: an orientation cube, A/P dark red, R/L dark blue, S/I dark green, white letters.
 *
 * Angles: the viewer's direction d (from the volume centre to the eye, patient LPS) as yaw then pitch from the front
 * view (eye in front, head up): L-R = yaw round head–foot (+ towards the patient's left), S-I = pitch (+ from above),
 * Roll = the view's turn round d from the upright view of that yaw / pitch.
 */

import type { V3 } from './mprRotate'

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
const deg = (r: number) => (r * 180) / Math.PI

export type VrAngles = { lr: number; si: number; roll: number }

/** Upright view-up for a yaw (L-R) and pitch (S-I), in radians. */
export function uprightUp(lr: number, si: number): V3 {
  return [-Math.sin(lr) * Math.sin(si), Math.cos(lr) * Math.sin(si), Math.cos(si)]
}

/** Eye direction for a yaw and pitch (radians): front = (0, −1, 0). */
export function eyeDirection(lr: number, si: number): V3 {
  return [Math.sin(lr) * Math.cos(si), -Math.cos(lr) * Math.cos(si), Math.sin(si)]
}

/** RadiAnt's angles from the eye direction (focal → eye) and the view-up. */
export function vrAngles(eye: V3, viewUp: V3): VrAngles {
  const d = norm(eye)
  const si = Math.asin(Math.max(-1, Math.min(1, d[2])))
  const lr = Math.abs(Math.cos(si)) < 1e-6 ? 0 : Math.atan2(d[0], -d[1])
  const up0 = uprightUp(lr, si)
  const u = norm(viewUp)
  // Sign as RadiAnt: turning the view clockwise on screen reads negative (80 px drag → Roll: −29.9°).
  const roll = -Math.atan2(dot(cross(up0, u), d), dot(up0, u))
  return { lr: deg(lr), si: deg(si), roll: deg(roll) }
}

const fmt = (v: number) => `${(Math.abs(v) < 0.05 ? 0 : v).toFixed(1)}°`
/** "L-R: -31.8° S-I: 0.0° Roll: 0.0°". */
export function anglesText(a: VrAngles): string {
  return `L-R: ${fmt(a.lr)} S-I: ${fmt(a.si)} Roll: ${fmt(a.roll)}`
}

/** 3D rotate ▾ views, keys 1–6: the eye direction and view-up. */
export const VR_VIEWS: { key: number; label: string; eye: V3; up: V3 }[] = [
  { key: 1, label: 'Anterior', eye: eyeDirection(0, 0), up: uprightUp(0, 0) },
  { key: 2, label: 'Posterior', eye: eyeDirection(Math.PI, 0), up: uprightUp(Math.PI, 0) },
  { key: 3, label: 'Left', eye: eyeDirection(Math.PI / 2, 0), up: uprightUp(Math.PI / 2, 0) },
  { key: 4, label: 'Right', eye: eyeDirection(-Math.PI / 2, 0), up: uprightUp(-Math.PI / 2, 0) },
  { key: 5, label: 'Superior', eye: eyeDirection(0, Math.PI / 2), up: uprightUp(0, Math.PI / 2) },
  { key: 6, label: 'Inferior', eye: eyeDirection(0, -Math.PI / 2), up: uprightUp(0, -Math.PI / 2) },
]

/** RadiAnt's orientation cube (colours sampled from RadiAnt 2026.1). */
export const CUBE_FACES = {
  xPlus: { text: 'L', faceColor: '#2a2a82', fontColor: 'white', faceRotation: 90 },
  xMinus: { text: 'R', faceColor: '#2a2a82', fontColor: 'white', faceRotation: 270 },
  yPlus: { text: 'P', faceColor: '#822a2a', fontColor: 'white', faceRotation: 180 },
  yMinus: { text: 'A', faceColor: '#822a2a', fontColor: 'white' },
  zPlus: { text: 'S', faceColor: '#2a822a', fontColor: 'white' },
  zMinus: { text: 'I', faceColor: '#2a822a', fontColor: 'white' },
}

/**
 * A VR preset's colour and opacity curve moved to another window: every point keeps its place relative to the
 * window (HU' = WL' + (HU − WL) × WW' / WW).
 */
export function rewindowPoints<T extends number[]>(points: T[], from: { wl: number; ww: number }, to: { wl: number; ww: number }): T[] {
  const k = to.ww / (from.ww || 1)
  return points.map((p) => [to.wl + (p[0] - from.wl) * k, ...p.slice(1)] as unknown as T)
}
