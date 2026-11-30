import { nav } from '../../app/nav'
import { FaceScannerPanel } from '../../face/scanner/FaceScanner'
import { ScreenFrame } from '../kit'

export function FaceScan() {
  return (
    <ScreenFrame title="FACE SCANNER" kicker="My Fighter" onBack={() => nav.back()} className="facescan-frame">
      <FaceScannerPanel onExit={() => nav.back()} />
    </ScreenFrame>
  )
}
