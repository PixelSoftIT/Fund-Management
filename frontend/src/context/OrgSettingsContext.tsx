import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { api } from '../api/client'

export interface OrgSettings {
  name: string
  shortName: string
  type: string
  tagline: string
  contactEmail: string
  contactPhone: string
  address: string
  logoUrl: string | null
  currency: string
  programsLabel: string
  programsEnabled: boolean
}

const DEFAULTS: OrgSettings = {
  name: 'Our Community',
  shortName: 'Our Community',
  type: 'CommunityCenter',
  tagline: '',
  contactEmail: '',
  contactPhone: '',
  address: '',
  logoUrl: null,
  currency: 'aud',
  programsLabel: 'Programs & Classes',
  programsEnabled: true,
}

interface OrgSettingsContextValue {
  settings: OrgSettings
  loading: boolean
  refresh: () => Promise<void>
}

const OrgSettingsContext = createContext<OrgSettingsContextValue | undefined>(undefined)

export function OrgSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<OrgSettings>(DEFAULTS)
  const [loading, setLoading] = useState(true)

  async function refresh() {
    try {
      const { data } = await api.get<OrgSettings>('/api/settings')
      setSettings(data)
      document.title = data.shortName || data.name
    } catch {
      // fall back to defaults silently — the app is still usable, just unbranded
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { refresh() }, [])

  return (
    <OrgSettingsContext.Provider value={{ settings, loading, refresh }}>
      {children}
    </OrgSettingsContext.Provider>
  )
}

export function useOrgSettings() {
  const ctx = useContext(OrgSettingsContext)
  if (!ctx) throw new Error('useOrgSettings must be used within OrgSettingsProvider')
  return ctx
}
