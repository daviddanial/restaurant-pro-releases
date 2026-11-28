/**
 * Rows of RadiAnt's DICOM Tags window (Annotations ▾ › Show DICOM tags, Ctrl+Alt+T), built from the
 * dicom-parser DataSet the image loader already holds. Formats as RadiAnt 2026.1 shows them (P04, 2026-11-28):
 *
 *  - File order, file meta group first; sequences as the SQ row, then per item an `Item` row, the item's
 *    elements one level deeper, `Item Delimitation Item`, and after the last item
 *    `Sequence Delimitation Item` (delimiters only where the file has them: undefined lengths).
 *  - Undefined length: `0` on the SQ / Pixel Data row, `Undefined` on an Item row.
 *  - Binary values as upper-case hex bytes, first 32 bytes then `...` (`00 01`, `FF D8 FF F7 ...`).
 *  - Transfer Syntax UID as `Name [UID]`; every other UID bare.
 *  - Ctrl+C / Ctrl+Shift+C text: dcmdump style, value padded to 50, `# VM, Length Description`.
 */

export type TagRow = {
  depth: number
  /** "(0008,0020)" */
  tag: string
  /** "00080020": the key for pins and colours. */
  key: string
  vr: string
  vm: number
  length: number | 'Undefined'
  description: string
  keyword: string
  value: string
  kind: 'element' | 'item' | 'itemEnd' | 'seqEnd'
  /** The element's bytes as stored (Save RAW value); null for delimiters. */
  raw: { bytes: Uint8Array; offset: number; length: number } | null
}

export type Dictionary = {
  /** "00080020" or "60xx3000" → [name, VR, keyword] */
  e: Record<string, [string, string, string]>
  /** Transfer syntax UID → name */
  ts: Record<string, string>
}

/** Subset of dicom-parser's element / DataSet used here (kept structural for tests). */
export type ParsedElement = {
  tag: string
  vr?: string
  length: number
  dataOffset: number
  hadUndefinedLength?: boolean
  items?: ParsedItem[]
  encapsulatedPixelData?: boolean
  basicOffsetTable?: number[]
  fragments?: { position: number; length: number }[]
}
export type ParsedItem = { tag: string; length: number; dataOffset: number; hadUndefinedLength?: boolean; dataSet?: ParsedDataSet }
export type ParsedDataSet = { byteArray: Uint8Array; elements: Record<string, ParsedElement> }

const BINARY_SIZE: Record<string, number> = { US: 2, SS: 2, UL: 4, SL: 4, FL: 4, FD: 8, AT: 4, SV: 8, UV: 8 }
const BYTES_VR = new Set(['OB', 'OW', 'OF', 'OD', 'OL', 'OV', 'UN'])
const HEX_BYTES = 32
const MAX_NUMBERS = 32
const TRANSFER_SYNTAX = '00020010'

/**
 * C's printf("%.17g"), which RadiAnt uses for FD values: 0.6 → 0.59999999999999998, 1581.175 → 1581.175,
 * 1 → 1. (FL is shown the same way, widened to double — not seen in a RadiAnt file yet.)
 */
export function g17(v: number): string {
  if (!Number.isFinite(v)) return String(v)
  if (v === 0) return Object.is(v, -0) ? '-0' : '0'
  const exp = Number(v.toExponential(16).split('e')[1])
  if (exp < -4 || exp >= 17) {
    const [m, e] = v.toExponential(16).split('e')
    const n = Number(e)
    return `${m.includes('.') ? m.replace(/\.?0+$/, '') : m}e${n < 0 ? '-' : '+'}${String(Math.abs(n)).padStart(2, '0')}`
  }
  const s = v.toPrecision(17)
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s
}

const hex4 = (n: number) => n.toString(16).toUpperCase().padStart(4, '0')

export function hexPreview(bytes: Uint8Array, offset: number, length: number): string {
  const n = Math.min(length, HEX_BYTES, Math.max(0, bytes.length - offset))
  const parts: string[] = []
  for (let i = 0; i < n; i++) parts.push(bytes[offset + i].toString(16).toUpperCase().padStart(2, '0'))
  return parts.join(' ') + (length > HEX_BYTES ? '...' : '')
}

function lookup(dict: Dictionary | null, key: string): [string, string, string] | null {
  if (!dict) return null
  const hit = dict.e[key]
  if (hit) return hit
  // Repeating groups: (50xx,eeee), (60xx,eeee), (7Fxx,eeee).
  const rep = dict.e[`${key.slice(0, 2)}xx${key.slice(4)}`]
  return rep ?? null
}

function describe(dict: Dictionary | null, group: number, element: number, key: string): [string, string] {
  if (group % 2 === 1) {
    // Private: the creator element is named, the private data elements are not (RadiAnt).
    return element >= 0x10 && element <= 0xff ? ['Private Creator', 'PrivateCreator'] : ['', '']
  }
  const hit = lookup(dict, key)
  if (hit) return [hit[0], hit[2]]
  if (element === 0) return ['Group Length', 'GroupLength']
  return ['', '']
}

function decodeText(bytes: Uint8Array, offset: number, length: number, utf8: boolean): string {
  const slice = bytes.subarray(offset, offset + length)
  if (utf8) return new TextDecoder('utf-8').decode(slice)
  let s = ''
  for (let i = 0; i < slice.length; i++) s += String.fromCharCode(slice[i])
  return s
}

function readNumbers(bytes: Uint8Array, offset: number, length: number, vr: string): string {
  const size = BINARY_SIZE[vr]
  const view = new DataView(bytes.buffer, bytes.byteOffset + offset, Math.min(length, bytes.length - offset))
  const count = Math.floor(view.byteLength / size)
  const out: string[] = []
  for (let i = 0; i < Math.min(count, MAX_NUMBERS); i++) {
    const p = i * size
    switch (vr) {
      case 'US': out.push(String(view.getUint16(p, true))); break
      case 'SS': out.push(String(view.getInt16(p, true))); break
      case 'UL': out.push(String(view.getUint32(p, true))); break
      case 'SL': out.push(String(view.getInt32(p, true))); break
      case 'FL': out.push(g17(view.getFloat32(p, true))); break
      case 'FD': out.push(g17(view.getFloat64(p, true))); break
      case 'SV': out.push(String(view.getBigInt64(p, true))); break
      case 'UV': out.push(String(view.getBigUint64(p, true))); break
      case 'AT': out.push(`(${hex4(view.getUint16(p, true))},${hex4(view.getUint16(p + 2, true))})`); break
    }
  }
  return out.join('\\') + (count > MAX_NUMBERS ? '...' : '')
}

/** Table rows of one dataset (the whole Part-10 file: meta group included). */
export function buildTagRows(dataSet: ParsedDataSet, dict: Dictionary | null): TagRow[] {
  const rows: TagRow[] = []
  const charset = dataSet.elements.x00080005
  const utf8 = Boolean(charset && /192/.test(decodeText(dataSet.byteArray, charset.dataOffset, charset.length, false)))

  const itemRow = (depth: number, item: { length: number; dataOffset: number; hadUndefinedLength?: boolean }, bytes: Uint8Array, value = ''): TagRow => ({
    depth, tag: '(FFFE,E000)', key: 'FFFEE000', vr: '', keyword: 'Item', description: 'Item', kind: 'item', value,
    vm: item.hadUndefinedLength || item.length > 0 ? 1 : 0,
    length: item.hadUndefinedLength ? 'Undefined' : item.length,
    raw: item.hadUndefinedLength ? null : { bytes, offset: item.dataOffset, length: item.length },
  })
  const delimiter = (depth: number, kind: 'itemEnd' | 'seqEnd'): TagRow => ({
    depth, kind, vr: '', vm: 0, length: 0, value: '', raw: null,
    tag: kind === 'itemEnd' ? '(FFFE,E00D)' : '(FFFE,E0DD)',
    key: kind === 'itemEnd' ? 'FFFEE00D' : 'FFFEE0DD',
    description: kind === 'itemEnd' ? 'Item Delimitation Item' : 'Sequence Delimitation Item',
    keyword: kind === 'itemEnd' ? 'ItemDelimitationItem' : 'SequenceDelimitationItem',
  })

  const walk = (ds: ParsedDataSet, depth: number) => {
    const bytes = ds.byteArray
    // File order (dicom-parser adds the meta group after the dataset); its own delimiter elements are
    // replaced by the rows above.
    const elements = Object.values(ds.elements)
      .filter((el) => !el.tag.toLowerCase().startsWith('xfffe'))
      .sort((a, b) => a.dataOffset - b.dataOffset)
    for (const el of elements) {
      const key = el.tag.slice(1).toUpperCase()
      const group = parseInt(key.slice(0, 4), 16)
      const element = parseInt(key.slice(4), 16)
      const [description, keyword] = describe(dict, group, element, key)
      const vr = (el.vr || lookup(dict, key)?.[1] || (el.items ? 'SQ' : 'UN')).toUpperCase()
      const tag = `(${key.slice(0, 4)},${key.slice(4)})`
      const undefinedLength = Boolean(el.hadUndefinedLength) || el.length === 0xffffffff
      const length = undefinedLength ? 0 : el.length
      const raw = { bytes, offset: el.dataOffset, length }

      if (el.items || vr === 'SQ') {
        rows.push({ depth, tag, key, vr: 'SQ', vm: 0, length, description, keyword, value: '', kind: 'element', raw: undefinedLength ? null : raw })
        for (const item of el.items ?? []) {
          rows.push(itemRow(depth + 1, item, bytes))
          if (item.dataSet) walk(item.dataSet, depth + 2)
          if (item.hadUndefinedLength) rows.push(delimiter(depth + 1, 'itemEnd'))
        }
        if (undefinedLength) rows.push(delimiter(depth, 'seqEnd'))
        continue
      }

      if (el.encapsulatedPixelData || (key === '7FE00010' && undefinedLength)) {
        // Compressed pixel data: the offset table item, then one item per fragment (RadiAnt).
        rows.push({ depth, tag, key, vr, vm: 0, length: 0, description, keyword, value: '', kind: 'element', raw: null })
        const botLength = (el.basicOffsetTable?.length ?? 0) * 4
        rows.push(itemRow(depth + 1, { length: botLength, dataOffset: el.dataOffset + 8 }, bytes,
          botLength ? hexPreview(bytes, el.dataOffset + 8, botLength) : ''))
        for (const f of el.fragments ?? []) {
          rows.push(itemRow(depth + 1, { length: f.length, dataOffset: f.position }, bytes, hexPreview(bytes, f.position, f.length)))
        }
        rows.push(delimiter(depth, 'seqEnd'))
        continue
      }

      let value: string
      let vm: number
      if (BINARY_SIZE[vr]) {
        vm = Math.floor(length / BINARY_SIZE[vr])
        value = readNumbers(bytes, el.dataOffset, length, vr)
      } else if (BYTES_VR.has(vr)) {
        vm = length > 0 ? 1 : 0
        value = hexPreview(bytes, el.dataOffset, length)
      } else {
        const text = decodeText(bytes, el.dataOffset, length, utf8).replace(/[\0\s]+$/, '')
        const multi = !['LT', 'ST', 'UT', 'UR'].includes(vr)
        const parts = multi ? text.split('\\').map((p) => p.trim()) : [text]
        vm = text.length === 0 ? 0 : parts.length
        value = parts.join('\\')
        if (key === TRANSFER_SYNTAX && value && dict?.ts[value]) value = `${dict.ts[value]} [${value}]`
      }
      rows.push({ depth, tag, key, vr, vm, length, description, keyword, value, kind: 'element', raw })
    }
  }
  walk(dataSet, 0)
  return rows
}

/** RadiAnt's text for Copy selected item / Copy all items (dcmdump style). */
export function rowText(r: TagRow): string {
  // Value padded to 47, then always three spaces before '#' (RadiAnt, also for longer values).
  const value = `${r.value.padEnd(47)}   `
  return `${'   '.repeat(r.depth)}${r.tag} ${r.vr} ${value}# ${r.vm}, ${r.length} ${r.description}`
}

/** Find text...: case-insensitive, over tag, description and value; rows match on their own (RadiAnt). */
export function filterRows(rows: TagRow[], query: string): TagRow[] {
  const q = query.trim().toLowerCase()
  if (!q) return rows
  return rows.filter((r) => r.tag.toLowerCase().includes(q) || r.description.toLowerCase().includes(q)
    || r.value.toLowerCase().includes(q))
}

/** Pinned tags first (in pin order), then the rest in file order. Only top-level rows are pinned. */
export function orderPinned(rows: TagRow[], pins: string[]): TagRow[] {
  if (!pins.length) return rows
  const pinned: TagRow[] = []
  for (const key of pins) {
    const r = rows.find((x) => x.depth === 0 && x.kind === 'element' && x.key === key)
    if (r) pinned.push(r)
  }
  const set = new Set(pinned)
  return [...pinned, ...rows.filter((r) => !set.has(r))]
}

/** File name for Save RAW value. */
export function rawFileName(r: TagRow): string {
  return `${r.keyword || r.key}.bin`
}

// ------------------------------------------------------------------ dictionary + pins/colours

let dictPromise: Promise<Dictionary | null> | null = null

/** Loaded once, when the window first opens. */
export function loadDictionary(): Promise<Dictionary | null> {
  if (!dictPromise) {
    dictPromise = fetch(`${import.meta.env.BASE_URL}dicom-dictionary.json`)
      .then((r) => (r.ok ? (r.json() as Promise<Dictionary>) : null))
      .catch(() => null)
    void dictPromise.then((d) => { if (!d) dictPromise = null })
  }
  return dictPromise
}

export const TAG_COLORS = ['Default', 'Grey', 'Yellow', 'Orange', 'Red', 'Purple', 'Blue', 'Green'] as const
export type TagColor = (typeof TAG_COLORS)[number]

const PINS_KEY = 'telerad.dicomTags.pins'
const COLORS_KEY = 'telerad.dicomTags.colors'

function readJson<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(window.localStorage.getItem(key) || 'null') as T | null
    return v ?? fallback
  } catch {
    return fallback
  }
}
function writeJson(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage blocked */ }
}

export const loadPins = (): string[] => readJson<string[]>(PINS_KEY, []).filter((k) => typeof k === 'string')
export const storePins = (pins: string[]) => writeJson(PINS_KEY, pins)
export const loadColors = (): Record<string, TagColor> => readJson<Record<string, TagColor>>(COLORS_KEY, {})
export const storeColors = (c: Record<string, TagColor>) => writeJson(COLORS_KEY, c)
