/** The parts of a Cornerstone viewport used to set flips. */
export type FlippableViewport = {
  getViewPresentation: (sel: { flipHorizontal: true; flipVertical: true }) => { flipHorizontal?: boolean; flipVertical?: boolean }
}

/**
 * Set the flips to the wanted state. Cornerstone's flip({ flipHorizontal: true }) toggles and
 * flip({ flipHorizontal: false }) is ignored (so is setViewPresentation({ flipHorizontal: false })),
 * which left images mirrored after a second Flip or Reset (Bug 01). Toggle only when different.
 */
export function setFlips(viewport: FlippableViewport, flipH: boolean, flipV: boolean) {
  const now = viewport.getViewPresentation({ flipHorizontal: true, flipVertical: true })
  // flip() is protected in the typings; setViewPresentation calls the same method.
  const vp = viewport as unknown as { flip: (o: { flipHorizontal?: boolean; flipVertical?: boolean }) => void }
  if (Boolean(now.flipHorizontal) !== flipH) vp.flip({ flipHorizontal: true })
  if (Boolean(now.flipVertical) !== flipV) vp.flip({ flipVertical: true })
}
