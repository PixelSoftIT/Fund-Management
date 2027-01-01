import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { PageHero } from '../components/PageHero'
import { SafeImg } from '../components/SafeImg'

interface Post { id: number; category: 'News' | 'Notice'; title: string; body: string; imageUrl: string | null; publishedOn: string | null }

export function News() {
  const [posts, setPosts] = useState<Post[] | null>(null)
  const [tab, setTab] = useState<'News' | 'Notice'>('News')

  useEffect(() => { api.get<Post[]>('/api/news').then((r) => setPosts(r.data)).catch(() => setPosts([])) }, [])

  const shown = (posts ?? []).filter((p) => p.category === tab)
  const date = (d: string | null) => d ? new Date(d + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }) : ''

  return (
    <div>
      <PageHero eyebrow="News" title="News and notices" intro="Announcements from the temple and the committee, and notices for everyone who visits." />
      <section className="max-w-4xl mx-auto px-4 py-12">
        <div role="tablist" className="inline-flex rounded-full bg-sand p-1 mb-8">
          {(['News', 'Notice'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
              className={`focus-ring px-5 py-1.5 rounded-full text-sm font-medium transition-colors ${tab === t ? 'bg-brand text-white' : 'text-brand hover:bg-white'}`}>
              {t === 'News' ? 'Latest news' : 'General notices'}
            </button>
          ))}
        </div>

        {posts === null && <p className="text-ink/50">Loading...</p>}
        {posts !== null && shown.length === 0 && <p className="text-ink/60">Nothing posted here yet. Please check back soon.</p>}

        <div className="space-y-5">
          {shown.map((p) => (
            <article key={p.id} className="bg-white rounded-2xl border border-brand/10 overflow-hidden">
              {p.imageUrl && <SafeImg src={p.imageUrl} alt="" className="w-full max-h-72 object-cover" />}
              <div className="p-6">
                {p.publishedOn && <div className="text-xs uppercase tracking-wide font-semibold text-accent-dark">{date(p.publishedOn)}</div>}
                <h2 className="text-xl text-brand mt-1">{p.title}</h2>
                {p.body && <p className="mt-3 text-ink/75 leading-relaxed whitespace-pre-line">{p.body}</p>}
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  )
}
