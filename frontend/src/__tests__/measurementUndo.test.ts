import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  UNDO_WINDOW_MS,
  _resetUndoForTests,
  registerDelete,
  subscribeUndoToast,
  undoPendingDeletes,
  undoToastText,
  type UndoToast,
} from '../measurementUndo'

const flush = () => Promise.resolve()

describe('bulk delete with Undo', () => {
  let shown: UndoToast | null
  beforeEach(() => {
    vi.useFakeTimers()
    _resetUndoForTests()
    shown = null
    subscribeUndoToast((t) => { shown = t })
  })
  afterEach(() => {
    _resetUndoForTests()
    vi.useRealTimers()
  })

  it('commits on the server only after the undo window', () => {
    const commit = vi.fn()
    registerDelete({ count: 3, kept: 0, commit, restore: vi.fn() })
    expect(shown).toMatchObject({ count: 3 })
    vi.advanceTimersByTime(UNDO_WINDOW_MS - 1)
    expect(commit).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(commit).toHaveBeenCalledTimes(1)
    expect(shown).toBeNull()
  })

  it('Undo restores and never commits', () => {
    const commit = vi.fn()
    const restore = vi.fn()
    registerDelete({ count: 2, kept: 0, commit, restore })
    undoPendingDeletes()
    vi.advanceTimersByTime(UNDO_WINDOW_MS * 2)
    expect(restore).toHaveBeenCalledTimes(1)
    expect(commit).not.toHaveBeenCalled()
  })

  it('merges panes deleting in the same key press (Shift+Del) into one toast', async () => {
    registerDelete({ count: 2, kept: 1, commit: vi.fn(), restore: vi.fn() })
    registerDelete({ count: 3, kept: 0, commit: vi.fn(), restore: vi.fn() })
    expect(shown).toMatchObject({ count: 5, kept: 1 })
    await flush()
  })

  it('a later delete commits the previous one first', async () => {
    const first = vi.fn()
    registerDelete({ count: 1, kept: 0, commit: first, restore: vi.fn() })
    await flush()
    registerDelete({ count: 4, kept: 0, commit: vi.fn(), restore: vi.fn() })
    expect(first).toHaveBeenCalledTimes(1)
    expect(shown).toMatchObject({ count: 4 })
  })

  it('wording', () => {
    expect(undoToastText({ id: 1, count: 239, kept: 0 })).toBe('239 measurements deleted')
    expect(undoToastText({ id: 1, count: 1, kept: 3 })).toBe('1 measurement deleted · 3 by other users were kept')
    expect(undoToastText({ id: 1, count: 0, kept: 1 })).toBe('Nothing deleted · 1 by another user was kept')
  })
})
