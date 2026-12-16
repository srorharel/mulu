import { Power } from 'lucide-react'
import { motion } from 'framer-motion'
import { useTranslation } from 'react-i18next'

const SPRING = { type: 'spring', stiffness: 300, damping: 28 }

export default function OnlineToggle({ online, onToggle, disabled }) {
  const { t } = useTranslation()
  return (
    <motion.button
      whileTap={disabled ? undefined : { scale: 0.92 }}
      transition={SPRING}
      onClick={onToggle}
      disabled={disabled}
      className={`fixed z-40 flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold shadow-float border transition-colors ${
        online
          ? 'bg-primary-500 border-primary-500 text-onbrand'
          : 'bg-glass border-glass-border text-ink-muted'
      }`}
      style={{
        top:              'max(1rem, calc(env(safe-area-inset-top, 0px) + 0.5rem))',
        insetInlineStart: '1rem',
        minHeight: 44,
      }}
    >
      <Power className="h-4 w-4" />
      {disabled ? '…' : online ? t('washer.toggle.online') : t('washer.toggle.offline')}
    </motion.button>
  )
}
