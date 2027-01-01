import { Link } from 'react-router-dom'
import { PageHero } from '../components/PageHero'
import { useOrgSettings } from '../context/OrgSettingsContext'
import { SITE } from '../siteConfig'

export function About() {
  const { settings } = useOrgSettings()
  const address = settings.address || SITE.address
  const phone = settings.contactPhone || SITE.phoneDisplay
  const phoneHref = (settings.contactPhone || SITE.phoneLink).replace(/[^+\d]/g, '')
  const email = settings.contactEmail || SITE.emails.general
  const q = encodeURIComponent(address)
  return (
    <div>
      <PageHero eyebrow="About" title={`About ${settings.shortName || settings.name}`}
        intro={`A Sri Lankan Buddhist temple in ${SITE.region}, run by an honorary committee of the ${SITE.administeredBy}.`} />

      <section className="max-w-6xl mx-auto safe-x py-14 grid md:grid-cols-5 gap-8">
        <div className="md:col-span-3">
          <h2 className="text-3xl text-brand">Our temple</h2>
          <p className="mt-4 text-ink/75 leading-relaxed">
            The temple grew out of a community that began meeting in Springvale in 1989 and bought land in Keysborough in 1999.
            It opened in 2000, and volunteers and donors have since built the shrine room, stupa, library, cultural hall, dining hall and monks' residence that families use today.
            It is managed by an honorary committee of the {SITE.administeredBy}.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/donate" className="focus-ring bg-accent text-brand-dark px-6 py-3 rounded-full font-semibold hover:bg-accent-light transition-colors">Support the temple</Link>
            <Link to="/programs" className="focus-ring border border-brand/25 text-brand px-6 py-3 rounded-full font-medium hover:bg-brand hover:text-white transition-colors">Programs</Link>
          </div>
        </div>
        <div className="md:col-span-2 bg-sand rounded-3xl p-7">
          <h3 className="text-xl text-brand">Membership</h3>
          <p className="mt-2 text-ink/75 text-sm leading-relaxed">{SITE.membership.eligibility}</p>
          <p className="mt-2 text-sm text-ink/75"><span className="font-semibold text-brand">Fee:</span> {SITE.membership.fee}</p>
          <p className="mt-3 text-sm text-ink/70">Questions about joining: <a className="underline underline-offset-2 hover:text-brand" href={`mailto:${SITE.emails.accounts}`}>{SITE.emails.accounts}</a></p>
          <Link to="/register" className="focus-ring mt-4 inline-block bg-brand text-white px-5 py-2.5 rounded-full text-sm font-semibold hover:bg-brand-light transition-colors">Create an account</Link>
        </div>
      </section>

      <section id="contact" className="bg-sand scroll-mt-20">
        <div className="max-w-6xl mx-auto safe-x py-14 grid md:grid-cols-2 gap-8">
          <div>
            <h2 className="text-3xl text-brand">Contact and visiting</h2>
            <dl className="mt-6 space-y-4 text-ink/80">
              <div><dt className="text-xs uppercase tracking-wide text-ink/50">Address</dt><dd>{settings.name}<br />{address}</dd></div>
              <div><dt className="text-xs uppercase tracking-wide text-ink/50">Phone</dt><dd><a className="underline underline-offset-2 hover:text-brand" href={`tel:${phoneHref}`}>{phone}</a></dd></div>
              <div><dt className="text-xs uppercase tracking-wide text-ink/50">Email</dt><dd><a className="underline underline-offset-2 hover:text-brand" href={`mailto:${email}`}>{email}</a></dd></div>
            </dl>
            <ul className="mt-5 space-y-1 text-sm text-ink/70 list-disc pl-5">
              {SITE.visiting.map((v) => <li key={v}>{v}</li>)}
            </ul>
            <div className="mt-6 flex flex-wrap gap-3">
              <a href={`https://www.google.com/maps/search/?api=1&query=${q}`} target="_blank" rel="noreferrer" className="focus-ring bg-brand text-white px-5 py-2.5 rounded-full text-sm font-semibold hover:bg-brand-light transition-colors">Get directions</a>
              {SITE.social.map((s) => (
                <a key={s.url} href={s.url} target="_blank" rel="noreferrer" className="focus-ring px-4 py-2.5 rounded-full border border-brand/25 text-brand hover:bg-brand hover:text-white transition-colors text-sm font-medium">{s.label}</a>
              ))}
            </div>
          </div>
          <div className="rounded-3xl overflow-hidden bg-white border border-brand/10 min-h-[18rem]">
            <iframe title="Map of the temple" className="w-full h-full min-h-[18rem] md:min-h-[24rem]" loading="lazy"
              referrerPolicy="no-referrer-when-downgrade" src={`https://www.google.com/maps?q=${q}&output=embed`} />
          </div>
        </div>
      </section>
    </div>
  )
}
