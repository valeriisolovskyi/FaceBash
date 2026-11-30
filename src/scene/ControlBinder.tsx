import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { MOUSE } from 'three'
import { matchStore } from '../app/match'
import { navStore } from '../app/nav'
import { useSelect } from '../app/store'
import type { ControlMode } from '../game/input/bindings'
import { useControlMode } from '../game/input/controlSettings'
import { playerInput } from '../game/input/InputState'
import { attachKeyboard } from '../game/input/keyboard'
import { attachMouse } from '../game/input/mouse'

/**
 * Mouse buttons left to the orbit camera in each mode, so camera and combat
 * never fight over the same button (null = button not used by the camera).
 */
const CAMERA_BUTTONS: Record<ControlMode, { LEFT: MOUSE | null; MIDDLE: MOUSE | null; RIGHT: MOUSE | null }> = {
  keyboard: { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.PAN },
  hybrid: { LEFT: null, MIDDLE: MOUSE.ROTATE, RIGHT: null },
  mouse: { LEFT: null, MIDDLE: null, RIGHT: null },
}
/** Menus with a 3D preview: plain drag-to-orbit, wheel zoom. */
const MENU_BUTTONS = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.DOLLY, RIGHT: null }

/**
 * Attaches the input sources for the active control mode, only while a
 * round is live (menus never move the fighter). Switches modes live.
 */
export function ControlBinder() {
  const mode = useControlMode()
  const gl = useThree((s) => s.gl)
  const controls = useThree((s) => s.controls) as unknown as { mouseButtons: unknown } | null
  const roundLive = useSelect(matchStore, (m) => m.phase === 'fight' && !m.paused)
  const onFightScreen = useSelect(navStore, (n) => n.screen === 'fight')
  const live = roundLive && onFightScreen

  useEffect(() => {
    if (!live) return
    const detachKeys = attachKeyboard(playerInput, mode)
    const detachMouse = attachMouse(playerInput, gl.domElement, mode)
    return () => {
      detachKeys()
      detachMouse()
      playerInput.consume()
    }
  }, [mode, gl, live])

  useEffect(() => {
    if (controls) controls.mouseButtons = live ? { ...CAMERA_BUTTONS[mode] } : { ...MENU_BUTTONS }
  }, [controls, mode, live])

  return null
}
