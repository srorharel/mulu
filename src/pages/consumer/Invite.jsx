import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation, Trans } from 'react-i18next'
import { ArrowLeft, Copy, MessageCircle, Share2, Loader2 } from 'lucide-react'
import { useAuth } from '../../context/AuthContext.jsx'
import { useToast } from '../../components/ui/Toast.jsx'
import PageShell from '../../components/ui/PageShell.jsx'
import GlassCard from '../../components/ui/GlassCard.jsx'
import MotionButton from '../../components/ui/MotionButton.jsx'
import Modal from '../../components/ui/Modal.jsx'
import { useReferralSummary } from '../../hooks/useReferralSummary.js'
import {
  getMyReferralCode, inviteLink, whatsappUrl, shareText, copyText,
  redeemReferralCode, normalizeCode, CODE_LENGTH,
} from '../../lib/referral.js'
import { REFERRAL_CREDIT_ILS, FIRST_WASH_DISCOUNT_PERCENT } from '../../lib/pricing.js'

const REDEEM_MESSAGES = {
  ok:               'consumer.invite.redeem.ok',
  invalid:          'consumer.invite.redeem.invalid',
  own_code:         'consumer.invite.redeem.ownCode',
  already_referred: 'consumer.invite.redeem.alreadyReferred',
  not_eligible:     'consumer.invite.redeem.notEligible',
  consumers_only:   'consumer.invite.redeem.invalid',
}

// Invite friends — give ₪25, get ₪25 (ADR-046). Focused page (no tab bar),
// reached from the Home card and the Profile row.
export default function Invite() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const toast = useToast()
  const { user } = useAuth()
  const { summary, refresh } = useReferralSummary(user?.id)

  const [code, setCode]           = useState(null)
  const [codeError, setCodeError] = useState(false)
  const [termsOpen, setTermsOpen] = useState(false)
  const [redeemInput, setRedeemInput] = useState('')
  const [redeeming, setRedeeming] = useState(false)
  const [redeemResult, setRedeemResult] = useState(null)

  useEffect(() => {
    let active = true
    getMyReferralCode()
      .then(c => { if (active) setCode(c) })
      .catch(() => { if (active) setCodeError(true) })
    return () => { active = false }
  }, [])

  const amount  = REFERRAL_CREDIT_ILS
  const link    = code ? inviteLink(code) : ''
  const message = code
    ? t('consumer.invite.shareText', { code, link, percent: FIRST_WASH_DISCOUNT_PERCENT, amount })
    : ''

  function goBack() {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
    else navigate('/home')
  }

  async function copyCode() {
    if (!code) return
    const ok = await copyText(code)
    toast(ok ? t('consumer.invite.copiedCode') : t('consumer.invite.copyFailed'), ok ? 'success' : 'error')
  }

  async function share() {
    if (!message) return
    const result = await shareText(message)
    if (result === 'copied') toast(t('consumer.invite.copiedLink'), 'success')
    else if (result === 'failed') toast(t('consumer.invite.copyFailed'), 'error')
  }

  async function redeem(e) {
    e.preventDefault()
    const clean = normalizeCode(redeemInput)
    if (clean.length !== CODE_LENGTH || redeeming) {
      setRedeemResult('invalid')
      return
    }
    setRedeeming(true)
    try {
      const result = await redeemReferralCode(clean)
      setRedeemResult(result)
      if (result === 'ok') { setRedeemInput(''); refresh() }
    } catch {
      setRedeemResult('error')
    } finally {
      setRedeeming(false)
    }
  }

  return (
    <PageShell noNav>
      <div className="bg-mesh min-h-full flex flex-col">
        <div
          className="px-4 pb-1 flex items-center gap-3 shrink-0"
          style={{ paddingTop: 'max(14px, env(safe-area-inset-top, 0px))' }}
        >
          <button
            type="button"
            onClick={goBack}
            aria-label={t('common.back')}
            className="w-11 h-11 rounded-full bg-surface-elevated border border-edge text-ink flex items-center justify-center"
          >
            <ArrowLeft className="h-5 w-5 rtl:rotate-180" strokeWidth={2.2} />
          </button>
          <h1 className="text-[20px] font-extrabold text-ink tracking-[-0.3px]">{t('consumer.invite.title')}</h1>
        </div>

        <div
          className="flex-1 px-4 pt-3 flex flex-col gap-3"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 28px)' }}
        >
          {/* Hero — ink card, the offer in one line */}
          <section className="relative overflow-hidden rounded-[26px] bg-[#0E1C15] p-5 flex flex-col gap-2">
            <span aria-hidden="true" className="absolute -top-9 -start-8 w-[120px] h-[120px] rounded-full border-2 border-primary-500/35" />
            <span aria-hidden="true" className="absolute top-12 start-10 w-9 h-9 rounded-full bg-primary-500/20" />
            <h2 className="relative text-[28px] font-extrabold text-white leading-[1.15] tracking-[-0.5px]">
              <Trans
                i18nKey="consumer.invite.heroTitle"
                values={{ amount }}
                components={{ g: <span className="text-primary-500" /> }}
              />
            </h2>
            <p className="relative text-[14px] leading-relaxed text-white/80">
              {t('consumer.invite.heroBody', { amount, percent: FIRST_WASH_DISCOUNT_PERCENT })}
            </p>
          </section>

          {/* Code + copy */}
          <GlassCard className="px-4 py-3.5 flex flex-col gap-1.5">
            <span className="text-[13px] font-semibold text-ink-muted">{t('consumer.invite.codeLabel')}</span>
            <div className="flex items-center gap-2.5">
              {code ? (
                <span dir="ltr" className="flex-1 text-end text-[26px] font-extrabold tracking-[3px] text-ink tabular-nums">{code}</span>
              ) : codeError ? (
                <span className="flex-1 text-[14px] text-danger-600">{t('consumer.invite.codeError')}</span>
              ) : (
                <span className="flex-1 h-8 rounded-lg bg-surface animate-pulse" aria-label={t('common.loading')} />
              )}
              <button
                type="button"
                onClick={copyCode}
                disabled={!code}
                className="h-10 px-3.5 rounded-full border border-edge bg-surface text-ink text-[14px] font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Copy className="h-4 w-4" />
                {t('consumer.invite.copy')}
              </button>
            </div>
          </GlassCard>

          {/* Share */}
          <div className="flex gap-2.5">
            <a
              href={code ? whatsappUrl(message) : undefined}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!code}
              className={`flex-1 h-[52px] rounded-full bg-primary-500 text-onbrand text-[16px] font-bold flex items-center justify-center gap-2 ${code ? '' : 'opacity-45 pointer-events-none'}`}
            >
              <MessageCircle className="h-[18px] w-[18px]" strokeWidth={2.2} />
              {t('consumer.invite.whatsapp')}
            </a>
            <MotionButton
              type="button"
              onClick={share}
              disabled={!code}
              className="h-[52px] px-[18px] rounded-full border border-edge bg-surface-elevated text-ink text-[16px] font-bold flex items-center gap-2 disabled:opacity-45"
            >
              <Share2 className="h-[18px] w-[18px]" />
              {t('consumer.invite.share')}
            </MotionButton>
          </div>

          {/* How it works */}
          <GlassCard className="px-3 py-3.5">
            <ol className="grid grid-cols-3 gap-2">
              {['send', 'book', 'both'].map((k, i) => (
                <li key={k} className="flex flex-col items-center gap-1.5 text-center">
                  <span className={`w-[30px] h-[30px] rounded-full text-[14px] font-bold flex items-center justify-center ${
                    i === 2 ? 'bg-primary-500 text-onbrand' : 'bg-onbrand text-white'
                  }`}>{i + 1}</span>
                  <span className="text-[13px] font-semibold text-ink leading-snug">{t(`consumer.invite.steps.${k}`, { amount })}</span>
                </li>
              ))}
            </ol>
          </GlassCard>

          {/* Your invites */}
          <GlassCard className="px-4 py-3.5 flex flex-col gap-2.5">
            <h3 className="text-[16px] font-bold text-ink">{t('consumer.invite.statsTitle')}</h3>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-2xl bg-surface p-2.5 flex flex-col gap-0.5">
                <span className="text-[22px] font-extrabold text-ink tabular-nums">{summary?.invited ?? 0}</span>
                <span className="text-[13px] text-ink-muted">{t('consumer.invite.stats.joined')}</span>
              </div>
              <div className="rounded-2xl bg-surface p-2.5 flex flex-col gap-0.5">
                <span className="text-[22px] font-extrabold text-ink tabular-nums">{summary?.rewarded ?? 0}</span>
                <span className="text-[13px] text-ink-muted">{t('consumer.invite.stats.washed')}</span>
              </div>
              <div className="rounded-2xl bg-primary-50 p-2.5 flex flex-col gap-0.5">
                <span dir="ltr" className="text-[22px] font-extrabold text-primary-800 tabular-nums text-end">₪{summary?.creditAvailable ?? 0}</span>
                <span className="text-[13px] text-primary-800">{t('consumer.invite.stats.credit')}</span>
              </div>
            </div>
            {summary?.referredBy && (
              <p className="text-[13px] text-ink-muted">{t('consumer.invite.referredBy', { name: summary.referredBy })}</p>
            )}
          </GlassCard>

          {/* Got a friend's code? (only before the first real order) */}
          {summary?.canRedeem && (
            <GlassCard className="px-4 py-3.5">
              <form onSubmit={redeem} className="flex flex-col gap-2">
                <label htmlFor="invite-redeem" className="text-[15px] font-bold text-ink">{t('consumer.invite.redeem.title')}</label>
                <div className="flex gap-2">
                  <input
                    id="invite-redeem"
                    type="text"
                    dir="ltr"
                    inputMode="text"
                    autoCapitalize="characters"
                    autoComplete="off"
                    maxLength={12}
                    value={redeemInput}
                    onChange={e => { setRedeemInput(e.target.value); setRedeemResult(null) }}
                    placeholder={t('consumer.invite.redeem.placeholder')}
                    className="input flex-1 min-w-0 bg-surface text-end tracking-[2px] font-bold"
                  />
                  <button
                    type="submit"
                    disabled={redeeming || !redeemInput.trim()}
                    className="h-[48px] px-4 rounded-full bg-onbrand text-white text-[15px] font-bold flex items-center gap-1.5 disabled:opacity-45"
                  >
                    {redeeming && <Loader2 className="h-4 w-4 animate-spin" />}
                    {t('consumer.invite.redeem.submit')}
                  </button>
                </div>
                {redeemResult && (
                  <p role={redeemResult === 'ok' ? 'status' : 'alert'} className={`text-[14px] font-semibold ${redeemResult === 'ok' ? 'text-primary-700' : 'text-danger-600'}`}>
                    {t(REDEEM_MESSAGES[redeemResult] ?? 'consumer.invite.redeem.error', { amount })}
                  </p>
                )}
              </form>
            </GlassCard>
          )}

          <button
            type="button"
            onClick={() => setTermsOpen(true)}
            className="self-center min-h-[44px] px-3 text-[13px] font-semibold text-ink-muted underline underline-offset-[3px]"
          >
            {t('consumer.invite.terms.link')}
          </button>
        </div>
      </div>

      <Modal
        open={termsOpen}
        onClose={() => setTermsOpen(false)}
        placement="bottom"
        maxWidthClass="max-w-md"
        title={t('consumer.invite.terms.title')}
      >
        <ul className="mt-3 flex flex-col gap-2.5 list-disc ps-5 text-[14px] leading-relaxed text-ink-muted">
          {['friend', 'you', 'apply', 'when', 'change'].map(k => (
            <li key={k}>{t(`consumer.invite.terms.${k}`, { amount, percent: FIRST_WASH_DISCOUNT_PERCENT })}</li>
          ))}
        </ul>
        <button type="button" onClick={() => setTermsOpen(false)} className="btn-primary w-full mt-4">
          {t('consumer.invite.terms.close')}
        </button>
      </Modal>
    </PageShell>
  )
}
