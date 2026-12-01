/**
 * RadiAnt "Open multiple series" (F4, Split screen ▾), as RadiAnt 2026.1 does it (checked on P04, 2026-11-30):
 *
 *  - Lists every series of the open studies (older study first, then series order): Number · Time (series
 *    date/time) · Modality · Series description · Patient. Nothing is selected when it opens.
 *  - Click selects one row, Ctrl+click toggles, Shift+click selects a range; a double-click opens only that row.
 *  - "Find text..." keeps the rows whose text (any column, any case) contains it.
 *  - OK: one panel per selected series in list order (not click order), in the smallest grid (1 → 1×1,
 *    2 → 1×2, 3 → three side by side, 4 → 2×2, 5 → 3 + 2, 6 → 3×2); the last panel is active. The whole layout
 *    is replaced. OK with nothing selected, Cancel and Esc change nothing.
 */

import { AUTO_PANELS, layoutForCount, type LayoutMode, type ViewportSlot } from './viewportLayout'

export type OpenSeriesRow = {
  /** A prior's id; absent = the current study. */
  studyId?: string
  seriesIdx: number
  number: string
  time: string
  modality: string
  description: string
  patient: string
}

export const rowKey = (r: { studyId?: string; seriesIdx: number }) => `${r.studyId ?? ''}|${r.seriesIdx}`

/** Rows whose text contains `text` (any column, any case). */
export function filterRows<T extends OpenSeriesRow>(rows: T[], text: string): T[] {
  const q = text.trim().toLowerCase()
  if (!q) return rows
  return rows.filter((r) => [r.number, r.time, r.modality, r.description, r.patient].some((v) => v.toLowerCase().includes(q)))
}

export type Selection = { keys: Set<string>; anchor: string | null }

/** List-control selection: click = only this row, Ctrl = toggle, Shift = range from the anchor (visible rows). */
export function selectRow(sel: Selection, visible: string[], key: string, mods: { ctrl: boolean; shift: boolean }): Selection {
  if (mods.shift && sel.anchor && visible.includes(sel.anchor)) {
    const a = visible.indexOf(sel.anchor)
    const b = visible.indexOf(key)
    const range = visible.slice(Math.min(a, b), Math.max(a, b) + 1)
    const keys = mods.ctrl ? new Set([...sel.keys, ...range]) : new Set(range)
    return { keys, anchor: sel.anchor }
  }
  if (mods.ctrl) {
    const keys = new Set(sel.keys)
    if (keys.has(key)) keys.delete(key)
    else keys.add(key)
    return { keys, anchor: key }
  }
  return { keys: new Set([key]), anchor: key }
}

/**
 * Panels for the chosen series (list order). A series already open in a panel keeps its image there
 * (RadiAnt reopened Liver_Art at image 51). Telerad opens at most AUTO_PANELS (6); RadiAnt goes further.
 */
export function slotsForSeries(
  chosen: { studyId?: string; seriesIdx: number }[],
  existing: ViewportSlot[],
): { slots: ViewportSlot[]; activeId: string; layout: LayoutMode } | null {
  const take = chosen.slice(0, AUTO_PANELS)
  if (!take.length) return null
  const slots = take.map((c, i): ViewportSlot => {
    const open = existing.find((s) => !s.part && (s.studyId ?? '') === (c.studyId ?? '') && s.seriesIdx === c.seriesIdx)
    return { id: `slot-${i}`, ...(c.studyId ? { studyId: c.studyId } : {}), seriesIdx: c.seriesIdx, instanceIdx: open?.instanceIdx ?? 0 }
  })
  return { slots, activeId: slots[slots.length - 1].id, layout: layoutForCount(slots.length) }
}
