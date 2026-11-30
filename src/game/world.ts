/**
 * The two fighters in the arena: the local player and the CPU opponent.
 * Each targets the other through the CombatTarget interface, so either side
 * can later be replaced (AI difficulty, networked player…).
 */
import { CpuBrain } from './ai/CpuBrain'
import { setCurrentTarget, SPAWN } from './combat/target'
import { FighterController } from './fighter/FighterController'
import { InputState } from './input/InputState'

const player = new FighterController({ position: SPAWN.target, radius: 0.3, height: 1.8 }, SPAWN.player)
const opponent = new FighterController(player.asTarget(), SPAWN.target)
player.setTarget(opponent.asTarget())
player.reset(false)
opponent.reset(false)
setCurrentTarget(opponent.asTarget())

export const world = {
  player,
  opponent,
  cpu: new CpuBrain(),
  /** Empty input used while menus are open (fighters idle in stance). */
  idleInput: new InputState(),
  resetRound() {
    player.reset(false)
    opponent.reset(false)
    this.cpu.reset()
  },
}
