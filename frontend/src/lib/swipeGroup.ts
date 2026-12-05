/** Only one SwipeAction stays open at a time across lists. */
type Closer = { close: () => void }

let openRef: Closer | null = null

export function registerSwipeReveal(inst: Closer | null | undefined) {
  if (!inst) return
  if (openRef && openRef !== inst) {
    try { openRef.close() } catch { /* ignore */ }
  }
  openRef = inst
}

export function registerSwipeClose(inst: Closer | null | undefined) {
  if (openRef === inst) openRef = null
}

export function closeOpenSwipe() {
  if (openRef) {
    try { openRef.close() } catch { /* ignore */ }
    openRef = null
  }
}
