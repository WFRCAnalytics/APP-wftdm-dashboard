// The theme switch as a wave: the new theme spreads out in a circle from where the viewer switched it (the pointer, or the
// focused control when switched from the keyboard; the middle of the screen when the OS preference changes).
//
// Built on the View Transitions API: the browser snapshots the page, the class flips, and the new page is revealed through a
// growing circular clip. A viewer who asks for reduced motion (on Windows: Animation effects off) gets a short cross-fade with
// nothing moving instead; where the API is missing the theme flips at once.
// Timing comes from tokens.css (--theme-wave-duration, --theme-wave-ease, --theme-fade-duration).

import { cssTime } from '@/lib/cssTime'

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { ready: Promise<void>; finished: Promise<void> }
}

let lastPointer: { x: number; y: number; at: number } | null = null
let tracking = false

/** Remembers where the viewer last pressed, so a click-driven switch starts its wave there. Idempotent. */
export function trackThemeWaveOrigin(): void {
  if (tracking || typeof window === 'undefined') return
  tracking = true
  window.addEventListener('pointerdown', (e) => { lastPointer = { x: e.clientX, y: e.clientY, at: performance.now() } }, { capture: true, passive: true })
}

function origin(): { x: number; y: number } {
  // a press in the last second started this switch
  if (lastPointer && performance.now() - lastPointer.at < 1000) return lastPointer
  const el = document.activeElement
  if (el instanceof HTMLElement && el !== document.body) {
    const r = el.getBoundingClientRect()
    if (r.width || r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2 }
}

/** Runs `update` (which flips the theme) inside a circular reveal; runs it plainly when the wave cannot or should not play. */
export function withThemeWave(update: () => void): void {
  const doc = document as ViewTransitionDocument
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  if (!doc.startViewTransition || document.visibilityState !== 'visible') {
    update()
    return
  }
  const { x, y } = origin()
  // far enough to cover the farthest corner
  const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
  const root = document.documentElement
  root.dataset.themeWave = 'on'
  const t = doc.startViewTransition(update)
  t.ready
    .then(() => {
      const css = getComputedStyle(root)
      const ms = (name: string) => cssTime(css.getPropertyValue(name), 0)
      root.animate(
        // reduced motion: the new theme fades in where it stands; otherwise it spreads as a circle
        reduced ? { opacity: [0, 1] } : { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        {
          duration: ms(reduced ? '--theme-fade-duration' : '--theme-wave-duration'),
          easing: reduced ? 'ease-out' : css.getPropertyValue('--theme-wave-ease').trim() || 'ease-in-out',
          pseudoElement: '::view-transition-new(root)',
        },
      )
    })
    .catch(() => {})
  t.finished.finally(() => { delete root.dataset.themeWave })
}
