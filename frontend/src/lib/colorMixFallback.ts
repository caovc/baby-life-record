/**
 * Honor / Huawei system WebViews (com.hihonor.webview, often Chromium < 111)
 * do not resolve color-mix(). @antdv-next/mobile paints every popup, modal and
 * dialog from `--am-color-bg-elevated`, which is a color-mix(). When that
 * function fails at computed-value time the background is dropped and the
 * sheet is transparent.
 *
 * Working engines mix the light-theme 0% formula to opaque white and get no
 * class, so the solid fallback in theme.css never applies.
 */

const MARK = 'am-no-color-mix'

/** Same formula as `--am-color-bg-elevated` in the light theme (0% mix → white). */
const PROBE_STYLE = [
  'position:fixed',
  'left:0',
  'top:0',
  'width:4px',
  'height:4px',
  'visibility:hidden',
  'pointer-events:none',
  '--am-color-text-base:#000',
  '--am-mix-bg-elevated:0%',
  '--am-color-bg-base:#fff',
  '--probe:color-mix(in srgb, var(--am-color-text-base) var(--am-mix-bg-elevated), var(--am-color-bg-base))',
  'background-color:var(--probe)',
].join(';')

export function isOpaqueWhite(color: string): boolean {
  const c = color.replace(/\s+/g, '').toLowerCase()
  return c === 'rgb(255,255,255)'
    || c === 'rgba(255,255,255,1)'
    || c === 'color(srgb111)'
    || c === 'color(srgb111/1)'
}

/** True when the popup surface color would not paint. */
export function sheetColorMixBroken(): boolean {
  if (typeof document === 'undefined') return false
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  el.style.cssText = PROBE_STYLE
  document.documentElement.appendChild(el)
  const raw = getComputedStyle(el).backgroundColor
  el.remove()
  return !isOpaqueWhite(raw)
}

export function installColorMixFallback(): void {
  if (typeof document === 'undefined') return
  if (sheetColorMixBroken()) document.documentElement.classList.add(MARK)
}
