// Chart motion: how every SVG chart appears, and how it changes. One engine for the dashboard chart kinds (panels/ChartPanel.tsx)
// and the Explore builder (explore/ChartTabView.tsx); a chart kind never animates its own entrance.
//
// Grounded in the visualisation literature (Heer & Robertson 2007, "Animated transitions in statistical data graphics"; Chevalier,
// Dragicevic & Franconeri 2014): keep each change simple and congruent with the data (bars grow from their baseline, lines draw
// along their x axis, radial charts open from their centre); keep the landmarks still (axes and gridlines never animate); stage
// labels after the marks; keep any stagger short (it does not help people track marks); about half a second to a second.
//
// - Entrance (`playEntrance`): the first time a chart is drawn. It waits until the chart is on screen.
// - Update (`playUpdate`): when the data behind a drawn chart changes (scenario, year, Show, Group by, a sort). Each mark moves from
//   where it was to where it now is: a rect or dot by FLIP (its new geometry, transformed back to the old, then released), a line,
//   area or arc by interpolating its path, a colour by tweening fill and stroke. A mark with no partner fades in.
// - Never on a resize, a theme switch or a hover.
//
// Marks are matched by position: the n-th rect in the same Plot mark group (or the same `data-key` element) of the n-th SVG. When a
// group gained or lost marks, they are matched by colour and position within it instead, so a scenario added to a chart does not
// slide the others into each other's places.
//
// Everything uses the Web Animations API with `fill: 'backwards'`, so nothing is left behind: when an animation ends the element is
// exactly as the chart drew it (cross-highlight's inline opacity, exports and Playwright measurements see the drawn chart). Paths
// are interpolated in JavaScript (CSS cannot interpolate `d` everywhere); `settleMotion` jumps them to their end before an export.
//
// Reduced motion (on Windows: Animation effects off) gets a short fade with nothing moving. Under automated testing
// (navigator.webdriver) charts do not animate unless the page sets `<html data-chart-motion="on">`.
// Timing comes from tokens.css: --chart-motion-duration, --chart-motion-ease, --chart-motion-update-ease, --chart-motion-stagger,
// --chart-fade-duration.

import { cssTime } from '@/lib/cssTime'

type Mode = 'off' | 'fade' | 'full'

/** How a chart enters. Plot charts are read from their own mark groups; anything else says so with `data-enter` on its svg. */
export type EnterMode = 'plot' | 'bars' | 'bars-x' | 'cells' | 'radial' | 'flow' | 'draw' | 'pop' | 'fade'

interface Box {
  x: number
  y: number
  w: number
  h: number
}

interface Snap {
  el: SVGGraphicsElement
  base: string
  index: number
  tag: string
  box: Box | null
  geom: string | null
  ctm: string
  fill: string
  stroke: string
}

/** A drawn chart's marks, captured after it is drawn, to move from when the next draw changes it. */
export type Scene = Snap[]

const SHAPES = 'rect,circle,ellipse,path,polygon,polyline,line,text'
/** Plot mark groups that are landmarks or chrome, never animated. */
const STILL_GROUP = /axis|grid|frame|tip|legend/
/** Above this many marks a chart enters as a whole (a wipe), not mark by mark (ECharts turns animation off at 2000). */
const PER_MARK_LIMIT = 600
/** Above this many marks a chart does not morph on update: it fades in. */
const SCENE_LIMIT = 3000
const LABEL_START = 0.55

interface Running {
  kind: 'enter' | 'update'
  started: number
  animations: Animation[]
  tweens: (() => void)[]
  observer?: IntersectionObserver
}
const running = new WeakMap<Element, Running>()
const active = new Set<Element>()

export function motionMode(): Mode {
  if (typeof document === 'undefined' || typeof Element === 'undefined' || !('animate' in Element.prototype)) return 'off'
  const flag = document.documentElement.dataset.chartMotion
  if (flag === 'off') return 'off'
  if (typeof navigator !== 'undefined' && navigator.webdriver && flag !== 'on') return 'off'
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'fade' : 'full'
}

interface Timing {
  duration: number
  ease: string
  updateEase: string
  stagger: number
  fade: number
}

function timing(): Timing {
  const css = getComputedStyle(document.documentElement)
  // never parseFloat: the production build writes 600ms as .6s
  const ms = (name: string, fallback: number) => cssTime(css.getPropertyValue(name), fallback)
  return {
    duration: ms('--chart-motion-duration', 600),
    ease: css.getPropertyValue('--chart-motion-ease').trim() || 'ease-out',
    updateEase: css.getPropertyValue('--chart-motion-update-ease').trim() || 'ease-in-out',
    stagger: ms('--chart-motion-stagger', 120),
    fade: ms('--chart-fade-duration', 220),
  }
}

// ------------------------------------------------------------------------------------------------------------ what is a mark

function svgsOf(root: Element): SVGSVGElement[] {
  if (root instanceof SVGSVGElement) return [root]
  // nested svgs (a Plot legend swatch) belong to their outer chart
  return [...root.querySelectorAll('svg')].filter((s) => !s.parentElement?.closest('svg'))
}

/** The Plot figure (svg or figure) behind an svg, with its scales; undefined for an svg Plot did not draw. */
interface PlotScale {
  type?: string
  domain?: unknown[]
  range?: number[]
  apply?: (v: unknown) => number
}
type PlotFigure = Element & { scale?: (name: string) => PlotScale | undefined }
function plotOf(svg: SVGSVGElement): PlotFigure | undefined {
  const own = svg as unknown as PlotFigure
  if (typeof own.scale === 'function') return own
  const fig = svg.closest('figure') as PlotFigure | null
  return fig && typeof fig.scale === 'function' ? fig : undefined
}

function groupLabel(el: Element, svg: SVGSVGElement): string | null {
  const g = el.closest('g[aria-label]')
  return g && svg.contains(g) ? g.getAttribute('aria-label') : null
}

function marksOf(svg: SVGSVGElement): SVGGraphicsElement[] {
  const plot = !!plotOf(svg)
  return [...svg.querySelectorAll<SVGGraphicsElement>(SHAPES)].filter((el) => {
    if (el.closest('defs,clipPath,mask,pattern,marker,[data-motion="static"]')) return false
    const label = groupLabel(el, svg)
    if (label && STILL_GROUP.test(label)) return false
    // a hand-drawn chart's lines are its grid and spokes; in Plot a line is a rule (a reference line), which is data
    if (!plot && el.tagName === 'line' && !el.closest('[data-key]')) return false
    return true
  })
}

// ------------------------------------------------------------------------------------------------------------------- capture

function boxIn(el: Element, origin: DOMRect): Box | null {
  const r = el.getBoundingClientRect()
  if (r.width === 0 && r.height === 0) return null
  return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height }
}

function geomOf(el: Element): string | null {
  switch (el.tagName) {
    case 'path':
      return el.getAttribute('d')
    case 'polygon':
    case 'polyline':
      return el.getAttribute('points')
    case 'line':
      return ['x1', 'y1', 'x2', 'y2'].map((a) => el.getAttribute(a) ?? '0').join(' ')
    default:
      return null
  }
}

function ctmOf(el: SVGGraphicsElement, svg: SVGSVGElement): string {
  const a = el.getCTM()
  const b = svg.getCTM()
  if (!a || !b) return ''
  const m = b.inverse().multiply(a)
  return [m.a, m.b, m.c, m.d, m.e, m.f].map((v) => Math.round(v * 10) / 10).join(',')
}

/** Reads every mark of the chart in `root`. Cheap enough to run after every draw; skipped for very large charts. */
export function captureScene(root: Element): Scene {
  const origin = root.getBoundingClientRect()
  const out: Scene = []
  svgsOf(root).forEach((svg, si) => {
    const groupOrdinal = new Map<Element, number>()
    const seenLabel = new Map<string, number>()
    for (const g of svg.querySelectorAll('g[aria-label]')) {
      const label = g.getAttribute('aria-label')!
      const n = seenLabel.get(label) ?? 0
      seenLabel.set(label, n + 1)
      groupOrdinal.set(g, n)
    }
    const counters = new Map<string, number>()
    for (const el of marksOf(svg)) {
      if (out.length > SCENE_LIMIT) return
      const keyed = el.closest('[data-key]')
      const group = el.closest('g[aria-label]')
      const slot = keyed && svg.contains(keyed) ? `k:${keyed.getAttribute('data-key')}` : group ? `a:${group.getAttribute('aria-label')}#${groupOrdinal.get(group)}` : 'h'
      const base = `${si}|${slot}|${el.tagName}`
      const index = counters.get(base) ?? 0
      counters.set(base, index + 1)
      const cs = getComputedStyle(el)
      out.push({ el, base, index, tag: el.tagName, box: boxIn(el, origin), geom: geomOf(el), ctm: ctmOf(el, svg), fill: cs.fill, stroke: cs.stroke })
    }
  })
  return out
}

// --------------------------------------------------------------------------------------------------------------- bookkeeping

function track(root: Element, kind: Running['kind']): Running {
  const r: Running = { kind, started: performance.now(), animations: [], tweens: [] }
  running.set(root, r)
  active.add(root)
  return r
}

/**
 * True while the chart in `root` is still playing (or waiting to play) its entrance. A chart is often redrawn a moment after it
 * first appears (its tile settles its height): that redraw plays the entrance again, so the chart is not left half-grown.
 */
export function isEntering(root: Element): boolean {
  const r = running.get(root)
  if (!r || r.kind !== 'enter') return false
  return !!r.observer || performance.now() - r.started < timing().duration
}

/** Ends any motion running in `root` at its final frame (before a redraw, or when the chart goes away). */
export function stopMotion(root: Element): void {
  const r = running.get(root)
  if (!r) return
  r.observer?.disconnect()
  for (const a of r.animations) a.cancel()
  for (const t of r.tweens) t()
  running.delete(root)
  active.delete(root)
}

/** Brings every chart inside `scope` to its final frame now (an export must not catch a chart half-drawn). */
export function settleMotion(scope: Element): void {
  for (const root of [...active]) if (scope === root || scope.contains(root) || root.contains(scope)) stopMotion(root)
}

function animate(r: Running, el: Element, keyframes: Keyframe[], options: KeyframeAnimationOptions): void {
  const a = el.animate(keyframes, { fill: 'backwards', ...options })
  r.animations.push(a)
}

/** Runs `frame(t)` for t from 0 to 1 over `duration` with the given cubic-bezier; registers a finisher that jumps to t = 1. */
function tween(r: Running, duration: number, delay: number, ease: (t: number) => number, frame: (t: number) => void): void {
  let raf = 0
  let done = false
  const start = performance.now() + delay
  const finish = () => {
    if (done) return
    done = true
    cancelAnimationFrame(raf)
    frame(1)
  }
  const step = (now: number) => {
    if (done) return
    const raw = Math.min(1, Math.max(0, (now - start) / duration))
    frame(ease(raw))
    if (raw < 1) raf = requestAnimationFrame(step)
    else done = true
  }
  frame(0)
  raf = requestAnimationFrame(step)
  r.tweens.push(finish)
}

/** A CSS cubic-bezier(...) string as a function, for the JavaScript tweens. */
function bezier(css: string): (t: number) => number {
  const m = /cubic-bezier\(([^)]+)\)/.exec(css)
  const [x1, y1, x2, y2] = m ? m[1].split(',').map(Number) : [0.42, 0, 0.58, 1]
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
  return (x) => {
    let lo = 0
    let hi = 1
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      if (at(x1, x2, mid) < x) lo = mid
      else hi = mid
    }
    return at(y1, y2, (lo + hi) / 2)
  }
}

/** Starts the animations now when the chart is on screen; otherwise holds them at their first frame until it scrolls into view. */
function whenVisible(root: Element, r: Running): void {
  const box = root.getBoundingClientRect()
  const onScreen = box.bottom > 0 && box.right > 0 && box.top < window.innerHeight && box.left < window.innerWidth
  if (onScreen || typeof IntersectionObserver === 'undefined') return
  for (const a of r.animations) a.pause()
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return
      observer.disconnect()
      r.observer = undefined
      r.started = performance.now()
      for (const a of r.animations) {
        a.currentTime = 0
        a.play()
      }
    },
    { threshold: 0.2 },
  )
  observer.observe(root)
  r.observer = observer
}

// ------------------------------------------------------------------------------------------------------------------- entrance

const POINT = (x: number, y: number) => `${x}px ${y}px`

function hasOwnTransform(el: Element): boolean {
  return !!el.getAttribute('transform')
}

function localBox(el: SVGGraphicsElement): Box {
  const b = el.getBBox()
  return { x: b.x, y: b.y, w: b.width, h: b.height }
}

/** A point given in the svg's own coordinates, in `el`'s user space. */
function toLocal(el: SVGGraphicsElement, svg: SVGSVGElement, x: number, y: number): { x: number; y: number } | null {
  const a = el.getCTM()
  const b = svg.getCTM()
  if (!a || !b) return null
  const p = new DOMPoint(x, y).matrixTransform(b).matrixTransform(a.inverse())
  return { x: p.x, y: p.y }
}

function orientationOf(plot: PlotFigure): { axis: 'x' | 'y'; zero: number } | null {
  const sx = plot.scale?.('x')
  const sy = plot.scale?.('y')
  const ordinal = (s?: PlotScale) => s?.type === 'band' || s?.type === 'point' || s?.type === 'ordinal'
  const pick = (axis: 'x' | 'y', s?: PlotScale) => {
    if (!s?.apply || !s.range) return null
    const [d0, d1] = (s.domain ?? []) as number[]
    const lo = Math.min(Number(d0), Number(d1))
    const hi = Math.max(Number(d0), Number(d1))
    const at = Number.isFinite(lo) && lo <= 0 && hi >= 0 ? 0 : Number.isFinite(lo) ? (Math.abs(lo) < Math.abs(hi) ? lo : hi) : NaN
    const zero = s.apply(at)
    return Number.isFinite(zero) ? { axis, zero } : null
  }
  if (ordinal(sx) && !ordinal(sy)) return pick('y', sy)
  if (ordinal(sy) && !ordinal(sx)) return pick('x', sx)
  return pick('y', sy)
}

/** For hand-drawn bars: the edge most of the rects share (their baseline), along whichever axis shares one. */
function sharedBaseline(rects: SVGGraphicsElement[]): { axis: 'x' | 'y'; at: number; el: SVGGraphicsElement }[] | null {
  if (rects.length < 2) return null
  const boxes = rects.map((el) => ({ el, b: localBox(el) }))
  const best = (axis: 'x' | 'y') => {
    const count = new Map<number, number>()
    for (const { b } of boxes) {
      const edges = axis === 'y' ? [b.y, b.y + b.h] : [b.x, b.x + b.w]
      for (const e of new Set(edges.map((v) => Math.round(v)))) count.set(e, (count.get(e) ?? 0) + 1)
    }
    let at = NaN
    let n = 0
    for (const [e, c] of count) if (c > n) [at, n] = [e, c]
    return { at, share: n / boxes.length }
  }
  const y = best('y')
  const x = best('x')
  const pick = y.share >= x.share ? { axis: 'y' as const, ...y } : { axis: 'x' as const, ...x }
  if (pick.share < 0.6) return null
  return boxes.map(({ el }) => ({ axis: pick.axis, at: pick.at, el }))
}

function grow(r: Running, el: SVGGraphicsElement, axis: 'x' | 'y', at: number, t: Timing, delay: number): void {
  // a CSS transform would replace the element's own transform attribute for the length of the animation
  if (hasOwnTransform(el)) return fadeIn(r, el, t.duration, delay)
  const b = localBox(el)
  if (b.w === 0 || b.h === 0) return
  const o = axis === 'y' ? POINT(0, Math.min(b.h, Math.max(0, at - b.y))) : POINT(Math.min(b.w, Math.max(0, at - b.x)), 0)
  ;(el as SVGElement).style.transformBox = 'fill-box'
  animate(r, el, [{ transform: axis === 'y' ? 'scaleY(0)' : 'scaleX(0)', transformOrigin: o }, { transform: 'none', transformOrigin: o }], {
    duration: t.duration - t.stagger,
    delay,
    easing: t.ease,
  })
}

function draw(r: Running, el: Element, t: Timing, delay: number, duration = t.duration - t.stagger): void {
  animate(r, el, [{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration, delay, easing: t.ease })
}

function pop(r: Running, el: SVGGraphicsElement, t: Timing, delay: number): void {
  if (hasOwnTransform(el)) return fadeIn(r, el, t.duration, delay)
  ;(el as SVGElement).style.transformBox = 'fill-box'
  animate(r, el, [{ opacity: 0, transform: 'scale(0.4)', transformOrigin: 'center' }, { opacity: 1, transform: 'none', transformOrigin: 'center' }], {
    duration: (t.duration - t.stagger) * 0.8,
    delay,
    easing: t.ease,
  })
}

function fadeIn(r: Running, el: Element, duration: number, delay: number, easing = 'ease-out'): void {
  animate(r, el, [{ opacity: 0 }, { opacity: 1 }], { duration, delay, easing })
}

function radial(r: Running, el: SVGGraphicsElement, svg: SVGSVGElement, centre: { x: number; y: number }, t: Timing, delay: number): void {
  const p = hasOwnTransform(el) ? null : toLocal(el, svg, centre.x, centre.y)
  if (!p) return fadeIn(r, el, t.duration, delay)
  const b = localBox(el)
  const o = POINT(p.x - b.x, p.y - b.y)
  ;(el as SVGElement).style.transformBox = 'fill-box'
  animate(r, el, [{ opacity: 0, transform: 'scale(0.2) rotate(-20deg)', transformOrigin: o }, { opacity: 1, transform: 'none', transformOrigin: o }], {
    duration: t.duration - t.stagger,
    delay,
    easing: t.ease,
  })
}

/** Delays that sweep across the chart along x (or y): a short, capped ripple. */
function sweep(els: SVGGraphicsElement[], t: Timing, along: 'x' | 'y' = 'x'): Map<Element, number> {
  const pos = els.map((el) => {
    const b = el.getBoundingClientRect()
    return along === 'x' ? b.left + b.width / 2 : b.top + b.height / 2
  })
  const lo = Math.min(...pos)
  const hi = Math.max(...pos)
  const span = hi - lo || 1
  return new Map(els.map((el, i) => [el, ((pos[i] - lo) / span) * t.stagger]))
}

function centreOf(svg: SVGSVGElement): { x: number; y: number } {
  const cx = Number(svg.dataset.cx)
  const cy = Number(svg.dataset.cy)
  if (Number.isFinite(cx) && Number.isFinite(cy) && svg.dataset.cx !== undefined) return { x: cx, y: cy }
  const vb = svg.viewBox?.baseVal
  if (vb && vb.width) return { x: vb.x + vb.width / 2, y: vb.y + vb.height / 2 }
  const b = svg.getBoundingClientRect()
  return { x: b.width / 2, y: b.height / 2 }
}

function enterSvg(r: Running, svg: SVGSVGElement, t: Timing): void {
  const marks = marksOf(svg)
  if (marks.length === 0) return
  const labels = marks.filter((m) => m.tagName === 'text')
  const shapes = marks.filter((m) => m.tagName !== 'text')
  for (const l of labels) fadeIn(r, l, t.duration * (1 - LABEL_START), t.duration * LABEL_START)
  if (shapes.length > PER_MARK_LIMIT) {
    draw(r, svg, t, 0, t.duration)
    return
  }
  const plot = plotOf(svg)
  const mode = (svg.closest('[data-enter]') as HTMLElement | SVGElement | null)?.dataset.enter as EnterMode | undefined
  if (plot && (!mode || mode === 'plot')) return enterPlot(r, svg, plot, shapes, t)
  switch (mode) {
    case 'bars-x':
    case 'bars': {
      const rects = shapes.filter((s) => s.tagName === 'rect')
      const shared = mode === 'bars' ? sharedBaseline(rects) : null
      const delays = sweep(rects, t, shared?.[0]?.axis === 'x' ? 'y' : 'x')
      if (shared) for (const s of shared) grow(r, s.el, s.axis, s.at, t, delays.get(s.el) ?? 0)
      else for (const el of rects) grow(r, el, 'x', localBox(el).x, t, delays.get(el) ?? 0)
      for (const el of shapes) if (el.tagName !== 'rect') fadeIn(r, el, t.duration, 0)
      return
    }
    case 'cells': {
      const delays = sweep(shapes, t)
      for (const el of shapes) pop(r, el, t, delays.get(el) ?? 0)
      return
    }
    case 'radial': {
      const c = centreOf(svg)
      for (const el of shapes) radial(r, el, svg, c, t, 0)
      return
    }
    case 'flow': {
      for (const el of shapes) {
        if (el.tagName === 'path') draw(r, el, t, t.duration * 0.25, t.duration * 0.75)
        else fadeIn(r, el, t.duration * 0.4, 0)
      }
      return
    }
    case 'draw': {
      const delays = sweep(shapes, t, 'y')
      for (const el of shapes) draw(r, el, t, delays.get(el) ?? 0)
      return
    }
    case 'pop': {
      const delays = sweep(shapes, t)
      for (const el of shapes) pop(r, el, t, delays.get(el) ?? 0)
      return
    }
    default:
      fadeIn(r, svg, t.duration, 0)
  }
}

function enterPlot(r: Running, svg: SVGSVGElement, plot: PlotFigure, shapes: SVGGraphicsElement[], t: Timing): void {
  const orient = orientationOf(plot)
  const byGroup = new Map<string, SVGGraphicsElement[]>()
  for (const el of shapes) {
    const label = groupLabel(el, svg) ?? ''
    byGroup.set(label, [...(byGroup.get(label) ?? []), el])
  }
  for (const [label, els] of byGroup) {
    if (/^(bar|rect)/.test(label) && orient) {
      const delays = sweep(els, t, orient.axis === 'y' ? 'x' : 'y')
      for (const el of els) grow(r, el, orient.axis, orient.zero, t, delays.get(el) ?? 0)
    } else if (/^(line|area|link|difference|rule|arrow)/.test(label)) {
      for (const el of els) draw(r, el, t, 0)
    } else if (/^(cell|waffle|raster|contour|density|hexagon)/.test(label)) {
      const delays = sweep(els, t)
      for (const el of els) fadeIn(r, el, t.duration - t.stagger, delays.get(el) ?? 0)
    } else if (/^(dot|tick|image|vector|hexgrid)/.test(label)) {
      const delays = sweep(els, t)
      for (const el of els) pop(r, el, t, delays.get(el) ?? 0)
    } else {
      for (const el of els) fadeIn(r, el, t.duration, 0)
    }
  }
}

/** Plays the chart's entrance (or, under reduced motion, a short fade). Safe to call on any container; tables and maps are left alone. */
export function playEntrance(root: Element): void {
  const mode = motionMode()
  if (mode === 'off') return
  stopMotion(root)
  const svgs = svgsOf(root)
  if (svgs.length === 0) return
  const t = timing()
  const r = track(root, 'enter')
  if (mode === 'fade') for (const svg of svgs) fadeIn(r, svg, t.fade, 0)
  else for (const svg of svgs) enterSvg(r, svg, t)
  whenVisible(root, r)
  finishLater(root, r)
}

function finishLater(root: Element, r: Running): void {
  Promise.all(r.animations.map((a) => a.finished.catch(() => undefined))).then(() => {
    if (running.get(root) === r && r.tweens.length === 0) {
      running.delete(root)
      active.delete(root)
    }
  })
}

// --------------------------------------------------------------------------------------------------------------------- update

const TOKEN = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g

/** Splits a path (or points list) into its commands and numbers; null when it holds anything else. */
function parsePath(d: string): { cmds: string; nums: number[]; flags: Set<number> } | null {
  let cmds = ''
  const nums: number[] = []
  const flags = new Set<number>()
  let arcArg = -1
  for (const m of d.matchAll(TOKEN)) {
    if (m[1]) {
      cmds += m[1]
      arcArg = /[Aa]/.test(m[1]) ? 0 : -1
    } else {
      // an arc's large-arc and sweep flags (its 4th and 5th numbers) are 0 or 1: they switch, never tween
      if (arcArg >= 0) {
        if (arcArg % 7 === 3 || arcArg % 7 === 4) flags.add(nums.length)
        arcArg++
      }
      nums.push(Number(m[2]))
    }
  }
  return nums.length ? { cmds, nums, flags } : null
}

/** An interpolator between two paths with the same commands, or null when they cannot be tweened point for point. */
export function pathTween(from: string, to: string): ((t: number) => string) | null {
  const a = parsePath(from)
  const b = parsePath(to)
  if (!a || !b || a.cmds !== b.cmds || a.nums.length !== b.nums.length) return null
  // rebuild on the target's text, swapping each number in turn
  const parts = to.split(TOKEN)
  return (t) => {
    let n = 0
    let out = ''
    for (let i = 0; i < parts.length; i += 3) {
      out += parts[i] ?? ''
      const cmd = parts[i + 1]
      const num = parts[i + 2]
      if (cmd) out += cmd
      else if (num !== undefined) {
        const k = n++
        const v = b.flags.has(k) ? b.nums[k] : a.nums[k] + (b.nums[k] - a.nums[k]) * t
        out += Math.round(v * 100) / 100
      }
    }
    return out
  }
}

function pair(before: Scene, after: Scene): Map<Snap, Snap> {
  const group = (s: Scene) => {
    const m = new Map<string, Snap[]>()
    for (const x of s) m.set(x.base, [...(m.get(x.base) ?? []), x])
    return m
  }
  const old = group(before)
  const out = new Map<Snap, Snap>()
  for (const [base, now] of group(after)) {
    const was = old.get(base)
    if (!was) continue
    if (was.length === now.length) {
      now.forEach((s, i) => out.set(s, was[i]))
      continue
    }
    // a group that gained or lost marks: pair by colour, then by order within the colour
    const byColour = new Map<string, Snap[]>()
    for (const w of was) byColour.set(w.fill + w.stroke, [...(byColour.get(w.fill + w.stroke) ?? []), w])
    const used = new Map<string, number>()
    for (const s of now) {
      const k = s.fill + s.stroke
      const i = used.get(k) ?? 0
      used.set(k, i + 1)
      const w = byColour.get(k)?.[i]
      if (w) out.set(s, w)
    }
  }
  return out
}

/** Moves every mark from where it was (`before`) to where it is now (`after`, captured just after the redraw). */
export function playUpdate(root: Element, before: Scene, after: Scene): void {
  const mode = motionMode()
  if (mode === 'off') return
  stopMotion(root)
  const t = timing()
  const r = track(root, 'update')
  if (mode === 'fade' || before.length === 0 || after.length > SCENE_LIMIT) {
    for (const svg of svgsOf(root)) fadeIn(r, svg, t.fade, 0)
    finishLater(root, r)
    return
  }
  const matched = pair(before, after)
  const ease = bezier(t.updateEase)
  const options = { duration: t.duration, easing: t.updateEase }
  for (const now of after) {
    const was = matched.get(now)
    const el = now.el
    if (!was) {
      fadeIn(r, el, t.duration * 0.6, t.duration * 0.4)
      continue
    }
    // colour
    const colour: Keyframe[] = []
    if (was.fill !== now.fill && was.fill !== 'none' && now.fill !== 'none') colour.push({ fill: was.fill }, { fill: now.fill })
    if (colour.length) animate(r, el, colour, options)
    if (was.stroke !== now.stroke && was.stroke !== 'none' && now.stroke !== 'none') animate(r, el, [{ stroke: was.stroke }, { stroke: now.stroke }], options)
    // geometry
    if (now.geom !== null) {
      if (was.geom === now.geom && was.ctm === now.ctm) continue
      const tw = was.geom !== null && was.ctm === now.ctm ? (now.tag === 'line' ? lineTween(was.geom, now.geom) : pathTween(was.geom, now.geom)) : null
      if (!tw) {
        fadeIn(r, el, t.duration * 0.6, t.duration * 0.4)
        continue
      }
      const write = writer(el, now.tag)
      tween(r, t.duration, 0, ease, (k) => write(k >= 1 ? now.geom! : tw(k)))
      continue
    }
    if (!was.box || !now.box || hasOwnTransform(el)) continue
    const dx = was.box.x - now.box.x
    const dy = was.box.y - now.box.y
    const text = now.tag === 'text'
    const sx = text || now.box.w === 0 ? 1 : was.box.w / now.box.w
    const sy = text || now.box.h === 0 ? 1 : was.box.h / now.box.h
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.01 && Math.abs(sy - 1) < 0.01) continue
    ;(el as SVGElement).style.transformBox = 'fill-box'
    animate(r, el, [{ transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], options)
  }
  finishLater(root, r)
}

function lineTween(from: string, to: string): ((t: number) => string) | null {
  const a = from.split(' ').map(Number)
  const b = to.split(' ').map(Number)
  if (a.length !== 4 || b.length !== 4 || [...a, ...b].some((v) => !Number.isFinite(v))) return null
  return (t) => a.map((v, i) => v + (b[i] - v) * t).join(' ')
}

function writer(el: Element, tag: string): (value: string) => void {
  if (tag === 'path') return (v) => el.setAttribute('d', v)
  if (tag === 'line')
    return (v) => {
      const [x1, y1, x2, y2] = v.split(' ')
      el.setAttribute('x1', x1)
      el.setAttribute('y1', y1)
      el.setAttribute('x2', x2)
      el.setAttribute('y2', y2)
    }
  return (v) => el.setAttribute('points', v)
}

/** Which entrance an Explore (chart builder) mark uses. */
export function enterModeForMark(mark: string): EnterMode {
  switch (mark) {
    case 'bar':
    case 'histogram':
    case 'box':
      return 'bars'
    case 'line':
    case 'area':
    case 'density':
    case 'trail':
    case 'rule':
      return 'draw'
    case 'scatter':
    case 'tick':
    case 'text':
      return 'pop'
    case 'heatmap':
    case 'waffle':
    case 'treemap':
      return 'cells'
    case 'pie':
    case 'radar':
    case 'sunburst':
    case 'chord':
      return 'radial'
    case 'sankey':
      return 'flow'
    default:
      return 'fade'
  }
}
