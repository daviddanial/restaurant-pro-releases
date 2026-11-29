import { describe, expect, it } from 'vitest'
import { setFlips } from '../cornerstone/flips'

/** Cornerstone 5.6 semantics: flip({ x: true }) toggles x, flip({ x: false }) does nothing. */
function fakeViewport() {
  const st = { flipHorizontal: false, flipVertical: false, calls: 0 }
  return {
    st,
    getViewPresentation: () => ({ flipHorizontal: st.flipHorizontal, flipVertical: st.flipVertical }),
    flip: (o: { flipHorizontal?: boolean; flipVertical?: boolean }) => {
      st.calls++
      if (o.flipHorizontal) st.flipHorizontal = !st.flipHorizontal
      if (o.flipVertical) st.flipVertical = !st.flipVertical
    },
  }
}

describe('setFlips (Bug 01: Flip could not be undone)', () => {
  it('flips and flips back', () => {
    const vp = fakeViewport()
    setFlips(vp, true, false)
    expect(vp.st.flipHorizontal).toBe(true)
    setFlips(vp, false, false)
    expect(vp.st.flipHorizontal).toBe(false)
  })
  it('does nothing when the state is already right (no double toggle)', () => {
    const vp = fakeViewport()
    setFlips(vp, false, false)
    expect(vp.st.calls).toBe(0)
    setFlips(vp, true, true)
    setFlips(vp, true, true)
    expect(vp.st).toMatchObject({ flipHorizontal: true, flipVertical: true, calls: 2 })
  })
  it('clears both (Reset / Clear transformations)', () => {
    const vp = fakeViewport()
    setFlips(vp, true, true)
    setFlips(vp, false, false)
    expect(vp.st).toMatchObject({ flipHorizontal: false, flipVertical: false })
  })
})
