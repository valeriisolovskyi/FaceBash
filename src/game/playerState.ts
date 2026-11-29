/** Live player state shared with the camera rig, lights and HUD (read-only for them). */
export const playerState = {
  x: 0,
  z: 0,
  /** Current ground speed (m/s). */
  speed: 0,
  /** Incremented on R / reset so the camera can drop its pan offset. */
  resetVersion: 0,
}

/** DOM HUD event: combat events (attacks, hits, combos) for the combo HUD. */
export const COMBAT_EVENT = 'facebash:combat'
export const announceCombat = (e: unknown) => window.dispatchEvent(new CustomEvent(COMBAT_EVENT, { detail: e }))

/** DOM HUD event: an action label to flash ("JAB", "KICK", "BLOCK"). */
export const ACTION_EVENT = 'facebash:action'
export const announceAction = (label: string) =>
  window.dispatchEvent(new CustomEvent(ACTION_EVENT, { detail: label }))
