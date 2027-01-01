import { useEffect, useState } from 'react'
import { api } from '../../api/client'

interface Post { id: number; category: 'News' | 'Notice'; title: string; body: string; imageUrl: string | null; publishedOn: string | null; isPublished: boolean }

const empty = { category: 'News' as 'News' | 'Notice', title: '', body: '', imageUrl: '', publishedOn: '', isPublished: true }

export function NewsTab() {
  const [posts, setPosts] = useState<Post[]>([])
  const [form, setForm] = useState(empty)
  const [editing, setEditing] = useState<number | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  const load = () => api.get<Post[]>('/api/news/all').then((r) => setPosts(r.data))
  useEffect(() => { load() }, [])

  function edit(p: Post) {
    setEditing(p.id)
    setForm({ category: p.category, title: p.title, body: p.body, imageUrl: p.imageUrl ?? '', publishedOn: p.publishedOn ?? '', isPublished: p.isPublished })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    setMsg(null)
    const body = { ...form, publishedOn: form.publishedOn || null, imageUrl: form.imageUrl || null }
    try {
      if (editing) await api.put(`/api/news/${editing}`, body)
      else await api.post('/api/news', body)
      setForm(empty); setEditing(null); setMsg(editing ? 'Post updated.' : 'Post added.')
      load()
    } catch (err: any) {
      setMsg(typeof err.response?.data === 'string' ? err.response.data : 'Could not save the post.')
    }
  }

  async function remove(p: Post) {
    if (!window.confirm(`Delete "${p.title}"?`)) return
    await api.delete(`/api/news/${p.id}`)
    if (editing === p.id) { setEditing(null); setForm(empty) }
    load()
  }

  async function toggle(p: Post) {
    await api.put(`/api/news/${p.id}`, { ...p, isPublished: !p.isPublished })
    load()
  }

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
        <h2 className="font-display text-xl font-semibold mb-1">{editing ? 'Edit post' : 'Add news or a notice'}</h2>
        <p className="text-sm text-ink/50 mb-4">Shown on the public News page. Notices are for standing messages and need no date.</p>
        <form onSubmit={save} className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value as any })} className="focus-ring px-3 py-2 rounded-lg border border-ink/15">
              <option value="News">Latest news</option>
              <option value="Notice">General notice</option>
            </select>
            <input type="date" value={form.publishedOn} onChange={(e) => setForm({ ...form, publishedOn: e.target.value })} className="focus-ring px-3 py-2 rounded-lg border border-ink/15" aria-label="Date (optional)" />
          </div>
          <input required placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <textarea rows={6} placeholder="Text" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <input placeholder="Image address (optional, https://...)" value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isPublished} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} /> Show on the website</label>
          <div className="flex gap-3">
            <button className="focus-ring bg-brand text-white px-5 py-2 rounded-lg font-medium hover:bg-brand-light">{editing ? 'Save changes' : 'Add post'}</button>
            {editing && <button type="button" onClick={() => { setEditing(null); setForm(empty) }} className="focus-ring px-5 py-2 rounded-lg border border-ink/20">Cancel</button>}
          </div>
          {msg && <p className="text-sm text-teal" role="status">{msg}</p>}
        </form>
      </div>

      <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10 h-fit">
        {posts.map((p) => (
          <div key={p.id} className="p-4 flex justify-between gap-3">
            <div className="min-w-0">
              <div className="font-medium truncate">{p.title}</div>
              <div className="text-xs text-ink/50">{p.category === 'News' ? 'News' : 'Notice'} · {p.publishedOn ?? 'no date'}{!p.isPublished && ' · hidden'}</div>
            </div>
            <div className="flex gap-3 text-sm shrink-0">
              <button onClick={() => edit(p)} className="focus-ring text-brand font-medium">Edit</button>
              <button onClick={() => toggle(p)} className="focus-ring text-ink/60">{p.isPublished ? 'Hide' : 'Show'}</button>
              <button onClick={() => remove(p)} className="focus-ring text-red-700">Delete</button>
            </div>
          </div>
        ))}
        {posts.length === 0 && <p className="p-4 text-ink/50 text-sm">Nothing posted yet.</p>}
      </div>
    </div>
  )
}
