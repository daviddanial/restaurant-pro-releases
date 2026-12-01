import { api, apiBlob } from './api'

/** Measurement saved with a study (server DTO). `data` is the viewer's own JSON. */
export interface SavedMeasurement {
  id: string
  seriesInstanceUid: string
  sopInstanceUid: string
  frameNumber: number
  toolName: string
  data: string
  summary: string | null
  location: string | null
  createdBy: string
  createdByName: string | null
  mine: boolean
  createdAt: string
  updatedAt: string
  /** Copies made together (Duplicate in all images) share it. */
  groupId?: string | null
}

export interface KeyImage {
  id: string
  seriesInstanceUid: string
  sopInstanceUid: string
  frameNumber: number
  windowCenter: number | null
  windowWidth: number | null
  location: string | null
  createdBy: string
  createdByName: string | null
  mine: boolean
  createdAt: string
  hasSnapshot: boolean
}

export interface KeyImageRequest {
  seriesInstanceUid: string
  sopInstanceUid: string
  frameNumber: number
  windowCenter: number | null
  windowWidth: number | null
  location: string
  snapshotDataUrl: string | null
}

// ------------------------------------------------------------------ API

/**
 * Per-study cache of saved measurements, kept in sync with this session's saves and deletes,
 * so viewports re-entering a series (or several panes) do not refetch or resurrect deleted ones.
 */
const measurementCache = new Map<string, Promise<Map<string, SavedMeasurement>>>()

export function loadMeasurements(studyId: string): Promise<Map<string, SavedMeasurement>> {
  let p = measurementCache.get(studyId)
  if (!p) {
    p = api<SavedMeasurement[]>(`/api/studies/${studyId}/measurements`)
      .then((rows) => new Map(rows.map((m) => [m.id, m])))
    p.catch(() => measurementCache.delete(studyId))
    measurementCache.set(studyId, p)
  }
  return p
}

/**
 * Requests for one measurement run one after another (Bug 02). Two panes showing the same series both
 * save a new measurement; sent together, both found no row on the server and one failed (HTTP 500).
 * A delete right after a save must also wait, or the save could land after it and bring it back.
 */
const measurementQueue = new Map<string, Promise<unknown>>()

function inOrder<T>(key: string, run: () => Promise<T>): Promise<T> {
  const prev = measurementQueue.get(key) ?? Promise.resolve()
  const next = prev.catch(() => undefined).then(run)
  measurementQueue.set(key, next)
  const done = () => { if (measurementQueue.get(key) === next) measurementQueue.delete(key) }
  next.then(done, done)
  return next
}

export type MeasurementBody = {
  seriesInstanceUid: string
  sopInstanceUid: string
  frameNumber: number
  toolName: string
  data: string
  summary: string | null
  location: string
  groupId?: string | null
}

export function saveMeasurement(studyId: string, id: string, body: MeasurementBody): Promise<SavedMeasurement> {
  return inOrder(`${studyId}/${id}`, () => queued(studyId, { kind: 'save', id, body }) as Promise<SavedMeasurement>)
}

export function deleteMeasurement(studyId: string, id: string): Promise<void> {
  return inOrder(`${studyId}/${id}`, () => queued(studyId, { kind: 'delete', id }) as Promise<void>)
}

// ------------------------------------------------------------------ batching (card "measurement batch")

/**
 * Saves and deletes that come together (Duplicate in all images: 239 copies at once; deleting many) go to the server
 * in one request: each operation still waits for the previous one of the same measurement (above), then joins a short
 * window; one operation alone uses the single-measurement request as before, several go in POST …/measurements/batch
 * (one transaction on the server, at most BATCH_MAX per request).
 */
export const BATCH_WINDOW_MS = 25
export const BATCH_MAX = 2000

type Op = { kind: 'save'; id: string; body: MeasurementBody } | { kind: 'delete'; id: string }
type Waiting = { op: Op; resolve: (v: unknown) => void; reject: (e: unknown) => void }
const pending = new Map<string, Waiting[]>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()

function queued(studyId: string, op: Op): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const list = pending.get(studyId) ?? []
    list.push({ op, resolve, reject })
    pending.set(studyId, list)
    if (!timers.has(studyId)) timers.set(studyId, setTimeout(() => { void flush(studyId) }, BATCH_WINDOW_MS))
  })
}

async function flush(studyId: string) {
  timers.delete(studyId)
  const list = pending.get(studyId) ?? []
  pending.delete(studyId)
  if (!list.length) return
  if (list.length === 1) {
    const w = list[0]
    try { w.resolve(await sendOne(studyId, w.op)) } catch (e) { w.reject(e) }
    return
  }
  for (let i = 0; i < list.length; i += BATCH_MAX) {
    const part = list.slice(i, i + BATCH_MAX)
    try {
      const saved = await sendBatch(studyId, part.map((w) => w.op))
      for (const w of part) w.resolve(w.op.kind === 'save' ? saved.get(w.op.id) : undefined)
    } catch (e) {
      for (const w of part) w.reject(e)
    }
  }
}

async function sendOne(studyId: string, op: Op): Promise<SavedMeasurement | undefined> {
  const cache = measurementCache.get(studyId)
  if (op.kind === 'save') {
    const saved = await api<SavedMeasurement>(`/api/studies/${studyId}/measurements/${op.id}`, {
      method: 'PUT',
      body: JSON.stringify(op.body),
    })
    if (cache) (await cache).set(saved.id, saved)
    return saved
  }
  // keepalive: a delete committed while the page unloads (Undo window closing) still completes.
  await api(`/api/studies/${studyId}/measurements/${op.id}`, { method: 'DELETE', keepalive: true })
  if (cache) (await cache).delete(op.id)
  return undefined
}

/** The request body of a batch (exported for tests). */
export function batchBody(ops: Op[]): { upserts: (MeasurementBody & { id: string })[]; deletes: string[] } {
  return {
    upserts: ops.flatMap((o) => (o.kind === 'save' ? [{ id: o.id, ...o.body }] : [])),
    deletes: ops.flatMap((o) => (o.kind === 'delete' ? [o.id] : [])),
  }
}

async function sendBatch(studyId: string, ops: Op[]): Promise<Map<string, SavedMeasurement>> {
  const body = JSON.stringify(batchBody(ops))
  // keepalive only fits small bodies (browsers allow 64 KB): a large delete batch is sent normally.
  const res = await api<{ saved: SavedMeasurement[]; deleted: number }>(`/api/studies/${studyId}/measurements/batch`, {
    method: 'POST',
    body,
    keepalive: body.length < 60_000,
  })
  const saved = new Map(res.saved.map((m) => [m.id, m]))
  const cache = measurementCache.get(studyId)
  if (cache) {
    const map = await cache
    for (const m of res.saved) map.set(m.id, m)
    for (const o of ops) if (o.kind === 'delete') map.delete(o.id)
  }
  return saved
}

/** Delete a group of copies (Duplicate in all images) in one request. */
export async function deleteMeasurementGroup(studyId: string, groupId: string): Promise<number> {
  const r = await api<{ deleted: number }>(`/api/studies/${studyId}/measurements?groupId=${encodeURIComponent(groupId)}`, { method: 'DELETE' })
  const cache = measurementCache.get(studyId)
  if (cache) {
    const map = await cache
    for (const [id, m] of map) if (m.groupId === groupId) map.delete(id)
  }
  return r.deleted
}

/**
 * Take measurements out of the session cache (deleted on screen, server delete pending Undo),
 * so other panes and series changes do not draw them again. Returns the rows for `restore…`.
 */
export async function evictCachedMeasurements(studyId: string, ids: string[]): Promise<SavedMeasurement[]> {
  const cache = measurementCache.get(studyId)
  if (!cache) return []
  const map = await cache.catch(() => null)
  if (!map) return []
  const rows: SavedMeasurement[] = []
  for (const id of ids) {
    const row = map.get(id)
    if (row) { rows.push(row); map.delete(id) }
  }
  return rows
}

/** Undo of `evictCachedMeasurements`. */
export async function restoreCachedMeasurements(studyId: string, rows: SavedMeasurement[]): Promise<void> {
  const cache = measurementCache.get(studyId)
  if (!cache || rows.length === 0) return
  const map = await cache.catch(() => null)
  if (map) for (const row of rows) map.set(row.id, row)
}

/** Fresh list (report editor): bypasses and refreshes the cache. */
export async function fetchMeasurements(studyId: string): Promise<SavedMeasurement[]> {
  measurementCache.delete(studyId)
  return [...(await loadMeasurements(studyId)).values()]
}

export const listKeyImages = (studyId: string) => api<KeyImage[]>(`/api/studies/${studyId}/key-images`)

export const addKeyImage = (studyId: string, body: KeyImageRequest) =>
  api<KeyImage>(`/api/studies/${studyId}/key-images`, { method: 'POST', body: JSON.stringify(body) })

export const deleteKeyImage = (studyId: string, id: string) =>
  api<void>(`/api/studies/${studyId}/key-images/${id}`, { method: 'DELETE' })

export const keyImageBlob = (studyId: string, id: string) => apiBlob(`/api/studies/${studyId}/key-images/${id}/image`)

// ------------------------------------------------------------------ pure helpers

type Stats = Record<string, unknown>

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const unitLabel = (u: unknown) => (typeof u === 'string' && u.trim() && u !== 'raw' ? ` ${u.trim()}` : '')
const fmt = (v: number, digits: number) => v.toFixed(digits)

/**
 * Human-readable value of a measurement, from the tool's cached statistics.
 * Returns null when the statistics are not computed yet.
 */
export function measurementSummary(toolName: string, cachedStats: Record<string, Stats> | undefined): string | null {
  const s = cachedStats ? Object.values(cachedStats).find((v) => v && typeof v === 'object') : undefined
  if (!s) return null
  switch (toolName) {
    case 'Length': {
      const len = num(s.length)
      return len == null ? null : `Length ${fmt(len, 1)}${unitLabel(s.unit ?? 'mm')}`
    }
    case 'Angle': {
      const a = num(s.angle)
      return a == null ? null : `Angle ${fmt(a, 1)}°`
    }
    case 'CobbAngle': {
      const a = num(s.angle)
      return a == null ? null : `Cobb angle ${fmt(a, 1)}°`
    }
    case 'EllipticalROI': {
      const area = num(s.area)
      const mean = num(s.mean)
      if (area == null) return null
      const u = unitLabel(s.modalityUnit)
      const parts = [`Ellipse area ${fmt(area, area >= 100 ? 0 : 1)}${unitLabel(s.areaUnit ?? 'mm²')}`]
      if (mean != null) parts.push(`mean ${fmt(mean, 1)}${u}`)
      const sd = num(s.stdDev), min = num(s.min), max = num(s.max)
      if (sd != null) parts.push(`SD ${fmt(sd, 1)}`)
      if (min != null && max != null) parts.push(`min ${fmt(min, 0)} / max ${fmt(max, 0)}${u}`)
      return parts.join(', ')
    }
    case 'StackProbe':
    case 'Probe': {
      const v = num(s.value)
      if (v == null) return null
      const u = typeof s.modalityUnit === 'string' ? s.modalityUnit : ''
      return u === 'HU' ? `Density ${fmt(v, 0)} HU` : `Signal ${fmt(v, 0)}${unitLabel(u)}`
    }
    default:
      return null
  }
}

/** "Liver_NC 2.00, image 45" (and ", frame 3" for multi-frame instances). */
export function locationLabel(seriesDescription: string | null | undefined, imageNumber: number, frame: number, multiFrame: boolean) {
  const series = seriesDescription?.trim() || 'Series'
  return `${series}, image ${imageNumber}${multiFrame ? `, frame ${frame}` : ''}`
}

/** Group id stored in the measurement's own JSON (Duplicate in all images), or null. */
export function measurementGroupId(m: Pick<SavedMeasurement, 'data'>): string | null {
  try {
    const g = (JSON.parse(m.data) as { metadata?: { groupId?: unknown } }).metadata?.groupId
    return typeof g === 'string' ? g : null
  } catch {
    return null
  }
}

/**
 * Text block for the report's findings: one line per measurement, in drawing order. Copies made by
 * Duplicate in all images of the series are one line: the first copy with a value, plus how many.
 */
export function measurementsReportText(rows: SavedMeasurement[]): string {
  const sorted = [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const lines: string[] = []
  const groups = new Map<string, SavedMeasurement[]>()
  for (const m of sorted) {
    const g = measurementGroupId(m)
    if (g) {
      const list = groups.get(g)
      if (list) { list.push(m); continue }
      groups.set(g, [m])
      lines.push(`group:${g}`)
    } else if (m.summary) {
      lines.push(`- ${m.summary}${m.location ? ` (${m.location})` : ''}`)
    }
  }
  const out = lines.map((line) => {
    if (!line.startsWith('group:')) return line
    const list = groups.get(line.slice(6))!
    const first = list.find((m) => m.summary)
    if (!first) return ''
    return `- ${first.summary}${first.location ? ` (${first.location})` : ''}; copied to ${list.length - 1} other images of the series`
  }).filter(Boolean)
  return out.length ? `MEASUREMENTS:\n${out.join('\n')}` : ''
}

/** What the server stores for a measurement: everything needed to redraw it, minus the image URL. */
export function serializeAnnotation(ann: {
  metadata: Record<string, unknown>
  data: { handles?: unknown; label?: unknown }
}): string {
  const { referencedImageId: _drop, ...metadata } = ann.metadata
  void _drop
  return JSON.stringify({ metadata, data: { handles: ann.data.handles, label: ann.data.label ?? '' } })
}
