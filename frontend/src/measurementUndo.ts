/**
 * Bulk measurement deletes with Undo.
 *
 * RadiAnt deletes immediately with no confirmation (Ctrl+Del, Ctrl+Shift+Del, Shift+Del). Telerad
 * saves measurements with the study, so a slip would also remove them for every other reader.
 * We therefore remove them from the screen at once, show "N measurements deleted · Undo" for
 * 10 s, and only then delete them on the server. Undo puts them back without any server call.
 *
 * Panes register a delete as a batch with `commit` (server delete) and `restore` (put back on
 * screen). Several panes deleting in the same action (Shift+Del) merge into one toast.
 */

export const UNDO_WINDOW_MS = 10_000

export type DeleteBatch = {
  count: number
  /** Locked measurements (other users) that were left in place. */
  kept: number
  /** Delete on the server (called once when the undo window closes). */
  commit: () => void
  /** Put the measurements back on screen (Undo). */
  restore: () => void
}

export type UndoToast = { id: number; count: number; kept: number }

type Listener = (toast: UndoToast | null) => void

let batches: DeleteBatch[] = []
let toast: UndoToast | null = null
let timer: ReturnType<typeof setTimeout> | null = null
let mergeOpen = false
let nextId = 1
const listeners = new Set<Listener>()

function emit() {
  for (const l of listeners) l(toast)
}

function clearTimer() {
  if (timer) clearTimeout(timer)
  timer = null
}

/** Commit everything pending (server deletes) and hide the toast. */
export function commitPendingDeletes() {
  clearTimer()
  const pending = batches
  batches = []
  toast = null
  for (const b of pending) {
    try { b.commit() } catch (e) { console.warn('[telerad] measurement delete failed', e) }
  }
  emit()
}

/**
 * Register a delete. Batches registered in the same task (one key press across panes) share one
 * toast; a later, separate delete first commits the previous one (one Undo level, like a toast).
 */
export function registerDelete(batch: DeleteBatch) {
  if (batch.count === 0 && batch.kept === 0) return
  if (!mergeOpen) {
    if (batches.length) commitPendingDeletes()
    mergeOpen = true
    queueMicrotask(() => { mergeOpen = false })
    toast = { id: nextId++, count: 0, kept: 0 }
  }
  batches.push(batch)
  toast = { id: toast!.id, count: toast!.count + batch.count, kept: toast!.kept + batch.kept }
  clearTimer()
  timer = setTimeout(commitPendingDeletes, UNDO_WINDOW_MS)
  emit()
}

export function undoPendingDeletes() {
  clearTimer()
  const pending = batches
  batches = []
  toast = null
  for (const b of pending) {
    try { b.restore() } catch (e) { console.warn('[telerad] measurement restore failed', e) }
  }
  emit()
}

export function subscribeUndoToast(listener: Listener): () => void {
  listeners.add(listener)
  listener(toast)
  return () => { listeners.delete(listener) }
}

export function undoToastText(t: UndoToast): string {
  const main = t.count === 1 ? '1 measurement deleted' : `${t.count} measurements deleted`
  if (!t.kept) return main
  const kept = t.kept === 1 ? '1 by another user was kept' : `${t.kept} by other users were kept`
  return t.count ? `${main} · ${kept}` : `Nothing deleted · ${kept}`
}

if (typeof window !== 'undefined') {
  // Leaving the page commits: the user saw the toast and did not undo.
  window.addEventListener('pagehide', commitPendingDeletes)
}

/** Test helper. */
export function _resetUndoForTests() {
  clearTimer()
  batches = []
  toast = null
  mergeOpen = false
  listeners.clear()
}
