import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './context/AuthContext'
import { OrgSettingsProvider } from './context/OrgSettingsContext'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <OrgSettingsProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </OrgSettingsProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
