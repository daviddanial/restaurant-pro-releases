/**
 * '1x3' = three side by side, '3+2' = three on top and two (wider) below, '3x2' = three by two: what RadiAnt
 * uses for 3, 5 and 6 panels when panels are opened (Ctrl+click) or closed.
 */
export type LayoutMode = '1x1' | '1x2' | '1x3' | '2x2' | '3+2' | '3x2'

/** Panels Telerad opens at most (RadiAnt goes to 5 × 5; more needs the shared rendering engine). */
export const MAX_PANELS = 6

export type ViewportSlot = {
  id: string
  /** Index into the current study's series list (ignored when role is prior). */
  seriesIdx: number
  instanceIdx: number
  /** One-off window/level to apply (jump to a key image); `key` changes per request. */
  wl?: { center: number; width: number; key: string }
}

export const LAYOUT_OPTIONS: { id: LayoutMode; label: string; title: string }[] = [
  { id: '1x1', label: '1×1', title: 'Single viewport' },
  { id: '1x2', label: '1×2', title: 'Two viewports side by side' },
  { id: '2x2', label: '2×2', title: 'Four viewports' },
]

export function slotCount(layout: LayoutMode): number {
  if (layout === '1x2') return 2
  if (layout === '1x3') return 3
  if (layout === '2x2') return 4
  if (layout === '3+2') return 5
  if (layout === '3x2') return 6
  return 1
}

export function layoutClassName(layout: LayoutMode): string {
  if (layout === '1x2') return 'layout-1x2'
  if (layout === '1x3') return 'layout-1x3'
  if (layout === '2x2') return 'layout-2x2'
  if (layout === '3+2') return 'layout-3p2'
  if (layout === '3x2') return 'layout-3x2'
  return 'layout-1x1'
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
    return {
      id: prev?.id ?? freshId(i),
      seriesIdx: prev ? Math.min(prev.seriesIdx, maxSeries) : fallbackSeries,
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
 * RadiAnt layout for n panels (Ctrl+click adds one, × removes one; checked on P04):
 * 1 → 1×1, 2 → side by side, 3 → three side by side, 4 → 2×2, 5 → three on top + two below, 6 → 3×2.
 */
export function layoutForCount(n: number): LayoutMode {
  if (n >= 6) return '3x2'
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
export function addSlot(slots: ViewportSlot[], seriesIdx: number): { slots: ViewportSlot[]; activeId: string } | null {
  if (slots.length >= MAX_PANELS) return null
  const used = new Set(slots.map((s) => s.id))
  let k = slots.length
  while (used.has(`slot-${k}`)) k++
  const slot = { id: `slot-${k}`, seriesIdx, instanceIdx: 0 }
  return { slots: [...slots, slot], activeId: slot.id }
}
