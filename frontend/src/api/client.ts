import axios from 'axios'

// Set VITE_API_URL in frontend/.env (e.g. https://api.yourorg.org)
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080'

export const api = axios.create({ baseURL: API_URL })

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('tf_token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

let refreshPromise: Promise<string | null> | null = null

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem('tf_refresh_token')
  if (!refreshToken) return null
  try {
    // Plain axios call (not `api`) to avoid recursing through this same interceptor
    const { data } = await axios.post(`${API_URL}/api/auth/refresh`, { refreshToken })
    localStorage.setItem('tf_token', data.token)
    localStorage.setItem('tf_refresh_token', data.refreshToken)
    return data.token
  } catch {
    return null
  }
}

api.interceptors.response.use(
  (res) => res,
  async (err) => {
    const original = err.config
    if (err.response?.status === 401 && !original._retried) {
      original._retried = true
      // De-dupe concurrent refreshes so a burst of 401s doesn't fire N refresh calls
      refreshPromise ??= refreshAccessToken().finally(() => { refreshPromise = null })
      const newToken = await refreshPromise
      if (newToken) {
        original.headers.Authorization = `Bearer ${newToken}`
        return api(original)
      }
      localStorage.removeItem('tf_token')
      localStorage.removeItem('tf_refresh_token')
      localStorage.removeItem('tf_user')
      if (!window.location.pathname.startsWith('/login')) {
        window.location.href = '/login'
      }
    }
    return Promise.reject(err)
  }
)

export const STRIPE_PUBLISHABLE_KEY = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || ''
