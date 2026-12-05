/**
 * Safe-area CSS vars (--sat/--sab/--sal/--sar) in CSS pixels.
 *
 * Native hosts inject these (Android MainActivity WindowInsets; iOS
 * safe_area_edge.m after forcing the WKWebView edge-to-edge). CSS uses
 * max(env(safe-area-inset-*), var(--sa*)) so we never double-count when
 * both env() and the vars are set to the same inset, and we still work
 * when WKWebView/Chromium reports env() as 0.
 *
 * Do not treat keyboard/IME height as --sab: that would inflate the tab
 * bar. Keyboard avoidance stays with visualViewport / scrollIntoView.
 */

export type SafeAreaInsets = { top: number; bottom: number; left: number; right: number }

const ZERO: SafeAreaInsets = { top: 0, bottom: 0, left: 0, right: 0 }

function px(n: number): string {
  const v = Number.isFinite(n) ? Math.max(0, n) : 0
  return `${v.toFixed(2)}px`
}

export function applySafeArea(insets: Partial<SafeAreaInsets>, source = 'js'): SafeAreaInsets {
  const next: SafeAreaInsets = {
    top: insets.top ?? 0,
    bottom: insets.bottom ?? 0,
    left: insets.left ?? 0,
    right: insets.right ?? 0,
  }
  const root = document.documentElement
  root.style.setProperty('--sat', px(next.top))
  root.style.setProperty('--sab', px(next.bottom))
  root.style.setProperty('--sal', px(next.left))
  root.style.setProperty('--sar', px(next.right))
  root.setAttribute('data-safe-area', source)
  return next
}

/** Read env(safe-area-inset-*) via a probe when native has not set vars yet. */
export function readCssEnvSafeArea(): SafeAreaInsets {
  if (typeof document === 'undefined') return { ...ZERO }
  const el = document.createElement('div')
  el.style.cssText =
    'position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;' +
    'padding-top:env(safe-area-inset-top,0px);' +
    'padding-right:env(safe-area-inset-right,0px);' +
    'padding-bottom:env(safe-area-inset-bottom,0px);' +
    'padding-left:env(safe-area-inset-left,0px);'
  document.documentElement.appendChild(el)
  const cs = getComputedStyle(el)
  const parse = (v: string) => {
    const n = parseFloat(v)
    return Number.isFinite(n) ? n : 0
  }
  const out: SafeAreaInsets = {
    top: parse(cs.paddingTop),
    right: parse(cs.paddingRight),
    bottom: parse(cs.paddingBottom),
    left: parse(cs.paddingLeft),
  }
  el.remove()
  return out
}

function onBabySafeArea(ev: Event) {
  const d = (ev as CustomEvent).detail || {}
  applySafeArea(
    {
      top: Number(d.top) || 0,
      bottom: Number(d.bottom) || 0,
      left: Number(d.left) || 0,
      right: Number(d.right) || 0,
    },
    String(d.source || 'event'),
  )
}

/**
 * Start listening. Native injection wins; we only fill from CSS env when
 * vars are still at the stylesheet defaults (0px) so we do not overwrite
 * a real native inset with a stale env probe.
 */
export function initSafeArea(): () => void {
  window.addEventListener('baby-safe-area', onBabySafeArea as EventListener)

  const boot = () => {
    const root = document.documentElement
    const cur = getComputedStyle(root).getPropertyValue('--sab').trim()
    // Native hosts set data-safe-area; skip probe if already marked.
    if (root.getAttribute('data-safe-area')) return
    if (cur && cur !== '0px') return
    const env = readCssEnvSafeArea()
    if (env.top || env.bottom || env.left || env.right) {
      applySafeArea(env, 'css-env')
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true })
  } else {
    boot()
  }
  // Late navigation / first layout after WebView finish.
  window.setTimeout(boot, 50)
  window.setTimeout(boot, 300)

  const onOrient = () => window.setTimeout(boot, 100)
  window.addEventListener('orientationchange', onOrient)
  window.addEventListener('resize', onOrient)

  return () => {
    window.removeEventListener('baby-safe-area', onBabySafeArea as EventListener)
    window.removeEventListener('orientationchange', onOrient)
    window.removeEventListener('resize', onOrient)
  }
}
