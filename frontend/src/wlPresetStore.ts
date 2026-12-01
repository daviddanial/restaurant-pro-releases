/**
 * Window presets kept on the server (card 5.5), shared by every pane and window of the page.
 *  - The user's own: start from this browser's copy (instant), then the server's. The first time a user has nothing on
 *    the server, this browser's presets are sent up (nobody loses theirs). Changes go to both; when the server cannot
 *    be reached the browser copy is used as before.
 *  - The study's hospital: loaded per study (read-only; a Telerad admin edits them).
 * On the same key the user's own wins, then the hospital's, then RadiAnt's (resolvePresets).
 */
import { api } from './api'
import { loadUserPresets, saveUserPresets, type UserPreset } from './wlPresets'

/** Any change (own list loaded or saved, a hospital's list loaded): every pane rebuilds its menu. */
export const PRESETS_EVENT = 'telerad:wl-presets'
const notify = () => window.dispatchEvent(new Event(PRESETS_EVENT))

type ServerPreset = { id: string; modality: string; name: string; center: number; width: number; key: number | null }
const toUser = (p: ServerPreset): UserPreset => ({ id: p.id, modality: p.modality, name: p.name, center: p.center, width: p.width, key: p.key ?? null })
const toServer = (p: UserPreset) => ({ modality: p.modality, name: p.name, center: p.center, width: p.width, key: p.key })

let personal: UserPreset[] | null = null
let synced: Promise<void> | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
const hospital = new Map<string, { tenantId: string; hospitalName: string; presets: UserPreset[] }>()
const hospitalLoading = new Map<string, Promise<void>>()

/** The user's own presets (this browser's copy until the server answered). */
export function personalPresets(): UserPreset[] {
  if (!personal) personal = loadUserPresets()
  return personal
}

/** Load the user's own presets from the server once per page (import this browser's the first time). */
export function syncPersonal(): Promise<void> {
  if (!synced) {
    synced = (async () => {
      try {
        const r = await api<{ presets: ServerPreset[]; saved: boolean }>('/api/wl-presets/mine')
        const local = loadUserPresets()
        if (!r.saved && local.length) {
          await api('/api/wl-presets/mine', { method: 'PUT', body: JSON.stringify(local.map(toServer)) })
          personal = local
        } else {
          personal = r.presets.map(toUser)
          saveUserPresets(personal)
        }
        notify()
      } catch {
        // Offline or not signed in (share link): the browser copy stays in use.
        synced = null
      }
    })()
  }
  return synced
}

/** The user changed their presets (Custom window → Presets): keep them here, in the browser and on the server. */
export function setPersonal(next: UserPreset[]) {
  personal = next
  saveUserPresets(next)
  notify()
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    saveTimer = null
    void api('/api/wl-presets/mine', { method: 'PUT', body: JSON.stringify(next.map(toServer)) }).catch(() => {
      // Kept in the browser; the next change tries again.
    })
  }, 300)
}

/** Another tab changed the browser copy. */
export function reloadPersonalFromBrowser() {
  personal = loadUserPresets()
  notify()
}

/** The hospital presets of a study ([] until loaded, or when there are none). */
export function hospitalPresetsFor(studyId: string | null | undefined): UserPreset[] {
  return (studyId && hospital.get(studyId)?.presets) || []
}
export function hospitalNameFor(studyId: string | null | undefined): string | null {
  return (studyId && hospital.get(studyId)?.hospitalName) || null
}

export function loadHospitalPresets(studyId: string | null | undefined): Promise<void> {
  if (!studyId) return Promise.resolve()
  if (hospital.has(studyId)) return Promise.resolve()
  let p = hospitalLoading.get(studyId)
  if (!p) {
    p = api<{ tenantId: string; hospitalName: string; presets: ServerPreset[] }>(`/api/studies/${studyId}/wl-presets`)
      .then((r) => { hospital.set(studyId, { tenantId: r.tenantId, hospitalName: r.hospitalName, presets: r.presets.map(toUser) }); notify() })
      .catch(() => { /* none for this viewer (share link) */ })
      .finally(() => hospitalLoading.delete(studyId))
    hospitalLoading.set(studyId, p)
  }
  return p
}

/** Admin: after saving a hospital's presets, studies of that hospital show them at once. */
export function hospitalPresetsChanged(tenantId: string, presets: UserPreset[], hospitalName?: string) {
  for (const [studyId, h] of hospital) if (h.tenantId === tenantId) hospital.set(studyId, { ...h, presets, hospitalName: hospitalName ?? h.hospitalName })
  notify()
}

/** For tests. */
export function resetPresetStore() {
  personal = null
  synced = null
  hospital.clear()
  hospitalLoading.clear()
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null }
}
