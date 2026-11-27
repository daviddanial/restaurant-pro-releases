import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'

/**
 * Desktop-style popup menu (RadiAnt's toolbar ▾ menus and right-click menus):
 * entries with the shortcut on the right, separators, greyed entries that stay visible,
 * submenus that open on hover (150 ms), click or →, and ↑ ↓ Enter Esc ← keyboard navigation.
 * The menu flips left/up to stay on screen.
 */

export type MenuEntry =
  | {
      kind: 'item'
      id: string
      label: string
      shortcut?: string
      disabled?: boolean
      checked?: boolean
      /** Tooltip, e.g. why the entry is greyed. */
      title?: string
      /** Small "Telerad" tag for entries RadiAnt does not have. */
      telerad?: boolean
      onSelect: () => void
    }
  | { kind: 'separator' }
  | { kind: 'submenu'; id: string; label: string; disabled?: boolean; items: MenuEntry[] }

/** True while any popup menu or viewer dialog is open: viewer shortcuts stand down so Esc/Del act on it. */
let openMenuCount = 0
export const isPopupMenuOpen = () => openMenuCount > 0

/** Dialogs over the viewer (shortcut sheet…) hold the viewer keys too. Returns the release function. */
export function holdViewerKeys(): () => void {
  openMenuCount++
  let released = false
  return () => { if (!released) { released = true; openMenuCount-- } }
}

const SUBMENU_HOVER_MS = 150
const MARGIN = 4

type Anchor = { x: number; y: number; /** for submenus: left edge of the parent entry, to flip to */ altX?: number }

type ListProps = {
  items: MenuEntry[]
  anchor: Anchor
  depth: number
  label: string
  onClose: (all: boolean) => void
  focusFirst: boolean
}

function selectable(e: MenuEntry): boolean {
  return e.kind !== 'separator'
}

function MenuList({ items, anchor, depth, label, onClose, focusFirst }: ListProps) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: anchor.x, top: anchor.y })
  const [focusIdx, setFocusIdx] = useState<number>(() => (focusFirst ? items.findIndex(selectable) : -1))
  const [openSub, setOpenSub] = useState<{ idx: number; anchor: Anchor; focusFirst: boolean } | null>(null)
  const hoverTimer = useRef<number | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    let left = anchor.x
    let top = anchor.y
    if (left + r.width > window.innerWidth - MARGIN) {
      left = anchor.altX != null ? anchor.altX - r.width : window.innerWidth - MARGIN - r.width
    }
    if (top + r.height > window.innerHeight - MARGIN) top = Math.max(MARGIN, window.innerHeight - MARGIN - r.height)
    setPos({ left: Math.max(MARGIN, left), top: Math.max(MARGIN, top) })
  }, [anchor.x, anchor.y, anchor.altX])

  useEffect(() => {
    if (focusIdx >= 0) itemRefs.current[focusIdx]?.focus({ preventScroll: true })
    else ref.current?.focus({ preventScroll: true })
  }, [focusIdx])

  useEffect(() => () => { if (hoverTimer.current) window.clearTimeout(hoverTimer.current) }, [])

  const openSubmenu = useCallback((idx: number, viaKeyboard: boolean) => {
    const entry = items[idx]
    const btn = itemRefs.current[idx]
    if (!entry || entry.kind !== 'submenu' || entry.disabled || !btn) return
    const r = btn.getBoundingClientRect()
    setOpenSub({ idx, anchor: { x: r.right - 2, y: r.top - 4, altX: r.left + 2 }, focusFirst: viaKeyboard })
  }, [items])

  const activate = useCallback((idx: number, viaKeyboard: boolean) => {
    const entry = items[idx]
    if (!entry || entry.kind === 'separator' || entry.disabled) return
    if (entry.kind === 'submenu') {
      openSubmenu(idx, viaKeyboard)
      return
    }
    onClose(true)
    entry.onSelect()
  }, [items, onClose, openSubmenu])

  const move = (dir: 1 | -1) => {
    const n = items.length
    let i = focusIdx
    for (let step = 0; step < n; step++) {
      i = (i + dir + n) % n
      if (selectable(items[i])) { setFocusIdx(i); return }
    }
  }

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (openSub) return // the submenu handles keys
    let handled = true
    switch (e.key) {
      case 'ArrowDown': move(1); break
      case 'ArrowUp': move(-1); break
      case 'Home': setFocusIdx(items.findIndex(selectable)); break
      case 'End': { const rev = [...items].reverse().findIndex(selectable); setFocusIdx(items.length - 1 - rev); break }
      case 'ArrowRight': if (focusIdx >= 0) openSubmenu(focusIdx, true); break
      case 'ArrowLeft': if (depth > 0) onClose(false); else handled = false; break
      case 'Enter':
      case ' ': if (focusIdx >= 0) activate(focusIdx, true); break
      case 'Escape': onClose(depth === 0); break
      case 'Tab': onClose(true); break
      default: handled = false
    }
    if (handled) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  const sub = openSub ? items[openSub.idx] : null

  return (
    <>
      <div
        ref={ref}
        className="popup-menu"
        role="menu"
        aria-label={label}
        tabIndex={-1}
        style={{ left: pos.left, top: pos.top }}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => e.preventDefault()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        {items.map((entry, idx) => {
          if (entry.kind === 'separator') return <div key={`sep-${idx}`} className="popup-menu-sep" role="separator" />
          const isSub = entry.kind === 'submenu'
          const expanded = isSub && openSub?.idx === idx
          return (
            <button
              key={entry.id}
              ref={(el) => { itemRefs.current[idx] = el }}
              type="button"
              role="menuitem"
              className={`popup-menu-item${expanded ? ' expanded' : ''}`}
              aria-disabled={entry.disabled || undefined}
              aria-haspopup={isSub ? 'menu' : undefined}
              aria-expanded={isSub ? expanded : undefined}
              title={entry.kind === 'item' ? entry.title : undefined}
              tabIndex={focusIdx === idx ? 0 : -1}
              onMouseEnter={() => {
                setFocusIdx(idx)
                if (hoverTimer.current) window.clearTimeout(hoverTimer.current)
                hoverTimer.current = window.setTimeout(() => {
                  if (isSub) openSubmenu(idx, false)
                  else setOpenSub(null)
                }, SUBMENU_HOVER_MS)
              }}
              onClick={(e) => { e.stopPropagation(); activate(idx, e.detail === 0) }}
            >
              <span className="popup-menu-check" aria-hidden>{entry.kind === 'item' && entry.checked ? '✓' : ''}</span>
              <span className="popup-menu-label">
                {entry.label}
                {entry.kind === 'item' && entry.telerad && <span className="popup-menu-tag">Telerad</span>}
              </span>
              <span className="popup-menu-key">{entry.kind === 'item' ? entry.shortcut ?? '' : '›'}</span>
            </button>
          )
        })}
      </div>
      {sub && sub.kind === 'submenu' && openSub && (
        <MenuList
          key={sub.id}
          items={sub.items}
          anchor={openSub.anchor}
          depth={depth + 1}
          label={sub.label}
          focusFirst={openSub.focusFirst}
          onClose={(all) => {
            if (all) onClose(true)
            else { setOpenSub(null); itemRefs.current[openSub.idx]?.focus({ preventScroll: true }) }
          }}
        />
      )}
    </>
  )
}

type Props = {
  items: MenuEntry[]
  /** Viewport coordinates of the menu's top-left corner. */
  x: number
  y: number
  label: string
  onClose: () => void
  /** Keyboard-opened menus focus their first entry. */
  focusFirst?: boolean
  /** The button that toggles this menu: pressing it is not an "outside" click (it toggles). */
  trigger?: HTMLElement | null
}

export function PopupMenu({ items, x, y, label, onClose, focusFirst = false, trigger = null }: Props) {
  const triggerRef = useRef(trigger)
  triggerRef.current = trigger
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const rootRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    openMenuCount++
    const returnFocus = document.activeElement as HTMLElement | null
    const outside = (e: Event) => {
      if (e.target instanceof Node) {
        if (rootRef.current?.contains(e.target)) return
        if (triggerRef.current?.contains(e.target)) return
      }
      onCloseRef.current()
    }
    const close = () => onCloseRef.current()
    // Next tick: the click that opened the menu must not close it.
    const t = window.setTimeout(() => {
      window.addEventListener('mousedown', outside, true)
      window.addEventListener('contextmenu', outside, true)
    }, 0)
    window.addEventListener('resize', close)
    window.addEventListener('blur', close)
    return () => {
      openMenuCount--
      window.clearTimeout(t)
      window.removeEventListener('mousedown', outside, true)
      window.removeEventListener('contextmenu', outside, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('blur', close)
      if (returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true })
    }
  }, [])

  return createPortal(
    <div ref={rootRef} className="popup-menu-root">
      <MenuList
        items={items}
        anchor={{ x, y }}
        depth={0}
        label={label}
        focusFirst={focusFirst}
        onClose={() => onCloseRef.current()}
      />
    </div>,
    document.body,
  )
}
