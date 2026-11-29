/**
 * RadiAnt 2026.1 "3D presets" (3D VR window), in RadiAnt's order and with its window values (checked on
 * P04 Liver_Art, 2026-11-29): the label is VR, or MIP for the two MIP presets; MIP B/W Inverse draws dark on
 * a white background. Colours and opacities are Telerad's approximation of the look seen in RadiAnt.
 *
 * Each VR preset is a Cornerstone/vtk volume preset (scalar opacity + colour transfer over HU) built around
 * the window: below WL − WW/2 transparent, rising to the preset's opacity at WL + WW/2.
 */

export type Radiant3DPreset = {
  name: string
  kind: 'VR' | 'MIP'
  wl: number
  ww: number
  /** MIP B/W Inverse: dark projection on white. */
  inverse?: boolean
  /** VR: opacity points (HU, 0..1) and colour points (HU, r, g, b 0..1). */
  opacity?: [number, number][]
  color?: [number, number, number, number][]
  /** VR shading look. */
  shade?: { ambient: number; diffuse: number; specular: number; specularPower: number }
}

const lo = (wl: number, ww: number) => wl - ww / 2
const hi = (wl: number, ww: number) => wl + ww / 2

function vr(name: string, wl: number, ww: number, opacity: [number, number][], color: [number, number, number, number][],
  shade = { ambient: 0.2, diffuse: 0.9, specular: 0.25, specularPower: 10 }): Radiant3DPreset {
  return { name, kind: 'VR', wl, ww, opacity, color, shade }
}

/** RadiAnt's nine presets, in its menu order. */
export const RADIANT_3D_PRESETS: Radiant3DPreset[] = (() => {
  const A = { wl: 287, ww: 332 }
  const AW = { wl: -538, ww: 409 }
  const B1 = { wl: 79, ww: 1642 }
  const B2 = { wl: -50, ww: 1220 }
  const B3 = { wl: 275, ww: 2350 }
  const BB = { wl: 800, ww: 1200 }
  const SB = { wl: -50, ww: 1500 }
  return [
    // Beige/brown bone, red-orange soft edges, contrast vessels bright.
    vr('Angio', A.wl, A.ww,
      [[-3024, 0], [lo(A.wl, A.ww), 0], [A.wl, 0.45], [hi(A.wl, A.ww), 0.85], [3071, 0.9]],
      [[-3024, 0, 0, 0], [lo(A.wl, A.ww), 0.55, 0.12, 0.08], [A.wl, 0.82, 0.45, 0.22], [hi(A.wl, A.ww), 0.95, 0.86, 0.66], [3071, 1, 0.97, 0.9]]),
    // Transparent teal/cyan: air spaces and airways.
    vr('Airways', AW.wl, AW.ww,
      // Only the air–tissue boundary (values inside the window) is visible: airways, lungs, skin outline.
      [[-3024, 0], [lo(AW.wl, AW.ww), 0], [AW.wl, 0.06], [hi(AW.wl, AW.ww), 0.015], [hi(AW.wl, AW.ww) + 120, 0], [3071, 0]],
      [[-3024, 0.2, 0.75, 0.8], [lo(AW.wl, AW.ww), 0.25, 0.85, 0.9], [hi(AW.wl, AW.ww), 0.45, 0.95, 0.95], [3071, 0.6, 1, 1]],
      { ambient: 0.3, diffuse: 0.8, specular: 0.4, specularPower: 20 }),
    // White-teal bone, faint transparent skin.
    vr('Bones and skin 1', B1.wl, B1.ww,
      [[-3024, 0], [lo(B1.wl, B1.ww), 0], [-300, 0.008], [150, 0.012], [hi(B1.wl, B1.ww), 0.85], [3071, 0.9]],
      [[-3024, 0, 0, 0], [lo(B1.wl, B1.ww), 0.35, 0.75, 0.75], [150, 0.55, 0.85, 0.85], [hi(B1.wl, B1.ww), 0.95, 0.98, 0.98], [3071, 1, 1, 1]]),
    // Bright green transparent skin over bone.
    vr('Bones and skin 2', B2.wl, B2.ww,
      [[-3024, 0], [lo(B2.wl, B2.ww), 0], [-250, 0.012], [150, 0.02], [hi(B2.wl, B2.ww), 0.75], [3071, 0.8]],
      [[-3024, 0, 0, 0], [lo(B2.wl, B2.ww), 0.1, 0.75, 0.2], [150, 0.2, 0.95, 0.3], [hi(B2.wl, B2.ww), 0.5, 1, 0.45], [3071, 0.8, 1, 0.8]]),
    // Orange-pink skin with blue/red edges over bone.
    vr('Bones and skin 3', B3.wl, B3.ww,
      [[-3024, 0], [lo(B3.wl, B3.ww), 0], [-250, 0.015], [300, 0.03], [hi(B3.wl, B3.ww), 0.85], [3071, 0.9]],
      [[-3024, 0, 0, 0], [lo(B3.wl, B3.ww), 0.2, 0.3, 1], [-250, 0.9, 0.3, 0.8], [300, 1, 0.2, 0.3], [hi(B3.wl, B3.ww), 1, 0.8, 0.9], [3071, 1, 0.95, 0.95]]),
    // Grey shaded bone only.
    vr('Bones B/W', BB.wl, BB.ww,
      [[-3024, 0], [lo(BB.wl, BB.ww), 0], [BB.wl, 0.6], [hi(BB.wl, BB.ww), 1], [3071, 1]],
      [[-3024, 0, 0, 0], [lo(BB.wl, BB.ww), 0.55, 0.55, 0.55], [hi(BB.wl, BB.ww), 0.95, 0.95, 0.95], [3071, 1, 1, 1]],
      { ambient: 0.15, diffuse: 0.85, specular: 0.3, specularPower: 15 }),
    // Grey shaded skin surface.
    vr('Skin B/W', SB.wl, SB.ww,
      [[-3024, 0], [lo(SB.wl, SB.ww), 0], [-450, 1], [3071, 1]],
      [[-3024, 0, 0, 0], [lo(SB.wl, SB.ww), 0.6, 0.6, 0.6], [hi(SB.wl, SB.ww), 0.85, 0.85, 0.85], [3071, 0.9, 0.9, 0.9]],
      { ambient: 0.15, diffuse: 0.9, specular: 0.2, specularPower: 10 }),
    // MIP presets: a projection of the brightest voxel, window 350/700 (Inverse: dark on white).
    { name: 'MIP B/W', kind: 'MIP', wl: 350, ww: 700 },
    { name: 'MIP B/W Inverse', kind: 'MIP', wl: 350, ww: 700, inverse: true },
  ]
})()

export const DEFAULT_3D_PRESET = 'Angio'

export function find3DPreset(name: string): Radiant3DPreset {
  return RADIANT_3D_PRESETS.find((p) => p.name === name) ?? RADIANT_3D_PRESETS[0]
}

/** vtk preset string: count, then the flattened points. */
const vtkList = (points: number[][]) => {
  const flat = points.flat()
  return [flat.length, ...flat].join(' ')
}

/** Cornerstone ViewportPreset object for a VR preset (setProperties({ preset })). */
export function toViewportPreset(p: Radiant3DPreset) {
  const s = p.shade ?? { ambient: 0.2, diffuse: 0.9, specular: 0.25, specularPower: 10 }
  return {
    name: `RadiAnt ${p.name}`,
    gradientOpacity: '4 0 1 255 1',
    specularPower: String(s.specularPower),
    scalarOpacity: vtkList(p.opacity ?? []),
    specular: String(s.specular),
    shade: '1',
    ambient: String(s.ambient),
    colorTransfer: vtkList(p.color ?? []),
    diffuse: String(s.diffuse),
    interpolation: '1',
  }
}

/** Overlay text as RadiAnt: "VR" / "MIP" and "WL: 287 WW: 332". */
export function presetOverlay(p: Radiant3DPreset): { label: string; window: string } {
  return { label: p.kind, window: `WL: ${p.wl} WW: ${p.ww}` }
}
