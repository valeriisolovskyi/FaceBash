/** FaceBash wordmark: chrome FACE + hot BASH with an impact slash. */
export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  return (
    <div className={`logo logo-${size}`} aria-label="FaceBash">
      <span className="logo-face">FACE</span>
      <span className="logo-bash">BASH</span>
      <span className="logo-slash" aria-hidden="true" />
    </div>
  )
}
