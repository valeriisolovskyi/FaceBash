/**
 * FaceBash arcade UI kit: reusable, keyboard-navigable components with the
 * game's industrial look (styles in arcade.css).
 */
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import type { Rarity } from '../app/catalog'
import { createStore, useStore } from '../app/store'

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------
export function ArcadeButton({
  children,
  variant = 'secondary',
  size = 'md',
  onClick,
  disabled,
  autoFocus,
  className = '',
  title,
}: {
  children: ReactNode
  variant?: 'primary' | 'secondary' | 'ghost' | 'gold'
  size?: 'sm' | 'md' | 'lg'
  onClick?: () => void
  disabled?: boolean
  autoFocus?: boolean
  className?: string
  title?: string
}) {
  return (
    <button
      className={`abtn abtn-${variant} abtn-${size} ${className}`}
      onClick={onClick}
      disabled={disabled}
      autoFocus={autoFocus}
      title={title}
    >
      <span className="abtn-label">{children}</span>
    </button>
  )
}

// ---------------------------------------------------------------------------
// Vertical menu with arrow-key navigation (main menu, pause menu…)
// ---------------------------------------------------------------------------
export interface MenuItem {
  id: string
  label: string
  sub?: string
  tag?: string
  disabled?: boolean
  onSelect: () => void
}

/** Moves focus between sibling buttons with arrow keys (wraps around). */
export function arrowNav(e: KeyboardEvent<HTMLElement>, axis: 'vertical' | 'horizontal' = 'vertical') {
  const prev = axis === 'vertical' ? 'ArrowUp' : 'ArrowLeft'
  const next = axis === 'vertical' ? 'ArrowDown' : 'ArrowRight'
  if (e.key !== prev && e.key !== next) return
  const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
  if (!items.length) return
  e.preventDefault()
  const i = items.indexOf(document.activeElement as HTMLButtonElement)
  const n = items[(i + (e.key === next ? 1 : -1) + items.length) % items.length]
  n.focus()
}

export function MenuList({ items, autoFocus = true }: { items: MenuItem[]; autoFocus?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (autoFocus) ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  }, [autoFocus])
  return (
    <div className="menu-list" role="menu" ref={ref} onKeyDown={(e) => arrowNav(e)}>
      {items.map((it, i) => (
        <button
          key={it.id}
          role="menuitem"
          className="menu-item"
          disabled={it.disabled}
          onClick={it.onSelect}
          style={{ animationDelay: `${60 + i * 45}ms` }}
        >
          <span className="menu-item-label">{it.label}</span>
          {it.sub && <span className="menu-item-sub">{it.sub}</span>}
          {it.tag && <span className="menu-item-tag">{it.tag}</span>}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------
export function Plate({ children, className = '', title }: { children: ReactNode; className?: string; title?: string }) {
  return (
    <section className={`plate ${className}`}>
      {title && <h3 className="plate-title">{title}</h3>}
      {children}
    </section>
  )
}

export function ScreenFrame({
  title,
  kicker,
  onBack,
  right,
  children,
  className = '',
}: {
  title: string
  kicker?: string
  onBack?: () => void
  right?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={`screen-frame ${className}`}>
      <header className="screen-head">
        {onBack && (
          <button className="back-btn" onClick={onBack} aria-label="Back">
            <span aria-hidden="true">◀</span> BACK <kbd>Esc</kbd>
          </button>
        )}
        <div className="screen-title">
          {kicker && <span className="screen-kicker">{kicker}</span>}
          <h2>{title}</h2>
        </div>
        <div className="screen-head-right">{right}</div>
      </header>
      <div className="screen-body">{children}</div>
    </div>
  )
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
}: {
  items: { id: T; label: string }[]
  value: T
  onChange: (v: T) => void
}) {
  return (
    <div className="tabs" role="tablist" onKeyDown={(e) => arrowNav(e, 'horizontal')}>
      {items.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === value} className={`tab ${t.id === value ? 'on' : ''}`} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Inputs & badges
// ---------------------------------------------------------------------------
export function ArcadeSlider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format = (v) => v.toFixed(2),
  desc,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format?: (v: number) => string
  desc?: string
}) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <label className="aslider">
      <span className="aslider-head">
        <span>{label}</span>
        <output>{format(value)}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(+e.target.value)}
        aria-label={label}
        style={{ ['--pct' as string]: `${pct}%` }}
      />
      {desc && <span className="aslider-desc">{desc}</span>}
    </label>
  )
}

export const Coins = ({ amount }: { amount: number }) => (
  <span className="coins" title="FaceBash coins (in-game currency)">
    <span className="coin-icon" aria-hidden="true" />
    {amount.toLocaleString()}
  </span>
)

export const RarityTag = ({ rarity }: { rarity: Rarity }) => <span className={`rarity rarity-${rarity}`}>{rarity}</span>

export const StatBar = ({ label, value, max = 10 }: { label: string; value: number; max?: number }) => (
  <div className="statbar">
    <span>{label}</span>
    <div className="statbar-track">
      {Array.from({ length: max }, (_, i) => (
        <i key={i} className={i < value ? 'on' : ''} />
      ))}
    </div>
  </div>
)

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------
const toastStore = createStore<{ id: number; text: string; tone: 'info' | 'good' | 'bad' }[]>([])
let toastId = 0
export function toast(text: string, tone: 'info' | 'good' | 'bad' = 'info') {
  const id = ++toastId
  toastStore.set((t) => [...t, { id, text, tone }])
  window.setTimeout(() => toastStore.set((t) => t.filter((x) => x.id !== id)), 2600)
}
export function Toasts() {
  const list = useStore(toastStore)
  return (
    <div className="toasts" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`}>
          {t.text}
        </div>
      ))}
    </div>
  )
}
