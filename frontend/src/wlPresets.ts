/**
 * Window presets as RadiAnt DICOM Viewer 2026.1 has them (checked on P04 CT and P13 MR, 2026-11-27).
 *
 *  - Keys: 0 = Default window (the image's DICOM window, HUD "[D]"), 1 = Full dynamic (image min..max,
 *    "[F]"), 2–9 = presets of the image's modality.
 *  - CT: 2 CT Abdomen 60/400, 3 CT Angio 300/600, 4 CT Bone 300/1500, 5 CT Brain 40/80,
 *    6 CT Chest 40/400, 7 CT Lungs −400/1500 (HUD shows "[CT Brain]").
 *  - MR: [20/40] … [2560/5120] on 2–9 (HUD shows the values only, no name).
 *  - User presets (Custom window → Presets: name + shortcut 2–9) are per modality, kept on this
 *    computer; one on a built-in's key takes its place. Telerad: deleting it brings the built-in back
 *    (RadiAnt leaves the key empty).
 *  - Other modalities: Default window, Full dynamic and the user's own presets only.
 */

export type WindowValues = { center: number; width: number }

export type WindowPreset = WindowValues & {
  id: string
  name: string
  /** Number key 2–9, or null (menu only). */
  key: number | null
  builtin: boolean
  /** Show "[name]" in the HUD (RadiAnt does for CT names and user presets, not for MR's [a/b] windows). */
  showLabel: boolean
  /** Where it comes from (card 5.5): RadiAnt's list, the study's hospital, or the user's own. */
  source?: 'builtin' | 'hospital' | 'user'
}

export type UserPreset = WindowValues & {
  id: string
  /** Modality group the preset belongs to ('CT', 'MR', …). */
  modality: string
  name: string
  key: number | null
}

type Builtin = Omit<WindowPreset, 'id' | 'builtin'>

const CT: Builtin[] = [
  { name: 'CT Abdomen', center: 60, width: 400, key: 2, showLabel: true },
  { name: 'CT Angio', center: 300, width: 600, key: 3, showLabel: true },
  { name: 'CT Bone', center: 300, width: 1500, key: 4, showLabel: true },
  { name: 'CT Brain', center: 40, width: 80, key: 5, showLabel: true },
  { name: 'CT Chest', center: 40, width: 400, key: 6, showLabel: true },
  { name: 'CT Lungs', center: -400, width: 1500, key: 7, showLabel: true },
]

const MR: Builtin[] = [20, 40, 80, 160, 320, 640, 1280, 2560].map((center, i) => ({
  name: `[${center}/${center * 2}]`,
  center,
  width: center * 2,
  key: i + 2,
  showLabel: false,
}))

const BUILTINS: Record<string, Builtin[]> = { CT, MR }

/** Group a DICOM modality for presets: CT, MR, or the modality code itself (no built-ins). */
export function presetModality(modality?: string | null): string {
  const m = (modality || '').trim().toUpperCase()
  return m || 'OT'
}

export const PRESET_KEYS = [2, 3, 4, 5, 6, 7, 8, 9] as const

/**
 * The menu list for one modality: built-ins, the study's hospital presets and the user's own (card 5.5). On the same
 * number key the user's own wins, then the hospital's, then the built-in; in key order; presets without a key at the
 * end (the hospital's, then the user's).
 */
export function resolvePresets(modality: string | null | undefined, user: UserPreset[], hospital: UserPreset[] = []): WindowPreset[] {
  const group = presetModality(modality)
  const mine = user.filter((u) => u.modality === group)
  const userKeys = new Set(mine.map((u) => u.key).filter((k): k is number => k != null))
  const ours = hospital.filter((h) => h.modality === group)
  const hospitalKept = ours.filter((h) => h.key == null || !userKeys.has(h.key))
  const takenKeys = new Set([...userKeys, ...hospitalKept.map((h) => h.key).filter((k): k is number => k != null)])
  const builtins: WindowPreset[] = (BUILTINS[group] || [])
    .filter((b) => b.key == null || !takenKeys.has(b.key))
    .map((b) => ({ ...b, id: `builtin:${group}:${b.name}`, builtin: true, source: 'builtin' as const }))
  const fromHospital: WindowPreset[] = hospitalKept.map((h) => ({
    id: `hospital:${h.id}`, name: h.name, center: h.center, width: h.width, key: h.key, builtin: false, showLabel: true, source: 'hospital' as const,
  }))
  const users: WindowPreset[] = mine.map((u) => ({
    id: u.id, name: u.name, center: u.center, width: u.width, key: u.key, builtin: false, showLabel: true, source: 'user' as const,
  }))
  const keyed = [...builtins, ...fromHospital, ...users].filter((p) => p.key != null).sort((a, b) => a.key! - b.key!)
  const byName = (a: WindowPreset, b: WindowPreset) => a.name.localeCompare(b.name)
  const unkeyed = [...fromHospital.filter((p) => p.key == null).sort(byName), ...users.filter((p) => p.key == null).sort(byName)]
  return [...keyed, ...unkeyed]
}

export function presetForKey(list: WindowPreset[], key: number): WindowPreset | undefined {
  return list.find((p) => p.key === key)
}

/**
 * Full dynamic (key 1): the whole range of stored values, DICOM linear window convention
 * (RadiAnt: min −8192, max 1706 → WL −3243 WW 9899).
 */
export function fullDynamicWindow(min: number, max: number): WindowValues {
  return { center: (min + max) / 2, width: Math.max(1, max - min + 1) }
}

/** Window ↔ Min/Max as RadiAnt's Custom window shows it: WL 40 / WW 80 ↔ Minimum 0 / Maximum 80. */
export function windowToMinMax(w: WindowValues): { min: number; max: number } {
  return { min: w.center - w.width / 2, max: w.center + w.width / 2 }
}
export function minMaxToWindow(min: number, max: number): WindowValues {
  return { center: (min + max) / 2, width: max - min }
}

const close = (a: number, b: number) => Math.abs(a - b) < 0.01

/**
 * HUD text like RadiAnt: "WL: 40 WW: 80 [CT Brain]", "[D]", "[F]", then " N" when Negative.
 * The label shows only while the window still equals what the preset set (a manual drag removes it).
 */
export function windowHudText(
  w: WindowValues,
  tag: (WindowValues & { label: string | null }) | null,
  negative: boolean,
): string {
  const fmt = (v: number) => (Number.isInteger(Math.round(v * 100) / 100) ? String(Math.round(v)) : (Math.round(v * 100) / 100).toString())
  let text = `WL: ${fmt(w.center)} WW: ${fmt(w.width)}`
  if (tag?.label && close(tag.center, w.center) && close(tag.width, w.width)) text += ` [${tag.label}]`
  if (negative) text += ' N'
  return text
}

// ------------------------------------------------------------------ user presets (this browser)

const KEY = 'telerad.wlPresets'

export function loadUserPresets(): UserPreset[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) || '[]') as unknown
    if (!Array.isArray(raw)) return []
    return raw.filter((p): p is UserPreset =>
      p && typeof p === 'object' && typeof p.id === 'string' && typeof p.name === 'string' && p.name.trim() !== ''
      && typeof p.modality === 'string' && Number.isFinite(p.center) && Number.isFinite(p.width) && p.width > 0
      && (p.key == null || (Number.isInteger(p.key) && p.key >= 2 && p.key <= 9)))
  } catch {
    return []
  }
}

export function saveUserPresets(list: UserPreset[]) {
  try { window.localStorage.setItem(KEY, JSON.stringify(list)) } catch { /* storage blocked */ }
}

/**
 * Custom window → Presets → Add: create, or update the preset with the same name (same modality).
 * A key can belong to one user preset only: the previous owner loses it.
 */
export function upsertUserPreset(
  list: UserPreset[],
  input: { modality: string; name: string; center: number; width: number; key: number | null },
  newId: () => string = () => (globalThis.crypto?.randomUUID?.() ?? `p-${Date.now()}-${Math.random()}`),
): UserPreset[] {
  const modality = presetModality(input.modality)
  const name = input.name.trim()
  if (!name || !(input.width > 0) || !Number.isFinite(input.center)) return list
  const existing = list.find((p) => p.modality === modality && p.name.toLowerCase() === name.toLowerCase())
  const next = list.map((p) => (p.modality === modality && input.key != null && p.key === input.key && p !== existing
    ? { ...p, key: null } : p))
  const preset: UserPreset = { id: existing?.id ?? newId(), modality, name, center: input.center, width: input.width, key: input.key }
  return existing ? next.map((p) => (p.id === existing.id ? preset : p)) : [...next, preset]
}

export function deleteUserPreset(list: UserPreset[], id: string): UserPreset[] {
  return list.filter((p) => p.id !== id)
}

/** Chip list for views that still show preset buttons (MPR): RadiAnt presets + this browser's user presets. */
export function presetsForModality(modality?: string | null, hospital: UserPreset[] = []): { label: string; center: number; width: number }[] {
  return resolvePresets(modality, loadUserPresets(), hospital).map((p) => ({ label: p.name, center: p.center, width: p.width }))
}
