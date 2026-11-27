import { useEffect, useState } from 'react'
import { subscribeUndoToast, undoPendingDeletes, undoToastText, type UndoToast } from '../measurementUndo'

/** "239 measurements deleted · Undo" after a bulk delete (Ctrl+Del, Ctrl+Shift+Del, Shift+Del). */
export function MeasurementUndoToast() {
  const [toast, setToast] = useState<UndoToast | null>(null)
  useEffect(() => subscribeUndoToast(setToast), [])
  if (!toast) return null
  return (
    <div className="measure-toast" role="status" aria-live="polite">
      <span>{undoToastText(toast)}</span>
      {toast.count > 0 && (
        <button type="button" className="measure-toast-undo" onClick={undoPendingDeletes}>
          Undo
        </button>
      )}
    </div>
  )
}
