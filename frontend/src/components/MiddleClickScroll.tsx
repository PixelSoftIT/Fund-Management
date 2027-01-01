import { useEffect } from 'react'

// Middle-mouse-button scrolling that works anywhere on every page, including on links, cards and buttons
// (browsers refuse to start their own auto-scroll there). Click the wheel once, move the mouse up or down to scroll,
// click again or press Esc to stop. Holding the wheel button and dragging also works.
// Text boxes are left alone so pasting with the middle button keeps working on Linux.
const isField = (el: Element | null) => !!el?.closest('input, textarea, select, [contenteditable="true"]')

function scrollableParent(el: Element | null): Element | null {
  for (let n: Element | null = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const s = getComputedStyle(n)
    if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return n
  }
  return null
}

export default function MiddleClickScroll() {
  useEffect(() => {
    let active = false
    let ox = 0, oy = 0, mx = 0, my = 0, startedAt = 0, moved = false
    let frame = 0
    let target: Element | null = null
    let marker: HTMLDivElement | null = null

    const step = () => {
      if (!active) return
      const dead = 12
      const dy = Math.abs(my - oy) > dead ? (my - oy - Math.sign(my - oy) * dead) * 0.06 : 0
      const dx = Math.abs(mx - ox) > dead ? (mx - ox - Math.sign(mx - ox) * dead) * 0.06 : 0
      if (dx || dy) {
        const sp = target ?? null
        if (sp) sp.scrollBy({ left: dx, top: dy, behavior: 'instant' as ScrollBehavior })
        else window.scrollBy({ left: dx, top: dy, behavior: 'instant' as ScrollBehavior })
      }
      frame = requestAnimationFrame(step)
    }
    const stop = () => {
      if (!active) return
      active = false
      cancelAnimationFrame(frame)
      marker?.remove(); marker = null
      document.body.style.cursor = ''
    }
    const start = (e: MouseEvent) => {
      active = true; moved = false
      ox = mx = e.clientX; oy = my = e.clientY; startedAt = Date.now()
      target = scrollableParent(e.target as Element)
      marker = document.createElement('div')
      marker.setAttribute('aria-hidden', 'true')
      marker.style.cssText = `position:fixed;left:${ox - 14}px;top:${oy - 14}px;width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,.92);border:2px solid #5b4a00;color:#5b4a00;font:700 14px/24px system-ui;text-align:center;z-index:2147483647;pointer-events:none;box-shadow:0 1px 4px rgba(0,0,0,.3)`
      marker.textContent = '↕'
      document.body.appendChild(marker)
      document.body.style.cursor = 'all-scroll'
      frame = requestAnimationFrame(step)
    }

    const down = (e: MouseEvent) => {
      if (active) { stop(); if (e.button === 1) e.preventDefault(); return }
      if (e.button !== 1 || isField(e.target as Element)) return
      e.preventDefault() // stops the browser's own auto-scroll or "open link in new tab" from competing with ours
      start(e)
    }
    const move = (e: MouseEvent) => {
      mx = e.clientX; my = e.clientY
      if (active && (Math.abs(mx - ox) > 8 || Math.abs(my - oy) > 8)) moved = true
    }
    const up = (e: MouseEvent) => {
      // Holding the wheel and dragging: letting go ends it. A plain click leaves it on until the next click.
      if (active && e.button === 1 && moved && Date.now() - startedAt > 250) stop()
    }
    const aux = (e: MouseEvent) => { if (e.button === 1 && !isField(e.target as Element)) e.preventDefault() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') stop() }

    document.addEventListener('mousedown', down, true)
    document.addEventListener('mousemove', move, true)
    document.addEventListener('mouseup', up, true)
    document.addEventListener('auxclick', aux, true)
    document.addEventListener('keydown', key, true)
    window.addEventListener('blur', stop)
    window.addEventListener('wheel', stop, { passive: true })
    return () => {
      stop()
      document.removeEventListener('mousedown', down, true)
      document.removeEventListener('mousemove', move, true)
      document.removeEventListener('mouseup', up, true)
      document.removeEventListener('auxclick', aux, true)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('blur', stop)
      window.removeEventListener('wheel', stop)
    }
  }, [])
  return null
}
