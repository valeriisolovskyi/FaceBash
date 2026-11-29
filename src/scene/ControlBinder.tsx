import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { MOUSE } from 'three'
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

/** Attaches the input sources for the active control mode (switches live). */
export function ControlBinder() {
  const mode = useControlMode()
  const gl = useThree((s) => s.gl)
  const controls = useThree((s) => s.controls) as unknown as { mouseButtons: unknown } | null

  useEffect(() => {
    const detachKeys = attachKeyboard(playerInput, mode)
    const detachMouse = attachMouse(playerInput, gl.domElement, mode)
    return () => {
      detachKeys()
      detachMouse()
    }
  }, [mode, gl])

  useEffect(() => {
    if (controls) controls.mouseButtons = { ...CAMERA_BUTTONS[mode] }
  }, [controls, mode])

  return null
}
