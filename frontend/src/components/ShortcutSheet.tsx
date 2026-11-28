import { useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { holdViewerKeys } from './PopupMenu'
import {
  PLANNED_SHORTCUTS,
  VIEWER_SHORTCUTS,
  comboText,
  type Shortcut,
  type ShortcutGroup,
} from '../viewerShortcuts'

const GROUP_ORDER: ShortcutGroup[] = [
  'Tools',
  'Images and series',
  'Zoom',
  'Transformations',
  'Image window',
  'Image',
  'Edit measurements',
  'Annotations',
  'Print and help',
]

/** Keys shown for a command: RadiAnt key first, then any Telerad extras (deduplicated, no numpad twins). */
export function shortcutKeys(s: Shortcut): string[] {
  const out: string[] = []
  for (const c of s.combos) {
    if (c.code.startsWith('Numpad')) continue
    // Shift+= / Shift+- are the same physical + / - keys on most layouts; listing them confuses.
    if (c.shift && !c.ctrl && !c.alt && (c.code === 'Equal' || c.code === 'Minus')) continue
    const t = comboText(c)
    if (!out.includes(t)) out.push(t)
  }
  return out
}

/**
 * Keyboard shortcuts cheat sheet (F1 / ?), generated from viewerShortcuts.ts so it always matches
 * what the keys really do. RadiAnt keys for features still to come are listed separately.
 */
export function ShortcutSheet({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    const release = holdViewerKeys()
    const prev = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'F1') {
        e.preventDefault()
        e.stopPropagation()
        onCloseRef.current()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      release()
      window.removeEventListener('keydown', onKey, true)
      if (prev && document.contains(prev)) prev.focus({ preventScroll: true })
    }
  }, [])

  const groups = useMemo(() => GROUP_ORDER.map((g) => ({
    group: g,
    rows: VIEWER_SHORTCUTS.filter((s) => s.group === g),
  })), [])

  return createPortal(
    <div className="shortcut-sheet-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="shortcut-sheet" role="dialog" aria-modal="true" aria-labelledby="shortcut-sheet-title">
        <header>
          <h2 id="shortcut-sheet-title">Keyboard shortcuts</h2>
          <p className="muted">Same keys as RadiAnt DICOM Viewer. <span className="shortcut-tag">Telerad</span> = Telerad only.</p>
          <button ref={closeRef} type="button" className="btn secondary" onClick={onClose}>Close</button>
        </header>
        <div className="shortcut-sheet-grid">
          {groups.map(({ group, rows }) => (
            <section key={group}>
              <h3>{group}</h3>
              <table>
                <tbody>
                  {rows.map((s) => {
                    const keys = shortcutKeys(s)
                    return (
                      <tr key={s.id} className={s.pending ? 'planned' : undefined}>
                        <td>
                          {s.label}
                          {s.telerad && <span className="shortcut-tag">Telerad</span>}
                          {s.pending && <span className="muted"> (coming)</span>}
                        </td>
                        <td className="shortcut-keys">
                          {keys.length === 0 ? <span className="muted">menu</span> : keys.map((t) => <kbd key={t}>{t}</kbd>)}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>
          ))}
          {PLANNED_SHORTCUTS.length > 0 && <section>
            <h3>Coming (RadiAnt keys, not active yet)</h3>
            <table>
              <tbody>
                {PLANNED_SHORTCUTS.map((p) => (
                  <tr key={p.keys} className="planned">
                    <td>{p.label}</td>
                    <td className="shortcut-keys"><kbd>{p.keys}</kbd></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>}
        </div>
      </div>
    </div>,
    document.body,
  )
}
