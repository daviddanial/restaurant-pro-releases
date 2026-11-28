import { describe, expect, it } from 'vitest'
import {
  type TicPoint,
  dicomDateTime,
  fmtPct,
  fmtTm,
  fmtVal,
  formatTicTime,
  headerText,
  ticChart,
  ticRows,
} from '../timeIntensity'
import type { ParsedDataSet } from '../dicomTags'

const point = (seriesNumber: string, time: number | null, mean: number): TicPoint => ({
  imageId: `img-${seriesNumber}`, mean, imageNumber: 1, snapshot: null,
  seriesNumber, seriesDescription: `S${seriesNumber}`, modality: 'CT', patient: 'ANON^P04 ANON-0004', time, timeText: '',
})

describe('time-intensity values (RadiAnt P04: NC −821.29 → Delay −620.16, 465 s)', () => {
  const nc = point('2', dicomDateTime('20260315', '111046.750000'), -821.29)
  const delay = point('10', dicomDateTime('20260315', '111831.750000'), -620.16)

  it('orders by time and gives Tm / Val / % like RadiAnt', () => {
    const rows = ticRows([delay, nc])
    expect(rows.map((r) => r.point.seriesNumber)).toEqual(['2', '10'])
    expect(rows.map((r) => fmtTm(r.seconds))).toEqual(['0s', '465s'])
    expect(rows.map((r) => fmtVal(r.point.mean))).toEqual(['-821.3', '-620.2'])
    expect(rows.map((r) => fmtPct(r.percent))).toEqual(['0.0%', '-24.5%'])
  })

  it('formats the picker time', () => {
    expect(formatTicTime(dicomDateTime('20260315', '111046.75'))).toBe('3/15/2026 11:10:46 AM')
    expect(formatTicTime(dicomDateTime('20260315', '000501'))).toBe('3/15/2026 12:05:01 AM')
    expect(formatTicTime(dicomDateTime('20260315', '1305'))).toBe('3/15/2026 1:05:00 PM')
    expect(formatTicTime(null)).toBe('')
    expect(dicomDateTime('', '1200')).toBeNull()
  })

  it('puts 0 % at the top when values fall, the first point at the left', () => {
    const c = ticChart(ticRows([nc, delay]), 400, 200)
    expect(c.zeroY).toBe(0)
    expect(c.points[0]).toEqual({ x: 0, y: 0 })
    expect(c.points[1]).toEqual({ x: 400, y: 200 })
  })

  it('keeps points without a time at 0 s, after timed ones', () => {
    const rows = ticRows([point('5', null, 10), nc])
    expect(rows.map((r) => [r.point.seriesNumber, r.seconds])).toEqual([['2', 0], ['5', 0]])
  })
})

describe('headerText', () => {
  it('reads and trims a text element', () => {
    const bytes = new Uint8Array([...'CT '].map((c) => c.charCodeAt(0)))
    const ds = { byteArray: bytes, elements: { x00080060: { tag: 'x00080060', length: 3, dataOffset: 0 } } } as ParsedDataSet
    expect(headerText(ds, '00080060')).toBe('CT')
    expect(headerText(ds, '00200011')).toBe('')
  })
})
