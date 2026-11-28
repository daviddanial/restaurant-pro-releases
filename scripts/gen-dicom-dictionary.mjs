#!/usr/bin/env node
/**
 * Generates frontend/public/dicom-dictionary.json for the DICOM Tags window.
 *
 * Source: pydicom's data dictionary (MIT licence), itself generated from DICOM PS3.6 — so the names are
 * the standard's ("Referring Physician's Name", "Image Position (Patient)"), as RadiAnt shows them:
 *   https://raw.githubusercontent.com/pydicom/pydicom/main/src/pydicom/_dicom_dict.py
 *   https://raw.githubusercontent.com/pydicom/pydicom/main/src/pydicom/_uid_dict.py
 * The files are read as text (never executed).
 *
 * Usage: node scripts/gen-dicom-dictionary.mjs <_dicom_dict.py> <_uid_dict.py> [out.json]
 *
 * Output:
 *   e:  { "00080020": ["Study Date", "DA", "StudyDate"], "60xx3000": ["Overlay Data", "OB", "OverlayData"] }
 *   ts: { "1.2.840.10008.1.2.1": "Explicit VR Little Endian" }
 */
import { readFileSync, writeFileSync } from 'node:fs'

const [, , dictPy, uidPy, out = new URL('../frontend/public/dicom-dictionary.json', import.meta.url).pathname] = process.argv
if (!dictPy || !uidPy) {
  console.error('usage: node scripts/gen-dicom-dictionary.mjs <_dicom_dict.py> <_uid_dict.py> [out.json]')
  process.exit(1)
}

// A Python string literal: '...' or "..." (no escapes are used in these files except \').
const STR = String.raw`(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")`
const lit = (m, i) => (m[i] ?? m[i + 1] ?? '').replace(/\\(.)/g, '$1')

const e = {}
// 0x00080020: ('DA', '1', "Study Date", '', 'StudyDate'),   and   '60xx3000': ('OB or OW', ...)
const entry = new RegExp(String.raw`^\s*(?:0x([0-9A-Fa-f]{8})|'([0-9A-Fa-fx]{8})'):\s*\(\s*${STR},\s*${STR},\s*${STR},\s*${STR},\s*${STR}\s*\)`, 'gm')
for (const m of readFileSync(dictPy, 'utf8').matchAll(entry)) {
  const key = (m[1] ?? m[2]).toUpperCase().replace(/X/g, 'x')
  const vr = lit(m, 3).split(/\s+or\s+/)[0].trim()
  const name = lit(m, 7)
  const keyword = lit(m, 11)
  if (name && !(key in e)) e[key] = [name, vr, keyword]
}

const ts = {}
// '1.2.840.10008.1.2.1': ('Explicit VR Little Endian', 'Transfer Syntax', '', '', 'ExplicitVRLittleEndian'),
const uid = new RegExp(String.raw`^\s*'([0-9.]+)':\s*\(\s*${STR},\s*${STR}`, 'gm')
for (const m of readFileSync(uidPy, 'utf8').matchAll(uid)) {
  if (lit(m, 4) === 'Transfer Syntax') ts[m[1]] = lit(m, 2).replace(/\s*\(Retired\)$/, '')
}

if (Object.keys(e).length < 4000 || !ts['1.2.840.10008.1.2.1']) {
  console.error(`unexpected input: ${Object.keys(e).length} elements, ${Object.keys(ts).length} transfer syntaxes`)
  process.exit(1)
}
writeFileSync(out, JSON.stringify({ source: 'DICOM PS3.6 via pydicom (MIT)', e, ts }))
console.log(`${Object.keys(e).length} elements, ${Object.keys(ts).length} transfer syntaxes → ${out}`)
