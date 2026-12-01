/**
 * Draw a part of the page into one image, as it looks on screen: the viewport canvases, Cornerstone's SVG layer
 * (measurements, crosshair lines), coloured markers and the overlay text. Used by the 3D MPR window's Save image /
 * Save all images / Copy / Print (RadiAnt saves the pane, or all panes, with everything shown on them).
 */

const svgImage = (svg: SVGSVGElement): Promise<HTMLImageElement | null> => new Promise((resolve) => {
  const copy = svg.cloneNode(true) as SVGSVGElement
  const r = svg.getBoundingClientRect()
  copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  copy.setAttribute('width', String(r.width))
  copy.setAttribute('height', String(r.height))
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`
  const img = new Image()
  img.onload = () => resolve(img)
  img.onerror = () => resolve(null)
  img.src = url
})

const visible = (el: Element) => {
  const st = getComputedStyle(el)
  const r = el.getBoundingClientRect()
  return st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0
}

/** `root` as an image at device resolution; parts hidden on screen are left out. */
export async function captureElement(root: HTMLElement, opts: { skip?: (el: Element) => boolean } = {}): Promise<HTMLCanvasElement> {
  const box = root.getBoundingClientRect()
  const k = window.devicePixelRatio || 1
  const out = document.createElement('canvas')
  out.width = Math.max(1, Math.round(box.width * k))
  out.height = Math.max(1, Math.round(box.height * k))
  const ctx = out.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, out.width, out.height)
  const skip = (el: Element) => opts.skip?.(el) || !visible(el)
  const at = (r: DOMRect) => [(r.left - box.left) * k, (r.top - box.top) * k, r.width * k, r.height * k] as const

  // 1. images (canvases), 2. SVG layers, 3. coloured blocks and text on top.
  for (const c of root.querySelectorAll('canvas')) {
    if (skip(c)) continue
    const [x, y, w, h] = at(c.getBoundingClientRect())
    try { ctx.drawImage(c, x, y, w, h) } catch { /* tainted: leave black */ }
  }
  for (const s of root.querySelectorAll('svg')) {
    if (skip(s)) continue
    const img = await svgImage(s as SVGSVGElement)
    if (!img) continue
    const [x, y, w, h] = at(s.getBoundingClientRect())
    ctx.drawImage(img, x, y, w, h)
  }
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    if (el.closest('svg') || el.tagName === 'CANVAS' || skip(el)) continue
    const st = getComputedStyle(el)
    const [x, y, w, h] = at(el.getBoundingClientRect())
    const bg = st.backgroundColor
    // Small coloured markers only (e.g. the pane's colour square) — never a box that holds an image.
    const marker = !el.querySelector('canvas, svg') && w * h < out.width * out.height * 0.02
    if (marker && bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) {
      ctx.fillStyle = bg
      ctx.fillRect(x, y, w, h)
    }
    const own = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? '').join('').trim()
    if (!own) continue
    ctx.font = `${st.fontWeight} ${parseFloat(st.fontSize) * k}px ${st.fontFamily}`
    ctx.fillStyle = st.color
    ctx.textBaseline = 'top'
    ctx.shadowColor = 'rgba(0,0,0,0.9)'
    ctx.shadowBlur = 2 * k
    ctx.fillText(own, x + parseFloat(st.paddingLeft || '0') * k, y + parseFloat(st.paddingTop || '0') * k)
    ctx.shadowBlur = 0
  }
  return out
}
