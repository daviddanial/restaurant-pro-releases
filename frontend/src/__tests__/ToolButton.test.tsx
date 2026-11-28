import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { ToolButton, useToolbarLabels } from '../components/ToolButton'
import { IconPan, IconZoom } from '../icons'

function LabelsToggle() {
  const [on, set] = useToolbarLabels()
  return <button type="button" onClick={() => set(!on)}>toggle</button>
}

describe('ToolButton (RadiAnt toolbar button)', () => {
  afterEach(() => localStorage.clear())

  it('accessible name and tooltip are "Name (key)"; active tool has aria-pressed', () => {
    const onClick = vi.fn()
    render(<ToolButton icon={IconPan} label="Pan image" shortcut="M" pressed onClick={onClick} />)
    const btn = screen.getByRole('button', { name: 'Pan image (M)' })
    expect(btn).toHaveAttribute('title', 'Pan image (M)')
    expect(btn).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(btn)
    expect(onClick).toHaveBeenCalled()
  })

  it('▾ opens its menu; the icon still runs the tool', () => {
    const onClick = vi.fn()
    const onSelect = vi.fn()
    render(
      <ToolButton
        icon={IconZoom}
        label="Zoom image"
        shortcut="Z"
        onClick={onClick}
        menu={() => [{ kind: 'item', id: 'z100', label: '100%', shortcut: 'Ctrl+1', onSelect }]}
        menuLabel="Zoom"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Zoom' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /100%/ }))
    expect(onSelect).toHaveBeenCalled()
    expect(onClick).not.toHaveBeenCalled()
  })

  it('drag tools: right-click / middle-click assign that button, without the browser menu', () => {
    const onAssign = vi.fn()
    const onClick = vi.fn()
    render(<ToolButton icon={IconPan} label="Pan image" shortcut="M" onClick={onClick} onAssign={onAssign} glyphSlots={['right', 'band2']} srExtra="Mouse: right, Shift+left" />)
    const btn = screen.getByRole('button', { name: 'Pan image (M). Mouse: right, Shift+left' })
    fireEvent.mouseDown(btn, { button: 2 })
    expect(onAssign).toHaveBeenCalledWith('right')
    fireEvent.mouseDown(btn, { button: 1 })
    expect(onAssign).toHaveBeenCalledWith('middle')
    const ctx = new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
    btn.dispatchEvent(ctx)
    expect(ctx.defaultPrevented).toBe(true)
    expect(onClick).not.toHaveBeenCalled()
    expect(btn.querySelector('.mouse-glyph')).not.toBeNull()
  })

  it('icons only by default; "Show button labels" adds the names', () => {
    render(<><ToolButton icon={IconPan} label="Pan image" shortLabel="Pan" shortcut="M" /><LabelsToggle /></>)
    expect(screen.queryByText('Pan')).toBeNull()
    act(() => { fireEvent.click(screen.getByText('toggle')) })
    expect(screen.getByText('Pan')).toBeInTheDocument()
  })
})
