/**
 * Mouse input source (bound to the game canvas only, so clicks on UI never
 * fight). Per mode:
 *   mouse   cursor offset from screen centre = movement stick (with a dead
 *           zone), left = Punch, right = Kick, wheel button = Block (held),
 *           fast flick up = uppercut, fast horizontal flick = hook.
 *   hybrid  left = Punch, right = Kick (middle-drag/wheel stay with the camera).
 *   keyboard  no gameplay on the mouse (it only drives the camera).
 */
import type { ControlMode } from './bindings'
import type { HoldAction, InputState } from './InputState'

export const STICK_DEAD_ZONE = 0.12 // fraction of half the smaller screen side
const STICK_FULL = 0.55
const FLICK_WINDOW_MS = 140
const FLICK_COOLDOWN_MS = 450

export function attachMouse(input: InputState, el: HTMLElement, mode: ControlMode): () => void {
  if (mode === 'keyboard') return () => {}
  const held = new Set<HoldAction>()
  let axis = { x: 0, y: 0 }
  const samples: { t: number; x: number; y: number }[] = []
  let lastFlick = 0

  const publish = () => input.setSource('mouse', { held: new Set(held), axis })

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return // touch gets its own mode later
    if (e.button === 0) input.trigger('Punch')
    else if (e.button === 2) input.trigger('Kick')
    else if (e.button === 1 && mode === 'mouse') {
      e.preventDefault() // no auto-scroll
      held.add('Block')
      publish()
    }
  }
  const onPointerUp = (e: PointerEvent) => {
    if (e.button === 1 && held.delete('Block')) publish()
  }
  // middle-click auto-scroll is started from mousedown in some browsers
  const onMouseDown = (e: MouseEvent) => {
    if (e.button === 1) e.preventDefault()
  }
  const onContext = (e: Event) => e.preventDefault()

  const onMove = (e: PointerEvent) => {
    if (mode !== 'mouse' || e.pointerType === 'touch') return
    const r = el.getBoundingClientRect()
    const half = Math.min(r.width, r.height) / 2
    // virtual stick: screen up = towards the opponent, sideways = sidestep
    const dx = (e.clientX - (r.left + r.width / 2)) / half
    const dy = -(e.clientY - (r.top + r.height / 2)) / half
    const len = Math.hypot(dx, dy)
    if (len <= STICK_DEAD_ZONE) axis = { x: 0, y: 0 }
    else {
      const m = Math.min(1, (len - STICK_DEAD_ZONE) / (STICK_FULL - STICK_DEAD_ZONE))
      axis = { x: (dx / len) * m, y: (dy / len) * m }
    }
    // gestures: a fast flick (large displacement in a short window)
    const now = performance.now()
    samples.push({ t: now, x: e.clientX, y: e.clientY })
    while (samples.length && now - samples[0].t > FLICK_WINDOW_MS) samples.shift()
    if (samples.length > 2 && now - lastFlick > FLICK_COOLDOWN_MS) {
      const fx = e.clientX - samples[0].x,
        fy = e.clientY - samples[0].y
      if (-fy > r.height * 0.2 && Math.abs(fy) > Math.abs(fx) * 1.5) {
        lastFlick = now
        samples.length = 0
        input.trigger('SpecialAttack', 1)
      } else if (Math.abs(fx) > r.width * 0.2 && Math.abs(fx) > Math.abs(fy) * 1.5) {
        lastFlick = now
        samples.length = 0
        input.trigger('SpecialAttack', 2)
      }
    }
    publish()
  }
  // pointer over UI or outside the window: stop moving
  const onLeave = () => {
    axis = { x: 0, y: 0 }
    held.clear()
    samples.length = 0
    publish()
  }

  el.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointerup', onPointerUp)
  el.addEventListener('mousedown', onMouseDown)
  el.addEventListener('auxclick', onContext)
  el.addEventListener('contextmenu', onContext)
  el.addEventListener('pointermove', onMove)
  el.addEventListener('pointerleave', onLeave)
  window.addEventListener('blur', onLeave)
  publish()
  return () => {
    el.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('pointerup', onPointerUp)
    el.removeEventListener('mousedown', onMouseDown)
    el.removeEventListener('auxclick', onContext)
    el.removeEventListener('contextmenu', onContext)
    el.removeEventListener('pointermove', onMove)
    el.removeEventListener('pointerleave', onLeave)
    window.removeEventListener('blur', onLeave)
    input.clearSource('mouse')
  }
}
