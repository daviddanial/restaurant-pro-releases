import { describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { PopupMenu, isPopupMenuOpen, type MenuEntry } from '../components/PopupMenu'

function items(onCopy = vi.fn(), onDelete = vi.fn()): MenuEntry[] {
  return [
    { kind: 'item', id: 'len', label: 'Length', shortcut: 'L', onSelect: vi.fn() },
    { kind: 'separator' },
    {
      kind: 'submenu',
      id: 'edit',
      label: 'Edit measurements',
      items: [
        { kind: 'item', id: 'copy', label: 'Copy selected', shortcut: 'Ctrl+C', disabled: true, title: 'later', onSelect: onCopy },
        { kind: 'separator' },
        { kind: 'item', id: 'del', label: 'Delete all in current image', shortcut: 'Ctrl+Del', onSelect: onDelete },
      ],
    },
  ]
}

describe('PopupMenu', () => {
  it('shows entries with shortcuts; greyed entries stay visible and do nothing', async () => {
    const onCopy = vi.fn()
    const onClose = vi.fn()
    render(<PopupMenu items={items(onCopy)} x={10} y={10} label="Measurements and tools" onClose={onClose} />)
    expect(screen.getByRole('menuitem', { name: /Length/ })).toHaveTextContent('L')
    fireEvent.click(screen.getByRole('menuitem', { name: /Edit measurements/ }))
    const copy = await screen.findByRole('menuitem', { name: /Copy selected/ })
    expect(copy).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(copy)
    expect(onCopy).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })

  it('keyboard: ↓ to the submenu, → opens it, ↓ skips the separator, Enter runs and closes', async () => {
    const onDelete = vi.fn()
    const onClose = vi.fn()
    render(<PopupMenu items={items(vi.fn(), onDelete)} x={0} y={0} label="m" onClose={onClose} focusFirst />)
    const root = screen.getAllByRole('menu')[0]
    fireEvent.keyDown(root, { key: 'ArrowDown' })
    fireEvent.keyDown(root, { key: 'ArrowRight' })
    const sub = (await screen.findAllByRole('menu'))[1]
    fireEvent.keyDown(sub, { key: 'ArrowDown' }) // copy → (separator skipped) → delete
    fireEvent.keyDown(sub, { key: 'Enter' })
    expect(onDelete).toHaveBeenCalledTimes(1)
    expect(onClose).toHaveBeenCalled()
  })

  it('Esc closes; viewer shortcuts stand down while open', () => {
    const onClose = vi.fn()
    const { unmount } = render(<PopupMenu items={items()} x={0} y={0} label="m" onClose={onClose} focusFirst />)
    expect(isPopupMenuOpen()).toBe(true)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
    unmount()
    expect(isPopupMenuOpen()).toBe(false)
  })

  it('closes on a click outside, but not on its trigger button', async () => {
    const onClose = vi.fn()
    const trigger = document.createElement('button')
    document.body.appendChild(trigger)
    render(<PopupMenu items={items()} x={0} y={0} label="m" onClose={onClose} trigger={trigger} />)
    await act(() => new Promise((r) => setTimeout(r, 1)))
    fireEvent.mouseDown(trigger)
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.mouseDown(document.body)
    expect(onClose).toHaveBeenCalledTimes(1)
    trigger.remove()
  })
})
