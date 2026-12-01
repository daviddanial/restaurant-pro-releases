/**
 * Inside RadiAnt's 3D MPR window (RadiAnt 2026.1, P04, 2026-12-01):
 *  - Layout ▾: ✓ 2 Columns [2|1] (default) · 2 Columns [1|2] · 3 Columns · 2 Rows [2|1] · 2 Rows [1|2] · 3 Rows │
 *    Next layout F4 │ Maximize viewport Enter. The single big pane is the coronal in column layouts, the axial in
 *    row layouts: [2|1] = sagittal over axial | coronal; [1|2] = coronal | sagittal over axial; 3 Columns = sagittal |
 *    coronal | axial; 2 Rows [2|1] = sagittal | coronal over a wide axial; 2 Rows [1|2] = wide axial over sagittal |
 *    coronal; 3 Rows = sagittal / coronal / axial. F4 runs through them in that order and back.
 *  - Each pane: coloured square top-right (axial yellow, sagittal blue, coronal pink; a white dot in the active one),
 *    "MPR" top-left, "WL: 90 WW: 190 [D]" bottom-left; the other planes as lines in their colours.
 *  - Double-click a pane or Enter: that pane fills the window; again: back.
 * Telerad keeps its 3D pane (MIP / VR with the nine 3D presets) as an extra layout until the 3D VR window exists.
 */

export type MprPane = 'axial' | 'sagittal' | 'coronal' | 'fourth'
export type MprLayout = 'cols21' | 'cols12' | 'cols3' | 'rows21' | 'rows12' | 'rows3' | 'quad3d'

/** RadiAnt colours (sampled from RadiAnt 2026.1); the 3D pane is Telerad's. */
export const PANE_COLORS: Record<MprPane, string> = {
  axial: '#ffe30d',
  sagittal: '#33bbff',
  coronal: '#ff3d89',
  fourth: '#a78bfa',
}

const AREAS: Record<MprPane, string> = { axial: 'ax', sagittal: 'sag', coronal: 'cor', fourth: 'td' }

export const MPR_LAYOUTS: { id: MprLayout; label: string; telerad?: boolean; areas: string[] }[] = [
  { id: 'cols21', label: '2 Columns [2|1]', areas: ['sag cor', 'ax cor'] },
  { id: 'cols12', label: '2 Columns [1|2]', areas: ['cor sag', 'cor ax'] },
  { id: 'cols3', label: '3 Columns', areas: ['sag cor ax'] },
  { id: 'rows21', label: '2 Rows [2|1]', areas: ['sag cor', 'ax ax'] },
  { id: 'rows12', label: '2 Rows [1|2]', areas: ['ax ax', 'sag cor'] },
  { id: 'rows3', label: '3 Rows', areas: ['sag', 'cor', 'ax'] },
  { id: 'quad3d', label: '2 × 2 with 3D', telerad: true, areas: ['ax sag', 'cor td'] },
]

export const DEFAULT_MPR_LAYOUT: MprLayout = 'cols21'

/** F4: RadiAnt's six layouts in menu order, round again (from the Telerad 3D layout: the first). */
export function nextMprLayout(l: MprLayout): MprLayout {
  const radiant = MPR_LAYOUTS.filter((x) => !x.telerad).map((x) => x.id)
  const i = radiant.indexOf(l)
  return radiant[(i + 1) % radiant.length]
}

/** CSS grid for a layout (or one maximised pane) and the panes it shows. */
export function mprGrid(l: MprLayout, maximized: MprPane | null): { areas: string; columns: number; rows: number; shown: MprPane[] } {
  const rows = maximized ? [AREAS[maximized]] : MPR_LAYOUTS.find((x) => x.id === l)!.areas
  const cells = rows.map((r) => r.split(' '))
  const used = new Set(cells.flat())
  return {
    areas: rows.map((r) => `"${r}"`).join(' '),
    columns: cells[0].length,
    rows: cells.length,
    shown: (Object.keys(AREAS) as MprPane[]).filter((p) => used.has(AREAS[p])),
  }
}

export const paneArea = (p: MprPane) => AREAS[p]

/** RadiAnt overlay: "WL: 90 WW: 190 [D]" ([D] while the window is the image's own). */
export function mprWindowText(w: { center: number; width: number } | null, def: { center: number; width: number } | null): string {
  if (!w) return ''
  const c = Math.round(w.center)
  const ww = Math.round(w.width)
  const isDefault = def != null && Math.round(def.center) === c && Math.round(def.width) === ww
  return `WL: ${c} WW: ${ww}${isDefault ? ' [D]' : ''}`
}
