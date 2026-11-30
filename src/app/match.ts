/**
 * Match state: round flow (intro → countdown → fight → K.O./time-up → over),
 * health, timer and stats. Pure state; the scene's game loop drives tick().
 */
import { CHALLENGES } from './catalog'
import { profile } from './profile'
import { createStore, useStore } from './store'

export type MatchPhase = 'idle' | 'countdown' | 'fight' | 'ko' | 'timeup' | 'over'
export type MatchMode = 'quick' | 'private' | 'challenge'
export type Side = 'player' | 'opponent'

export interface MatchState {
  phase: MatchPhase
  mode: MatchMode
  challengeId: string | null
  /** CPU difficulty 1..3 (Revenge raises it). */
  difficulty: number
  countdown: number
  time: number
  roundTime: number
  maxHp: number
  hp: Record<Side, number>
  winner: Side | 'draw' | null
  paused: boolean
  /** Game-time multiplier for K.O. slow motion (1 = normal). */
  slowmo: number
  /** Seconds since the K.O. / time-up (real time). */
  endTimer: number
  /** Increments every new round so the scene can reset positions. */
  round: number
  stats: { damage: number; taken: number; hits: number; combos: number; bestCombo: number; elapsed: number }
  lastHit: { side: Side; amount: number; blocked: boolean; id: number } | null
  challengeDone: boolean
}

const fresh = (mode: MatchMode, challengeId: string | null, difficulty: number, round: number): MatchState => ({
  phase: 'countdown',
  mode,
  challengeId,
  difficulty,
  // ~2 s "GET READY" then 3-2-1
  countdown: 5.2,
  time: 60,
  roundTime: 60,
  maxHp: 100,
  hp: { player: 100, opponent: 100 },
  winner: null,
  paused: false,
  slowmo: 1,
  endTimer: 0,
  round,
  stats: { damage: 0, taken: 0, hits: 0, combos: 0, bestCombo: 0, elapsed: 0 },
  lastHit: null,
  challengeDone: false,
})

export const matchStore = createStore<MatchState>({ ...fresh('quick', null, 1, 0), phase: 'idle' })

let hitId = 0

export const match = {
  /** New round (called when the versus screen starts the countdown). */
  setup(mode: MatchMode = matchStore.get().mode, challengeId: string | null = matchStore.get().challengeId, difficulty = 1) {
    matchStore.set((s) => fresh(mode, challengeId, difficulty, s.round + 1))
  },
  configure(mode: MatchMode, challengeId: string | null = null) {
    matchStore.set((s) => ({ ...s, mode, challengeId, difficulty: 1 }))
  },
  rematch: () => match.setup(matchStore.get().mode, matchStore.get().challengeId, matchStore.get().difficulty),
  revenge: () => match.setup(matchStore.get().mode, matchStore.get().challengeId, Math.min(3, matchStore.get().difficulty + 1)),
  stop: () => matchStore.set((s) => ({ ...s, phase: 'idle', paused: false, slowmo: 1 })),
  pause: (p: boolean) => matchStore.set((s) => (s.phase === 'fight' ? { ...s, paused: p } : s)),

  /** Advance timers. realDt: wall-clock seconds; gameDt: scaled game seconds. */
  tick(realDt: number, gameDt: number) {
    const s = matchStore.get()
    if (s.paused) return
    if (s.phase === 'countdown') {
      const c = s.countdown - realDt
      matchStore.set({ ...s, countdown: c, phase: c <= 0 ? 'fight' : 'countdown' })
    } else if (s.phase === 'fight') {
      const time = Math.max(0, s.time - gameDt)
      const stats = { ...s.stats, elapsed: s.stats.elapsed + gameDt }
      if (time <= 0) {
        const winner = s.hp.player === s.hp.opponent ? 'draw' : s.hp.player > s.hp.opponent ? 'player' : 'opponent'
        matchStore.set({ ...s, time, stats, phase: 'timeup', winner, endTimer: 0 })
      } else matchStore.set({ ...s, time, stats })
    } else if (s.phase === 'ko' || s.phase === 'timeup') {
      const endTimer = s.endTimer + realDt
      // K.O. slow motion eases back towards normal speed
      const slowmo = s.phase === 'ko' ? Math.min(1, 0.25 + endTimer * 0.35) : 1
      if (endTimer > 2.6) {
        const won = s.winner === 'player'
        profile.recordFight(won, s.stats.bestCombo, s.stats.damage)
        if (won) profile.addCoins(100 + (s.challengeDone ? (CHALLENGES.find((c) => c.id === s.challengeId)?.reward ?? 0) : 0))
        if (s.challengeDone && s.challengeId) profile.completeChallenge(s.challengeId)
        matchStore.set({ ...s, endTimer, slowmo: 1, phase: 'over' })
      } else matchStore.set({ ...s, endTimer, slowmo })
    }
  },

  /** Apply damage to a side. Returns true when it caused a K.O. */
  damage(side: Side, amount: number, blocked: boolean): boolean {
    const s = matchStore.get()
    if (s.phase !== 'fight') return false
    const hp = { ...s.hp, [side]: Math.max(0, s.hp[side] - amount) }
    const stats =
      side === 'opponent'
        ? { ...s.stats, damage: s.stats.damage + amount, hits: s.stats.hits + 1 }
        : { ...s.stats, taken: s.stats.taken + amount }
    const ko = hp[side] <= 0
    const ch = CHALLENGES.find((c) => c.id === s.challengeId)
    const challengeDone =
      s.challengeDone ||
      (!!ch && 'damage' in ch.goal && stats.damage >= ch.goal.damage && stats.elapsed <= (ch.goal.within ?? Infinity))
    matchStore.set({
      ...s,
      hp,
      stats,
      challengeDone,
      lastHit: { side, amount, blocked, id: ++hitId },
      ...(ko ? { phase: 'ko' as const, winner: side === 'opponent' ? ('player' as const) : ('opponent' as const), endTimer: 0, slowmo: 0.25 } : {}),
    })
    return ko
  },

  comboLanded(comboId: string, hits: number) {
    matchStore.set((s) => {
      const ch = CHALLENGES.find((c) => c.id === s.challengeId)
      const done =
        s.challengeDone ||
        (!!ch && 'combo' in ch.goal && (ch.goal.combo === comboId || (ch.goal.combo === 'left-slip-jab' && comboId === 'right-slip-jab')))
      return { ...s, challengeDone: done, stats: { ...s.stats, combos: s.stats.combos + 1, bestCombo: Math.max(s.stats.bestCombo, hits) } }
    })
  },
  chainHits: (hits: number) =>
    matchStore.set((s) => (hits > s.stats.bestCombo ? { ...s, stats: { ...s.stats, bestCombo: hits } } : s)),
}

export const useMatch = () => useStore(matchStore)

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__match = { match, matchStore }
