import BottomNav from './BottomNav.jsx'

// Bottom padding clears the floating tab bar. --page-bottom-pad is overridden on
// washer layouts (index.css), whose "back to jobs" pill is shorter than the
// consumer tab bar and whose --nav-height carries only the safe area.
const NAV_CLEARANCE = 'var(--page-bottom-pad, calc(var(--nav-height, 84px) + 12px))'

export default function PageShell({ children, noNav = false }) {
  return (
    <div className="flex flex-col h-full">
      <main
        className="flex-1 overflow-y-auto"
        style={noNav ? undefined : { paddingBottom: NAV_CLEARANCE }}
      >
        {children}
      </main>
      {!noNav && <BottomNav />}
    </div>
  )
}
