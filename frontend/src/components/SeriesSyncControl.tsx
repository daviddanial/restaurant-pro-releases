import { useRef, useState } from 'react'
import { PopupMenu, type MenuEntry } from './PopupMenu'
import { syncModeLabel, type SyncMode, type SyncOptions } from '../seriesSync'

type Props = {
  /** Mode as RadiAnt shows it ([Disabled] with one pane or nothing linkable). */
  shownMode: SyncMode
  options: SyncOptions
  /** One pane: the whole control is greyed (RadiAnt). */
  blocked: boolean
  onCycle: () => void
  onToggleOption: (key: keyof SyncOptions) => void
}

/** Chain icon: closed for Auto/Manual, broken for Disabled (drawn here; the icon pack has one sync icon). */
function ChainIcon({ broken }: { broken: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {broken ? (
        <>
          <path d="m18.84 12.25 1.72-1.71a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="m5.17 11.75-1.71 1.71a5 5 0 0 0 7.07 7.07l1.71-1.71" />
          <path d="M8 2v3M2 8h3M16 19v3M19 16h3" />
        </>
      ) : (
        <>
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </>
      )}
    </svg>
  )
}

/**
 * RadiAnt toolbar button "Toggle series synchronization (F5)": click cycles the mode, ▾ opens
 * the menu with the mode in brackets and the three options (text and greying as RadiAnt 2026.1).
 */
export function SeriesSyncControl({ shownMode, options, blocked, onCycle, onToggleOption }: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number; keyboard: boolean } | null>(null)
  const caretRef = useRef<HTMLButtonElement | null>(null)
  const optionsOff = blocked || shownMode === 'disabled'

  const items: MenuEntry[] = [
    {
      kind: 'item',
      id: 'sync-mode',
      label: syncModeLabel(shownMode),
      shortcut: 'F5',
      disabled: blocked,
      title: blocked ? 'Needs two or more panels' : undefined,
      onSelect: onCycle,
    },
    { kind: 'separator' },
    {
      kind: 'item',
      id: 'sync-slice',
      label: 'Synchronize slice position',
      checked: !optionsOff && options.slice, // RadiAnt hides the ticks while Disabled
      // Manual always follows the slice (RadiAnt greys this entry in Manual).
      disabled: optionsOff || shownMode === 'manual',
      onSelect: () => onToggleOption('slice'),
    },
    {
      kind: 'item',
      id: 'sync-zoom',
      label: 'Synchronize zoom & pan',
      checked: !optionsOff && options.zoomPan, // RadiAnt hides the ticks while Disabled
      disabled: optionsOff,
      onSelect: () => onToggleOption('zoomPan'),
    },
    {
      kind: 'item',
      id: 'sync-window',
      label: 'Synchronize window settings',
      checked: !optionsOff && options.window, // RadiAnt hides the ticks while Disabled
      disabled: optionsOff,
      onSelect: () => onToggleOption('window'),
    },
  ]

  const badge = shownMode === 'auto' ? 'A' : shownMode === 'manual' ? 'M' : null
  return (
    <div className="sync-control" role="group" aria-label="Series synchronization">
      <button
        type="button"
        className={`btn secondary sync-btn sync-${shownMode}`}
        title="Toggle series synchronization (F5)"
        aria-label={`Toggle series synchronization (F5), now ${shownMode}`}
        disabled={blocked}
        onClick={onCycle}
      >
        <ChainIcon broken={shownMode === 'disabled'} />
        {badge && <span className={`sync-badge sync-badge-${shownMode}`} aria-hidden>{badge}</span>}
      </button>
      <button
        ref={caretRef}
        type="button"
        className={`btn secondary tool-caret ${menu ? 'open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(menu)}
        aria-label="Series synchronization options"
        title="Series synchronization options"
        onClick={(e) => {
          if (menu) { setMenu(null); return }
          const r = e.currentTarget.getBoundingClientRect()
          setMenu({ x: r.left, y: r.bottom + 2, keyboard: e.detail === 0 })
        }}
      >
        ▾
      </button>
      {menu && (
        <PopupMenu
          items={items}
          x={menu.x}
          y={menu.y}
          label="Series synchronization"
          focusFirst={menu.keyboard}
          trigger={caretRef.current}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  )
}
