import { useEffect, useState } from 'react'
import { ARENAS, ITEMS, SHOP_EXTRAS, SHOP_LABELS, type Rarity, type ShopCategory } from '../../app/catalog'
import { nav } from '../../app/nav'
import { preview, usePreview } from '../../app/preview'
import { profile, useProfile, type FighterSide } from '../../app/profile'
import { ItemCard } from '../ItemCard'
import { ArcadeButton, Coins, Plate, RarityTag, ScreenFrame, Tabs, toast } from '../kit'

interface Entry {
  id: string
  kind: 'item' | 'arena' | 'extra'
  name: string
  price: number
  rarity: Rarity
  swatch: string
  desc: string
  category?: string
  comingSoon?: boolean
}

function entriesFor(cat: ShopCategory): Entry[] {
  if (cat === 'arenas')
    return ARENAS.filter((a) => a.locked).map((a) => ({
      id: a.id,
      kind: 'arena',
      name: a.name,
      price: a.price ?? 0,
      rarity: 'epic',
      swatch: `linear-gradient(135deg, ${a.theme.accent}, ${a.theme.rim})`,
      desc: a.desc,
      comingSoon: a.comingSoon,
    }))
  if (cat === 'packs' || cat === 'effects')
    return SHOP_EXTRAS.filter((x) => x.shop === cat).map((x) => ({ ...x, kind: 'extra' as const }))
  return ITEMS.filter((i) => i.shop === cat).map((i) => ({
    id: i.id,
    kind: 'item',
    name: i.name,
    price: i.price,
    rarity: i.rarity,
    swatch: i.swatch,
    desc: i.desc ?? '',
    category: i.category,
  }))
}

/** Mock shop (in-game coins only, no real payments). */
export function Shop() {
  const p = useProfile()
  const { focus: side } = usePreview()
  const [cat, setCat] = useState<ShopCategory>('costumes')
  const entries = entriesFor(cat)
  const [selId, setSelId] = useState<string | null>(entries[0]?.id ?? null)
  const sel = entries.find((e) => e.id === selId) ?? entries[0]
  const [fx, setFx] = useState<string | null>(null)

  useEffect(() => setSelId(entriesFor(cat)[0]?.id ?? null), [cat])
  useEffect(() => () => preview.clear(), [])

  const owned = sel ? (sel.kind === 'arena' ? p.unlockedArenas.includes(sel.id) : p.owned.includes(sel.id)) : false

  const doPreview = (e: Entry, target: FighterSide = side) => {
    if (e.kind === 'item' && e.category) {
      preview.clear()
      preview.focus(target)
      preview.item(target, e.category, e.id)
    } else if (e.kind === 'arena' && !e.comingSoon) preview.arena(e.id)
    else if (e.kind === 'extra' && !e.comingSoon) {
      setFx(e.id)
      window.setTimeout(() => setFx(null), 1400)
    }
  }
  const buy = (e: Entry) => {
    const ok = e.kind === 'arena' ? profile.buyArena(e.id, e.price) : profile.buy(e.id, e.price)
    toast(ok ? `Purchased ${e.name}` : 'Not enough coins', ok ? 'good' : 'bad')
  }
  const equip = (e: Entry, target: FighterSide) => {
    if (!e.category) return
    profile.equip(target, e.category as never, e.id)
    preview.clear()
    toast(`${e.name} equipped on ${target === 'self' ? 'your fighter' : 'the opponent'}`, 'good')
  }

  return (
    <ScreenFrame title="SHOP" kicker="Coins only · no real payments" onBack={() => nav.back()} right={<Coins amount={p.coins} />}>
      <div className="shop-layout">
        <Plate className="shop-panel">
          <Tabs items={(Object.keys(SHOP_LABELS) as ShopCategory[]).map((c) => ({ id: c, label: SHOP_LABELS[c].toUpperCase() }))} value={cat} onChange={setCat} />
          <div className="item-grid">
            {entries.map((e) => (
              <ItemCard
                key={e.id}
                name={e.name}
                swatch={e.swatch}
                rarity={e.rarity}
                status={e.comingSoon ? 'SOON' : (e.kind === 'arena' ? p.unlockedArenas.includes(e.id) : p.owned.includes(e.id)) ? 'OWNED' : `${e.price}`}
                selected={e.id === sel?.id}
                onSelect={() => {
                  setSelId(e.id)
                  doPreview(e)
                }}
              />
            ))}
            {!entries.length && <p className="plate-note">Everything here is already yours.</p>}
          </div>
        </Plate>

        {sel && (
          <Plate className="shop-detail">
            <span className="shop-detail-cat">{SHOP_LABELS[cat]}</span>
            <h1>{sel.name}</h1>
            <RarityTag rarity={sel.rarity} />
            <p>{sel.desc || 'Show it off in the ring.'}</p>
            {sel.kind === 'item' && (
              <div className="preview-on">
                <span>PREVIEW ON</span>
                <div className="btn-row">
                  <ArcadeButton size="sm" variant={side === 'self' ? 'primary' : 'secondary'} onClick={() => doPreview(sel, 'self')}>
                    ME
                  </ArcadeButton>
                  <ArcadeButton size="sm" variant={side === 'opponent' ? 'primary' : 'secondary'} onClick={() => doPreview(sel, 'opponent')}>
                    OPPONENT
                  </ArcadeButton>
                </div>
              </div>
            )}
            {sel.kind === 'extra' && !sel.comingSoon && (
              <ArcadeButton size="sm" onClick={() => doPreview(sel)}>
                PREVIEW EFFECT
              </ArcadeButton>
            )}
            <div className="shop-buy">
              <Coins amount={sel.price} />
              {sel.comingSoon ? (
                <ArcadeButton disabled>COMING SOON</ArcadeButton>
              ) : owned ? (
                sel.kind === 'item' ? (
                  <div className="btn-row">
                    <ArcadeButton variant="primary" onClick={() => equip(sel, 'self')}>
                      EQUIP ON ME
                    </ArcadeButton>
                    <ArcadeButton onClick={() => equip(sel, 'opponent')}>EQUIP ON OPPONENT</ArcadeButton>
                  </div>
                ) : (
                  <ArcadeButton disabled>OWNED</ArcadeButton>
                )
              ) : (
                <ArcadeButton variant="gold" onClick={() => buy(sel)} disabled={p.coins < sel.price}>
                  BUY
                </ArcadeButton>
              )}
            </div>
          </Plate>
        )}
      </div>
      {fx && <div className={`fx-demo fx-${fx}`} aria-hidden="true" />}
    </ScreenFrame>
  )
}
