import { useEffect, useState } from 'react'
import { CATEGORY_LABELS, ITEM_CATEGORIES, ITEMS, type ItemCategory } from '../../app/catalog'
import { nav } from '../../app/nav'
import { preview, usePreview } from '../../app/preview'
import { profile, useProfile, type FighterSide } from '../../app/profile'
import { ItemCard } from '../ItemCard'
import { ArcadeButton, Coins, Plate, RarityTag, ScreenFrame, Tabs, toast } from '../kit'

/** My Fighter: dress your fighter (or the opponent) with live 3D preview. */
export function Customize() {
  const p = useProfile()
  const { focus: side } = usePreview()
  const [cat, setCat] = useState<ItemCategory>('clothing')
  const items = ITEMS.filter((i) => i.category === cat)
  const equippedId = p.loadout[side][cat]
  const [selId, setSelId] = useState<string | undefined>(equippedId)
  const sel = items.find((i) => i.id === selId) ?? items[0]

  useEffect(() => setSelId(p.loadout[side][cat]), [cat, side, p.loadout])
  useEffect(() => () => preview.clear(), [])

  const select = (id: string) => {
    setSelId(id)
    preview.item(side, cat, id)
  }
  const owned = sel ? profile.owns(sel.id) : false
  const equipped = sel?.id === equippedId

  const apply = () => {
    if (!sel) return
    if (!owned) {
      if (!profile.buy(sel.id, sel.price)) return toast('Not enough coins', 'bad')
      toast(`Bought ${sel.name}`, 'good')
    }
    profile.equip(side, cat, sel.id)
    preview.item(side, cat, null)
    toast(`${sel.name} equipped on ${side === 'self' ? 'your fighter' : 'the opponent'}`, 'good')
  }

  return (
    <ScreenFrame title="MY FIGHTER" kicker="Customization" onBack={() => nav.back()} right={<Coins amount={p.coins} />}>
      <div className="custom-layout">
        <Plate className="custom-panel">
          <Tabs<FighterSide>
            items={[
              { id: 'self', label: 'MY FIGHTER' },
              { id: 'opponent', label: 'OPPONENT' },
            ]}
            value={side}
            onChange={(s) => {
              preview.clear()
              preview.focus(s)
            }}
          />
          <Tabs items={ITEM_CATEGORIES.map((c) => ({ id: c, label: CATEGORY_LABELS[c].toUpperCase() }))} value={cat} onChange={setCat} />
          <div className="item-grid">
            {items.map((it) => (
              <ItemCard
                key={it.id}
                name={it.name}
                swatch={it.swatch}
                rarity={it.rarity}
                status={it.id === equippedId ? 'EQUIPPED' : profile.owns(it.id) ? 'OWNED' : `${it.price}`}
                selected={it.id === sel?.id}
                onSelect={() => select(it.id)}
              />
            ))}
          </div>
          {sel && (
            <div className="item-detail">
              <div>
                <span className="item-detail-name">{sel.name}</span> <RarityTag rarity={sel.rarity} />
                {sel.desc && <p>{sel.desc}</p>}
              </div>
              <div className="btn-row">
                <ArcadeButton onClick={() => preview.item(side, cat, sel.id)}>PREVIEW</ArcadeButton>
                <ArcadeButton variant={owned ? 'primary' : 'gold'} disabled={equipped} onClick={apply}>
                  {equipped ? 'EQUIPPED' : owned ? 'APPLY' : `BUY & APPLY · ${sel.price}`}
                </ArcadeButton>
              </div>
            </div>
          )}
        </Plate>
        <div className="custom-side">
          {side === 'self' && (
            <ArcadeButton variant="primary" onClick={() => nav.go('faceScan')}>
              SCAN MY FACE
            </ArcadeButton>
          )}
          <ArcadeButton variant="ghost" onClick={() => preview.clear()}>
            RESET PREVIEW
          </ArcadeButton>
          <p className="custom-hint">Drag to rotate · wheel to zoom</p>
        </div>
      </div>
    </ScreenFrame>
  )
}
