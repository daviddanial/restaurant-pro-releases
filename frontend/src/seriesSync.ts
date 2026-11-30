/**
 * Series synchronization (RadiAnt "Toggle series synchronization", F5) — pure rules.
 *
 * Checked side by side in RadiAnt 2026.1 on study P04 (2026-11-27):
 *  - F5 cycles Auto → Disabled → Manual → Auto. Options (slice, zoom & pan, window) are kept.
 *    Modes that cannot link the panes are skipped (current | prior: Disabled ↔ Manual).
 *  - Auto: panes of the same frame of reference / study with parallel planes follow each other's slice
 *    by position, both ways. Axial ↔ sagittal: neither moves. A pane that gets a new series is not
 *    realigned until the next scroll.
 *  - Manual: panes move by the same distance and keep their offset, both ways; "Synchronize slice
 *    position" is greyed (always on) in this mode.
 *  - Zoom & pan: follows in linked (parallel) panes only.
 *  - Window: same modality only; it also reaches non-parallel panes (axial → sagittal CT).
 *  - The control shows "[Disabled]" greyed with one pane, or when no two panes can be linked.
 */

export type SyncMode = 'auto' | 'manual' | 'disabled'
export type SyncOptions = { slice: boolean; zoomPan: boolean; window: boolean }
export type SyncSettings = { mode: SyncMode; options: SyncOptions }

export type Vec3 = [number, number, number]

/** What a pane tells the page about its series (from DicomViewport). */
export type SyncPane = {
  studyUid: string
  /** DICOM FrameOfReferenceUID when known; null → fall back to "same study". */
  frameOfReferenceUid: string | null
  modality: string | null
  /** Slice normal from ImageOrientationPatient (null: no plane data, e.g. secondary capture). */
  normal: Vec3 | null
  /** ImagePositionPatient per stack entry (frames repeat their instance's position). */
  positions: (Vec3 | null)[]
}

export const DEFAULT_SYNC: SyncSettings = {
  mode: 'auto',
  options: { slice: true, zoomPan: true, window: false },
}

export function nextMode(mode: SyncMode): SyncMode {
  return mode === 'auto' ? 'disabled' : mode === 'disabled' ? 'manual' : 'auto'
}

/**
 * F5 with these panes, as RadiAnt: from the mode shown, the next mode that actually links panes
 * (Disabled always counts). Same study: Auto → Disabled → Manual → Auto. Current | prior (Auto cannot
 * link two studies): Disabled ↔ Manual only (checked in RadiAnt 2026.1 on P07 + prior, 2026-11-30).
 */
export function nextUsableMode(mode: SyncMode, panes: SyncPane[]): SyncMode {
  let m = displayedMode(mode, panes)
  for (let i = 0; i < 3; i++) {
    m = nextMode(m)
    if (displayedMode(m, panes) === m) return m
  }
  return 'disabled'
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Same tolerance RadiAnt-style tools use for gantry tilt: |cos| > 0.99 (about 8°). */
export function planesParallel(a: SyncPane, b: SyncPane): boolean {
  return Boolean(a.normal && b.normal && Math.abs(dot(a.normal, b.normal)) > 0.99)
}

const hasPlanes = (p: SyncPane) => Boolean(p.normal) && p.positions.some((x) => x != null)

/** Same patient space: same FrameOfReferenceUID, or the same study when either is unknown. */
export function sameFrame(a: SyncPane, b: SyncPane): boolean {
  if (a.frameOfReferenceUid && b.frameOfReferenceUid) return a.frameOfReferenceUid === b.frameOfReferenceUid
  return a.studyUid === b.studyUid
}

export function sliceLinked(a: SyncPane, b: SyncPane, mode: SyncMode): boolean {
  if (mode === 'disabled') return false
  if (mode === 'auto') return sameFrame(a, b) && hasPlanes(a) && hasPlanes(b) && planesParallel(a, b)
  // Manual: any study; parallel planes, or two panes without plane data (step by images).
  return (hasPlanes(a) && hasPlanes(b) && planesParallel(a, b)) || (!hasPlanes(a) && !hasPlanes(b))
}

export function zoomPanLinked(a: SyncPane, b: SyncPane, mode: SyncMode): boolean {
  if (mode === 'disabled') return false
  const geometryOk = planesParallel(a, b) || (!a.normal && !b.normal)
  return mode === 'auto' ? sameFrame(a, b) && geometryOk : geometryOk
}

export function windowLinked(a: SyncPane, b: SyncPane, mode: SyncMode): boolean {
  if (mode === 'disabled') return false
  const ma = a.modality?.trim().toUpperCase()
  const mb = b.modality?.trim().toUpperCase()
  return Boolean(ma && ma === mb)
}

/**
 * Mode the control shows: "[Disabled]" with fewer than two panes, or when no two panes can be
 * linked (RadiAnt greys the whole control then; window sync still applies — see windowLinked).
 */
export function displayedMode(mode: SyncMode, panes: SyncPane[]): SyncMode {
  if (mode === 'disabled' || panes.length < 2) return 'disabled'
  for (let i = 0; i < panes.length; i++) {
    for (let j = i + 1; j < panes.length; j++) {
      if (sliceLinked(panes[i], panes[j], mode)) return mode
    }
  }
  return 'disabled'
}

/** Index of the entry whose position along `normal` is nearest to `value` (null when no positions). */
function nearestAlong(positions: (Vec3 | null)[], normal: Vec3, value: number): number | null {
  let best: number | null = null
  let bestDist = Infinity
  for (let i = 0; i < positions.length; i++) {
    const p = positions[i]
    if (!p) continue
    const d = Math.abs(dot(p, normal) - value)
    if (d < bestDist) { bestDist = d; best = i }
  }
  return best
}

/**
 * Auto: the target slice nearest to the source slice, measured along the **source** normal (both
 * stacks are projected on the same axis, so a reversed stack or another orientation cannot be
 * matched on an unrelated axis). Beyond the target's range → its first/last slice.
 */
export function autoSliceTarget(source: SyncPane, sourceIndex: number, target: SyncPane): number | null {
  const n = source.normal
  const s = source.positions[sourceIndex]
  if (!n || !s) return null
  return nearestAlong(target.positions, n, dot(s, n))
}

/**
 * Manual: move the target by the same distance the source moved (fromIndex → toIndex), keeping the
 * offset between them. Without plane data: the same number of images.
 */
export function manualSliceTarget(
  source: SyncPane,
  fromIndex: number,
  toIndex: number,
  target: SyncPane,
  targetIndex: number,
): number {
  const count = target.positions.length
  const clamp = (i: number) => Math.min(Math.max(0, count - 1), Math.max(0, i))
  const n = source.normal
  const a = source.positions[fromIndex]
  const b = source.positions[toIndex]
  const t = target.positions[targetIndex]
  if (n && a && b && t && planesParallel(source, target)) {
    const moved = dot(b, n) - dot(a, n)
    const found = nearestAlong(target.positions, n, dot(t, n) + moved)
    if (found != null) return found
  }
  return clamp(targetIndex + (toIndex - fromIndex))
}

/** Series as the page knows it (instance DTOs in stack order). */
export type SyncSeriesInput = {
  modality?: string | null
  instances: {
    numberOfFrames?: number | null
    imagePositionPatient?: number[] | null
    imageOrientationPatient?: number[] | null
  }[]
}

/**
 * Pane geometry from series metadata, one position per stack entry (instances × frames, the same
 * order DicomViewport uses). The normal comes from the first instance with an orientation.
 */
export function syncPaneFromSeries(studyUid: string, studyModality: string | null | undefined, series: SyncSeriesInput): SyncPane {
  let normal: Vec3 | null = null
  for (const inst of series.instances) {
    const o = inst.imageOrientationPatient
    if (o && o.length >= 6) {
      const n: Vec3 = [o[1] * o[5] - o[2] * o[4], o[2] * o[3] - o[0] * o[5], o[0] * o[4] - o[1] * o[3]]
      const len = Math.hypot(n[0], n[1], n[2])
      if (len > 1e-10) { normal = [n[0] / len, n[1] / len, n[2] / len]; break }
    }
  }
  const positions: (Vec3 | null)[] = []
  for (const inst of series.instances) {
    const p = inst.imagePositionPatient
    const pos: Vec3 | null = p && p.length >= 3 ? [p[0], p[1], p[2]] : null
    for (let f = 0; f < Math.max(1, inst.numberOfFrames || 1); f++) positions.push(pos)
  }
  return {
    studyUid,
    frameOfReferenceUid: null, // not stored yet (backend card 1.6); same study is used instead
    modality: series.modality || studyModality || null,
    normal,
    positions,
  }
}

// ------------------------------------------------------------------ settings (per browser)

const KEY = 'telerad.seriesSync'

export function loadSyncSettings(): SyncSettings {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) || 'null') as Partial<SyncSettings> | null
    if (!raw) return DEFAULT_SYNC
    const mode: SyncMode = raw.mode === 'manual' || raw.mode === 'disabled' ? raw.mode : 'auto'
    const o: Partial<SyncOptions> = raw.options || {}
    return {
      mode,
      options: {
        slice: typeof o.slice === 'boolean' ? o.slice : DEFAULT_SYNC.options.slice,
        zoomPan: typeof o.zoomPan === 'boolean' ? o.zoomPan : DEFAULT_SYNC.options.zoomPan,
        window: typeof o.window === 'boolean' ? o.window : DEFAULT_SYNC.options.window,
      },
    }
  } catch {
    return DEFAULT_SYNC
  }
}

export function saveSyncSettings(s: SyncSettings) {
  try { window.localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* storage blocked */ }
}

/** Menu text, exactly as RadiAnt shows it. */
export function syncModeLabel(mode: SyncMode): string {
  return `Toggle series synchronization [${mode === 'auto' ? 'Auto' : mode === 'manual' ? 'Manual' : 'Disabled'}]`
}
