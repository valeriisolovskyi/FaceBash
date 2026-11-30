import { useState } from 'react'
import { match } from '../../app/match'
import { nav } from '../../app/nav'
import { ArcadeButton, Plate, ScreenFrame, toast } from '../kit'

const code = () => 'FB-' + Math.random().toString(36).slice(2, 6).toUpperCase()

/** Private rooms (mock: online play is not implemented yet). */
export function PrivateFight() {
  const [room, setRoom] = useState<string | null>(null)
  const [join, setJoin] = useState('')
  return (
    <ScreenFrame title="PRIVATE FIGHT" kicker="Rooms" onBack={() => nav.back()}>
      <div className="private-layout">
        <Plate title="CREATE ROOM">
          {room ? (
            <>
              <div className="room-code">{room}</div>
              <p className="plate-note">Share this code with a friend. Online rooms are not live yet — warm up against the CPU while you wait.</p>
              <div className="btn-row">
                <ArcadeButton onClick={() => navigator.clipboard?.writeText(room).then(() => toast('Room code copied', 'good'), () => toast(room))}>COPY CODE</ArcadeButton>
                <ArcadeButton
                  variant="primary"
                  onClick={() => {
                    match.configure('private')
                    nav.go('fighterSelect')
                  }}
                >
                  FIGHT CPU NOW
                </ArcadeButton>
              </div>
              <div className="waiting">WAITING FOR OPPONENT<span className="dots" /></div>
            </>
          ) : (
            <ArcadeButton variant="primary" size="lg" autoFocus onClick={() => setRoom(code())}>
              CREATE ROOM
            </ArcadeButton>
          )}
        </Plate>
        <Plate title="JOIN ROOM">
          <label className="name-field">
            <span>ROOM CODE</span>
            <input value={join} onChange={(e) => setJoin(e.target.value.toUpperCase())} placeholder="FB-XXXX" maxLength={7} />
          </label>
          <ArcadeButton disabled={join.length < 4} onClick={() => toast('Room not found — online play is coming soon', 'bad')}>
            JOIN
          </ArcadeButton>
        </Plate>
      </div>
    </ScreenFrame>
  )
}
