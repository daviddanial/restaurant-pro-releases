import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react'
import { PopupMenu, type MenuEntry } from './PopupMenu'
import { MouseGlyph } from '../icons/MouseGlyph'
import type { Slot } from '../mouseBindings'

type IconComponent = ComponentType<{ size?: number }>

// ------------------------------------------------------------------ "Show labels" (Telerad option)

const LABELS_KEY = 'telerad.toolbarLabels'
const LABELS_EVENT = 'telerad:toolbar-labels'

function readLabels(): boolean {
  try { return window.localStorage.getItem(LABELS_KEY) === '1' } catch { return false }
}

/** Icons only by default (RadiAnt); a menu option shows the names under the icons. */
export function useToolbarLabels(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(readLabels)
  useEffect(() => {
    const sync = () => setOn(readLabels())
    window.addEventListener(LABELS_EVENT, sync)
    return () => window.removeEventListener(LABELS_EVENT, sync)
  }, [])
  const set = (next: boolean) => {
    try { window.localStorage.setItem(LABELS_KEY, next ? '1' : '0') } catch { /* blocked */ }
    window.dispatchEvent(new Event(LABELS_EVENT))
  }
  return [on, set]
}

type Props = {
  icon: IconComponent
  /** RadiAnt tooltip name, e.g. "Pan image". */
  label: string
  /** Key text shown in the tooltip, e.g. "M" → "Pan image (M)". */
  shortcut?: string
  /** Short text shown under the icon when labels are on (defaults to the label). */
  shortLabel?: string
  /** Active tool / on state: highlighted frame, aria-pressed. Undefined = not a toggle. */
  pressed?: boolean
  disabled?: boolean
  title?: string
  onClick?: () => void
  /** ▾ next to the button (RadiAnt drop-down). */
  menu?: () => MenuEntry[]
  menuLabel?: string
  /** Clicking the icon opens the menu too (buttons that are only a menu, e.g. Split screen). */
  iconOpensMenu?: boolean
  badge?: ReactNode
  className?: string
  /** Changes to this value open the menu (keyboard shortcut for a menu button). */
  openSignal?: number
  /** Drag tools (RadiAnt): mouse buttons this tool owns, shown as the glyph. */
  glyphSlots?: Slot[]
  /** Drag tools: middle-click / right-click on the icon gives that mouse button to the tool. */
  onAssign?: (slot: 'middle' | 'right') => void
  /** Extra screen-reader text, e.g. "Mouse: left, right". */
  srExtra?: string
}

/** One RadiAnt-style toolbar button: icon, tooltip "Name (key)", pressed frame, optional ▾ menu. */
export function ToolButton({
  icon: Icon, label, shortcut, shortLabel, pressed, disabled, title, onClick, menu, menuLabel,
  iconOpensMenu = false, badge, className = '', openSignal, glyphSlots, onAssign, srExtra,
}: Props) {
  const [labels] = useToolbarLabels()
  const [open, setOpen] = useState<{ x: number; y: number; keyboard: boolean } | null>(null)
  const groupRef = useRef<HTMLDivElement | null>(null)
  const caretRef = useRef<HTMLButtonElement | null>(null)
  const tip = title ?? (shortcut ? `${label} (${shortcut})` : label)

  const openAt = (el: HTMLElement | null, keyboard: boolean) => {
    const r = (groupRef.current ?? el)?.getBoundingClientRect()
    if (r) setOpen({ x: r.left, y: r.bottom + 2, keyboard })
  }

  const lastSignal = useRef(openSignal)
  useEffect(() => {
    if (openSignal === lastSignal.current) return
    lastSignal.current = openSignal
    if (menu) openAt(caretRef.current, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- react to the signal only
  }, [openSignal])

  return (
    <div ref={groupRef} className={`tb-group ${pressed ? 'pressed' : ''} ${className}`}>
      <button
        type="button"
        className={`tb-btn ${labels ? 'with-label' : ''}`}
        title={tip}
        aria-label={srExtra ? `${tip}. ${srExtra}` : tip}
        aria-pressed={pressed}
        disabled={disabled}
        onMouseDown={onAssign ? (e) => {
          // RadiAnt: right-click → right button, middle-click → middle button (no browser menu / autoscroll).
          if (e.button === 1 || e.button === 2) {
            e.preventDefault()
            onAssign(e.button === 1 ? 'middle' : 'right')
          }
        } : undefined}
        onContextMenu={onAssign ? (e) => e.preventDefault() : undefined}
        onAuxClick={onAssign ? (e) => e.preventDefault() : undefined}
        onClick={(e) => {
          if (iconOpensMenu && menu) {
            if (open) setOpen(null)
            else openAt(e.currentTarget, e.detail === 0)
            return
          }
          onClick?.()
        }}
      >
        <Icon size={20} />
        {glyphSlots && glyphSlots.length > 0 && <span className="tb-glyph"><MouseGlyph slots={glyphSlots} /></span>}
        {badge}
        {labels && <span className="tb-label">{shortLabel ?? label}</span>}
      </button>
      {menu && (
        <button
          ref={caretRef}
          type="button"
          className={`tb-caret ${open ? 'open' : ''}`}
          aria-haspopup="menu"
          aria-expanded={Boolean(open)}
          aria-label={menuLabel ?? `${label} options`}
          title={menuLabel ?? label}
          disabled={disabled}
          onClick={(e) => { if (open) setOpen(null); else openAt(e.currentTarget, e.detail === 0) }}
        >
          ▾
        </button>
      )}
      {open && menu && (
        <PopupMenu
          items={menu()}
          x={open.x}
          y={open.y}
          label={menuLabel ?? label}
          focusFirst={open.keyboard}
          trigger={groupRef.current}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  )
}

export function ToolbarSeparator() {
  return <span className="tb-sep" role="separator" aria-orientation="vertical" />
}
