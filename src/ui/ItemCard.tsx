import type { Rarity } from '../app/catalog'
import { RarityTag } from './kit'

/** Shared tile for customisation + shop grids. */
export function ItemCard({
  name,
  swatch,
  rarity,
  status,
  selected,
  onSelect,
}: {
  name: string
  swatch: string
  rarity: Rarity
  /** e.g. "EQUIPPED", "OWNED", "450", "SOON". */
  status: string
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button className={`item-card rarity-edge-${rarity} ${selected ? 'on' : ''}`} onClick={onSelect} onFocus={onSelect}>
      <span className="item-swatch" style={{ background: swatch }} />
      <span className="item-name">{name}</span>
      <RarityTag rarity={rarity} />
      <span className="item-status">{status}</span>
    </button>
  )
}
