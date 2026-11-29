/**
 * Control modes and their physical → logical bindings. This is the single
 * source of truth for both the input sources and the on-screen hints.
 */
import type { HoldAction, TriggerAction } from './InputState'

/** 'touch' is reserved for future mobile controls (a separate source). */
export type ControlMode = 'mouse' | 'keyboard' | 'hybrid'
export const CONTROL_MODES: ControlMode[] = ['mouse', 'keyboard', 'hybrid']

export type CameraKey = 'CamLeft' | 'CamRight' | 'CamUp' | 'CamDown' | 'ZoomIn' | 'ZoomOut'

export type KeyBinding =
  | { hold: HoldAction }
  | { trigger: TriggerAction; variant?: number }
  | { camera: CameraKey }

const hold = (a: HoldAction): KeyBinding => ({ hold: a })
const trig = (a: TriggerAction, variant?: number): KeyBinding => ({ trigger: a, variant })
const cam = (c: CameraKey): KeyBinding => ({ camera: c })

const WASD = {
  KeyW: hold('MoveForward'),
  KeyS: hold('MoveBackward'),
  KeyA: hold('MoveLeft'),
  KeyD: hold('MoveRight'),
}

/** Keyboard bindings per mode (physical key codes, layout independent). */
export const KEY_BINDINGS: Record<ControlMode, Record<string, KeyBinding>> = {
  keyboard: {
    ...WASD,
    Space: trig('Punch'),
    KeyE: trig('Kick'),
    KeyQ: trig('SpecialAttack', 1),
    ShiftLeft: hold('Block'),
    ShiftRight: hold('Block'),
    KeyR: trig('Reset'),
    ArrowLeft: cam('CamLeft'),
    ArrowRight: cam('CamRight'),
    ArrowUp: cam('CamUp'),
    ArrowDown: cam('CamDown'),
    Equal: cam('ZoomIn'),
    NumpadAdd: cam('ZoomIn'),
    Minus: cam('ZoomOut'),
    NumpadSubtract: cam('ZoomOut'),
  },
  hybrid: {
    ...WASD,
    ShiftLeft: hold('Block'),
    ShiftRight: hold('Block'),
    KeyQ: trig('SpecialAttack', 1),
    KeyE: trig('SpecialAttack', 2),
    KeyR: trig('Reset'),
  },
  // mouse-only play: the keyboard only keeps the "reset position" system key
  mouse: { KeyR: trig('Reset') },
}

/** Keyboard mode motion input: back → forward → Punch within this window. */
export const MOTION_WINDOW_MS = 500

export interface ModeInfo {
  title: string
  icon: string
  description: string
  /** [input, action] pairs shown in settings cards and the in-game guide. */
  hints: [string, string][]
}

export const MODE_INFO: Record<ControlMode, ModeInfo> = {
  mouse: {
    title: 'Mouse Only',
    icon: '🖱️',
    description:
      'Steer by moving the cursor away from the centre of the screen. Click to strike, flick for specials. The camera frames the fight automatically.',
    hints: [
      ['Cursor ↑ ↓', 'Advance / retreat'],
      ['Cursor ← →', 'Sidestep'],
      ['Left click', 'Punch'],
      ['Right click', 'Kick'],
      ['Wheel button', 'Block (hold)'],
      ['Flick ↑', 'Uppercut'],
      ['Flick ← →', 'Hook'],
      ['Wheel', 'Zoom'],
    ],
  },
  keyboard: {
    title: 'Keyboard Only',
    icon: '⌨️',
    description: 'Classic arcade layout. Arrow keys move the camera; a back-forward motion before Space throws a hook.',
    hints: [
      ['W / S', 'Advance / retreat'],
      ['A / D', 'Sidestep'],
      ['Space', 'Punch'],
      ['E', 'Kick'],
      ['Q', 'Uppercut'],
      ['S, W, Space', 'Hook'],
      ['Shift', 'Block'],
      ['Arrows / + −', 'Camera / zoom'],
      ['R', 'Reset'],
    ],
  },
  hybrid: {
    title: 'Hybrid',
    icon: '⌨️🖱️',
    description: 'Move with WASD, strike with the mouse. Middle-drag orbits the camera, the wheel zooms.',
    hints: [
      ['W / S', 'Advance / retreat'],
      ['A / D', 'Sidestep'],
      ['Left click', 'Punch'],
      ['Right click', 'Kick'],
      ['Q', 'Uppercut'],
      ['E', 'Hook'],
      ['Shift', 'Block'],
      ['Middle drag', 'Orbit camera'],
      ['Wheel', 'Zoom'],
      ['R', 'Reset'],
    ],
  },
}
