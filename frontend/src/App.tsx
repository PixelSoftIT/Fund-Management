import MiddleClickScroll from './components/MiddleClickScroll'
import { useAuth } from './context/AuthContext'
import { useEffect } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Navbar } from './components/Navbar'
import { ProtectedRoute } from './components/ProtectedRoute'
import { PublicDonate } from './pages/PublicDonate'
import { Home } from './pages/Home'
import { About } from './pages/About'
import { Programs } from './pages/Programs'
import { News } from './pages/News'
import { SiteFooter } from './components/SiteFooter'
import { Events } from './pages/Events'
import { Login } from './pages/Login'
import { Register } from './pages/Register'
import { ForgotPassword } from './pages/ForgotPassword'
import { ResetPassword } from './pages/ResetPassword'
import { MemberDashboard } from './pages/MemberDashboard'
import { AdminDashboard } from './pages/AdminDashboard'
import { ProgramRegister } from './pages/ProgramRegister'
import { MyEnrolment } from './pages/MyEnrolment'

// Scroll to the top on every page change, or to the section named in the link (for example /about#contact).
function ScrollManager() {
  const { pathname, hash } = useLocation()
  useEffect(() => {
    if (hash) {
      const el = document.getElementById(hash.slice(1))
      if (el) { el.scrollIntoView(); return }
    }
    window.scrollTo(0, 0)
  }, [pathname, hash])
  return null
}

function SignedInBar() {
  const { user } = useAuth()
  if (!user) return null
  return (
    <div className="bg-ink text-ivory text-sm px-4 py-1.5 text-right" data-testid="signed-in-bar">
      Signed in as <b>{user.fullName || user.email}</b>{user.fullName ? <span className="opacity-70"> ({user.email})</span> : null}
    </div>
  )
}

export default function App() {
  return (
    <div className="min-h-screen flex flex-col">
      <ScrollManager />
      <MiddleClickScroll />
      <SignedInBar />
      <Navbar />
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/donate" element={<PublicDonate />} />
          <Route path="/about" element={<About />} />
          <Route path="/programs" element={<Programs />} />
          <Route path="/sunday-school" element={<Navigate to="/programs#sunday-school" replace />} />
          <Route path="/news" element={<News />} />
          <Route path="/contact" element={<Navigate to="/about#contact" replace />} />
          <Route path="/events" element={<Events />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/portal" element={<ProtectedRoute><MemberDashboard /></ProtectedRoute>} />
          <Route path="/enrol" element={<ProtectedRoute><MyEnrolment /></ProtectedRoute>} />
          <Route path="/programs/register" element={<ProtectedRoute><ProgramRegister /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute adminOnly><AdminDashboard /></ProtectedRoute>} />
        </Routes>
      </main>
      <SiteFooter />
    </div>
  )
}
