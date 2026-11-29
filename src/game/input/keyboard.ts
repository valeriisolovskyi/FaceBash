import type { ActionId, InputState } from './InputState'

type Dir = 'up' | 'down' | 'left' | 'right'
type Binding = Dir | 'block' | ActionId

/** Physical key codes (layout independent: WASD works on AZERTY positions too). */
export const KEY_BINDINGS: Record<string, Binding> = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  ShiftLeft: 'block',
  ShiftRight: 'block',
  Space: 'punch',
  KeyE: 'kick',
  KeyQ: 'uppercut',
  KeyR: 'reset',
}

const TEXT_INPUT_TYPES = new Set(['text', 'email', 'number', 'password', 'search', 'tel', 'url'])

/** Typing into a text field must never move the fighter. */
function isTextEntry(el: EventTarget | null) {
  if (!(el instanceof HTMLElement)) return false
  if (el.isContentEditable || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true
  return el instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(el.type)
}

/** Wires window keyboard events into an InputState. Returns a detach function. */
export function attachKeyboard(input: InputState): () => void {
  const held = new Set<Binding>()
  const publish = () =>
    input.setSource('keyboard', {
      x: (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0),
      y: (held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0),
      block: held.has('block'),
    })

  const onDown = (e: KeyboardEvent) => {
    const b = KEY_BINDINGS[e.code]
    if (!b || isTextEntry(e.target) || e.ctrlKey || e.metaKey || e.altKey) return
    // modal dialogs (e.g. the face scanner) keep normal keyboard behaviour
    if (document.querySelector('[role="dialog"]')) return
    e.preventDefault()
    // a clicked button/slider keeps focus; release it so Space doesn't press it
    // and arrows don't move a slider, and the game keeps receiving keys
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body && !isTextEntry(active)) active.blur()
    if (b === 'up' || b === 'down' || b === 'left' || b === 'right' || b === 'block') {
      held.add(b)
      publish()
    } else if (!e.repeat) input.trigger(b)
  }
  const onUp = (e: KeyboardEvent) => {
    const b = KEY_BINDINGS[e.code]
    if (!b) return
    if (held.delete(b)) publish()
  }
  // never leave keys "stuck" when the window loses focus mid-press
  const releaseAll = () => {
    held.clear()
    publish()
  }
  const onVisibility = () => document.hidden && releaseAll()

  window.addEventListener('keydown', onDown)
  window.addEventListener('keyup', onUp)
  window.addEventListener('blur', releaseAll)
  document.addEventListener('visibilitychange', onVisibility)
  publish()
  return () => {
    window.removeEventListener('keydown', onDown)
    window.removeEventListener('keyup', onUp)
    window.removeEventListener('blur', releaseAll)
    document.removeEventListener('visibilitychange', onVisibility)
    input.clearSource('keyboard')
  }
}
