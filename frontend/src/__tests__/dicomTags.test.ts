import { describe, expect, it } from 'vitest'
import dicomParser from 'dicom-parser'
import {
  type Dictionary,
  type ParsedDataSet,
  buildTagRows,
  filterRows,
  hexPreview,
  orderPinned,
  rawFileName,
  g17,
  rowText,
} from '../dicomTags'

// ------------------------------------------------------------------ fixture: explicit VR little endian Part-10

const LONG_VR = new Set(['OB', 'OW', 'SQ', 'UN', 'UT'])
const bytes = (...n: number[]) => n
const u16 = (v: number) => [v & 0xff, (v >> 8) & 0xff]
const u32 = (v: number) => [v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff]
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
const pad = (v: number[], padByte = 0x20) => (v.length % 2 ? [...v, padByte] : v)
const tag = (g: number, e: number) => [...u16(g), ...u16(e)]

function el(g: number, e: number, vr: string, value: number[], undefinedLength = false): number[] {
  const len = undefinedLength ? 0xffffffff : value.length
  const head = LONG_VR.has(vr) ? [...ascii(vr), 0, 0, ...u32(len)] : [...ascii(vr), ...u16(len)]
  return [...tag(g, e), ...head, ...value]
}
const str = (g: number, e: number, vr: string, s: string) => el(g, e, vr, pad(ascii(s), vr === 'UI' ? 0 : 0x20))
const item = (content: number[]) => [...tag(0xfffe, 0xe000), ...u32(0xffffffff), ...content, ...tag(0xfffe, 0xe00d), ...u32(0)]
const seqEnd = () => [...tag(0xfffe, 0xe0dd), ...u32(0)]

function part10(dataset: number[], ts = '1.2.840.10008.1.2.1'): Uint8Array {
  const metaBody = [
    ...el(0x0002, 0x0001, 'OB', bytes(0x00, 0x01)),
    ...str(0x0002, 0x0010, 'UI', ts),
  ]
  const meta = [...el(0x0002, 0x0000, 'UL', u32(metaBody.length)), ...metaBody]
  return new Uint8Array([...new Array(128).fill(0), ...ascii('DICM'), ...meta, ...dataset])
}

const LONG_TEXT = 'x'.repeat(600)
const pixels = Array.from({ length: 64 }, (_, i) => i)
const file = part10([
  ...str(0x0008, 0x0005, 'CS', 'ISO_IR 100'),
  ...str(0x0008, 0x0008, 'CS', 'ORIGINAL\\PRIMARY\\AXIAL'),
  ...el(0x0008, 0x0090, 'PN', []),
  ...el(0x0008, 0x1140, 'SQ', [
    ...item(str(0x0008, 0x1150, 'UI', '1.2.840.10008.5.1.4.1.1.2')),
    ...item(str(0x0008, 0x1155, 'UI', '1.2.3.4')),
    ...seqEnd(),
  ], true),
  ...str(0x0010, 0x0010, 'PN', 'TEST^DOCTOR'),
  ...str(0x0018, 0x0060, 'DS', '120'),
  ...el(0x0028, 0x0010, 'US', u16(512)),
  ...el(0x0028, 0x1050, 'DS', pad(ascii('40\\400'))),
  ...el(0x0029, 0x0010, 'LO', pad(ascii('TELERAD TEST'))),
  ...el(0x0029, 0x1001, 'LO', pad(ascii('abc'))),
  ...el(0x0032, 0x4000, 'LT', pad(ascii(LONG_TEXT))),
  ...el(0x0018, 0x9087, 'FD', [0, 0, 0, 0, 0, 0, 0xf0, 0x3f]),
  ...el(0x7fe0, 0x0010, 'OW', pixels),
])

const dict: Dictionary = {
  e: {
    '00020000': ['File Meta Information Group Length', 'UL', 'FileMetaInformationGroupLength'],
    '00020001': ['File Meta Information Version', 'OB', 'FileMetaInformationVersion'],
    '00020010': ['Transfer Syntax UID', 'UI', 'TransferSyntaxUID'],
    '00080008': ['Image Type', 'CS', 'ImageType'],
    '00080090': ["Referring Physician's Name", 'PN', 'ReferringPhysicianName'],
    '00081140': ['Referenced Image Sequence', 'SQ', 'ReferencedImageSequence'],
    '00081150': ['Referenced SOP Class UID', 'UI', 'ReferencedSOPClassUID'],
    '00180060': ['KVP', 'DS', 'KVP'],
    '00280010': ['Rows', 'US', 'Rows'],
    '7FE00010': ['Pixel Data', 'OB', 'PixelData'],
    '60xx3000': ['Overlay Data', 'OB', 'OverlayData'],
  },
  ts: { '1.2.840.10008.1.2.1': 'Explicit VR Little Endian' },
}

const parse = (b: Uint8Array) => dicomParser.parseDicom(b) as unknown as ParsedDataSet
const rows = buildTagRows(parse(file), dict)
const byTag = (t: string) => rows.find((r) => r.tag === t)!

describe('buildTagRows', () => {
  it('lists the file meta group first, in file order', () => {
    expect(rows.slice(0, 3).map((r) => r.tag)).toEqual(['(0002,0000)', '(0002,0001)', '(0002,0010)'])
    expect(rows[3].tag).toBe('(0008,0005)')
  })

  it('shows the transfer syntax as Name [UID] and other UIDs bare', () => {
    expect(byTag('(0002,0010)').value).toBe('Explicit VR Little Endian [1.2.840.10008.1.2.1]')
    expect(byTag('(0008,1150)').value).toBe('1.2.840.10008.5.1.4.1.1.2')
  })

  it('joins multi-values with \\ and counts VM', () => {
    expect(byTag('(0008,0008)')).toMatchObject({ value: 'ORIGINAL\\PRIMARY\\AXIAL', vm: 3, vr: 'CS', length: 22 })
    expect(byTag('(0028,1050)')).toMatchObject({ value: '40\\400', vm: 2 })
    expect(byTag('(0008,0090)')).toMatchObject({ value: '', vm: 0, length: 0, description: "Referring Physician's Name" })
    expect(byTag('(0010,0010)').value).toBe('TEST^DOCTOR')
  })

  it('reads binary numbers and bytes like RadiAnt', () => {
    expect(byTag('(0028,0010)')).toMatchObject({ value: '512', vm: 1, length: 2 })
    expect(byTag('(0018,9087)')).toMatchObject({ value: '1', vm: 1, length: 8 })
    expect(byTag('(0002,0001)')).toMatchObject({ value: '00 01', vm: 1, length: 2 })
    const px = byTag('(7FE0,0010)')
    expect(px.value).toBe(`${pixels.slice(0, 32).map((n) => n.toString(16).toUpperCase().padStart(2, '0')).join(' ')}...`)
    expect(px).toMatchObject({ vr: 'OW', length: 64, description: 'Pixel Data' })
  })

  it('nests sequences with Item / Item Delimitation / Sequence Delimitation rows', () => {
    const i = rows.findIndex((r) => r.tag === '(0008,1140)')
    expect(rows.slice(i, i + 8).map((r) => [r.depth, r.tag, r.vm, r.length, r.description])).toEqual([
      [0, '(0008,1140)', 0, 0, 'Referenced Image Sequence'],
      [1, '(FFFE,E000)', 1, 'Undefined', 'Item'],
      [2, '(0008,1150)', 1, 26, 'Referenced SOP Class UID'],
      [1, '(FFFE,E00D)', 0, 0, 'Item Delimitation Item'],
      [1, '(FFFE,E000)', 1, 'Undefined', 'Item'],
      [2, '(0008,1155)', 1, 8, ''],
      [1, '(FFFE,E00D)', 0, 0, 'Item Delimitation Item'],
      [0, '(FFFE,E0DD)', 0, 0, 'Sequence Delimitation Item'],
    ])
  })

  it('names private creators and leaves private data unnamed', () => {
    expect(byTag('(0029,0010)')).toMatchObject({ description: 'Private Creator', value: 'TELERAD TEST' })
    expect(byTag('(0029,1001)')).toMatchObject({ description: '', value: 'abc' })
  })

  it('keeps long text whole (the column cuts it)', () => {
    expect(byTag('(0032,4000)').value).toBe(LONG_TEXT)
  })

  it('works without a dictionary (names empty)', () => {
    const bare = buildTagRows(parse(file), null)
    expect(bare.find((r) => r.tag === '(0018,0060)')).toMatchObject({ vr: 'DS', description: '', value: '120' })
  })

  it('reads an implicit VR file using the dictionary VR', () => {
    const implicit = (g: number, e: number, v: number[]) => [...tag(g, e), ...u32(v.length), ...v]
    const f = part10([
      ...implicit(0x0018, 0x0060, pad(ascii('120'))),
      ...implicit(0x0028, 0x0010, u16(256)),
    ], '1.2.840.10008.1.2')
    const r = buildTagRows(parse(f), dict)
    expect(r.find((x) => x.tag === '(0018,0060)')).toMatchObject({ vr: 'DS', value: '120' })
    expect(r.find((x) => x.tag === '(0028,0010)')).toMatchObject({ vr: 'US', value: '256' })
  })

  it('lists compressed pixel data as offset table + fragment items', () => {
    const frag = Array.from({ length: 40 }, () => 0xff)
    const f = part10([
      ...tag(0x7fe0, 0x0010), ...ascii('OB'), 0, 0, ...u32(0xffffffff),
      ...tag(0xfffe, 0xe000), ...u32(0),
      ...tag(0xfffe, 0xe000), ...u32(frag.length), ...frag,
      ...seqEnd(),
    ], '1.2.840.10008.1.2.4.80')
    const r = buildTagRows(parse(f), dict)
    const i = r.findIndex((x) => x.tag === '(7FE0,0010)')
    expect(r.slice(i).map((x) => [x.depth, x.tag, x.vm, x.length])).toEqual([
      [0, '(7FE0,0010)', 0, 0],
      [1, '(FFFE,E000)', 0, 0],
      [1, '(FFFE,E000)', 1, 40],
      [0, '(FFFE,E0DD)', 0, 0],
    ])
    expect(r[i + 2].value).toBe(`${Array(32).fill('FF').join(' ')}...`)
  })
})

describe('rowText (Copy selected item)', () => {
  it('matches RadiAnt dcmdump style', () => {
    expect(rowText(byTag('(0002,0000)'))).toBe(`(0002,0000) UL ${'42'.padEnd(47)}   # 1, 4 File Meta Information Group Length`)
    expect(rowText(byTag('(0002,0010)'))).toBe('(0002,0010) UI Explicit VR Little Endian [1.2.840.10008.1.2.1]   # 1, 20 Transfer Syntax UID')
    const item = rows.find((r) => r.kind === 'item')!
    expect(rowText(item)).toBe(`   (FFFE,E000)  ${''.padEnd(47)}   # 1, Undefined Item`)
    expect(rowText(rows.find((r) => r.kind === 'seqEnd')!)).toBe(`(FFFE,E0DD)  ${''.padEnd(47)}   # 0, 0 Sequence Delimitation Item`)
  })
})

describe('g17 (FD values as RadiAnt prints them)', () => {
  it('matches printf %.17g', () => {
    expect(g17(0.6)).toBe('0.59999999999999998')
    expect(g17(38.4)).toBe('38.399999999999999')
    expect(g17(-139.147)).toBe('-139.14699999999999')
    expect(g17(1581.175)).toBe('1581.175')
    expect(g17(3.770930989583333)).toBe('3.7709309895833329')
    expect(g17(1)).toBe('1')
    expect(g17(0.5)).toBe('0.5')
    expect(g17(1e-7)).toBe('9.9999999999999995e-08')
    expect(g17(1e20)).toBe('1e+20')
  })
  it('pads a 48-character value with three spaces like RadiAnt', () => {
    const r = { ...byTag('(0018,0060)'), value: 'CT ABDOMEN WITH AND WITHOUT CONTRAST (TRIPHASIC)', vr: 'LO', vm: 1, length: 48, description: 'X' }
    expect(rowText(r)).toBe('(0018,0060) LO CT ABDOMEN WITH AND WITHOUT CONTRAST (TRIPHASIC)   # 1, 48 X')
  })
})

describe('filterRows (Find text...)', () => {
  it('is case-insensitive over tag, description and value; rows match on their own', () => {
    expect(filterRows(rows, 'kvp').map((r) => r.tag)).toEqual(['(0018,0060)'])
    expect(filterRows(rows, 'KVP')).toHaveLength(1)
    expect(filterRows(rows, '0018,0060')).toHaveLength(1)
    expect(filterRows(rows, '(0018,0060)')).toHaveLength(1)
    expect(filterRows(rows, '120').map((r) => r.tag)).toContain('(0018,0060)')
    expect(filterRows(rows, 'referenced sop').map((r) => [r.depth, r.tag])).toEqual([[2, '(0008,1150)']])
    expect(filterRows(rows, '  ')).toBe(rows)
  })
})

describe('pins and raw', () => {
  it('lists pinned top-level tags first in pin order', () => {
    const out = orderPinned(rows, ['00180060', '00280010', 'FFFFFFFF'])
    expect(out.slice(0, 2).map((r) => r.tag)).toEqual(['(0018,0060)', '(0028,0010)'])
    expect(out).toHaveLength(rows.length)
  })
  it('names the raw file after the keyword', () => {
    expect(rawFileName(byTag('(0018,0060)'))).toBe('KVP.bin')
    expect(rawFileName(byTag('(0029,1001)'))).toBe('00291001.bin')
  })
  it('hex preview stops at 32 bytes', () => {
    expect(hexPreview(new Uint8Array([0xab, 1]), 0, 2)).toBe('AB 01')
    expect(hexPreview(new Uint8Array(40), 0, 40).split(' ')).toHaveLength(32)
  })
})
