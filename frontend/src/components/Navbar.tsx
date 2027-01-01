import { Link, NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useOrgSettings } from '../context/OrgSettingsContext'
import { DhammaWheel } from './DhammaWheel'
import { SafeImg } from './SafeImg'
import { SITE } from '../siteConfig'

export function Navbar() {
  const { user, isStaff, logout } = useAuth()
  const { settings } = useOrgSettings()
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()
  useEffect(() => { setOpen(false) }, [location.pathname])

  const links = [
    { to: '/', label: 'Home', end: true },
    { to: '/programs', label: 'Programs' },
    { to: '/events', label: 'Events' },
    { to: '/news', label: 'News' },
    { to: '/about', label: 'About' },
  ]
  const accountLinks = [
    ...(user ? [{ to: '/portal', label: 'My Portal' }] : []),
    ...(isStaff ? [{ to: '/admin', label: 'Admin' }] : []),
  ]
  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `focus-ring px-3 py-2 rounded-full text-[15px] transition-colors ${isActive ? 'bg-sand text-brand font-semibold' : 'text-ink/70 hover:text-brand hover:bg-sand/70'}`

  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-brand/10" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
      <div className="max-w-6xl mx-auto safe-x flex items-center justify-between h-16">
        <Link to="/" className="focus-ring flex items-center gap-2.5 text-brand min-w-0">
          <SafeImg src={settings.logoUrl || SITE.logoIcon} alt="" className="h-9 w-9 rounded-full object-cover shrink-0" fallback={<DhammaWheel className="h-9 w-9 text-accent shrink-0" />} />
          <span className="font-display text-base sm:text-xl font-semibold truncate">{settings.shortName || settings.name}</span>
        </Link>

        <nav className="hidden lg:flex items-center gap-1" aria-label="Main">
          {links.map((l) => <NavLink key={l.to} to={l.to} end={(l as any).end} className={linkClass}>{l.label}</NavLink>)}
          {accountLinks.map((l) => <NavLink key={l.to} to={l.to} className={linkClass}>{l.label}</NavLink>)}
          <Link to="/donate" className="focus-ring ml-2 bg-accent text-brand-dark px-5 py-2 rounded-full font-semibold hover:bg-accent-light transition-colors">Donate</Link>
          {user ? (
            <button onClick={() => { logout(); navigate('/') }} className="focus-ring ml-1 text-brand px-4 py-2 rounded-full font-medium hover:bg-sand transition-colors">Sign out</button>
          ) : (
            <Link to="/login" className="focus-ring ml-1 text-brand px-4 py-2 rounded-full font-medium border border-brand/25 hover:bg-brand hover:text-white transition-colors">Sign in</Link>
          )}
        </nav>

        <div className="lg:hidden flex items-center gap-2">
          <Link to="/donate" className="focus-ring bg-accent text-brand-dark px-4 py-2 rounded-full text-sm font-semibold">Donate</Link>
          <button className="focus-ring text-brand p-2 -mr-2" onClick={() => setOpen(!open)} aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="mobile-menu">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <nav id="mobile-menu" aria-label="Main" className="lg:hidden bg-white border-t border-brand/10 safe-x pb-4 pt-2 flex flex-col">
          {[...links, ...accountLinks].map((l) => (
            <NavLink key={l.to} to={l.to} end={(l as any).end} className={({ isActive }) => `focus-ring py-3 border-b border-brand/5 text-base ${isActive ? 'text-brand font-semibold' : 'text-ink/80'}`}>{l.label}</NavLink>
          ))}
          {user && settings.programsEnabled && (
            <>
              <NavLink to="/enrol" className="focus-ring py-3 border-b border-brand/5 text-ink/80">Enrol my children</NavLink>
            </>
          )}
          {user ? (
            <button onClick={() => { logout(); navigate('/') }} className="focus-ring text-left py-3 text-brand font-medium">Sign out</button>
          ) : (
            <Link to="/login" className="focus-ring mt-3 text-center py-3 rounded-full border border-brand/25 text-brand font-medium">Sign in or create an account</Link>
          )}
        </nav>
      )}
    </header>
  )
}
