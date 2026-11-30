/** Local player profile (mock economy, loadouts, progress). Persisted. */
import { arenaPlayable, ARENAS, DEFAULT_ARENA, ITEMS, SHOP_EXTRAS, type ItemCategory, type LookChange, type LookSlot } from './catalog'
import { createStore, persist, useStore } from './store'

export type Loadout = Partial<Record<ItemCategory, string>>
export type FighterSide = 'self' | 'opponent'

export interface Profile {
  playerName: string
  coins: number
  owned: string[]
  loadout: Record<FighterSide, Loadout>
  fighterId: string
  arenaId: string
  unlockedArenas: string[]
  stats: { fights: number; wins: number; bestCombo: number; totalDamage: number }
  challengesDone: string[]
}

export const DEFAULT_LOADOUT: Record<FighterSide, Loadout> = {
  self: {
    clothing: 'top-classic',
    headwear: 'band-red',
    hair: 'hair-black',
    accessories: 'belt-brown',
    gloves: 'gloves-red',
    shoes: 'boots-brown',
  },
  // the CPU rival wears an alternate costume of the same fighter
  opponent: {
    clothing: 'set-midnight',
    headwear: 'band-none',
    hair: 'hair-black',
    accessories: 'belt-black-gold',
    gloves: 'gloves-blue',
    shoes: 'boots-black',
  },
}

const DEFAULTS: Profile = {
  playerName: 'PLAYER 1',
  coins: 2500,
  owned: [],
  loadout: DEFAULT_LOADOUT,
  fighterId: 'brawler',
  arenaId: DEFAULT_ARENA,
  unlockedArenas: ARENAS.filter((a) => !a.locked).map((a) => a.id),
  stats: { fights: 0, wins: 0, bestCombo: 0, totalDamage: 0 },
  challengesDone: [],
}

const KEY = 'facebash.profile'
/** Older saves: grant the courtyard and move off arenas that are not built yet. */
function migrate(p: Profile): Profile {
  const unlockedArenas = p.unlockedArenas.includes(DEFAULT_ARENA) ? p.unlockedArenas : [DEFAULT_ARENA, ...p.unlockedArenas]
  const arenaId = arenaPlayable(p.arenaId, unlockedArenas) ? p.arenaId : DEFAULT_ARENA
  return { ...p, unlockedArenas, arenaId }
}

export const profileStore = createStore<Profile>(migrate(persist.load(KEY, DEFAULTS)))
profileStore.subscribe(() => persist.save(KEY, profileStore.get()))

const isDefault = (id: string) => ITEMS.find((i) => i.id === id)?.default ?? false

export const profile = {
  owns: (id: string) => isDefault(id) || profileStore.get().owned.includes(id),
  /** Mock purchase with in-game coins (no real payments). */
  buy(id: string, price: number): boolean {
    const p = profileStore.get()
    if (p.coins < price || p.owned.includes(id)) return false
    profileStore.set({ ...p, coins: p.coins - price, owned: [...p.owned, id] })
    return true
  },
  buyArena(id: string, price: number): boolean {
    const p = profileStore.get()
    if (p.coins < price || p.unlockedArenas.includes(id) || ARENAS.find((a) => a.id === id)?.comingSoon) return false
    profileStore.set({ ...p, coins: p.coins - price, unlockedArenas: [...p.unlockedArenas, id] })
    return true
  },
  equip(side: FighterSide, category: ItemCategory, itemId: string) {
    profileStore.set((p) => ({ ...p, loadout: { ...p.loadout, [side]: { ...p.loadout[side], [category]: itemId } } }))
  },
  setArena: (id: string) => profileStore.set((p) => ({ ...p, arenaId: id })),
  setName: (name: string) => profileStore.set((p) => ({ ...p, playerName: name.slice(0, 16).toUpperCase() || 'PLAYER 1' })),
  addCoins: (n: number) => profileStore.set((p) => ({ ...p, coins: p.coins + n })),
  recordFight(won: boolean, bestCombo: number, damage: number) {
    profileStore.set((p) => ({
      ...p,
      stats: {
        fights: p.stats.fights + 1,
        wins: p.stats.wins + (won ? 1 : 0),
        bestCombo: Math.max(p.stats.bestCombo, bestCombo),
        totalDamage: p.stats.totalDamage + damage,
      },
    }))
  },
  completeChallenge: (id: string) =>
    profileStore.set((p) => (p.challengesDone.includes(id) ? p : { ...p, challengesDone: [...p.challengesDone, id] })),
  ownsExtra: (id: string) => profileStore.get().owned.includes(id) || !SHOP_EXTRAS.some((x) => x.id === id),
}

/** Resolves a loadout (plus optional preview overrides) to per-slot looks. */
export function resolveLooks(loadout: Loadout, preview?: Loadout): Partial<Record<LookSlot, LookChange>> {
  const out: Partial<Record<LookSlot, LookChange>> = {}
  for (const id of Object.values({ ...loadout, ...preview })) {
    const it = id ? ITEMS.find((i) => i.id === id) : undefined
    if (it) Object.assign(out, it.look)
  }
  return out
}

export const useProfile = () => useStore(profileStore)

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__profile = { profile, profileStore }
