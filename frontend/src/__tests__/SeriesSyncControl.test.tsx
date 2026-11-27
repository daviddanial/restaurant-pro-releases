import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { SeriesSyncControl } from '../components/SeriesSyncControl'
import { DEFAULT_SYNC, type SyncMode } from '../seriesSync'

function open(mode: SyncMode, blocked = false) {
  const onCycle = vi.fn()
  const onToggleOption = vi.fn()
  render(
    <SeriesSyncControl shownMode={mode} options={DEFAULT_SYNC.options} blocked={blocked} onCycle={onCycle} onToggleOption={onToggleOption} />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Series synchronization options' }))
  const item = (name: RegExp) => screen.getByRole('menuitem', { name })
  return { onCycle, onToggleOption, item }
}

describe('SeriesSyncControl (RadiAnt menu)', () => {
  it('Auto: text, F5, default ticks, all options active', () => {
    const { item, onToggleOption } = open('auto')
    expect(item(/Toggle series synchronization \[Auto\]/)).toHaveTextContent('F5')
    expect(item(/Synchronize slice position/)).toHaveTextContent('✓')
    expect(item(/Synchronize zoom & pan/)).toHaveTextContent('✓')
    expect(item(/Synchronize window settings/)).not.toHaveTextContent('✓')
    fireEvent.click(item(/Synchronize window settings/))
    expect(onToggleOption).toHaveBeenCalledWith('window')
  })

  it('Manual: slice position greyed (always on), the others active', () => {
    const { item } = open('manual')
    expect(item(/\[Manual\]/)).not.toHaveAttribute('aria-disabled')
    expect(item(/Synchronize slice position/)).toHaveAttribute('aria-disabled', 'true')
    expect(item(/Synchronize zoom & pan/)).not.toHaveAttribute('aria-disabled')
  })

  it('Disabled: the three options greyed; the mode entry still cycles', () => {
    const { item, onCycle } = open('disabled')
    for (const n of [/slice position/, /zoom & pan/, /window settings/]) {
      expect(item(n)).toHaveAttribute('aria-disabled', 'true')
      expect(item(n)).not.toHaveTextContent('✓') // RadiAnt hides the ticks while Disabled
    }
    fireEvent.click(item(/\[Disabled\]/))
    expect(onCycle).toHaveBeenCalled()
  })

  it('one pane: whole control greyed', () => {
    const { item } = open('disabled', true)
    expect(item(/\[Disabled\]/)).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: /Toggle series synchronization \(F5\)/ })).toBeDisabled()
  })

  it('badge shows A / M like RadiAnt', () => {
    const { container } = render(
      <SeriesSyncControl shownMode="manual" options={DEFAULT_SYNC.options} blocked={false} onCycle={vi.fn()} onToggleOption={vi.fn()} />,
    )
    expect(container.querySelector('.sync-badge-manual')).toHaveTextContent('M')
  })
})
