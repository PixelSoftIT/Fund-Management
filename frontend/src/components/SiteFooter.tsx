import { Link } from 'react-router-dom'
import { useOrgSettings } from '../context/OrgSettingsContext'
import { SITE } from '../siteConfig'
import { DhammaWheel } from './DhammaWheel'
import { DevelopedByBadge } from './DevelopedByBadge'

export function SiteFooter() {
  const { settings } = useOrgSettings()
  return (
    <footer className="bg-brand-dark text-white/75 mt-16">
      <div className="max-w-6xl mx-auto safe-x py-10 grid gap-8 sm:grid-cols-2 md:grid-cols-3 text-sm">
        <div>
          <div className="flex items-center gap-2 text-white font-display text-lg">
            <DhammaWheel className="h-7 w-7 text-accent" />
            {settings.name}
          </div>
          <p className="mt-3 leading-relaxed">{SITE.region}. Administered by the {SITE.administeredBy}.</p>
        </div>
        <div>
          <div className="text-accent font-medium mb-2">Explore</div>
          <ul className="space-y-1.5">
            <li><Link to="/programs" className="hover:text-white">Programs and Sunday School</Link></li>
            <li><Link to="/events" className="hover:text-white">Events</Link></li>
            <li><Link to="/news" className="hover:text-white">News and notices</Link></li>
            <li><Link to="/about" className="hover:text-white">About and contact</Link></li>
            <li><Link to="/donate" className="hover:text-white">Donate</Link></li>
            <li><Link to="/login" className="hover:text-white">Member sign in</Link></li>
          </ul>
        </div>
        <div>
          <div className="text-accent font-medium mb-2">Follow us</div>
          <ul className="space-y-1.5">
            {SITE.social.map((s) => (
              <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer" className="hover:text-white">{s.label}</a></li>
            ))}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-6 safe-bottom flex flex-col items-center gap-3 text-xs text-white/60">
        <span>© {new Date().getFullYear()} {settings.name}</span>
        <div className="text-white/80"><DevelopedByBadge /></div>
      </div>
    </footer>
  )
}
