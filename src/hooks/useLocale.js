import { useState, useEffect } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { supabase } from '../lib/supabase.js'
import i18n, { LOCALE_STORAGE_KEY } from '../i18n/index.js'

export function useLocale() {
  const { user, profile, refreshProfile } = useAuth()

  const [locale, setLocaleState] = useState(
    () => i18n.language === 'he' ? 'he' : 'en'
  )

  // Track the active i18n language, not profile.locale: on first launch the
  // device language wins and AuthContext.syncLocale only writes it to the DB,
  // so the in-memory profile can still say 'he' while the UI is English.
  useEffect(() => {
    const onChange = (lng) => setLocaleState(lng === 'he' ? 'he' : 'en')
    onChange(i18n.language)
    i18n.on('languageChanged', onChange)
    return () => i18n.off('languageChanged', onChange)
  }, [profile?.id])

  async function setLocale(lang) {
    setLocaleState(lang)
    await i18n.changeLanguage(lang)
    try { localStorage.setItem(LOCALE_STORAGE_KEY, lang) } catch { /* private browsing */ }
    if (!user) return { error: null }
    const { error } = await supabase
      .from('profiles')
      .update({ locale: lang })
      .eq('id', user.id)
    if (!error) await refreshProfile()
    return { error: error ?? null }
  }

  return { locale, setLocale }
}
