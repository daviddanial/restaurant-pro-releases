/**
 * One Cornerstone rendering engine for the whole reading layout (card 7.1).
 *
 * Before: every panel built its own RenderingEngine, and every engine holds its own WebGL context. Browsers keep about
 * 16 contexts per page and silently kill the oldest, which shows as a black or frozen panel — a 5 × 5 layout was not
 * possible. Now the panels of the reading layout (stack panels and in-panel reformats) share this engine: each panel
 * only enables / disables its own viewport in it, empty panels add nothing, and the page needs one context for the
 * whole layout (plus one per open 3D MPR / 3D VR window, which keep their own engines; at most 3).
 *
 * Cornerstone's context-pool engine (the default, `webGlContextCount: 1` in initCornerstone) renders every viewport
 * with the shared context and copies the result to the panel's own canvas.
 */

import { RenderingEngine, getRenderingEngine } from '@cornerstonejs/core'

export const SHARED_ENGINE_ID = 'telerad-reading-re'

/** Viewports that use the engine now (the engine is dropped a moment after the last one leaves). */
const users = new Set<string>()
let dropTimer: ReturnType<typeof setTimeout> | null = null
let resizeFrame = 0

/** The shared engine; `viewportId` is counted as a user until `releaseSharedEngine`. */
export function acquireSharedEngine(viewportId: string): RenderingEngine {
  if (dropTimer) { clearTimeout(dropTimer); dropTimer = null }
  users.add(viewportId)
  const existing = getRenderingEngine(SHARED_ENGINE_ID) as RenderingEngine | undefined
  if (existing) {
    // A leftover of the same panel (React StrictMode remount): start clean.
    if (existing.getViewport(viewportId)) { try { existing.disableElement(viewportId) } catch { /* ignore */ } }
    return existing
  }
  return new RenderingEngine(SHARED_ENGINE_ID)
}

/**
 * The panel is gone: take its viewport out of the engine. When no panel is left (leaving the viewer), the engine
 * and its WebGL context are released — a little later, so a layout change that removes and adds panels in one go
 * keeps the same engine.
 */
export function releaseSharedEngine(viewportId: string) {
  users.delete(viewportId)
  const engine = getRenderingEngine(SHARED_ENGINE_ID)
  if (engine?.getViewport(viewportId)) { try { engine.disableElement(viewportId) } catch { /* ignore */ } }
  if (users.size || dropTimer) return
  dropTimer = setTimeout(() => {
    dropTimer = null
    if (users.size) return
    try { getRenderingEngine(SHARED_ENGINE_ID)?.destroy() } catch { /* ignore */ }
  }, 1000)
}

/**
 * A panel changed size. One resize per frame for all panels (several panels change at once on a layout change);
 * cameras are kept so zoom and pan stay as the user left them.
 */
export function resizeSharedEngine(after?: () => void) {
  if (after) afterResize.add(after)
  if (resizeFrame) return
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0
    try { getRenderingEngine(SHARED_ENGINE_ID)?.resize(true, true) } catch { /* ignore */ }
    // Panels whose size changed refresh what depends on it (the zoom % on the overlay).
    const todo = [...afterResize]
    afterResize.clear()
    for (const f of todo) { try { f() } catch { /* ignore */ } }
  })
}
const afterResize = new Set<() => void>()

/** For tests: how many panels use the engine. */
export const sharedEngineUsers = () => users.size
