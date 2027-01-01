import { useEffect, useState } from 'react'
import { api } from '../../api/client'

interface Group { id: number; name: string; description: string | null; recipientCount: number }
interface HistoryItem {
  id: number; category: string; channel: string; subject: string; status: string
  sentAtUtc: string | null; recipientCount: number; failureCount: number
}

const CATEGORIES = ['General', 'Payments', 'Events', 'Meetings', 'Finance', 'Urgent']
const CHANNELS = ['Email', 'Sms', 'Both']

export function NotificationsTab() {
  const [groups, setGroups] = useState<Group[]>([])
  const [history, setHistory] = useState<HistoryItem[]>([])
  const [groupForm, setGroupForm] = useState({ name: '', description: '' })
  const [groupMsg, setGroupMsg] = useState<string | null>(null)

  const [sendForm, setSendForm] = useState({ category: 'General', channel: 'Email', subject: '', body: '', groupId: '' })
  const [adHocRaw, setAdHocRaw] = useState('') // one per line: Name, email, phone
  const [sendMsg, setSendMsg] = useState<string | null>(null)

  function loadGroups() { api.get<Group[]>('/api/notifications/groups').then((res) => setGroups(res.data)) }
  function loadHistory() { api.get<HistoryItem[]>('/api/notifications/history').then((res) => setHistory(res.data)) }
  useEffect(() => { loadGroups(); loadHistory() }, [])

  async function createGroup(e: React.FormEvent) {
    e.preventDefault()
    setGroupMsg(null)
    try {
      await api.post('/api/notifications/groups', { name: groupForm.name, description: groupForm.description || null })
      setGroupForm({ name: '', description: '' })
      setGroupMsg('Group created.')
      loadGroups()
    } catch { setGroupMsg('Could not create group.') }
  }

  function parseAdHoc() {
    return adHocRaw.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
      const [name, email, phone] = line.split(',').map((s) => s.trim())
      return { name: name || 'Recipient', email: email || undefined, phone: phone || undefined }
    })
  }

  async function send(e: React.FormEvent) {
    e.preventDefault()
    setSendMsg(null)
    try {
      const { data } = await api.post('/api/notifications/send', {
        category: sendForm.category,
        channel: sendForm.channel,
        subject: sendForm.subject,
        body: sendForm.body,
        groupId: sendForm.groupId ? Number(sendForm.groupId) : null,
        memberIds: null,
        contactIds: null,
        adHocRecipients: parseAdHoc(),
      })
      setSendMsg(`Sent to ${data.recipientCount} recipient(s), ${data.failureCount} failure(s).`)
      setSendForm({ ...sendForm, subject: '', body: '' })
      setAdHocRaw('')
      loadHistory()
    } catch {
      setSendMsg('Could not send notification.')
    }
  }

  return (
    <div className="space-y-8">
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
          <h2 className="font-display text-xl font-semibold mb-4">Send a notification</h2>
          <form onSubmit={send} className="space-y-3">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-ink/50 mb-1">Category</label>
                <select value={sendForm.category} onChange={(e) => setSendForm({ ...sendForm, category: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                  {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-ink/50 mb-1">Channel</label>
                <select value={sendForm.channel} onChange={(e) => setSendForm({ ...sendForm, channel: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                  {CHANNELS.map((c) => <option key={c}>{c}</option>)}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-ink/50 mb-1">Send to group (optional)</label>
              <select value={sendForm.groupId} onChange={(e) => setSendForm({ ...sendForm, groupId: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15">
                <option value="">No saved group</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name} ({g.recipientCount})</option>)}
              </select>
            </div>

            <div>
              <label className="block text-xs text-ink/50 mb-1">Also send to (one per line: Name, email, phone)</label>
              <textarea placeholder={'Jane Doe, jane@example.com, +15551234567'} value={adHocRaw} onChange={(e) => setAdHocRaw(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15 font-mono text-xs" rows={3} />
            </div>

            <input required placeholder="Subject" value={sendForm.subject} onChange={(e) => setSendForm({ ...sendForm, subject: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
            <textarea required placeholder="Message body" value={sendForm.body} onChange={(e) => setSendForm({ ...sendForm, body: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" rows={4} />

            {sendMsg && <p className="text-sm text-teal">{sendMsg}</p>}
            <button className="focus-ring bg-brand text-ivory px-4 py-2 rounded-lg font-medium hover:bg-brand-light">Send notification</button>
          </form>
        </div>

        <div className="bg-white rounded-2xl shadow-sm p-6 h-fit">
          <h2 className="font-display text-xl font-semibold mb-4">Recipient groups</h2>
          <form onSubmit={createGroup} className="space-y-2 mb-4">
            <input required placeholder="Group name (e.g. Board Members)" value={groupForm.name} onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15 text-sm" />
            <input placeholder="Description (optional)" value={groupForm.description} onChange={(e) => setGroupForm({ ...groupForm, description: e.target.value })} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15 text-sm" />
            {groupMsg && <p className="text-xs text-teal">{groupMsg}</p>}
            <button className="focus-ring text-sm bg-brand text-ivory px-3 py-1.5 rounded-lg font-medium">Create group</button>
          </form>
          <div className="divide-y divide-ink/10">
            {groups.map((g) => (
              <div key={g.id} className="py-2 text-sm flex justify-between">
                <span>{g.name}</span>
                <span className="text-ink/50">{g.recipientCount} recipient(s)</span>
              </div>
            ))}
            {groups.length === 0 && <p className="text-ink/50 text-sm py-2">No groups yet. Add recipients to a group via the API (POST /api/notifications/groups/{'{id}'}/recipients), or extend this UI with an "Add recipient" form.</p>}
          </div>
        </div>
      </div>

      <div>
        <h2 className="font-display text-xl font-semibold mb-4">Recent notifications</h2>
        <div className="bg-white rounded-2xl shadow-sm divide-y divide-ink/10">
          {history.map((h) => (
            <div key={h.id} className="p-4 flex justify-between text-sm">
              <div>
                <div className="font-medium">{h.subject}</div>
                <div className="text-ink/50">{h.category} · {h.channel} · {h.sentAtUtc ? new Date(h.sentAtUtc).toLocaleString() : 'Not sent'}</div>
              </div>
              <div className="text-right text-ink/60">
                {h.recipientCount} sent{h.failureCount > 0 && `, ${h.failureCount} failed`}
              </div>
            </div>
          ))}
          {history.length === 0 && <p className="p-4 text-ink/50 text-sm">No notifications sent yet.</p>}
        </div>
      </div>
    </div>
  )
}
