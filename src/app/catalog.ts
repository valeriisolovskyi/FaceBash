/**
 * Mock content catalogue (no backend yet): fighters, arenas, cosmetic items,
 * shop entries and challenges. Prices are in in-game coins only.
 */

// ---------------------------------------------------------------------------
// Fighters (one real fighter; other slots are locked placeholders)
// ---------------------------------------------------------------------------
export interface FighterEntry {
  id: string
  name: string
  archetype: string
  bio: string
  locked: boolean
  stats?: { power: number; speed: number; defense: number }
}

export const FIGHTERS: FighterEntry[] = [
  {
    id: 'brawler',
    name: 'BRAWLER',
    archetype: 'Street Striker',
    bio: 'Fast hands, heavy kicks. Wears your face into every fight.',
    locked: false,
    stats: { power: 7, speed: 8, defense: 6 },
  },
  { id: 'locked-1', name: '???', archetype: 'Coming soon', bio: 'A new challenger is in training.', locked: true },
  { id: 'locked-2', name: '???', archetype: 'Coming soon', bio: 'A new challenger is in training.', locked: true },
]

// ---------------------------------------------------------------------------
// Arenas: drive the live scene's lighting theme
// ---------------------------------------------------------------------------
export interface ArenaEntry {
  id: string
  name: string
  location: string
  desc: string
  locked: boolean
  /** Slot shown in menus but not built yet: cannot be selected or bought. */
  comingSoon?: boolean
  price?: number
  theme: { floor: string; grid: string; accent: string; rim: string; fog: string; background: string }
}

/** The first fully built arena; also the default for new and migrated profiles. */
export const DEFAULT_ARENA = 'courtyard'

export const ARENAS: ArenaEntry[] = [
  {
    id: 'courtyard',
    name: 'EASTERN EUROPEAN COURTYARD',
    location: 'Panel block yard, autumn dusk',
    desc: 'A familiar neighborhood courtyard where every local dispute can turn into an arcade fight.',
    locked: false,
    theme: { floor: '#3a3632', grid: '#5a544c', accent: '#ffb347', rim: '#9fc4ff', fog: '#b9a08a', background: '#2a2420' },
  },
  {
    id: 'pit',
    name: 'THE PIT',
    location: 'Underground garage, Sector 7',
    desc: 'Concrete, sodium light and nowhere to run. Where every FaceBash legend starts.',
    locked: true,
    comingSoon: true,
    theme: { floor: '#1b1f29', grid: '#3d4660', accent: '#ff5a36', rim: '#7fb2ff', fog: '#0d0f14', background: '#0d0f14' },
  },
  {
    id: 'rooftop',
    name: 'NEON ROOFTOP',
    location: 'Kowloon Heights, 43rd floor',
    desc: 'Rain-slick asphalt under a forest of neon signs. One wrong step and it is a long way down.',
    locked: true,
    comingSoon: true,
    theme: { floor: '#161226', grid: '#5b3a8f', accent: '#ff2bd6', rim: '#2be4ff', fog: '#0b0814', background: '#0b0814' },
  },
  {
    id: 'foundry',
    name: 'IRON FOUNDRY',
    location: 'Steelworks Line 3',
    desc: 'Molten light pours from the furnaces. Heat haze, sparks and steel.',
    locked: true,
    comingSoon: true,
    price: 1200,
    theme: { floor: '#231a14', grid: '#6b3b1f', accent: '#ff8a1c', rim: '#ffd27a', fog: '#120c08', background: '#120c08' },
  },
  {
    id: 'shrine',
    name: 'MOUNTAIN SHRINE',
    location: 'Kiri Pass, 2,400 m',
    desc: 'Cold dawn light on weathered stone. Quiet, until the first punch lands.',
    locked: true,
    comingSoon: true,
    price: 1500,
    theme: { floor: '#1d2226', grid: '#4f6470', accent: '#9fd3ff', rim: '#ffe2b0', fog: '#0e1114', background: '#0e1114' },
  },
]

// ---------------------------------------------------------------------------
// Cosmetic items: tint or hide parts of the existing fighter model
// ---------------------------------------------------------------------------
export type LookSlot = 'top' | 'pants' | 'belt' | 'buckle' | 'boots' | 'gloves' | 'headband' | 'hair'
export type ItemCategory = 'clothing' | 'headwear' | 'hair' | 'accessories' | 'gloves' | 'shoes'
export type ShopCategory = 'costumes' | 'accessories' | 'gifts' | 'arenas' | 'packs' | 'effects'
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary'

export interface LookChange {
  color?: string
  hidden?: boolean
}

export interface ItemEntry {
  id: string
  name: string
  category: ItemCategory | 'none'
  shop?: ShopCategory
  price: number
  rarity: Rarity
  /** Visual changes when worn (null = special / non-cosmetic). */
  look: Partial<Record<LookSlot, LookChange>>
  /** Colour swatch for the UI. */
  swatch: string
  desc?: string
  /** Default items are owned by everyone. */
  default?: boolean
}

const item = (e: ItemEntry) => e

export const ITEMS: ItemEntry[] = [
  // clothing
  item({ id: 'top-classic', name: 'Classic Tank', category: 'clothing', price: 0, rarity: 'common', look: { top: {}, pants: {} }, swatch: '#e6e1d6', default: true }),
  item({ id: 'top-crimson', name: 'Crimson Tank', category: 'clothing', shop: 'costumes', price: 300, rarity: 'common', look: { top: { color: '#8f1d22' } }, swatch: '#8f1d22' }),
  item({ id: 'top-shadow', name: 'Shadow Tank', category: 'clothing', shop: 'costumes', price: 300, rarity: 'common', look: { top: { color: '#1e2027' } }, swatch: '#1e2027' }),
  item({ id: 'set-desert', name: 'Desert Ops Set', category: 'clothing', shop: 'costumes', price: 900, rarity: 'rare', look: { top: { color: '#c9b48a' }, pants: { color: '#5d5236' } }, swatch: '#c9b48a', desc: 'Sand tank top + olive cargo pants.' }),
  item({ id: 'set-midnight', name: 'Midnight Gi Set', category: 'clothing', shop: 'costumes', price: 1400, rarity: 'epic', look: { top: { color: '#1b2440' }, pants: { color: '#0f1424' }, belt: { color: '#e8e1cf' } }, swatch: '#1b2440', desc: 'Navy top, black pants, white belt.' }),
  item({ id: 'set-gold', name: 'Champion Gold Set', category: 'clothing', shop: 'costumes', price: 3000, rarity: 'legendary', look: { top: { color: '#d9a62e' }, pants: { color: '#2a1f0c' }, belt: { color: '#1a1410' } }, swatch: '#d9a62e', desc: 'Only for those who never stay down.' }),
  // headwear
  item({ id: 'band-red', name: 'Red Headband', category: 'headwear', price: 0, rarity: 'common', look: { headband: {} }, swatch: '#b8161c', default: true }),
  item({ id: 'band-none', name: 'No Headband', category: 'headwear', price: 0, rarity: 'common', look: { headband: { hidden: true } }, swatch: '#2a2d35', default: true }),
  item({ id: 'band-black', name: 'Black Headband', category: 'headwear', shop: 'accessories', price: 150, rarity: 'common', look: { headband: { color: '#16171b' } }, swatch: '#16171b' }),
  item({ id: 'band-white', name: 'White Headband', category: 'headwear', shop: 'accessories', price: 150, rarity: 'common', look: { headband: { color: '#e8e4da' } }, swatch: '#e8e4da' }),
  item({ id: 'band-neon', name: 'Neon Headband', category: 'headwear', shop: 'accessories', price: 450, rarity: 'rare', look: { headband: { color: '#2be4ff' } }, swatch: '#2be4ff' }),
  // hair
  item({ id: 'hair-black', name: 'Jet Black', category: 'hair', price: 0, rarity: 'common', look: { hair: {} }, swatch: '#1c1510', default: true }),
  item({ id: 'hair-platinum', name: 'Platinum', category: 'hair', shop: 'accessories', price: 400, rarity: 'rare', look: { hair: { color: '#d8d2c2' } }, swatch: '#d8d2c2' }),
  item({ id: 'hair-auburn', name: 'Auburn', category: 'hair', shop: 'accessories', price: 250, rarity: 'common', look: { hair: { color: '#6b2a17' } }, swatch: '#6b2a17' }),
  item({ id: 'hair-crimson', name: 'Crimson Dye', category: 'hair', shop: 'accessories', price: 600, rarity: 'epic', look: { hair: { color: '#9e1020' } }, swatch: '#9e1020' }),
  // accessories (belt / buckle)
  item({ id: 'belt-brown', name: 'Brown Leather Belt', category: 'accessories', price: 0, rarity: 'common', look: { belt: {}, buckle: {} }, swatch: '#3a2618', default: true }),
  item({ id: 'belt-black-gold', name: 'Black Belt, Gold Buckle', category: 'accessories', shop: 'accessories', price: 500, rarity: 'rare', look: { belt: { color: '#141414' }, buckle: { color: '#d9a62e' } }, swatch: '#d9a62e' }),
  item({ id: 'belt-red', name: 'Red Belt', category: 'accessories', shop: 'accessories', price: 300, rarity: 'common', look: { belt: { color: '#7d1218' } }, swatch: '#7d1218' }),
  // gloves
  item({ id: 'gloves-red', name: 'Red Fight Gloves', category: 'gloves', price: 0, rarity: 'common', look: { gloves: {} }, swatch: '#a3191c', default: true }),
  item({ id: 'gloves-black', name: 'Black Fight Gloves', category: 'gloves', shop: 'accessories', price: 350, rarity: 'common', look: { gloves: { color: '#1a1a1d' } }, swatch: '#1a1a1d' }),
  item({ id: 'gloves-blue', name: 'Cobalt Gloves', category: 'gloves', shop: 'accessories', price: 350, rarity: 'common', look: { gloves: { color: '#1f4fbf' } }, swatch: '#1f4fbf' }),
  item({ id: 'gloves-gold', name: 'Golden Gloves', category: 'gloves', shop: 'accessories', price: 1200, rarity: 'epic', look: { gloves: { color: '#d9a62e' } }, swatch: '#d9a62e' }),
  // shoes
  item({ id: 'boots-brown', name: 'Brown Combat Boots', category: 'shoes', price: 0, rarity: 'common', look: { boots: {} }, swatch: '#4a3022', default: true }),
  item({ id: 'boots-black', name: 'Black Combat Boots', category: 'shoes', shop: 'accessories', price: 300, rarity: 'common', look: { boots: { color: '#18181a' } }, swatch: '#18181a' }),
  item({ id: 'boots-white', name: 'White High-Tops', category: 'shoes', shop: 'accessories', price: 450, rarity: 'rare', look: { boots: { color: '#e6e2d8' } }, swatch: '#e6e2d8' }),
  // gifts: fun looks meant for the opponent
  item({ id: 'gift-pink', name: 'Pretty in Pink', category: 'clothing', shop: 'gifts', price: 200, rarity: 'common', look: { top: { color: '#ff7eb6' }, pants: { color: '#ff9ed0' } }, swatch: '#ff7eb6', desc: 'Gift your opponent a fresh pink outfit.' }),
  item({ id: 'gift-clown', name: 'Clown Gloves', category: 'gloves', shop: 'gifts', price: 150, rarity: 'common', look: { gloves: { color: '#ffd21f' } }, swatch: '#ffd21f', desc: 'Bright yellow gloves for your favourite rival.' }),
  item({ id: 'gift-green-hair', name: 'Slime Hair Dye', category: 'hair', shop: 'gifts', price: 150, rarity: 'common', look: { hair: { color: '#3fbf3a' } }, swatch: '#3fbf3a', desc: 'Nothing says respect like green hair.' }),
]

export const CATEGORY_LABELS: Record<ItemCategory, string> = {
  clothing: 'Clothing',
  headwear: 'Headwear',
  hair: 'Hairstyles',
  accessories: 'Accessories',
  gloves: 'Gloves',
  shoes: 'Shoes',
}
export const ITEM_CATEGORIES = Object.keys(CATEGORY_LABELS) as ItemCategory[]

export const SHOP_LABELS: Record<ShopCategory, string> = {
  costumes: 'Costumes',
  accessories: 'Accessories',
  gifts: 'Gifts',
  arenas: 'Arenas',
  packs: 'Character Packs',
  effects: 'Replay Effects',
}

/** Non-cosmetic shop entries (mock). */
export interface ShopExtra {
  id: string
  name: string
  shop: 'packs' | 'effects'
  price: number
  rarity: Rarity
  desc: string
  swatch: string
  comingSoon?: boolean
}

export const SHOP_EXTRAS: ShopExtra[] = [
  { id: 'pack-rivals', name: 'Rivals Pack', shop: 'packs', price: 2500, rarity: 'epic', desc: 'Two new fighters with their own move sets. In development.', swatch: '#5b3a8f', comingSoon: true },
  { id: 'pack-legends', name: 'Legends Pack', shop: 'packs', price: 4000, rarity: 'legendary', desc: 'Classic champions return. In development.', swatch: '#d9a62e', comingSoon: true },
  { id: 'fx-slowmo', name: 'Slow-Mo K.O.', shop: 'effects', price: 600, rarity: 'rare', desc: 'Final blow replays in dramatic slow motion.', swatch: '#2be4ff' },
  { id: 'fx-sparks', name: 'Impact Sparks', shop: 'effects', price: 450, rarity: 'common', desc: 'Every clean hit throws a shower of sparks.', swatch: '#ff8a1c' },
  { id: 'fx-shatter', name: 'Glass Shatter Finish', shop: 'effects', price: 1200, rarity: 'epic', desc: 'The screen shatters on K.O.', swatch: '#9fd3ff' },
]

// ---------------------------------------------------------------------------
// Challenges (goals tracked from combat events)
// ---------------------------------------------------------------------------
export interface ChallengeEntry {
  id: string
  name: string
  desc: string
  reward: number
  /** Combo id that completes it, or a damage threshold. */
  goal: { combo: string } | { damage: number; within?: number }
}

export const CHALLENGES: ChallengeEntry[] = [
  { id: 'ch-one-two', name: 'Fundamentals', desc: 'Land a clean One-Two.', reward: 150, goal: { combo: 'one-two' } },
  { id: 'ch-charging', name: 'Full Steam', desc: 'Land a Charging Strike (advance, jab, kick).', reward: 250, goal: { combo: 'charging-strike' } },
  { id: 'ch-counter', name: 'Read & React', desc: 'Land a Counter Combo straight out of block.', reward: 300, goal: { combo: 'counter-combo' } },
  { id: 'ch-slip', name: 'Footwork', desc: 'Land a Left or Right Slip Jab.', reward: 200, goal: { combo: 'left-slip-jab' } },
  { id: 'ch-damage', name: 'Heavy Hands', desc: 'Deal 60 damage in under 20 seconds.', reward: 400, goal: { damage: 60, within: 20 } },
]

export const findItem = (id: string) => ITEMS.find((i) => i.id === id)
export const findArena = (id: string) => ARENAS.find((a) => a.id === id) ?? ARENAS[0]
/** Built and selectable (given the player's unlocks). */
export const arenaPlayable = (id: string, unlocked: string[]) => {
  const a = ARENAS.find((x) => x.id === id)
  return !!a && !a.comingSoon && unlocked.includes(id)
}
