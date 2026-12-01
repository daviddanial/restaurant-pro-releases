import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// A tiny stand-in for Cornerstone's engine registry.
const engines = new Map<string, FakeEngine>()
class FakeEngine {
  viewports = new Set<string>()
  destroyed = false
  constructor(public id: string) { engines.set(id, this) }
  getViewport(id: string) { return this.viewports.has(id) ? { id } : undefined }
  enableElement({ viewportId }: { viewportId: string }) { this.viewports.add(viewportId) }
  disableElement(id: string) { this.viewports.delete(id) }
  resize = vi.fn()
  destroy() { this.destroyed = true; engines.delete(this.id) }
}
vi.mock('@cornerstonejs/core', () => ({
  RenderingEngine: FakeEngine,
  getRenderingEngine: (id: string) => engines.get(id),
}))

const { SHARED_ENGINE_ID, acquireSharedEngine, releaseSharedEngine, resizeSharedEngine, sharedEngineUsers } = await import('../cornerstone/sharedEngine')

describe('one rendering engine for the reading layout (card 7.1)', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.runAllTimers(); vi.useRealTimers(); engines.clear() })

  it('every panel gets the same engine and only adds its own viewport', () => {
    const a = acquireSharedEngine('vp-a') as unknown as FakeEngine
    a.enableElement({ viewportId: 'vp-a' })
    const b = acquireSharedEngine('vp-b') as unknown as FakeEngine
    b.enableElement({ viewportId: 'vp-b' })
    expect(a).toBe(b)
    expect(a.id).toBe(SHARED_ENGINE_ID)
    expect([...a.viewports]).toEqual(['vp-a', 'vp-b'])
    releaseSharedEngine('vp-a')
    expect([...a.viewports]).toEqual(['vp-b'])
    expect(a.destroyed).toBe(false)
    releaseSharedEngine('vp-b')
  })

  it('the engine is released a moment after the last panel leaves, not during a layout change', () => {
    const e = acquireSharedEngine('vp-a') as unknown as FakeEngine
    releaseSharedEngine('vp-a')
    // A new layout mounts its panels right away: same engine, nothing destroyed.
    expect(acquireSharedEngine('vp-c')).toBe(e)
    vi.advanceTimersByTime(2000)
    expect(e.destroyed).toBe(false)
    releaseSharedEngine('vp-c')
    expect(sharedEngineUsers()).toBe(0)
    vi.advanceTimersByTime(2000)
    expect(e.destroyed).toBe(true)
  })

  it('a StrictMode remount of the same panel starts clean', () => {
    const e = acquireSharedEngine('vp-a') as unknown as FakeEngine
    e.enableElement({ viewportId: 'vp-a' })
    acquireSharedEngine('vp-a')
    expect(e.viewports.has('vp-a')).toBe(false)
    releaseSharedEngine('vp-a')
  })

  it('several panels resizing at once → one resize, cameras kept, then each panel refreshes', () => {
    vi.stubGlobal('requestAnimationFrame', (f: () => void) => setTimeout(f, 0) as unknown as number)
    const e = acquireSharedEngine('vp-a') as unknown as FakeEngine
    const after = vi.fn()
    resizeSharedEngine(after)
    resizeSharedEngine(after)
    resizeSharedEngine()
    vi.advanceTimersByTime(1)
    expect(e.resize).toHaveBeenCalledTimes(1)
    expect(e.resize).toHaveBeenCalledWith(true, true)
    expect(after).toHaveBeenCalledTimes(1)
    releaseSharedEngine('vp-a')
    vi.unstubAllGlobals()
  })
})
