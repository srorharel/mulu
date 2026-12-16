import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { Home, Clock, User, ArrowLeft } from 'lucide-react'
import { motion, LayoutGroup } from 'framer-motion'
import { useTranslation } from 'react-i18next'

const SPRING = { type: 'spring', stiffness: 300, damping: 30 }

// Floating ink tab bar (MULU Fresh, DESIGN.md §6). It hovers 16px above the
// bottom safe area; --nav-height (index.css) is the total space it occupies, so
// PageShell and anything fixed above it compose against that variable.
const FLOAT_BOTTOM = 'calc(16px + env(safe-area-inset-bottom, 0px))'

export default function BottomNav() {
  const { profile } = useAuth()
  const navigate    = useNavigate()
  const { t }       = useTranslation()
  const isWasher    = profile?.role === 'washer'

  const consumerLinks = [
    { to: '/home',    icon: Home,  label: t('nav.home')    },
    { to: '/history', icon: Clock, label: t('nav.history') },
    { to: '/profile', icon: User,  label: t('nav.profile') },
  ]

  if (isWasher) {
    return (
      <nav
        className="fixed inset-x-0 z-40 flex justify-center pointer-events-none"
        style={{ bottom: FLOAT_BOTTOM }}
      >
        <button
          onClick={() => navigate('/washer')}
          className="pointer-events-auto flex items-center gap-2 h-14 px-6 rounded-full bg-[#0F1A14] text-white text-[15px] font-semibold shadow-float-dark dark:bg-surface-elevated dark:border dark:border-edge"
        >
          <ArrowLeft className="h-[18px] w-[18px] text-primary-500 rtl:rotate-180" strokeWidth={2.4} />
          {t('nav.backToJobs')}
        </button>
      </nav>
    )
  }

  return (
    <nav
      className="fixed inset-x-4 z-40 grid grid-cols-3 items-center h-[68px] px-2 rounded-[24px] bg-[#0F1A14] shadow-float-dark"
      style={{ bottom: FLOAT_BOTTOM }}
    >
      <LayoutGroup id="consumer-nav">
        {consumerLinks.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center gap-1 h-full text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded-2xl ${
                isActive ? 'text-primary-500 font-semibold' : 'text-white/[0.62] font-medium hover:text-white/80'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <div className="relative rounded-xl px-4 py-1">
                  {isActive && (
                    <motion.div
                      layoutId="nav-active-pill"
                      className="absolute inset-0 rounded-xl bg-primary-500/[0.16]"
                      transition={SPRING}
                    />
                  )}
                  <Icon className="h-[22px] w-[22px] relative z-10" />
                </div>
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </LayoutGroup>
    </nav>
  )
}
