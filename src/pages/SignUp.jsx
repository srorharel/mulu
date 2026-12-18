import { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  Eye, EyeOff, MailCheck, X, ChevronDown,
  Mail, Lock, User, Phone, Gift, MapPin, Droplets, Camera, Clock, Wallet, BadgeCheck, ArrowRight,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { useTranslation, Trans } from 'react-i18next'
import { useAuth } from '../context/AuthContext.jsx'
import GlassCard from '../components/ui/GlassCard.jsx'
import AuthWelcome from '../components/ui/AuthWelcome.jsx'
import MotionButton from '../components/ui/MotionButton.jsx'
import { normalizeCode, lookupReferralCode, CODE_LENGTH } from '../lib/referral.js'
import { REFERRAL_CREDIT_ILS } from '../lib/pricing.js'

const CITY_SLUGS = ['holon', 'rishon_lezion', 'bat_yam']

const CUSTOMER_BENEFITS = [
  { icon: MapPin,   key: 'location' },
  { icon: Droplets, key: 'choose' },
  { icon: Camera,   key: 'photos' },
]
const WASHER_BENEFITS = [
  { icon: Clock,  key: 'flexible' },
  { icon: MapPin, key: 'area' },
  { icon: Wallet, key: 'fastPay' },
]

const schema = z.object({
  fullName:        z.string().min(2),
  // Phone is required at registration so it can be checked for uniqueness
  // (ADR: block duplicate phone numbers). Digits-only length ≥ 9, matching the
  // Profile-page rule + the server-side normalisation in migration 0124.
  phone:           z.string().refine(v => v.replace(/\D/g, '').length >= 9, { message: 'validation.invalidPhone' }),
  email:           z.string().email(),
  password:        z.string().min(8),
  confirmPassword: z.string(),
  role:            z.enum(['consumer', 'washer']),
  serviceAreas:    z.array(z.string()).optional(),
  dealerNumber:    z.string().optional(),
  acceptedTerms:   z.boolean(),
  // Optional invite code from a friend (ADR-046) — consumers only. Never blocks
  // signup: an unknown code is simply ignored by handle_new_user.
  referralCode:    z.string().optional(),
}).refine(d => d.password === d.confirmPassword, {
  message: 'validation.passwordsDoNotMatch',
  path: ['confirmPassword'],
}).refine(d => {
  if (d.role !== 'washer') return true
  return (d.serviceAreas ?? []).length > 0
}, {
  message: 'washerSignup.serviceAreas.required',
  path: ['serviceAreas'],
}).refine(d => {
  if (d.role !== 'washer') return true
  return /^\d{7,9}$/.test(d.dealerNumber ?? '')
}, {
  message: 'washerSignup.dealerNumber.error',
  path: ['dealerNumber'],
}).refine(d => d.acceptedTerms === true, {
  message: 'signup.terms.required',
  path: ['acceptedTerms'],
})

const pageVariants = {
  hidden:  {},
  visible: { transition: { staggerChildren: 0.08 } },
}
const itemVariants = {
  hidden:  { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.25, ease: 'easeOut' } },
}

// Registration is split per role: /signup/customer renders this with
// role="consumer", /signup/washer with role="washer". The role is fixed by the
// route (chosen in the landing "about us" modal) — there is no in-page toggle.
export default function SignUp({ role = 'consumer' }) {
  const navigate = useNavigate()
  const { signUp, checkPhoneAvailable, checkEmailAvailable } = useAuth()
  const { t } = useTranslation()
  const isWasher = role === 'washer'
  const [showPw, setShowPw]           = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [serverError, setServerError] = useState('')
  const [duplicate, setDuplicate]     = useState(null)  // 'phone' | 'email' | null
  const [emailSent, setEmailSent]     = useState(false)
  const [sentTo, setSentTo]           = useState('')

  const [areaSheetOpen, setAreaSheetOpen] = useState(false)
  const [searchParams] = useSearchParams()
  const [refInfo, setRefInfo] = useState(null)   // { status: 'found', name } | { status: 'unknown' }

  // A friend's invite code arrives as ?ref=CODE (web) or is typed/pasted.
  const initialRef = (() => {
    if (isWasher) return ''
    try { return normalizeCode(searchParams.get('ref') ?? sessionStorage.getItem('mulu_ref_code') ?? '') } catch { return '' }
  })()

  const savedDraft = (() => {
    try { return JSON.parse(sessionStorage.getItem('washer_signup_draft') ?? 'null') } catch { return null }
  })()

  const { register, handleSubmit, watch, setValue, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      role:         role,
      fullName:     savedDraft?.fullName ?? '',
      phone:        savedDraft?.phone ?? '',
      email:        savedDraft?.email ?? '',
      password:     '',
      confirmPassword: '',
      serviceAreas: savedDraft?.serviceAreas ?? [],
      dealerNumber: savedDraft?.dealerNumber ?? '',
      acceptedTerms: false,
      referralCode: initialRef,
    },
  })
  const selectedRole  = isWasher ? 'washer' : 'consumer'
  const rawAreas      = watch('serviceAreas')
  const serviceAreas  = rawAreas ?? []
  const watchedName   = watch('fullName')
  const watchedPhone  = watch('phone')
  const watchedEmail  = watch('email')
  const watchedDealer = watch('dealerNumber')
  const watchedRef    = watch('referralCode')

  // Name the inviter once a full code is in ("Dana invited you"). Purely a
  // reassurance line; the server re-checks the code at account creation.
  useEffect(() => {
    if (isWasher) return undefined
    const clean = normalizeCode(watchedRef)
    if (clean.length !== CODE_LENGTH) { setRefInfo(null); return undefined }
    let active = true
    lookupReferralCode(clean)
      .then(name => { if (active) setRefInfo(name === null ? { status: 'unknown' } : { status: 'found', name }) })
      .catch(() => { if (active) setRefInfo(null) })
    return () => { active = false }
  }, [watchedRef, isWasher])

  useEffect(() => {
    sessionStorage.setItem('washer_signup_draft', JSON.stringify({
      role: selectedRole,
      fullName: watchedName,
      phone: watchedPhone,
      email: watchedEmail,
      serviceAreas: rawAreas ?? [],
      dealerNumber: watchedDealer,
    }))
  }, [selectedRole, watchedName, watchedPhone, watchedEmail, rawAreas, watchedDealer])

  function toggleArea(slug) {
    const next = serviceAreas.includes(slug)
      ? serviceAreas.filter(s => s !== slug)
      : [...serviceAreas, slug]
    setValue('serviceAreas', next, { shouldValidate: true })
  }

  async function onSubmit(data) {
    setServerError('')
    setDuplicate(null)

    // Block a phone already linked to another account BEFORE creating the auth
    // user, so we can show a clean inline message + reset path instead of a
    // generic 500 from the handle_new_user insert. The unique index (0124) is the
    // integrity backstop; checkPhoneAvailable fails open if the probe can't run.
    const phoneFree = await checkPhoneAvailable(data.phone)
    if (!phoneFree) { setDuplicate('phone'); return }

    // Block an email already registered BEFORE auth.signUp. With Supabase's
    // enumeration protection ON, signUp does NOT error on a duplicate — it resolves
    // with no session and (on auth-js >= 2.x) user:null, indistinguishable from a
    // fresh signup, so the form would show the verification screen for a duplicate.
    // The server-side probe (migration 0125) is the only reliable signal; fail-OPEN,
    // with auth.users' unique email as the backstop. Mirrors the phone check above.
    const emailFree = await checkEmailAvailable(data.email)
    if (!emailFree) { setDuplicate('email'); return }

    const { data: result, error } = await signUp(data.email, data.password, {
      full_name: data.fullName,
      phone:     data.phone,
      role:      role,
      // Consent given here (the form gates submit on it). handle_new_user reads
      // this flag and records the Terms+Privacy acknowledgment at account
      // creation, so the user is NOT re-prompted by LegalUpdateModal right after
      // registering — it reappears only when a doc version is published.
      accepted_legal: data.acceptedTerms === true,
      // Friend's invite code (consumers only) — handle_new_user links the
      // referral + gives the ₪25 credit; an unknown code is ignored.
      ...(!isWasher && normalizeCode(data.referralCode) ? { referral_code: normalizeCode(data.referralCode) } : {}),
    })
    if (error) {
      // Backstop for the rare case the project has enumeration protection OFF:
      // Supabase then returns "User already registered" here. (The normal path is
      // the checkEmailAvailable probe above — with protection ON there is no error.)
      const m = error.message.toLowerCase()
      if (m.includes('already registered') || m.includes('already in use') || m.includes('user already')) {
        setDuplicate('email'); return
      }
      setServerError(error.message); return
    }

    if (isWasher) {
      sessionStorage.setItem('washer_signup_areas', JSON.stringify(data.serviceAreas ?? []))
      sessionStorage.setItem('washer_signup_dealer', data.dealerNumber ?? '')
    }

    sessionStorage.removeItem('washer_signup_draft')

    if (result?.session) {
      if (isWasher) {
        navigate('/signup/washer/verify', {
          state: { serviceAreas: data.serviceAreas, dealerNumber: data.dealerNumber },
        })
      } else {
        navigate('/home')
      }
    } else {
      setSentTo(data.email)
      setEmailSent(true)
    }
  }

  if (emailSent) {
    return (
      <div className="bg-mesh flex flex-col min-h-full px-5 py-10 items-center justify-center overflow-y-auto">
        <GlassCard className="p-8 flex flex-col items-center gap-6 text-center max-w-sm w-full">
          <div className="relative h-24 w-24">
            <div className="absolute -inset-1 rounded-full bg-primary-300/25 blur-2xl" aria-hidden="true" />
            <div className="absolute inset-0 rounded-full border border-primary-300/50" aria-hidden="true" />
            <div className="absolute inset-[18px] rounded-full bg-primary-50 flex items-center justify-center">
              <MailCheck className="h-10 w-10 text-primary-700" />
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-bold mb-2">{t('signup.checkEmail')}</h1>
            <p className="text-neutral-500 text-sm max-w-xs">
              <Trans
                i18nKey="signup.confirmationSent"
                values={{ email: sentTo }}
                components={{ bold: <strong /> }}
              />
            </p>
          </div>
          <Link to="/login" className="text-primary-700 font-semibold text-sm">
            {t('signup.backToSignIn')}
          </Link>
          {/* Duplicate emails are now caught before signUp (checkEmailAvailable),
              so this screen means a genuine new signup — but still offer a reset
              path in case the user forgot they'd half-registered earlier. */}
          <p className="text-neutral-400 text-xs">
            {t('auth.alreadyHaveAccount')}{' '}
            <Link to="/forgot-password" className="text-primary-700 font-medium">
              {t('auth.forgotPassword')}
            </Link>
          </p>
        </GlassCard>
      </div>
    )
  }

  const benefits = isWasher ? WASHER_BENEFITS : CUSTOMER_BENEFITS
  const benefitNs = isWasher ? 'washerBenefits' : 'customerBenefits'

  return (
    <div className="bg-mesh flex flex-col min-h-full px-5 py-10 overflow-y-auto">
      <motion.div
        className="flex flex-col gap-5 max-w-sm mx-auto w-full flex-1"
        variants={pageVariants}
        initial="hidden"
        animate="visible"
      >
        {/* Spotlight welcome header */}
        <motion.div variants={itemVariants}>
          <AuthWelcome
            title={isWasher ? t('signup.washerTitle') : t('signup.customerTitle')}
            subtitle={isWasher ? t('signup.washerSubtitle') : t('signup.customerSubtitle')}
          />
          {isWasher && (
            <div className="flex items-center justify-center gap-2 mt-3">
              <span className="h-1.5 w-7 rounded-full bg-primary-500" />
              <span className="h-1.5 w-4 rounded-full bg-primary-200" />
              <span className="text-[11px] text-neutral-400 ms-1">{t('signup.washerStep')}</span>
            </div>
          )}
        </motion.div>

        {/* First-wash gift (customer only) — ADR-040: 30% off the first order */}
        {!isWasher && (
          <motion.div
            variants={itemVariants}
            className="flex items-center gap-3 rounded-2xl border border-dashed border-primary-300 bg-primary-50 px-4 py-3"
          >
            <div className="rounded-xl bg-white/70 p-2 shrink-0">
              <Gift className="h-5 w-5 text-primary-700" />
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-primary-800 leading-tight">{t('signup.gift.title')}</p>
              <p className="text-[11px] text-primary-700 leading-tight mt-0.5">{t('signup.gift.sub')}</p>
            </div>
          </motion.div>
        )}

        {/* Benefits strip */}
        <motion.div variants={itemVariants} className="flex gap-2">
          {benefits.map(({ icon: Icon, key }) => (
            <div
              key={key}
              className="flex-1 flex flex-col items-center gap-1.5 rounded-2xl bg-white/55 border border-primary-100 px-2 py-2.5 text-center"
            >
              <Icon className="h-[18px] w-[18px] text-primary-700" />
              <span className="text-[10.5px] leading-tight text-neutral-600">{t(`signup.${benefitNs}.${key}`)}</span>
            </div>
          ))}
        </motion.div>

        {/* Glass form card */}
        <motion.div variants={itemVariants}>
          <GlassCard className="p-6 flex flex-col gap-4">
            <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
              {/* Role is fixed by the route (split registration); kept in form
                  state for the schema refinements + signUp metadata. */}
              <input type="hidden" {...register('role')} />

              {/* Washer-only fields */}
              <AnimatePresence initial={false}>
                {selectedRole === 'washer' && (
                  <motion.div
                    key="washer-fields"
                    initial={{ opacity: 0, height: 0, marginTop: 0 }}
                    animate={{ opacity: 1, height: 'auto', marginTop: 0 }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.22, ease: 'easeInOut' }}
                    className="overflow-hidden flex flex-col gap-4"
                  >
                    {/* Service areas */}
                    <div>
                      <label className="label">{t('washerSignup.serviceAreas.label')}</label>
                      <button
                        type="button"
                        onClick={() => setAreaSheetOpen(v => !v)}
                        className="input ps-10 pe-10 flex items-center justify-between text-start w-full relative"
                      >
                        <MapPin className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary-300" />
                        <span className={serviceAreas.length === 0 ? 'text-neutral-400' : 'text-neutral-900'}>
                          {serviceAreas.length === 0
                            ? t('washerSignup.serviceAreas.placeholder')
                            : serviceAreas.map(s => t(`washerSignup.serviceAreas.cities.${s}`)).join(', ')}
                        </span>
                        <ChevronDown className="absolute end-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400 shrink-0" />
                      </button>

                      <AnimatePresence>
                        {areaSheetOpen && (
                          <motion.div
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -6 }}
                            transition={{ duration: 0.15 }}
                            className="mt-1 rounded-xl border border-neutral-200 bg-white shadow-md overflow-hidden"
                          >
                            {CITY_SLUGS.map(slug => {
                              const selected = serviceAreas.includes(slug)
                              return (
                                <button
                                  key={slug}
                                  type="button"
                                  onClick={() => toggleArea(slug)}
                                  className={`w-full text-start px-4 py-3 text-sm font-medium flex items-center justify-between border-b last:border-0 border-neutral-100 transition-colors ${selected ? 'bg-primary-50 text-primary-700' : 'hover:bg-neutral-50 text-neutral-800'}`}
                                >
                                  {t(`washerSignup.serviceAreas.cities.${slug}`)}
                                  {selected && (
                                    <span className="h-4 w-4 rounded-full bg-primary-500 flex items-center justify-center">
                                      <span className="block h-2 w-2 rounded-full bg-white" />
                                    </span>
                                  )}
                                </button>
                              )
                            })}
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {serviceAreas.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          {serviceAreas.map(slug => (
                            <span
                              key={slug}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-primary-100 text-primary-700"
                            >
                              {t(`washerSignup.serviceAreas.cities.${slug}`)}
                              <button
                                type="button"
                                onClick={() => toggleArea(slug)}
                                className="hover:text-primary-900"
                                aria-label={`Remove ${slug}`}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      {errors.serviceAreas && (
                        <p className="field-error">{t(errors.serviceAreas.message)}</p>
                      )}
                    </div>

                    {/* Dealer / company number */}
                    <div>
                      <label className="label">{t('washerSignup.dealerNumber.label')}</label>
                      <div className="relative">
                        <BadgeCheck className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary-300" />
                        <input
                          className="input ps-10"
                          inputMode="numeric"
                          placeholder={t('washerSignup.dealerNumber.placeholder')}
                          {...register('dealerNumber')}
                        />
                      </div>
                      {errors.dealerNumber && (
                        <p className="field-error">{t(errors.dealerNumber.message)}</p>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Full name */}
              <div>
                <label className="label">{t('signup.fullName')}</label>
                <div className="relative">
                  <User className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary-300" />
                  <input className="input ps-10" placeholder={t('signup.fullNamePlaceholder')} {...register('fullName')} />
                </div>
                {errors.fullName && <p className="field-error">{errors.fullName.message}</p>}
              </div>

              {/* Phone — required + checked for uniqueness at submit */}
              <div>
                <label className="label">{t('profile.phone')}</label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary-300" />
                  <input
                    className="input ps-10"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder={t('profile.phonePlaceholder')}
                    {...register('phone')}
                  />
                </div>
                {errors.phone && <p className="field-error">{t(errors.phone.message)}</p>}
              </div>

              {/* Email */}
              <div>
                <label className="label">{t('auth.email')}</label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary-300" />
                  <input className="input ps-10" type="email" placeholder={t('auth.emailPlaceholder')} {...register('email')} />
                </div>
                {errors.email && <p className="field-error">{errors.email.message}</p>}
              </div>

              {/* Password */}
              <div>
                <label className="label">{t('auth.password')}</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary-300" />
                  <input
                    className="input ps-10 pe-10"
                    type={showPw ? 'text' : 'password'}
                    placeholder={t('signup.passwordPlaceholder')}
                    {...register('password')}
                  />
                  <button type="button" onClick={() => setShowPw(v => !v)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-neutral-400">
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.password && <p className="field-error">{errors.password.message}</p>}
              </div>

              {/* Confirm password */}
              <div>
                <label className="label">{t('signup.confirmPassword')}</label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-primary-300" />
                  <input
                    className="input ps-10 pe-10"
                    type={showConfirm ? 'text' : 'password'}
                    placeholder={t('signup.confirmPasswordPlaceholder')}
                    {...register('confirmPassword')}
                  />
                  <button type="button" onClick={() => setShowConfirm(v => !v)}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-neutral-400">
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {errors.confirmPassword && <p className="field-error">{t(errors.confirmPassword.message)}</p>}
              </div>

              {/* Friend's invite code (consumers only, optional) */}
              {!isWasher && (
                <div>
                  <label className="label" htmlFor="signup-referral">
                    {t('signup.referral.label')}{' '}
                    <span className="font-normal text-ink-muted">{t('signup.referral.optional')}</span>
                  </label>
                  <input
                    id="signup-referral"
                    className="input font-bold tracking-[2px]"
                    dir="ltr"
                    autoCapitalize="characters"
                    autoComplete="off"
                    maxLength={12}
                    placeholder={t('signup.referral.placeholder')}
                    {...register('referralCode')}
                  />
                  {refInfo?.status === 'found' && (
                    <p className="mt-1.5 text-[13px] font-semibold text-primary-700 flex items-center gap-1.5">
                      <Gift className="h-4 w-4 shrink-0" />
                      {refInfo.name
                        ? t('signup.referral.found', { name: refInfo.name, amount: REFERRAL_CREDIT_ILS })
                        : t('signup.referral.foundNoName', { amount: REFERRAL_CREDIT_ILS })}
                    </p>
                  )}
                  {refInfo?.status === 'unknown' && (
                    <p className="mt-1.5 text-[13px] text-ink-muted">{t('signup.referral.unknown')}</p>
                  )}
                </div>
              )}

              {/* Terms & privacy consent — required before account creation */}
              <div>
                <div className="flex items-start gap-2.5">
                  <input
                    id="acceptedTerms"
                    type="checkbox"
                    {...register('acceptedTerms')}
                    aria-label={t('signup.terms.aria')}
                    className="mt-0.5 h-[18px] w-[18px] shrink-0 rounded border-neutral-300 cursor-pointer accent-primary-600"
                  />
                  <span className="text-[13px] leading-snug text-neutral-600">
                    {/* Terms of Use + Privacy Policy apply to BOTH roles (a washer is
                        also a platform user). The washer contract (חוזה לשוטף) is
                        separate and acknowledged post-approval — see migration 0118 +
                        LegalUpdateModal — so it is NOT linked here. */}
                    <Trans
                      i18nKey="signup.terms.label"
                      components={{
                        terms:   <Link to="/legal/terms" className="text-primary-700 font-medium underline" />,
                        privacy: <Link to="/legal/privacy" className="text-primary-700 font-medium underline" />,
                      }}
                    />
                  </span>
                </div>
                {errors.acceptedTerms && (
                  <p className="field-error mt-1">{t(errors.acceptedTerms.message)}</p>
                )}
              </div>

              {duplicate && (
                <div className="text-danger-600 text-sm rounded-lg bg-danger-50 p-3 flex flex-col gap-2">
                  <p>{duplicate === 'phone' ? t('signup.errors.phoneInUse') : t('signup.errors.emailInUse')}</p>
                  <div className="flex gap-4">
                    <Link to="/login" className="font-medium underline">{t('auth.signIn')}</Link>
                    <Link to="/forgot-password" className="font-medium underline">{t('auth.forgotPassword')}</Link>
                  </div>
                </div>
              )}

              {serverError && (
                <p className="text-danger-500 text-sm rounded-lg bg-danger-50 p-3">{serverError}</p>
              )}

              <MotionButton type="submit" disabled={isSubmitting} className="btn-primary mt-1">
                {isSubmitting ? t('signup.creatingAccount') : t('signup.title')}
                {!isSubmitting && <ArrowRight className="h-4 w-4 rtl:rotate-180" />}
              </MotionButton>
            </form>
          </GlassCard>
        </motion.div>

        {/* Cross-link to the other registration flow */}
        <motion.p variants={itemVariants} className="text-center text-sm text-neutral-500">
          {isWasher ? t('signup.switch.toCustomerPrompt') : t('signup.switch.toWasherPrompt')}{' '}
          <Link
            to={isWasher ? '/signup/customer' : '/signup/washer'}
            className="text-primary-700 font-semibold"
          >
            {isWasher ? t('signup.switch.toCustomerLink') : t('signup.switch.toWasherLink')}
          </Link>
        </motion.p>

        <motion.p variants={itemVariants} className="text-center text-sm text-neutral-500">
          {t('auth.alreadyHaveAccount')}{' '}
          <Link to="/login" className="text-primary-700 font-semibold">{t('auth.signIn')}</Link>
        </motion.p>
      </motion.div>
    </div>
  )
}
