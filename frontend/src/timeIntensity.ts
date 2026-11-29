/**
 * RadiAnt "Generate time-intensity curve" (Measurements and tools ▾ › Advanced tools ›, Ctrl+Shift+E),
 * as RadiAnt 2026.1 does it (checked on P04, 2026-11-28):
 *
 *  - Needs an ellipse on the image shown in at least two panels' series; otherwise the error below.
 *  - "Time-Intensity Curve Tool" lists those series (Number · Time · Modality · Series description ·
 *    Patient), all selected; OK generates the curve.
 *  - The curve: x = seconds from the first point (acquisition times), y = % change from the first point,
 *    yellow 0 % line, green line through the points; under each point No. (series number), Tm ("465s"),
 *    Val (mean, 1 decimal), % ((v − v0) / v0 × 100, 1 decimal). Then one page per point: the image with
 *    its ellipse ("Se: 2, Im: 1").
 */

import type { ParsedDataSet } from './dicomTags'

export const TIC_ERROR = 'At least two image series with ellipse ROI are required for time-intensity curve generation.'

/** What a panel contributes: the ellipse on the image it shows. */
export type TicSource = {
  imageId: string
  mean: number
  imageNumber: number
  /** JPEG data URL of the panel (image + measurements). */
  snapshot: string | null
}

export type TicPoint = TicSource & {
  seriesNumber: string
  seriesDescription: string
  modality: string
  patient: string
  /** Acquisition date/time as epoch ms (DICOM local time read as UTC; only differences matter), or null. */
  time: number | null
  /** "3/15/2026 11:10:46 AM", or '' */
  timeText: string
}

// ------------------------------------------------------------------ header

/** A text element of the dataset, trimmed ('' when absent). */
export function headerText(ds: ParsedDataSet, tag: string): string {
  const el = ds.elements[`x${tag.toLowerCase()}`]
  if (!el || !el.length) return ''
  let s = ''
  const end = Math.min(el.dataOffset + el.length, ds.byteArray.length)
  for (let i = el.dataOffset; i < end; i++) s += String.fromCharCode(ds.byteArray[i])
  return s.replace(/[\0\s]+$/, '').trim()
}

/** DICOM DA + TM → epoch ms (as if UTC). */
export function dicomDateTime(da: string, tm: string): number | null {
  const d = /^(\d{4})(\d{2})(\d{2})$/.exec(da.trim())
  const t = /^(\d{2})(\d{2})?(\d{2})?(?:\.(\d{1,6}))?$/.exec(tm.trim().replace(/:/g, ''))
  if (!d || !t) return null
  const frac = t[4] ? Number(`0.${t[4]}`) : 0
  return Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +(t[2] ?? 0), +(t[3] ?? 0)) + Math.round(frac * 1000)
}

/** RadiAnt's list format: "3/15/2026 11:10:46 AM". */
export function formatTicTime(ms: number | null): string {
  if (ms == null) return ''
  const d = new Date(ms)
  const h = d.getUTCHours()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${h % 12 || 12}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} ${h < 12 ? 'AM' : 'PM'}`
}

/** Acquisition date/time of an image (then content, then series) as epoch ms, or null. */
export function acquisitionDateTime(ds: ParsedDataSet): number | null {
  const t = (date: string, time: string) => dicomDateTime(headerText(ds, date), headerText(ds, time))
  return t('00080022', '00080032') ?? t('00080023', '00080033') ?? t('00080021', '00080031')
}

/** Header fields of one point (acquisition time first, then content, then series time). */
export function pointFromHeader(src: TicSource, ds: ParsedDataSet): TicPoint {
  const time = acquisitionDateTime(ds)
  const name = headerText(ds, '00100010')
  const id = headerText(ds, '00100020')
  return {
    ...src,
    seriesNumber: headerText(ds, '00200011'),
    seriesDescription: headerText(ds, '0008103E'),
    modality: headerText(ds, '00080060'),
    patient: [name, id].filter(Boolean).join(' '),
    time,
    timeText: formatTicTime(time),
  }
}

// ------------------------------------------------------------------ values

export type TicRow = { point: TicPoint; seconds: number; percent: number }

/** Points in time order with Tm (s from the first) and % change from the first (RadiAnt's formula). */
export function ticRows(points: TicPoint[]): TicRow[] {
  const sorted = [...points].sort((a, b) => (a.time ?? Infinity) - (b.time ?? Infinity)
    || Number(a.seriesNumber) - Number(b.seriesNumber))
  const first = sorted[0]
  return sorted.map((point) => ({
    point,
    seconds: first?.time != null && point.time != null ? Math.round((point.time - first.time) / 1000) : 0,
    percent: first && first.mean !== 0 ? ((point.mean - first.mean) / first.mean) * 100 : 0,
  }))
}

export const fmtVal = (v: number) => v.toFixed(1)
export const fmtPct = (v: number) => `${(Math.abs(v) < 0.05 ? 0 : v).toFixed(1)}%`
export const fmtTm = (s: number) => `${s}s`

/** Chart geometry in a w×h box: points (x by seconds, y by %), and the y of the 0 % line. */
export function ticChart(rows: TicRow[], w: number, h: number) {
  const maxS = Math.max(1, ...rows.map((r) => r.seconds))
  const hi = Math.max(0, ...rows.map((r) => r.percent))
  const lo = Math.min(0, ...rows.map((r) => r.percent))
  const span = hi - lo || 1
  const y = (p: number) => ((hi - p) / span) * h
  return {
    points: rows.map((r) => ({ x: (r.seconds / maxS) * w, y: y(r.percent) })),
    zeroY: y(0),
  }
}
