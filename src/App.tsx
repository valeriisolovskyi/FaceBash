import { Canvas } from '@react-three/fiber'
import { useEffect, useState } from 'react'
import { FaceScanner } from './face/scanner/FaceScanner'
import { Arena } from './scene/Arena'
import { ActionFlash, ControlsGuide, MouseStickHint } from './ui/GameHud'
import { ComboHud } from './ui/ComboHud'
import { SettingsMenu } from './ui/SettingsMenu'
import { STATUS_EVENT } from './scene/Fighter'

function App() {
  const [status, setStatus] = useState('')
  useEffect(() => {
    const on = (e: Event) => setStatus((e as CustomEvent<string>).detail)
    window.addEventListener(STATUS_EVENT, on)
    return () => window.removeEventListener(STATUS_EVENT, on)
  }, [])

  return (
    <>
      <Canvas
        // right-drag pans the camera: never show the browser context menu on the game
        onContextMenu={(e) => e.preventDefault()}
        // PCF shadows (three r187 removed PCFSoftShadowMap, R3F's default)
        shadows="percentage"
        // Cap pixel ratio at 2 so high-DPI phones stay smooth
        dpr={[1, 2]}
        camera={{ position: [-0.4, 1.75, 3.9], fov: 50, near: 0.05, far: 100 }}
      >
        <Arena />
      </Canvas>
      <div className="hud">
        <h1>FACEBASH</h1>
      </div>
      {status && <div className="status">{status}</div>}
      <MouseStickHint />
      <ActionFlash />
      <ComboHud />
      <ControlsGuide />
      <SettingsMenu />
      <FaceScanner />
    </>
  )
}

export default App
