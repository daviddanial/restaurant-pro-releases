import { SLOT_COLORS, type Slot } from '../mouseBindings'

/**
 * RadiAnt's mouse glyph on a tool icon: which mouse buttons the tool owns.
 * Top: left button (yellow), middle/wheel (green), right button (pink); body: Alt+left band (purple),
 * Shift+left band (blue). Unowned parts are drawn as an outline only.
 */
export function MouseGlyph({ slots, size = 11 }: { slots: Slot[]; size?: number }) {
  const on = (s: Slot) => slots.includes(s)
  const fill = (s: Slot) => (on(s) ? SLOT_COLORS[s] : 'transparent')
  return (
    <svg
      className="mouse-glyph"
      width={size}
      height={Math.round(size * 1.3)}
      viewBox="0 0 10 13"
      aria-hidden
      focusable={false}
    >
      <rect x="0.5" y="0.5" width="9" height="12" rx="2" fill="#0f172a" stroke="#94a3b8" strokeWidth="0.8" />
      {/* buttons */}
      <path d="M1 4.5V2.5A2 2 0 0 1 3 0.9h0.9v3.6z" fill={fill('left')} />
      <path d="M9 4.5V2.5A2 2 0 0 0 7 0.9H6.1v3.6z" fill={fill('right')} />
      <rect x="4.2" y="1" width="1.6" height="3.4" rx="0.6" fill={fill('middle')} stroke="#94a3b8" strokeWidth="0.4" />
      <path d="M0.8 4.6h8.4" stroke="#94a3b8" strokeWidth="0.6" />
      {/* bands */}
      <rect x="1" y="6.4" width="8" height="1.8" fill={fill('band1')} />
      <rect x="1" y="9.6" width="8" height="1.8" rx="0.5" fill={fill('band2')} />
    </svg>
  )
}
