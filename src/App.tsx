import { Canvas } from '@react-three/fiber'
import { Arena } from './scene/Arena'
import { Backdrop } from './ui/Backdrop'
import { Shell } from './ui/Shell'
import './ui/arcade.css'

/**
 * The 3D canvas stays mounted for the whole session (menus only redirect the
 * camera and scene); the arcade UI shell renders every screen above it.
 */
function App() {
  return (
    <>
      {/* painted behind the transparent canvas: the fighter stands in front of it */}
      <Backdrop />
      <Canvas
        gl={{ alpha: true }}
        // right-drag pans the camera in fights: never show the browser context menu
        onContextMenu={(e) => e.preventDefault()}
        // PCF shadows (three r187 removed PCFSoftShadowMap, R3F's default)
        shadows="percentage"
        // Cap pixel ratio at 2 so high-DPI phones stay smooth
        dpr={[1, 2]}
        camera={{ position: [-0.4, 1.75, 3.9], fov: 50, near: 0.05, far: 100 }}
      >
        <Arena />
      </Canvas>
      <Shell />
    </>
  )
}

export default App
