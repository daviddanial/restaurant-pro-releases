/**
 * '1x2' = two side by side, '1x3' = three side by side, '3+2' = three on top and two (wider) below, '3x2' = three by
 * two: what RadiAnt uses for 2, 3, 5 and 6 panels when panels are opened (Ctrl+click) or closed. Any other grid from
 * the Split screen picker is `g<columns>x<rows>` (e.g. 'g4x3'); rows with their own number of panels (Open multiple
 * series, Split series, Ctrl+click above 6) are `r<per row>-…` (e.g. 'r4-4-2': the last row's panels are wider).
 */
export type LayoutMode = '1x1' | '1x2' | '1x3' | '2x2' | '3+2' | '3x2' | `g${number}x${number}` | `r${string}`

/** RadiAnt's Split screen picker: up to 5 columns × 5 rows (one shared rendering engine draws them all). */
export const MAX_GRID = 5
/** Panels at most (the picker). */
export const MAX_PANELS = MAX_GRID * MAX_GRID
/** Panels Ctrl+click, Open multiple series (F4) and Split series (Ctrl+F5) fill at most (Telerad stops at 25). */
export const AUTO_PANELS = MAX_PANELS

/** Panels per row, top to bottom. */
export function rowsOf(layout: LayoutMode): number[] {
  if (layout === '3+2') return [3, 2]
  const r = /^r(\d+(?:-\d+)*)$/.exec(layout)
  if (r) return r[1].split('-').map(Number)
  const g = gridOf(layout) ?? { cols: 1, rows: 1 }
  return Array.from({ length: g.rows }, () => g.cols)
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
/** Columns of the CSS grid that holds every row (each panel spans its share). */
function gridColumns(rows: number[]): number {
  return rows.reduce((l, n) => (l * n) / gcd(l, n), 1)
}

/** How many grid columns panel `index` spans (the panels of a shorter row are wider). */
export function panelSpan(layout: LayoutMode, index: number): number {
  const rows = rowsOf(layout)
  const cols = gridColumns(rows)
  let i = index
  for (const n of rows) { if (i < n) return cols / n; i -= n }
  return 1
}

/** Columns × rows of a layout; null for '3+2' (three on top, two below). */
export function gridOf(layout: LayoutMode): { cols: number; rows: number } | null {
  switch (layout) {
    case '1x1': return { cols: 1, rows: 1 }
    case '1x2': return { cols: 2, rows: 1 }
    case '1x3': return { cols: 3, rows: 1 }
    case '2x2': return { cols: 2, rows: 2 }
    case '3x2': return { cols: 3, rows: 2 }
    case '3+2': return null
  }
  const m = /^g(\d+)x(\d+)$/.exec(layout)
  if (m) return { cols: Number(m[1]), rows: Number(m[2]) }
  return layout.startsWith('r') ? null : { cols: 1, rows: 1 }
}

/** The layout for a grid (the named ones where Telerad has them). */
export function gridLayout(cols: number, rows: number): LayoutMode {
  const c = Math.min(MAX_GRID, Math.max(1, Math.round(cols)))
  const r = Math.min(MAX_GRID, Math.max(1, Math.round(rows)))
  if (r === 1 && c <= 3) return c === 1 ? '1x1' : c === 2 ? '1x2' : '1x3'
  if (c === 2 && r === 2) return '2x2'
  if (c === 3 && r === 2) return '3x2'
  return `g${c}x${r}`
}

export type ViewportSlot = {
  id: string
  /** Study the panel shows (RadiAnt: any panel, any study of the patient): a prior's id; absent = the current study. */
  studyId?: string
  /** Index into that study's series list. */
  seriesIdx: number
  /** RadiAnt in-panel reformat (Ctrl+Alt+1 / 2): coronal or sagittal; absent = the original images (Axial). */
  plane?: 'coronal' | 'sagittal'
  /** Split series (Ctrl+F5): the series' instance indices this panel shows; absent = the whole series. */
  part?: number[]
  /** Index into the instances shown (the part's, when split). */
  instanceIdx: number
  /** One-off window/level to apply (jump to a key image); `key` changes per request. */
  wl?: { center: number; width: number; key: string }
  /** An empty panel (RadiAnt Split screen picker): black, header with ☐ / × only, filled by a rail click. */
  empty?: true
}

export function slotCount(layout: LayoutMode): number {
  return rowsOf(layout).reduce((a, b) => a + b, 0)
}

export function layoutClassName(layout: LayoutMode): string {
  if (layout === '1x2') return 'layout-1x2'
  if (layout === '1x3') return 'layout-1x3'
  if (layout === '2x2') return 'layout-2x2'
  if (layout === '3+2') return 'layout-3p2'
  if (layout === '3x2') return 'layout-3x2'
  if (layout.startsWith('g') || layout.startsWith('r')) return 'layout-grid'
  return 'layout-1x1'
}

/** Columns / rows for the generic grid (CSS variables of .layout-grid); panels span with `panelSpan`. */
export function layoutGridStyle(layout: LayoutMode): Record<string, string> | undefined {
  if (!layout.startsWith('g') && !layout.startsWith('r')) return undefined
  const rows = rowsOf(layout)
  return { '--grid-cols': String(gridColumns(rows)), '--grid-rows': String(rows.length) }
}

/**
 * RadiAnt Split screen picker (checked on P04): the panels keep their series in reading order (left to right, top to
 * bottom) — a 3 × 1 with NC, Art, Delay picked as 2 × 3 gives NC, Art / Delay, … ; fewer panels drop the last ones
 * (a 2 × 2 picked as 2 × 1 keeps the top two); new panels are empty. The last panel becomes active.
 */
export function pickGrid(cols: number, rows: number, previous: ViewportSlot[]): { layout: LayoutMode; slots: ViewportSlot[]; activeId: string } {
  const layout = gridLayout(cols, rows)
  const n = slotCount(layout)
  const kept = previous.slice(0, n)
  const used = new Set(kept.map((s) => s.id))
  let k = 0
  const fresh = (): string => { while (used.has(`slot-${k}`)) k++; used.add(`slot-${k}`); return `slot-${k}` }
  const slots: ViewportSlot[] = [...kept]
  while (slots.length < n) slots.push({ id: fresh(), seriesIdx: 0, instanceIdx: 0, empty: true })
  return { layout, slots, activeId: slots[slots.length - 1].id }
}

/**
 * Build slots for a same-study multi-series layout. Reuses prior slot series
 * where possible so switching 1×2 → 2×2 does not reset what the user already loaded.
 */
export function buildSlots(
  layout: LayoutMode,
  seriesCount: number,
  previous: ViewportSlot[] = [],
): ViewportSlot[] {
  const n = slotCount(layout)
  const maxSeries = Math.max(0, seriesCount - 1)
  // New panels get ids not used by the kept ones (after a close, "slot-3" may still be taken).
  const used = new Set(previous.slice(0, n).map((p) => p.id))
  const freshId = (i: number) => {
    let k = i
    while (used.has(`slot-${k}`)) k++
    used.add(`slot-${k}`)
    return `slot-${k}`
  }
  return Array.from({ length: n }, (_, i) => {
    const prev = previous[i]
    const fallbackSeries = seriesCount === 0 ? 0 : Math.min(i, maxSeries)
    // A prior's panel keeps its series (seriesCount is the current study's).
    if (prev?.empty) return prev
    const part = { ...(prev?.part ? { part: prev.part } : {}), ...(prev?.plane ? { plane: prev.plane } : {}) }
    if (prev?.studyId) return { id: prev.id, studyId: prev.studyId, seriesIdx: prev.seriesIdx, ...part, instanceIdx: prev.instanceIdx }
    return {
      id: prev?.id ?? freshId(i),
      seriesIdx: prev ? Math.min(prev.seriesIdx, maxSeries) : fallbackSeries,
      ...part,
      instanceIdx: prev?.instanceIdx ?? 0,
    }
  })
}

/** Ensure activeId still points at a live slot after a layout change. */
export function clampActiveId(activeId: string, slots: ViewportSlot[]): string {
  if (slots.some((s) => s.id === activeId)) return activeId
  return slots[0]?.id ?? 'slot-0'
}

/**
 * RadiAnt layout for n panels — the same for Ctrl+click, Open multiple series (F4) and Split series (Ctrl+F5); checked
 * on P04 and synthetic studies with 14 and 25 series (2026-12-01): 1 row up to 3 panels, 2 rows up to 9, 3 rows up to 20,
 * 4 rows above; ⌈n / rows⌉ per row and the rest in the last row (wider panels).
 * 1 → 1×1, 2 → side by side, 3 → three side by side, 4 → 2×2, 5 → 3 + 2, 6 → 3×2, 7 → 4 + 3, 8 → 4 + 4, 9 → 5 + 4,
 * 10 → 4 + 4 + 2, 13 → 5 + 5 + 3, 16 → 6 + 6 + 4, 20 → 7 + 7 + 6, 21 → 6 + 6 + 6 + 3, 25 → 7 + 7 + 7 + 4.
 */
export function rowCountsFor(n: number): number[] {
  if (n <= 1) return [1]
  const rows = n <= 3 ? 1 : n <= 9 ? 2 : n <= 20 ? 3 : 4
  const per = Math.ceil(n / rows)
  const out: number[] = []
  let left = n
  while (left > 0) { out.push(Math.min(per, left)); left -= per }
  return out
}

export function layoutForCount(n: number): LayoutMode {
  if (n > 6) {
    const rows = rowCountsFor(n)
    return rows.every((c) => c === rows[0]) && rows[0] <= MAX_GRID ? gridLayout(rows[0], rows.length) : `r${rows.join('-')}`
  }
  if (n === 6) return '3x2'
  if (n === 5) return '3+2'
  if (n === 4) return '2x2'
  if (n === 3) return '1x3'
  if (n === 2) return '1x2'
  return '1x1'
}

/**
 * Close one panel (× / Ctrl+F4). Returns the remaining slots in order and the panel that becomes active:
 * the active one stays active; if the closed panel was active, the panel now in its place (or the last).
 */
export function closeSlot(slots: ViewportSlot[], closeId: string, activeId: string): { slots: ViewportSlot[]; activeId: string } {
  const i = slots.findIndex((s) => s.id === closeId)
  if (i < 0) return { slots, activeId }
  const rest = slots.filter((s) => s.id !== closeId)
  if (closeId !== activeId) return { slots: rest, activeId }
  return { slots: rest, activeId: rest[Math.min(i, rest.length - 1)]?.id ?? '' }
}

/** RadiAnt panel header: "ANON P04 - 3/15/2026 11:10:47 AM - Liver_NC 2.00 Br40 S5 ax". */
export function panelHeaderText(patient: string | null | undefined, dateTime: string | null | undefined, series: string | null | undefined): string {
  const name = (patient ?? '').replace(/\^+/g, ' ').replace(/\s+/g, ' ').trim()
  return [name, dateTime ?? '', (series ?? '').trim()].filter(Boolean).join(' - ')
}

/** Ctrl+click in the series rail: the series opens in a new panel, which becomes active. */
export function addSlot(slots: ViewportSlot[], seriesIdx: number, studyId?: string, instanceIdx = 0): { slots: ViewportSlot[]; activeId: string } | null {
  if (slots.length >= AUTO_PANELS) return null
  const used = new Set(slots.map((s) => s.id))
  let k = slots.length
  while (used.has(`slot-${k}`)) k++
  const slot: ViewportSlot = { id: `slot-${k}`, seriesIdx, instanceIdx, ...(studyId ? { studyId } : {}) }
  return { slots: [...slots, slot], activeId: slot.id }
}

/**
 * Compare (Telerad shortcut for what RadiAnt does by hand: Ctrl+click a prior series): current | prior side by
 * side. The first current panel stays on the left; the prior series goes on the right.
 */
export function compareSlots(slots: ViewportSlot[], currentSeriesCount: number, priorId: string, priorSeriesIdx: number, priorInstanceIdx: number): ViewportSlot[] {
  const left = slots.find((s) => !s.studyId) ?? buildSlots('1x1', currentSeriesCount)[0]
  const rightId = left.id === 'slot-1' ? 'slot-0' : 'slot-1'
  return [{ ...left }, { id: rightId, studyId: priorId, seriesIdx: priorSeriesIdx, instanceIdx: priorInstanceIdx }]
}

/** Compare off: the prior leaves the rail, so its panels close (at least one panel stays). */
export function dropStudySlots(slots: ViewportSlot[], currentSeriesCount: number): ViewportSlot[] {
  const rest = slots.filter((s) => !s.studyId)
  return rest.length ? rest : buildSlots('1x1', currentSeriesCount)
}

/** Series dragged from the rail: which study and which series. */
export function encodeSeriesDrag(studyId: string | undefined, seriesIdx: number): string {
  return `${studyId ?? ''}|${seriesIdx}`
}

export function decodeSeriesDrag(data: string): { studyId?: string; seriesIdx: number } | null {
  const m = /^([^|]*)\|(\d+)$/.exec(data)
  if (!m) return null
  return { ...(m[1] ? { studyId: m[1] } : {}), seriesIdx: Number(m[2]) }
}

/** Rail order as RadiAnt: older study first (undated last). */
export function railStudyOrder<T extends { study: { studyDate: string | null } }>(studies: T[]): T[] {
  const t = (d: T) => (d.study.studyDate ? new Date(d.study.studyDate).getTime() : Infinity)
  return [...studies].sort((a, b) => t(a) - t(b))
}

/** RadiAnt study block line: "CT: 3 series" (one entry per modality). */
export function studySeriesSummary(series: { modality: string | null }[]): string {
  const counts = new Map<string, number>()
  for (const s of series) {
    const m = (s.modality ?? '').trim() || 'OT'
    counts.set(m, (counts.get(m) ?? 0) + 1)
  }
  return [...counts].map(([m, n]) => `${m}: ${n} series`).join(', ')
}

/**
 * Split series (RadiAnt Ctrl+F5): part 1 replaces the active panel where it is, the other parts are added after
 * the last panel (Telerad stops at AUTO_PANELS), and the last part is active. One part: the panel keeps the whole
 * series (or part) and only moves to `start(0)`. `start(k)` = image of part k to show.
 */
export function splitSlot(
  slots: ViewportSlot[],
  activeId: string,
  parts: number[][],
  start: (k: number) => number,
): { slots: ViewportSlot[]; activeId: string } | null {
  const i = slots.findIndex((s) => s.id === activeId)
  if (i < 0 || !parts.length) return null
  const base = slots[i]
  const { part: _p, wl: _w, ...plain } = base
  void _p; void _w
  if (parts.length === 1) {
    const { wl: _w1, ...same } = base
    void _w1
    return { slots: slots.map((s, k) => (k === i ? { ...same, instanceIdx: start(0) } : s)), activeId }
  }
  const used = new Set(slots.map((s) => s.id))
  const freshId = () => {
    let k = 0
    while (used.has(`slot-${k}`)) k++
    used.add(`slot-${k}`)
    return `slot-${k}`
  }
  const next = slots.map((s, k) => (k === i ? { ...plain, part: parts[0], instanceIdx: start(0) } : s))
  const room = AUTO_PANELS - next.length
  const extra = parts.slice(1, 1 + Math.max(0, room)).map((part, k): ViewportSlot => ({
    ...plain, id: freshId(), part, instanceIdx: start(k + 1),
  }))
  const all = [...next, ...extra]
  return { slots: all, activeId: extra.length ? extra[extra.length - 1].id : base.id }
}
