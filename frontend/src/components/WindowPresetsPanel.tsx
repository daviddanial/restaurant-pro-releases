import { FormEvent, useEffect, useState } from 'react'
import { api } from '../api'
import type { TenantDto } from '../types'
import { PRESET_KEYS, type UserPreset } from '../wlPresets'
import { hospitalPresetsChanged } from '../wlPresetStore'

type Row = { modality: string; name: string; center: string; width: string; key: string }
type ServerPreset = { id: string; modality: string; name: string; center: number; width: number; key: number | null }

const MODALITIES = ['CT', 'MR', 'CR', 'DX', 'MG', 'US', 'PT', 'NM', 'XA', 'OT']
const empty = (): Row => ({ modality: 'CT', name: '', center: '', width: '', key: '' })
const toRow = (p: ServerPreset): Row => ({ modality: p.modality, name: p.name, center: String(p.center), width: String(p.width), key: p.key == null ? '' : String(p.key) })

/**
 * Card 5.5: a hospital's window presets, entered by a Telerad admin once the hospital's radiologists agreed on the
 * values. They show on that hospital's studies in the W/L ▾ menu and keys 2–9 (a radiologist's own preset on the same
 * key wins), read-only for everyone else.
 */
export function WindowPresetsPanel({ tenants }: { tenants: TenantDto[] }) {
  const [tenantId, setTenantId] = useState('')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!tenantId && tenants[0]) setTenantId(tenants[0].id)
  }, [tenants, tenantId])

  useEffect(() => {
    if (!tenantId) return
    setMessage(null)
    setError(null)
    setRows(null)
    api<{ presets: ServerPreset[] }>(`/api/admin/hospitals/${tenantId}/wl-presets`)
      .then((r) => setRows(r.presets.map(toRow)))
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to load'))
  }, [tenantId])

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs && rs.map((r, n) => (n === i ? { ...r, ...patch } : r)))

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!rows) return
    setError(null)
    setMessage(null)
    const body = rows.filter((r) => r.name.trim()).map((r) => ({
      modality: r.modality, name: r.name.trim(), center: Number(r.center), width: Number(r.width), key: r.key ? Number(r.key) : null,
    }))
    try {
      const saved = await api<{ hospitalName: string; presets: ServerPreset[] }>(`/api/admin/hospitals/${tenantId}/wl-presets`, {
        method: 'PUT',
        body: JSON.stringify(body),
      })
      setRows(saved.presets.map(toRow))
      const asUser: UserPreset[] = saved.presets.map((p) => ({ id: p.id, modality: p.modality, name: p.name, center: p.center, width: p.width, key: p.key }))
      hospitalPresetsChanged(tenantId, asUser, saved.hospitalName)
      setMessage(`Saved ${saved.presets.length} window preset${saved.presets.length === 1 ? '' : 's'}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed')
    }
  }

  return (
    <div className="panel preset-editor">
      <h2>Window presets</h2>
      <p className="muted">
        A hospital's W/L presets, shown on its studies in the window menu and on keys 2–9. A radiologist's own preset on
        the same key wins. Enter them once the hospital's radiologists agreed on the values.
      </p>
      {error && <div className="error">{error}</div>}
      {message && <div className="success">{message}</div>}
      <div className="field">
        <label htmlFor="wlp-tenant">Hospital</label>
        <select id="wlp-tenant" value={tenantId} onChange={(e) => setTenantId(e.target.value)}>
          {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>
      {rows && (
        <form onSubmit={save}>
          <table className="table">
            <thead><tr><th>Modality</th><th>Name</th><th>WL</th><th>WW</th><th>Key</th><th /></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <td>
                    <select aria-label="Modality" value={r.modality} onChange={(e) => set(i, { modality: e.target.value })}>
                      {(MODALITIES.includes(r.modality) ? MODALITIES : [r.modality, ...MODALITIES]).map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </td>
                  <td><input aria-label="Name" value={r.name} maxLength={64} onChange={(e) => set(i, { name: e.target.value })} /></td>
                  <td><input aria-label="Window level" type="number" step="any" value={r.center} onChange={(e) => set(i, { center: e.target.value })} /></td>
                  <td><input aria-label="Window width" type="number" step="any" min="0" value={r.width} onChange={(e) => set(i, { width: e.target.value })} /></td>
                  <td>
                    <select aria-label="Shortcut key" value={r.key} onChange={(e) => set(i, { key: e.target.value })}>
                      <option value="">—</option>
                      {PRESET_KEYS.map((k) => <option key={k} value={String(k)}>{k}</option>)}
                    </select>
                  </td>
                  <td><button type="button" className="btn secondary" aria-label="Remove preset" onClick={() => setRows((rs) => rs && rs.filter((_, n) => n !== i))}>Remove</button></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={6} className="muted">No presets for this hospital yet.</td></tr>}
            </tbody>
          </table>
          <div className="preset-editor-actions">
            <button type="button" className="btn secondary" onClick={() => setRows((rs) => [...(rs ?? []), empty()])}>Add preset</button>
            <button type="submit" className="btn">Save</button>
          </div>
        </form>
      )}
    </div>
  )
}
