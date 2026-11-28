import { useEffect, useRef } from 'react'
import { isOverlayOpen, isShortcutBlocked } from './overlays'

/**
 * The replay page's one keyboard handler. There is a single `keydown` listener on the window; a component that owns
 * some keys passes a map to `usePageKeys` and the listener calls it. #4 adds the transport keys (Space, J K L, arrows,
 * I O M ...) and #6 the keys 1 to 9 the same way, each in its own component: no new listener, no edit here.
 *
 * Before any map is asked, the event is dropped when it comes from a text field (INPUT, SELECT, TEXTAREA, an editable
 * element), when Ctrl, Meta or Alt is held (Shift is allowed: Shift+Space is a key of its own), or while a dialog or
 * box is open: `isShortcutBlocked` for the keys it lists, and Esc, which the open overlay closes itself.
 *
 * The map's key is `KeyboardEvent.key` in lower case: `escape`, ` ` (Space), `j`, `1`, `arrowleft`. A handler gets the
 * event (check `e.shiftKey`, `e.repeat`). The key's default action is cancelled after the handler runs unless it
 * returns `false`. When two maps name the same key, the one registered last (the component mounted last) wins.
 */
export type KeyHandler = (e: KeyboardEvent) => void | false
export type KeyMap = Record<string, KeyHandler>

const maps: { current: KeyMap }[] = []

const isTextTarget = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null
  if (!el || typeof el.closest !== 'function') return false
  return el.closest('input,select,textarea,[contenteditable=""],[contenteditable="true"]') !== null
}

/** The key a map is looked up by. */
export const keyName = (e: { key: string }): string => (e.key === 'Spacebar' ? ' ' : e.key.toLowerCase())

/** Exported for tests: runs one keydown through the guards and the registered maps. */
export function handlePageKey(e: KeyboardEvent): void {
  if (isTextTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
  const key = keyName(e)
  if (isShortcutBlocked(e) || (key === 'escape' && isOverlayOpen())) return
  for (let i = maps.length - 1; i >= 0; i--) {
    const h = maps[i]?.current[key]
    if (h) {
      if (h(e) !== false) e.preventDefault()
      return
    }
  }
}

/** Gives the page's key handler these keys while the component is mounted. The map may change on every render. */
export function usePageKeys(map: KeyMap): void {
  const ref = useRef<KeyMap>(map)
  ref.current = map
  useEffect(() => {
    if (maps.length === 0) window.addEventListener('keydown', handlePageKey)
    maps.push(ref)
    return () => {
      maps.splice(maps.indexOf(ref), 1)
      if (maps.length === 0) window.removeEventListener('keydown', handlePageKey)
    }
  }, [])
}
