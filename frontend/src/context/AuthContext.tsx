import { createContext, useContext, useState, ReactNode } from 'react'
import { api } from '../api/client'

interface AuthUser {
  fullName: string
  email: string
  roles: string[]
  memberId: number | null
}

interface AuthContextValue {
  user: AuthUser | null
  isAdmin: boolean
  isStaff: boolean
  isTreasurer: boolean
  isSecretary: boolean
  isProgramCoordinator: boolean
  login: (email: string, password: string) => Promise<void>
  register: (fullName: string, email: string, password: string, phone: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    const stored = localStorage.getItem('tf_user')
    return stored ? JSON.parse(stored) : null
  })

  function persist(token: string, refreshToken: string, u: AuthUser) {
    localStorage.setItem('tf_token', token)
    localStorage.setItem('tf_refresh_token', refreshToken)
    localStorage.setItem('tf_user', JSON.stringify(u))
    setUser(u)
  }

  async function login(email: string, password: string) {
    const { data } = await api.post('/api/auth/login', { email, password })
    persist(data.token, data.refreshToken, { fullName: data.fullName, email: data.email, roles: data.roles, memberId: data.memberId })
  }

  async function register(fullName: string, email: string, password: string, phone: string) {
    const { data } = await api.post('/api/auth/register', { fullName, email, password, phone })
    persist(data.token, data.refreshToken, { fullName: data.fullName, email: data.email, roles: data.roles, memberId: data.memberId })
  }

  function logout() {
    const refreshToken = localStorage.getItem('tf_refresh_token')
    if (refreshToken) {
      // best-effort — revoke server-side so the refresh token can't be reused if it leaked
      api.post('/api/auth/logout', { refreshToken }).catch(() => {})
    }
    localStorage.removeItem('tf_token')
    localStorage.removeItem('tf_refresh_token')
    localStorage.removeItem('tf_user')
    setUser(null)
  }

  const isAdmin = !!user?.roles.includes('Admin')
  const isTreasurer = isAdmin || !!user?.roles.includes('Treasurer')
  const isSecretary = isAdmin || !!user?.roles.includes('Secretary')
  const isProgramCoordinator = isAdmin || !!user?.roles.includes('ProgramCoordinator')
  // Anyone holding an office role may open the admin area; each tab inside is limited by role.
  const isStaff = isAdmin || isTreasurer || isSecretary || isProgramCoordinator

  return (
    <AuthContext.Provider value={{ user, isAdmin, isStaff, isTreasurer, isSecretary, isProgramCoordinator, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
