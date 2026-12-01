import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { holdViewerKeys } from './PopupMenu'
import {
  PRESET_KEYS,
  deleteUserPreset,
  minMaxToWindow,
  presetModality,
  upsertUserPreset,
  windowToMinMax,
  type UserPreset,
  type WindowValues,
} from '../wlPresets'

type Props = {
  initial: WindowValues
  modality: string | null | undefined
  userPresets: UserPreset[]
  /** The study's hospital presets (card 5.5): shown read-only; a Telerad admin edits them. */
  hospitalPresets?: UserPreset[]
  hospitalName?: string | null
  /** Open with the Presets section shown ("Save current window as preset…"). */
  showPresets?: boolean
  onApply: (w: WindowValues) => void
  onPresetsChange: (next: UserPreset[]) => void
  onClose: () => void
}

const six = (v: number) => (Number.isFinite(v) ? v.toFixed(6) : '')

/**
 * RadiAnt "Custom window" (Ctrl+F11), same fields and wording as RadiAnt 2026.1:
 * Adjust WL/WW or Min/Max (WL 40 / WW 80 ↔ Minimum 0 / Maximum 80), six decimals, SUVbw greyed,
 * Presets: Name (this modality's user presets), Shortcut 2–9, a new-name field with Add, Delete.
 * OK applies the window; Cancel leaves the image as it was.
 */
export function CustomWindowDialog({ initial, modality, userPresets, hospitalPresets = [], hospitalName = null, showPresets = false, onApply, onPresetsChange, onClose }: Props) {
  const group = presetModality(modality)
  const [mode, setMode] = useState<'wlww' | 'minmax'>('wlww')
  const [a, setA] = useState(six(initial.center))
  const [b, setB] = useState(six(initial.width))
  const [presetsOpen, setPresetsOpen] = useState(showPresets)
  const [selectedId, setSelectedId] = useState('')
  const [shortcut, setShortcut] = useState<string>('')
  const [newName, setNewName] = useState('')
  const firstRef = useRef<HTMLInputElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  const mine = useMemo(() => userPresets.filter((p) => p.modality === group), [userPresets, group])
  const ours = useMemo(() => hospitalPresets.filter((p) => p.modality === group), [hospitalPresets, group])

  useEffect(() => {
    const release = holdViewerKeys()
    firstRef.current?.focus()
    firstRef.current?.select()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onCloseRef.current() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => { release(); window.removeEventListener('keydown', onKey, true) }
  }, [])

  /** Window from the fields in the current mode; null when invalid (WW must be > 0, Max > Min). */
  const values = (): WindowValues | null => {
    const x = Number(a)
    const y = Number(b)
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    const w = mode === 'wlww' ? { center: x, width: y } : minMaxToWindow(x, y)
    return w.width > 0 ? w : null
  }
  const current = values()

  const switchMode = (next: 'wlww' | 'minmax') => {
    if (next === mode) return
    const w = values()
    if (w) {
      if (next === 'minmax') { const m = windowToMinMax(w); setA(six(m.min)); setB(six(m.max)) }
      else { setA(six(w.center)); setB(six(w.width)) }
    }
    setMode(next)
  }

  const pickPreset = (id: string) => {
    setSelectedId(id)
    const p = mine.find((x) => x.id === id)
    setShortcut(p?.key != null ? String(p.key) : '')
  }

  const add = () => {
    if (!current || !newName.trim()) return
    onPresetsChange(upsertUserPreset(userPresets, {
      modality: group,
      name: newName,
      center: current.center,
      width: current.width,
      key: shortcut ? Number(shortcut) : null,
    }))
    setNewName('')
  }

  const remove = () => {
    if (!selectedId) return
    onPresetsChange(deleteUserPreset(userPresets, selectedId))
    setSelectedId('')
    setShortcut('')
  }

  const ok = () => {
    if (!current) return
    onApply(current)
    onClose()
  }

  return createPortal(
    <div className="cw-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <form
        className="cw-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cw-title"
        onSubmit={(e) => { e.preventDefault(); ok() }}
      >
        <h2 id="cw-title">Custom window</h2>
        <div className="cw-row">
          <span>Adjust</span>
          <label><input type="radio" name="cw-mode" checked={mode === 'wlww'} onChange={() => switchMode('wlww')} /> WL/WW</label>
          <label><input type="radio" name="cw-mode" checked={mode === 'minmax'} onChange={() => switchMode('minmax')} /> Min/Max</label>
        </div>
        <label className="cw-field">
          <span>{mode === 'wlww' ? 'Window level (WL)' : 'Minimum value'}</span>
          <input ref={firstRef} inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} />
        </label>
        <label className="cw-field">
          <span>{mode === 'wlww' ? 'Window width (WW)' : 'Maximum value'}</span>
          <input inputMode="decimal" value={b} onChange={(e) => setB(e.target.value)} />
        </label>
        <label className="cw-check" title="PET only (not available yet)">
          <input type="checkbox" disabled /> SUVbw (g/l) values
        </label>
        {!current && <p className="cw-error" role="alert">{mode === 'wlww' ? 'Window width must be greater than 0.' : 'Maximum must be greater than minimum.'}</p>}

        {presetsOpen && (
          <fieldset className="cw-presets">
            <legend>Presets</legend>
            <label className="cw-field">
              <span>Name</span>
              <select value={selectedId} onChange={(e) => pickPreset(e.target.value)}>
                <option value="" />
                {mine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label className="cw-field">
              <span>Shortcut</span>
              <select value={shortcut} onChange={(e) => setShortcut(e.target.value)}>
                <option value="" />
                {PRESET_KEYS.map((k) => <option key={k} value={String(k)}>{k}</option>)}
              </select>
            </label>
            <div className="cw-row">
              <input aria-label="New preset name" value={newName} onChange={(e) => setNewName(e.target.value)} />
              <button type="button" className="btn secondary" disabled={!newName.trim() || !current} onClick={add}>Add</button>
              <button type="button" className="btn secondary" disabled={!selectedId} onClick={remove}>Delete</button>
            </div>
            {ours.length > 0 && (
              <div className="cw-hospital" aria-label="Hospital presets">
                <span className="cw-hospital-title">{hospitalName ? `${hospitalName} presets` : 'Hospital presets'} <span className="muted">(read-only; your own preset on the same key wins)</span></span>
                <ul>
                  {ours.map((p) => (
                    <li key={p.id}>
                      <button type="button" className="cw-hospital-item" onClick={() => { setA(six(mode === 'wlww' ? p.center : windowToMinMax(p).min)); setB(six(mode === 'wlww' ? p.width : windowToMinMax(p).max)) }}>
                        {p.key != null ? <span className="cw-hospital-key">{p.key}</span> : null}{p.name} <span className="muted">{Math.round(p.center)} / {Math.round(p.width)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </fieldset>
        )}

        <div className="cw-actions">
          {!presetsOpen && <button type="button" className="btn secondary" onClick={() => setPresetsOpen(true)}>Presets</button>}
          <span className="cw-spacer" />
          <button type="submit" className="btn" disabled={!current}>OK</button>
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
