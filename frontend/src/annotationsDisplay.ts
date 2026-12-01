import { useSyncExternalStore } from 'react'

/**
 * RadiAnt Annotations ▾ toggles, global for the viewer (every pane) and kept for the user's browser:
 *  - annotations (F12): the text overlay of the panes (W/L, zoom, image counter…)
 *  - hidePatient (Shift+F12): patient identifiers shown as *** (RadiAnt: name, ID, sex, institution)
 *  - hideMeasurements (Alt+F12): measurements not drawn; the tools keep working
 *  - crossRef (Ctrl+F12): cross reference lines (RadiAnt: on by default)
 */
export type AnnotationsDisplay = { annotations: boolean; hidePatient: boolean; hideMeasurements: boolean; crossRef: boolean }

const KEY = 'telerad.annotationsDisplay'
const DEFAULTS: AnnotationsDisplay = { annotations: true, hidePatient: false, hideMeasurements: false, crossRef: true }

let state: AnnotationsDisplay | null = null
const listeners = new Set<() => void>()

export function getAnnotationsDisplay(): AnnotationsDisplay {
  if (!state) {
    try {
      const raw = JSON.parse(window.localStorage.getItem(KEY) || '{}') as Partial<AnnotationsDisplay>
      state = {
        annotations: typeof raw.annotations === 'boolean' ? raw.annotations : DEFAULTS.annotations,
        hidePatient: typeof raw.hidePatient === 'boolean' ? raw.hidePatient : DEFAULTS.hidePatient,
        hideMeasurements: typeof raw.hideMeasurements === 'boolean' ? raw.hideMeasurements : DEFAULTS.hideMeasurements,
        crossRef: typeof raw.crossRef === 'boolean' ? raw.crossRef : DEFAULTS.crossRef,
      }
    } catch {
      state = { ...DEFAULTS }
    }
  }
  return state
}

export function setAnnotationsDisplay(patch: Partial<AnnotationsDisplay>) {
  state = { ...getAnnotationsDisplay(), ...patch }
  try { window.localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* storage blocked */ }
  for (const l of listeners) l()
}

export function toggleAnnotationsDisplay(k: keyof AnnotationsDisplay) {
  setAnnotationsDisplay({ [k]: !getAnnotationsDisplay()[k] })
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => { listeners.delete(l) }
}

export function useAnnotationsDisplay(): AnnotationsDisplay {
  return useSyncExternalStore(subscribe, getAnnotationsDisplay, getAnnotationsDisplay)
}

/** What a patient identifier shows while Hide patient data is on (RadiAnt). */
export const MASK = '***'

/** Test helper. */
export function _resetAnnotationsDisplayForTests() {
  state = null
  listeners.clear()
}
