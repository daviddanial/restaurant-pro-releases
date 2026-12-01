/**
 * RadiAnt 3D VR window: Save ▾ and 3D snapshots, as RadiAnt 2026.1 (P04 Liver_Delay, 2026-12-01):
 *  - Save ▾: Save image Ctrl+E · Export movie ▸ │ Copy to clipboard Ctrl+C │ Save 3D model as STL.
 *    Save image writes a JPEG of the 3D view at its on-screen size (overlay and cube included), named after the window
 *    title: "3D_VR_-_ANON_P04_-_3_15_2026_11_18_31_AM_-_Liver_Delay_2.00_Br40_S5_ax_0000.jpg".
 *  - 3D snapshots ▾: 3D snapshots F3 (a small list window: Movie settings, Add, Delete, Load, Save) │ Take snapshot K ·
 *    Next ] · Previous [ (grey without snapshots) │ Load Ctrl+F3 · Save Shift+F3 (grey without snapshots).
 *  - A snapshot brings back the view (angles, zoom), the preset and window, and the cuts. ] / [ go round the list from
 *    the last snapshot taken or shown (after taking 1, 2: [ → 1, [ → 2).
 *  - Save suggests "ANON_P04_-_3_15_2026_11_18_31_AM_-_Liver_Delay_2.00_Br40_S5_ax-3D-snapshot" (RadiAnt's own binary
 *    .rdv3d format; Telerad writes its own JSON file with the same name).
 */

import type { Cut, Pt } from './vrScalpel'

/** Window title → file name part, as RadiAnt: spaces, slashes, colons and other unsafe characters become "_". */
export function fileSafe(title: string): string {
  return title.replace(/[\s/\\:*?"<>|]/g, '_')
}

/** Save image (Ctrl+E): "<title>_0000.jpg", counting up per save. */
export function saveImageName(windowTitle: string, n: number): string {
  return `${fileSafe(windowTitle)}_${String(n).padStart(4, '0')}.jpg`
}

/** Snapshot file: the title without "3D VR - ", then "-3D-snapshot". */
export function snapshotFileName(windowTitle: string): string {
  return `${fileSafe(windowTitle.replace(/^3D VR - /, ''))}-3D-snapshot.json`
}

/** ] and [: round the list from the current snapshot (none yet: ] → first, [ → last). */
export function nextIndex(current: number, count: number): number {
  if (count <= 0) return -1
  return current < 0 ? 0 : (current + 1) % count
}
export function previousIndex(current: number, count: number): number {
  if (count <= 0) return -1
  return current < 0 ? count - 1 : (current - 1 + count) % count
}

export type SnapshotCamera = {
  position: number[]
  focalPoint: number[]
  viewUp: number[]
  viewPlaneNormal?: number[]
  parallelScale?: number
}

export type VrSnapshot = {
  camera: SnapshotCamera
  presetName: string
  win: { wl: number; ww: number }
  cuts: Cut[]
}

/** Mask as run lengths (alternating 0-runs and 1-runs, starting with 0). */
export function encodeMask(mask: Uint8Array): number[] {
  const runs: number[] = []
  let value = 0
  let run = 0
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === value) run++
    else { runs.push(run); value = mask[i]; run = 1 }
  }
  runs.push(run)
  return runs
}
export function decodeMask(runs: number[], length: number): Uint8Array {
  const mask = new Uint8Array(length)
  let at = 0
  runs.forEach((r, i) => { if (i % 2 === 1) mask.fill(1, at, Math.min(length, at + r)); at += r })
  return mask
}

const FILE_KIND = 'telerad-3d-snapshots'

/** The snapshot file (Save Shift+F3). */
export function snapshotsToJson(list: VrSnapshot[], seriesUid: string): string {
  return JSON.stringify({
    kind: FILE_KIND,
    version: 1,
    seriesUid,
    snapshots: list.map((s) => ({
      camera: s.camera,
      presetName: s.presetName,
      win: s.win,
      cuts: s.cuts.map((c) => ({ mode: c.mode, w: c.w, h: c.h, proj: c.proj, mask: encodeMask(c.mask) })),
    })),
  })
}

const isNums = (a: unknown, n?: number): a is number[] => Array.isArray(a) && (n === undefined || a.length === n) && a.every((x) => typeof x === 'number' && Number.isFinite(x))
const isPt = (a: unknown): a is Pt => isNums(a, 2)

/** Read a snapshot file (Load Ctrl+F3); throws a short message when it is not one. */
export function snapshotsFromJson(text: string): { seriesUid: string; snapshots: VrSnapshot[] } {
  let data: unknown
  try { data = JSON.parse(text) } catch { throw new Error('Not a 3D snapshot file') }
  const d = data as { kind?: unknown; seriesUid?: unknown; snapshots?: unknown }
  if (!d || d.kind !== FILE_KIND || !Array.isArray(d.snapshots)) throw new Error('Not a 3D snapshot file')
  const snapshots = d.snapshots.map((raw): VrSnapshot => {
    const s = raw as { camera?: SnapshotCamera; presetName?: unknown; win?: { wl?: unknown; ww?: unknown }; cuts?: unknown }
    const cam = s.camera
    if (!cam || !isNums(cam.position, 3) || !isNums(cam.focalPoint, 3) || !isNums(cam.viewUp, 3)) throw new Error('Damaged 3D snapshot file')
    if (typeof s.presetName !== 'string' || typeof s.win?.wl !== 'number' || typeof s.win?.ww !== 'number') throw new Error('Damaged 3D snapshot file')
    const cuts = (Array.isArray(s.cuts) ? s.cuts : []).map((rc): Cut => {
      const c = rc as { mode?: unknown; w?: unknown; h?: unknown; proj?: { o?: unknown; di?: unknown; dj?: unknown; dk?: unknown }; mask?: unknown }
      const w = Number(c.w)
      const h = Number(c.h)
      if ((c.mode !== 'inside' && c.mode !== 'outside') || !(w > 0) || !(h > 0) || w * h > 1e8 || !isNums(c.mask)) throw new Error('Damaged 3D snapshot file')
      const p = c.proj
      if (!p || !isPt(p.o) || !isPt(p.di) || !isPt(p.dj) || !isPt(p.dk)) throw new Error('Damaged 3D snapshot file')
      return { mode: c.mode, w, h, proj: { o: p.o, di: p.di, dj: p.dj, dk: p.dk }, mask: decodeMask(c.mask, w * h) }
    })
    return {
      camera: {
        position: cam.position, focalPoint: cam.focalPoint, viewUp: cam.viewUp,
        viewPlaneNormal: isNums(cam.viewPlaneNormal, 3) ? cam.viewPlaneNormal : undefined,
        parallelScale: typeof cam.parallelScale === 'number' ? cam.parallelScale : undefined,
      },
      presetName: s.presetName,
      win: { wl: s.win.wl, ww: s.win.ww },
      cuts,
    }
  })
  return { seriesUid: typeof d.seriesUid === 'string' ? d.seriesUid : '', snapshots }
}
