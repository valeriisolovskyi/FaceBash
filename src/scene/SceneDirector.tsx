import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useRef } from 'react'
import { PerspectiveCamera, Vector3, WebGLRenderTarget } from 'three'
import { matchStore } from '../app/match'
import { useSelect } from '../app/store'
import { navStore, useNav, type Screen } from '../app/nav'
import { portraitStore } from '../app/portraits'
import { previewStore } from '../app/preview'
import { recorder, replayStore } from '../app/replay'
import { world } from '../game/world'
import { actors } from './FighterActor'

interface OrbitLike {
  target: Vector3
  enabled: boolean
  enableRotate: boolean
  enablePan: boolean
  update(): void
}

type Preset = {
  /** Focus point. */
  target: () => Vector3
  /** Orbit radius / camera height above target / azimuth (rad, 0 = +Z). */
  radius: number
  height: number
  azimuth: () => number
  /** rad/s automatic orbit. */
  spin?: number
  /** Shift the focus sideways (screen-right, metres) to leave room for menus. */
  shift?: number
  /** Let the user orbit/zoom (camera set once on entry). */
  user?: boolean
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z)
const player = () => v(world.player.x, 1.1, world.player.z)
const focusFighter = () => (previewStore.get().focus === 'opponent' ? v(world.opponent.x, 1.15, world.opponent.z) : v(world.player.x, 1.15, world.player.z))
const fightCentre = () => v((world.player.x + world.opponent.x) / 2, 1.05, (world.player.z + world.opponent.z) / 2)
const faceYaw = (c: typeof world.player) => () => c.yaw

const PRESETS: Partial<Record<Screen, Preset>> = {
  main: { target: player, radius: 3.1, height: 0.35, azimuth: () => 0.5, spin: 0.12, shift: -0.85 },
  settings: { target: player, radius: 3.4, height: 0.4, azimuth: () => 0.8, spin: 0.08, shift: -0.9 },
  challenges: { target: player, radius: 3.4, height: 0.4, azimuth: () => 0.8, spin: 0.08, shift: -0.9 },
  privateFight: { target: player, radius: 3.4, height: 0.4, azimuth: () => 0.8, spin: 0.08, shift: -0.9 },
  fighterSelect: { target: player, radius: 2.4, height: 0.2, azimuth: faceYaw(world.player), shift: -0.55 },
  faceScan: { target: () => v(world.player.x, 1.55, world.player.z), radius: 1.1, height: 0.05, azimuth: faceYaw(world.player), shift: 0.25 },
  customize: { target: focusFighter, radius: 2.6, height: 0.2, azimuth: () => (previewStore.get().focus === 'opponent' ? world.opponent.yaw : world.player.yaw), shift: -0.75, user: true },
  shop: { target: focusFighter, radius: 2.8, height: 0.25, azimuth: () => (previewStore.get().focus === 'opponent' ? world.opponent.yaw : world.player.yaw), shift: -0.55, user: true },
  arenaSelect: { target: () => v(0, 0.9, 0), radius: 6.2, height: 2.4, azimuth: () => 0.3, spin: 0.15 },
  versus: { target: fightCentre, radius: 3.6, height: 0.25, azimuth: () => world.player.yaw - Math.PI / 2, shift: 0 },
  // replay: low cinematic orbit around the recorded fight
  replay: {
    target: () => {
      const t = replayStore.get().t
      const a = recorder.frameAt('self', t),
        b = recorder.frameAt('opponent', t)
      return a && b ? v((a.x + b.x) / 2, 1.0, (a.z + b.z) / 2) : fightCentre()
    },
    radius: 2.6,
    height: -0.25,
    azimuth: () => world.player.yaw - Math.PI / 2 - 0.6,
    spin: 0.22,
  },
  victory: { target: () => fightCentre(), radius: 3.4, height: 0.45, azimuth: () => world.player.yaw - Math.PI / 2 + 0.5, spin: 0.06, shift: 0.55 },
}

/**
 * Per-screen camera direction. Menus get cinematic presets (slow orbits,
 * framed for the UI); the fight hands control to CameraFollow + OrbitControls.
 */
export function SceneDirector() {
  const { screen, key } = useNav()
  const camera = useThree((s) => s.camera) as PerspectiveCamera
  const controls = useThree((s) => s.controls) as unknown as OrbitLike | null
  const gl = useThree((s) => s.gl)
  const scene = useThree((s) => s.scene)
  const spin = useRef(0)
  const entered = useRef(0)
  const round = useSelect(matchStore, (m) => m.round)
  const phase = useSelect(matchStore, (m) => m.phase)

  // orbit controls only where the user should drive the camera
  useEffect(() => {
    if (!controls) return
    const p = PRESETS[screen]
    controls.enabled = screen === 'fight' || !!p?.user
    controls.enablePan = screen === 'fight'
    spin.current = 0
    entered.current = performance.now()
  }, [controls, screen, key])

  // portraits for the HUD / versus screen, rendered from the live scene
  useEffect(() => {
    if (screen !== 'versus' && !(screen === 'fight' && phase === 'countdown')) return
    const id = window.setTimeout(() => {
      const shoot = (side: 'self' | 'opponent') => {
        const a = actors[side]
        if (!a) return null
        const head = new Vector3()
        a.bones.head.getWorldPosition(head)
        const yaw = side === 'self' ? world.player.yaw : world.opponent.yaw
        const cam = new PerspectiveCamera(26, 1, 0.05, 10)
        cam.position.set(head.x + Math.sin(yaw) * 0.62, head.y + 0.1, head.z + Math.cos(yaw) * 0.62)
        cam.lookAt(head.x, head.y + 0.06, head.z)
        const rt = new WebGLRenderTarget(256, 256)
        const prev = gl.getRenderTarget()
        gl.setRenderTarget(rt)
        gl.render(scene, cam)
        const buf = new Uint8Array(256 * 256 * 4)
        gl.readRenderTargetPixels(rt, 0, 0, 256, 256, buf)
        gl.setRenderTarget(prev)
        rt.dispose()
        const c = document.createElement('canvas')
        c.width = c.height = 256
        const ctx = c.getContext('2d')!
        const img = ctx.createImageData(256, 256)
        for (let y = 0; y < 256; y++) img.data.set(buf.subarray((255 - y) * 1024, (256 - y) * 1024), y * 1024)
        ctx.putImageData(img, 0, 0)
        return c.toDataURL('image/png')
      }
      portraitStore.set({ player: shoot('self'), opponent: shoot('opponent') })
    }, 350)
    return () => window.clearTimeout(id)
  }, [screen, round, phase, gl, scene])

  const desired = useRef({ pos: new Vector3(), tgt: new Vector3(), right: new Vector3() })
  useFrame((_, delta) => {
    const sc = navStore.get().screen
    const p = PRESETS[sc]
    if (!p || !controls) return
    const dt = Math.min(delta, 1 / 20)
    const { pos, tgt, right } = desired.current
    // user-orbit screens: glide to the preset for a moment, then hand over
    if (p.user && performance.now() - entered.current > 900) return
    spin.current += (p.spin ?? 0) * dt
    const az = p.azimuth() + spin.current
    tgt.copy(p.target())
    right.set(Math.cos(az), 0, -Math.sin(az))
    tgt.addScaledVector(right, p.shift ?? 0)
    pos.set(tgt.x + Math.sin(az) * p.radius, tgt.y + p.height, tgt.z + Math.cos(az) * p.radius)
    const k = 1 - Math.exp(-3.2 * dt)
    controls.target.lerp(tgt, k)
    camera.position.lerp(pos, k)
    camera.lookAt(controls.target)
  })

  return null
}
