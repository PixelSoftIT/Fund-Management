import { Link } from 'react-router-dom'
import { PageHero } from '../components/PageHero'
import { SafeImg } from '../components/SafeImg'
import { useAuth } from '../context/AuthContext'
import { SITE } from '../siteConfig'

const WEEKLY = [
  { title: 'Evening Pooja', when: 'Every day, from 7:30 pm', text: 'Devotees who sponsor the daily or monthly poojas prepare offerings, and others are welcome to join them. Special poojas are held from time to time.' },
  { title: 'Guided meditation', when: 'Every Friday, 8:15 to 9:15 pm', text: 'In English and Sinhala, after the daily Buddha Pooja: 45 minutes of guided meditation led by the Sangha, then 15 minutes for questions.' },
  { title: 'Sil and Bawana day', when: 'Monthly, usually the Saturday nearest the Full Moon', text: 'Meditation, Dhamma discussion and a sermon, with lunch (dana) and evening Gilanpasa provided.' },
  { title: 'Dhamma sermons', when: 'Full Moon Day, about 8:15 pm', text: 'A sermon each Poya day, which can be sponsored, and sermons on most Saturdays during the rains retreat.' },
  { title: 'Katina ceremony', when: 'Once a year', text: 'The robe offering ceremony. Dates are announced in the news and on the temple noticeboard.' },
  { title: 'Library', when: 'Sunday afternoons, except school holidays', text: 'The temple library is open to everyone on Sunday afternoons.' },
]

export function Programs() {
  const { user } = useAuth()
  return (
    <div>
      <PageHero eyebrow="Programs" title="Programs and Sunday School" intro="Weekly pooja and meditation, monthly Sil days and sermons, and Sunday School for children." />

      <section id="sunday-school" className="max-w-6xl mx-auto safe-x py-14 scroll-mt-20">
        <h2 className="text-3xl text-brand">Sunday School</h2>
        <p className="mt-2 text-ink/70 max-w-2xl">Two sessions every Sunday at the temple.</p>
        <div className="mt-6 grid md:grid-cols-2 gap-4">
          <article className="bg-white rounded-3xl p-7 border border-brand/10">
            <div className="text-xs uppercase tracking-wide font-semibold text-accent-dark">Sundays, 1:30 pm</div>
            <h3 className="text-2xl text-brand mt-1">Dhamma School</h3>
            <p className="mt-3 text-ink/75 leading-relaxed">Buddhist studies for children, so young people grow up knowing the teachings, the practices and the values of the temple community.</p>
          </article>
          <article className="bg-white rounded-3xl p-7 border border-brand/10">
            <div className="text-xs uppercase tracking-wide font-semibold text-accent-dark">Sundays, 3:30 pm</div>
            <h3 className="text-2xl text-brand mt-1">Sinhala Language School</h3>
            <p className="mt-3 text-ink/75 leading-relaxed">Prep to Year 10. Students learn to listen, speak, read and write Sinhala, and learn Sinhala culture, values and traditions. The school is accredited and funded by the Victorian Department of Education.</p>
          </article>
        </div>
        <div className="mt-6 rounded-3xl bg-brand text-white p-7 md:p-8 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h3 className="text-xl md:text-2xl">Enrol your children online</h3>
            <p className="mt-1 text-white/75 text-sm md:text-base max-w-xl">Enrol up to four children, keep the same student ID each year, and use the barcode card for quick Sunday check-in.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to={user ? '/enrol' : '/register'} state={{ from: '/enrol' }} className="focus-ring bg-accent text-brand-dark px-6 py-3 rounded-full font-semibold hover:bg-accent-light transition-colors">{user ? 'Enrol my children' : 'Create an account to enrol'}</Link>
            {!user && <Link to="/login" state={{ from: '/enrol' }} className="focus-ring border border-white/40 px-6 py-3 rounded-full font-medium hover:bg-white/10 transition-colors">Sign in</Link>}
          </div>
        </div>
      </section>

      <section className="bg-sand">
        <div className="max-w-6xl mx-auto safe-x py-14">
          <h2 className="text-3xl text-brand">Regular programs</h2>
          <div className="mt-6 grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {WEEKLY.map((p) => (
              <article key={p.title} className="bg-white rounded-2xl p-6 border border-brand/10">
                <div className="h-1 w-10 bg-accent rounded-full mb-4" />
                <h3 className="text-xl text-brand">{p.title}</h3>
                <p className="mt-1 text-sm font-semibold text-accent-dark">{p.when}</p>
                <p className="mt-3 text-ink/70 text-[15px] leading-relaxed">{p.text}</p>
              </article>
            ))}
          </div>
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {SITE.programPhotos.map((ph) => (
              <SafeImg key={ph.url} src={ph.url} alt={ph.alt} className="w-full h-52 object-cover" wrapClass="rounded-2xl overflow-hidden bg-white" />
            ))}
          </div>
          <p className="mt-6 text-sm text-ink/60">Dates for each month are on the <Link to="/events" className="underline underline-offset-2 hover:text-brand">events page</Link>. Questions? Write to <a className="underline underline-offset-2 hover:text-brand" href={`mailto:${SITE.emails.secretary}`}>{SITE.emails.secretary}</a>.</p>
        </div>
      </section>
    </div>
  )
}
