/**
 * RadiAnt 3D VR window Settings ▾ (gear), as RadiAnt 2026.1 (2026-12-01): ✓ CPU (the rendering device) │ Progressive
 * rendering ▸ Favor performance (ticked) · Balanced · Favor resolution. Progressive rendering draws a coarser image
 * while the mouse moves and the full image when it stops.
 *
 * Telerad renders with the GPU (WebGL) only. While dragging or wheeling, the rays take longer steps (fewer samples:
 * faster, slightly soft); 0.3 s after the mouse stops the full image is drawn again. The choice is kept in this browser.
 */

export type Progressive = 'performance' | 'balanced' | 'resolution'

export const PROGRESSIVE_OPTIONS: { id: Progressive; label: string }[] = [
  { id: 'performance', label: 'Favor performance' },
  { id: 'balanced', label: 'Balanced' },
  { id: 'resolution', label: 'Favor resolution' },
]

/** Ray-step multiplier while the mouse moves (1 = the full image). */
export function interactiveSampleMultiplier(p: Progressive): number {
  // ×4 was tried: grainy, soft tissue turned see-through; ×2.5 keeps the look while moving (≈ +40 % frames).
  return p === 'performance' ? 2.5 : p === 'balanced' ? 1.6 : 1
}

/** After the mouse stops, the full image follows this much later (ms). */
export const PROGRESSIVE_SETTLE_MS = 300

const KEY = 'telerad.vr3d.progressive'
/** RadiAnt 2026.1 showed Favor performance ticked. */
export const DEFAULT_PROGRESSIVE: Progressive = 'performance'

export function loadProgressive(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Progressive {
  try {
    const v = storage?.getItem(KEY)
    return v === 'performance' || v === 'balanced' || v === 'resolution' ? v : DEFAULT_PROGRESSIVE
  } catch {
    return DEFAULT_PROGRESSIVE
  }
}

export function saveProgressive(p: Progressive, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage) {
  try { storage?.setItem(KEY, p) } catch { /* private mode: not kept */ }
}
