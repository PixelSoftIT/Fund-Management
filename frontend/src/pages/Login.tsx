import { useState } from 'react'
import { useNavigate, useLocation, Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { PageHero } from '../components/PageHero'

export function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const backTo = (location.state as { from?: string } | null)?.from ?? '/portal'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      await login(email, password)
      navigate(backTo, { replace: true })
    } catch {
      setError('Incorrect email or password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
    <PageHero compact eyebrow="Members" title="Member sign in" intro="Sign in to see your giving, receipts and Sunday School enrolments." />
    <div className="max-w-sm mx-auto px-4 py-10">
      <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow-sm p-6 space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1">Email</label>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
        </div>
        <div>
          <label className="block text-sm font-medium mb-1">Password</label>
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} className="focus-ring w-full px-3 py-2 rounded-lg border border-ink/15" />
        </div>
        {error && <p className="text-red-700 text-sm" role="alert">{error}</p>}
        <p className="text-sm text-right -mt-2"><Link to="/forgot-password" className="text-brand font-medium">Forgot password?</Link></p>
        <button disabled={loading} className="focus-ring w-full bg-brand text-ivory font-semibold py-2.5 rounded-lg hover:bg-brand-light transition-colors disabled:opacity-50">
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="text-center text-sm mt-4 text-ink/60">
        New family? <Link to="/register" state={location.state} className="text-brand font-medium">Create an account</Link>
      </p>
      <p className="text-center text-sm mt-2 text-ink/60">
        Just want to give? <Link to="/donate" className="text-brand font-medium">Donate without an account</Link>
      </p>
    </div>
    </>
  )
}
