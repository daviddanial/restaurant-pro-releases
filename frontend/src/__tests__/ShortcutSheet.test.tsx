import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ShortcutSheet, shortcutKeys } from '../components/ShortcutSheet'
import { VIEWER_SHORTCUTS, getShortcut } from '../viewerShortcuts'
import { isPopupMenuOpen } from '../components/PopupMenu'

describe('ShortcutSheet', () => {
  it('lists every command of the shortcut table once', () => {
    render(<ShortcutSheet onClose={vi.fn()} />)
    for (const s of VIEWER_SHORTCUTS) expect(screen.getAllByText(s.label).length).toBeGreaterThan(0)
  })

  it('shows RadiAnt key first and Telerad extras, without Shift/numpad twins', () => {
    expect(shortcutKeys(getShortcut('zoom.in'))).toEqual(['Ctrl++', '+'])
    expect(shortcutKeys(getShortcut('transform.rotateCcw'))).toEqual(['Ctrl+[', '['])
    expect(shortcutKeys(getShortcut('transform.rotate180'))).toEqual([])
  })

  it('greys RadiAnt commands that are not built yet', () => {
    render(<ShortcutSheet onClose={vi.fn()} />)
    expect(screen.getByText('Duplicate in all images of the series').closest('tr')).toHaveClass('planned')
    expect(screen.getByText('Paste').closest('tr')).not.toHaveClass('planned')
    expect(screen.getByText('Delete selected').closest('tr')).not.toHaveClass('planned')
  })

  it('holds the viewer keys while open and closes on Esc', () => {
    const onClose = vi.fn()
    const { unmount } = render(<ShortcutSheet onClose={onClose} />)
    expect(isPopupMenuOpen()).toBe(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
    unmount()
    expect(isPopupMenuOpen()).toBe(false)
  })
})
