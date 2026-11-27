/**
 * How measurements look on the image, matching RadiAnt DICOM Viewer 2026.1 (checked side by side
 * on study P04, 2026-11-27):
 *
 *  - Ellipse label, 3 lines:  `Mean=65.65 SD=20.78` / `Max=157 Min=3` / `Area=6.462 cm² (2295 px)`
 *  - Length label:            `3.33 cm`
 *  - Outline green; yellow while the pointer is over it; label yellow text on a dark box,
 *    dark-red box while the measurement is selected.
 *  - Ctrl+Shift+- / Ctrl+Shift++ step the label font size (kept per browser).
 *
 * The report text (`measurementSummary`) keeps Telerad's own wording; only the on-image label changes.
 */

type Stats = Record<string, unknown> | undefined

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

/** 4 significant digits like RadiAnt (65.65, 20.78, 6.462, 1235); never exponent notation. */
export function sig4(v: number): string {
  if (v === 0) return '0'
  const s = v.toPrecision(4)
  return s.includes('e') ? String(Math.round(v)) : s
}

function pixelCount(stats: Record<string, unknown>): number | null {
  const arr = stats.statsArray
  if (!Array.isArray(arr)) return null
  const entry = arr.find((x) => x && typeof x === 'object' && (x as { name?: unknown }).name === 'count') as
    | { value?: unknown }
    | undefined
  return num(entry?.value)
}

/** Ellipse ROI label lines in RadiAnt's format. */
export function radiantEllipseLines(stats: Stats): string[] {
  if (!stats) return []
  if (stats.isEmptyArea) return ['Area: oblique plane not supported']
  const lines: string[] = []
  const mean = num(stats.mean)
  const sd = num(stats.stdDev)
  if (mean != null) lines.push(sd != null ? `Mean=${sig4(mean)} SD=${sig4(sd)}` : `Mean=${sig4(mean)}`)
  const max = num(stats.max)
  const min = num(stats.min)
  if (max != null && min != null) lines.push(`Max=${Math.round(max)} Min=${Math.round(min)}`)
  const area = num(stats.area)
  if (area != null) {
    const unit = typeof stats.areaUnit === 'string' ? stats.areaUnit : ''
    const count = pixelCount(stats)
    const px = count != null ? ` (${count} px)` : ''
    if (unit === 'mm²' || unit === 'mm2') lines.push(`Area=${sig4(area / 100)} cm²${px}`)
    else lines.push(`Area=${sig4(area)}${unit ? ` ${unit}` : ''}${px}`)
  }
  return lines
}

/** Length label in RadiAnt's format: centimetres with 2 decimals. */
export function radiantLengthLines(stats: Stats): string[] | undefined {
  const len = num(stats?.length)
  if (len == null) return undefined
  const unit = typeof stats?.unit === 'string' ? stats.unit : 'mm'
  if (unit === 'mm') return [`${(len / 10).toFixed(2)} cm`]
  return [`${len.toFixed(2)} ${unit}`]
}

/** Cornerstone `getTextLines(data, targetId)` adapters. */
export const ellipseTextLines = (data: { cachedStats?: Record<string, Stats> }, targetId: string) =>
  radiantEllipseLines(data.cachedStats?.[targetId])
export const lengthTextLines = (data: { cachedStats?: Record<string, Stats> }, targetId: string) =>
  radiantLengthLines(data.cachedStats?.[targetId])

// ------------------------------------------------------------------ colours and font size

export const FONT_SIZES = [10, 12, 14, 16, 18, 22] as const
export const DEFAULT_FONT_PX = 14
const FONT_KEY = 'telerad.measureFontPx'

/** Next size in the RadiAnt-like step list; stays at the ends. */
export function stepFontSize(current: number, direction: 1 | -1): number {
  const sizes = FONT_SIZES as readonly number[]
  let i = sizes.indexOf(current)
  if (i < 0) i = sizes.indexOf(DEFAULT_FONT_PX)
  const next = Math.min(sizes.length - 1, Math.max(0, i + direction))
  return sizes[next]
}

export function loadFontSize(): number {
  try {
    const v = Number(window.localStorage.getItem(FONT_KEY))
    return (FONT_SIZES as readonly number[]).includes(v) ? v : DEFAULT_FONT_PX
  } catch {
    return DEFAULT_FONT_PX
  }
}

export function saveFontSize(px: number) {
  try {
    window.localStorage.setItem(FONT_KEY, String(px))
  } catch {
    /* storage blocked: size still applies for this session */
  }
}

const GREEN = 'rgb(0, 220, 0)'
const YELLOW = 'rgb(255, 255, 0)'

/** Global Cornerstone annotation style (all viewports, all measurement tools). */
export function radiantToolStyle(fontPx: number): Record<string, string | boolean> {
  return {
    color: GREEN,
    colorSelected: GREEN,
    colorHighlighted: YELLOW,
    // Other users' saved measurements (read-only): Telerad keeps its muted gold.
    colorLocked: 'rgb(209, 193, 90)',
    textBoxColor: YELLOW,
    textBoxColorSelected: YELLOW,
    textBoxColorHighlighted: YELLOW,
    textBoxColorLocked: 'rgb(209, 193, 90)',
    textBoxBackground: 'rgba(48, 24, 16, 0.78)',
    textBoxBackgroundSelected: 'rgba(140, 22, 22, 0.88)',
    textBoxBackgroundHighlighted: 'rgba(48, 24, 16, 0.78)',
    textBoxFontSize: `${fontPx}px`,
  }
}
