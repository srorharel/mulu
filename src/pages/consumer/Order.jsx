import { useState, useEffect, useRef, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, MapPin, Check, ParkingSquare, Car, Camera, Gift } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase.js'
import { useReverseGeocode } from '../../lib/geocode.js'
import { isInServiceArea, findCity } from '../../lib/serviceArea.js'
import { consumerBreakdown, priceForCategory, applyFirstWashDiscount, applyReferralCredit, FIRST_WASH_DISCOUNT_PERCENT } from '../../lib/pricing.js'
import { useGeolocation } from '../../hooks/useGeolocation.js'
import { useFirstWashDiscount } from '../../hooks/useFirstWashDiscount.js'
import { useServiceCities } from '../../hooks/useServiceCities.js'
import { useReferralSummary } from '../../hooks/useReferralSummary.js'
import { useAuth } from '../../context/AuthContext.jsx'
import { formatPlate } from '../../lib/formatPlate.js'
import PageShell from '../../components/ui/PageShell.jsx'
import GlassCard from '../../components/ui/GlassCard.jsx'
import MotionButton from '../../components/ui/MotionButton.jsx'
import IsraeliPlate from '../../components/ui/IsraeliPlate.jsx'
import LocationSheet from '../../components/consumer/LocationSheet.jsx'
import LicensePlatePicker from '../../components/consumer/LicensePlatePicker.jsx'
import CarPhotoUpload from '../../components/consumer/CarPhotoUpload.jsx'
import VehiclePickerSheet from '../../components/consumer/VehiclePickerSheet.jsx'
import SaveVehicleDialog from '../../components/consumer/SaveVehicleDialog.jsx'
import FirstWashGiftModal from '../../components/consumer/FirstWashGiftModal.jsx'
import WaitlistCard from '../../components/consumer/WaitlistCard.jsx'
import Editable from '../../components/editable/Editable.jsx'

// Step badge for a booking card: a tinted icon tile while the step is open,
// a solid brand-green check once it's satisfied — a glance shows what's left.
function StepBadge({ icon: Icon, complete }) {
  return complete ? (
    <span className="w-9 h-9 rounded-full bg-primary-500 text-onbrand flex items-center justify-center shrink-0">
      <Check className="h-[18px] w-[18px]" strokeWidth={3} />
    </span>
  ) : (
    <span className="w-9 h-9 rounded-xl bg-primary-50 text-primary-700 flex items-center justify-center shrink-0">
      <Icon className="h-[18px] w-[18px]" />
    </span>
  )
}

// Confirmed vehicle summary — shown when a vehicle is selected (saved or free-text confirmed).
function ConfirmedVehicleDisplay({ licenseData, t }) {
  return (
    <div className="flex items-center gap-3.5">
      <IsraeliPlate number={formatPlate(licenseData.plate)} />
      <div className="min-w-0">
        <p className="text-[16px] font-semibold text-ink leading-snug truncate" dir="auto">
          {[licenseData.make, licenseData.model, licenseData.year].filter(Boolean).join(' · ')}
        </p>
        <p className="mt-0.5 text-[13px] text-ink-muted truncate" dir="auto">
          {[licenseData.color, licenseData.category ? t(`carLabels.${licenseData.category}`) : null].filter(Boolean).join(' · ')}
        </p>
      </div>
    </div>
  )
}

const EMPTY_LICENSE = { make: null, model: null, year: null, plate: null, color: null, category: null, isValid: false }

// Non-terminal order statuses. A real active wash is one of these AND paid
// (paid_at set) — the same definition useConsumerActiveOrders / nearby_jobs use.
// Mirrors the partial unique index uniq_active_order_per_vehicle (migration 0132).
// Terminal = completed/cancelled.
const LIVE_ORDER_STATUSES = ['pending', 'accepted', 'en_route', 'arrived', 'in_progress', 'pending_approval']

export default function ConsumerOrder() {
  const navigate        = useNavigate()
  const { user } = useAuth()
  const { position: gpsPosition, error: geoError, permissionState, requestPermission } = useGeolocation()
  const { t }           = useTranslation()

  // Stable UUID for this booking session — used as storage folder for photos.
  const orderId = useMemo(() => crypto.randomUUID(), [])

  const [pin, setPin]                   = useState(null)
  const [sheetOpen, setSheetOpen]       = useState(false)
  const [accessNotes, setAccessNotes]   = useState('')
  const [isUnderground, setIsUnderground] = useState(false)
  const [submitting, setSubmitting]     = useState(false)
  const submittingRef                   = useRef(false)
  const [error, setError]               = useState('')

  const [photos, setPhotos] = useState({ front: null, back: null, driver: null, passenger: null })

  // ── Vehicle state ─────────────────────────────────────────────────────────
  const [licenseData, setLicenseData]       = useState(EMPTY_LICENSE)
  const [vehicleId, setVehicleId]           = useState(null)   // UUID when from saved vehicle
  const [savedVehicles, setSavedVehicles]   = useState([])
  const [vehiclesLoaded, setVehiclesLoaded] = useState(false)
  const [showPicker, setShowPicker]         = useState(false)  // true = show LicensePlatePicker
  const [pickerSheetOpen, setPickerSheetOpen] = useState(false)

  // Post-booking save-vehicle dialog state
  const [saveDialogData, setSaveDialogData]       = useState(null)  // licenseData snapshot
  const [saveDialogOrderId, setSaveDialogOrderId] = useState(null)

  // Fetch vehicles on mount; pre-select the default vehicle if one exists.
  useEffect(() => {
    supabase
      .from('vehicles')
      .select('*')
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: true })
      .then(({ data }) => {
        const vehicles = data ?? []
        setSavedVehicles(vehicles)
        const defaultV = vehicles.find(v => v.is_default)
        if (defaultV) {
          setLicenseData({
            make:     defaultV.make,
            model:    defaultV.model,
            year:     defaultV.year,
            plate:    defaultV.plate,
            color:    defaultV.color,
            category: defaultV.category ?? 'private',
            isValid:  true,
          })
          setVehicleId(defaultV.id)
          setShowPicker(false)
        } else {
          setShowPicker(true)
        }
        setVehiclesLoaded(true)
      })
  }, [user.id])

  // Keep a ref in sync so the focus handler can read the current vehicleId
  // without needing to be in its dependency array (avoids re-registering on
  // every selection change).
  const vehicleIdRef = useRef(null)
  useEffect(() => { vehicleIdRef.current = vehicleId }, [vehicleId])

  // On window focus: refresh the vehicle list and invalidate any selection that
  // was deleted in another tab while this page was open.
  useEffect(() => {
    async function handleFocus() {
      const currentId = vehicleIdRef.current
      const { data } = await supabase
        .from('vehicles')
        .select('*')
        .order('is_default', { ascending: false })
        .order('created_at', { ascending: true })
      const vehicles = data ?? []
      setSavedVehicles(vehicles)

      // Only reconcile when a saved vehicle is selected; free-text mode (currentId === null)
      // just gets a refreshed list for the picker sheet.
      if (currentId !== null && !vehicles.find(v => v.id === currentId)) {
        const defaultV = vehicles.find(v => v.is_default)
        if (defaultV) {
          setLicenseData({ make: defaultV.make, model: defaultV.model, year: defaultV.year, plate: defaultV.plate, color: defaultV.color, category: defaultV.category ?? 'private', isValid: true })
          setVehicleId(defaultV.id)
          setShowPicker(false)
        } else {
          setLicenseData(EMPTY_LICENSE)
          setVehicleId(null)
          setShowPicker(true)
        }
      }
    }

    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, []) // stable — vehicleId accessed via ref

  const effectivePin = pin ?? gpsPosition
  const { address: pinAddress } = useReverseGeocode(effectivePin?.lat, effectivePin?.lng)
  const { eligible: firstWashEligible } = useFirstWashDiscount(user?.id)
  const serviceCities = useServiceCities()
  const { summary: referral } = useReferralSummary(user?.id)

  // One-time celebratory gift panel for a brand-new (first-wash-eligible) user.
  // Shown once per user; the "seen" flag is keyed by id so a shared device still
  // greets each new account. Eligibility also stops it re-appearing post-booking.
  const [showGift, setShowGift] = useState(false)
  useEffect(() => {
    if (!user?.id || !firstWashEligible) return
    if (localStorage.getItem(`mulu_first_wash_gift_seen_${user.id}`)) return
    setShowGift(true)
  }, [user?.id, firstWashEligible])

  function dismissGift() {
    if (user?.id) localStorage.setItem(`mulu_first_wash_gift_seen_${user.id}`, '1')
    setShowGift(false)
  }

  const { total: fullTotal } = consumerBreakdown(licenseData.category || 'private')
  // One discount per order, first-wash wins (mirrors validate_order_prices).
  // Invite-a-friend credit preview (ADR-046) only when the first wash doesn't apply.
  const creditPreview = !firstWashEligible && referral?.nextCredit > 0
    ? applyReferralCredit(fullTotal, referral.nextCredit, priceForCategory(licenseData.category || 'private').platform)
    : null
  const hasCredit     = !!creditPreview && creditPreview.discount > 0
  const consumerTotal = firstWashEligible
    ? applyFirstWashDiscount(fullTotal).total
    : hasCredit ? creditPreview.total : fullTotal
  const uploadedCount      = Object.values(photos).filter(Boolean).length
  const allPhotosUploaded  = uploadedCount === 4
  // Underground orders require access notes (no GPS arrival check — the washer
  // needs written directions). Enforced client-side per ADR-035 (no DB CHECK).
  const undergroundNotesMissing = isUnderground && !accessNotes.trim()
  // Orders are only accepted inside an OPEN city (service_cities, ADR-045;
  // embedded Holon boundary until the list loads). Gate on the pin coordinates
  // (always present) rather than the geocoded city text (often empty/imprecise).
  const outOfServiceArea = !!effectivePin && !isInServiceArea(effectivePin.lat, effectivePin.lng, serviceCities)
  // Which known city the pin is in (for the waitlist card), if any.
  const outsideCity = outOfServiceArea ? findCity(effectivePin.lat, effectivePin.lng, serviceCities) : null
  // The consumer must open the location sheet and confirm a precise address —
  // crucially a house number. Raw GPS can't tell the washer which house/entrance,
  // so a GPS pin alone (no confirmed `pin`) is not enough to book.
  const hasConfirmedAddress = !!pin?.address_number?.trim()
  const canSubmit = !!effectivePin && hasConfirmedAddress && licenseData.isValid && allPhotosUploaded && !undergroundNotesMissing && !outOfServiceArea

  // Back: return where the customer came from (Home, tracking's "another car"…);
  // a cold deep link has no in-app history, so fall back to the launchpad.
  function goBack() {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1)
    else navigate('/home')
  }

  const stepsDone = [hasConfirmedAddress, licenseData.isValid, allPhotosUploaded]

  const displayAddress = effectivePin
    ? (pin?.address_label ?? pinAddress ?? `${effectivePin.lat.toFixed(4)}, ${effectivePin.lng.toFixed(4)}`)
    : null

  // ── Vehicle selection handlers ────────────────────────────────────────────

  function handleSelectSavedVehicle(v) {
    setLicenseData({
      make:     v.make,
      model:    v.model,
      year:     v.year,
      plate:    v.plate,
      color:    v.color,
      category: v.category ?? 'private',
      isValid:  true,
    })
    setVehicleId(v.id)
    setShowPicker(false)
  }

  function handleEnterNewPlate() {
    setLicenseData(EMPTY_LICENSE)
    setVehicleId(null)
    setShowPicker(true)
  }

  // ── Post-booking dialog handlers ──────────────────────────────────────────

  function navigateToOrder() {
    const id = saveDialogOrderId
    setSaveDialogData(null)
    setSaveDialogOrderId(null)
    navigate(`/checkout/${id}`)
  }

  function handleDialogSaved(newVehicle) {
    setSavedVehicles(vs => [
      ...(newVehicle.is_default ? vs.map(v => ({ ...v, is_default: false })) : vs),
      newVehicle,
    ])
    navigateToOrder()
  }

  // ── Booking ───────────────────────────────────────────────────────────────

  async function handleBook() {
    if (submittingRef.current) return
    if (!effectivePin) { setError(t('consumer.home.locationRequired')); return }
    if (!hasConfirmedAddress) { setError(t('consumer.home.addressNumberRequired')); return }
    if (outOfServiceArea) { setError(t('consumer.home.outOfServiceArea')); return }
    if (!licenseData.isValid) { setError(t('consumer.home.plate.notFound')); return }
    if (!allPhotosUploaded) { setError(t('consumer.home.submit.needsPhotos')); return }
    if (isUnderground && !accessNotes.trim()) { setError(t('consumer.home.underground.notesRequired')); return }

    setError('')
    submittingRef.current = true
    setSubmitting(true)

    // One active wash per vehicle: refuse a second wash on the same plate while a
    // PAID one is still in flight. The `paid_at` filter is essential — the order row
    // is created before payment, so an unpaid 'pending' draft (e.g. the customer
    // backed out of checkout) is invisible to them and must NOT block re-booking.
    // Matches uniq_active_order_per_vehicle (0132); the pre-check just surfaces a
    // clear message instead of a raw DB error.
    if (licenseData.plate) {
      const { data: liveDup } = await supabase
        .from('orders')
        .select('id')
        .eq('consumer_id', user.id)
        .eq('car_plate', licenseData.plate)
        .in('status', LIVE_ORDER_STATUSES)
        .not('paid_at', 'is', null)
        .limit(1)
      if (liveDup && liveDup.length > 0) {
        submittingRef.current = false
        setSubmitting(false)
        setError(t('consumer.home.duplicateActiveOrder'))
        return
      }
    }

    const address_label = pin?.address_label
      ?? pinAddress
      ?? `${effectivePin.lat.toFixed(4)}, ${effectivePin.lng.toFixed(4)}`

    const prices = priceForCategory(licenseData.category || 'private')

    const { data, error: dbError } = await supabase
      .from('orders')
      .insert({
        id:            orderId,
        consumer_id:   user.id,
        car_type:      licenseData.category || 'private',
        service_type:  'wash',
        location:      `POINT(${effectivePin.lng} ${effectivePin.lat})`,
        address_label,
        address_street: pin?.address_street ?? null,
        address_number: pin?.address_number ?? null,
        address_city:   pin?.address_city   ?? null,
        base_price:    prices.worker,
        platform_fee:  prices.platform,
        total_price:   prices.consumer,
        status:        'pending',
        key_location:  null,
        access_notes:  accessNotes.trim() || null,
        is_underground_parking: isUnderground,
        addon_wiper_fluid:   false,
        addon_tire_pressure: false,
        car_make:        licenseData.make,
        car_model:       licenseData.model,
        car_year:        licenseData.year,
        car_plate:       licenseData.plate ?? null,
        car_color:       licenseData.color ?? null,
        car_photo_front:     photos.front?.path     ?? null,
        car_photo_back:      photos.back?.path      ?? null,
        car_photo_driver:    photos.driver?.path    ?? null,
        car_photo_passenger: photos.passenger?.path ?? null,
        vehicle_id:    vehicleId ?? null,
      })
      .select('id')
      .single()

    submittingRef.current = false
    setSubmitting(false)
    if (dbError) {
      console.error('[MULU] booking failed:', dbError)
      // 23505 = the unique index caught a race: a live order for this plate was
      // created between the pre-check and this insert. Show the specific message.
      setError(dbError.code === '23505'
        ? t('consumer.home.duplicateActiveOrder')
        : t('consumer.home.bookingError'))
      return
    }

    // Order row created (status='pending'); the customer now reviews + pays on
    // the secure checkout page. No "booked" toast here — confirmation happens
    // after payment.
    if (vehicleId === null && licenseData.plate) {
      // Free-text path: offer to save the vehicle before navigating away.
      setSaveDialogData({ ...licenseData })
      setSaveDialogOrderId(data.id)
    } else {
      navigate(`/checkout/${data.id}`)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <PageShell noNav>
      <div className="bg-mesh min-h-full flex flex-col">

        {/* ── Focused-flow header: back · title (no tab bar while booking) ── */}
        <div
          className="px-4 pb-1 flex items-center justify-between shrink-0"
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
          <p className="text-[16px] font-semibold text-ink">{t('consumer.home.title')}</p>
          <span className="w-11" aria-hidden="true" />
        </div>

        {/* ── Title + 3-step progress (location · vehicle · photos) ── */}
        <div className="px-5 pt-2 pb-4 shrink-0 flex flex-col gap-2.5">
          <h1 className="text-[27px] font-extrabold text-ink tracking-[-0.5px] leading-tight">
            {t('consumer.home.subtitle')}
          </h1>
          <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
            {stepsDone.map((done, i) => (
              <span key={i} className={`h-[5px] rounded-full transition-colors ${done ? 'bg-primary-500' : 'bg-edge'}`} />
            ))}
          </div>
        </div>

        {/* ── Scrollable cards (bottom padding clears the floating pay bar) ── */}
        <div
          className="flex-1 px-4 flex flex-col gap-3"
          style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 124px)' }}
        >

          {/* Location permission banners */}
          {permissionState === 'idle' && (
            <GlassCard className="p-5 flex flex-col gap-3">
              <p className="text-[16px] font-bold text-ink">{t('consumer.home.locationPrompt.title')}</p>
              <p className="text-[14px] text-ink-muted">{t('consumer.home.locationPrompt.body')}</p>
              <button onClick={requestPermission} className="btn-primary">
                {t('consumer.home.locationPrompt.button')}
              </button>
            </GlassCard>
          )}

          {permissionState === 'denied' && (
            <div className="bg-warning-50 border border-warning-200 rounded-glass p-5 flex flex-col gap-2">
              <p className="text-[15px] font-bold text-warning-800">{t('consumer.home.locationDenied.title')}</p>
              <p className="text-[14px] text-warning-700">{t('consumer.home.locationDenied.body')}</p>
            </div>
          )}

          {/* ── Location card ── */}
          <Editable id="consumer.home.locationSheetHeader">
          <MotionButton
            type="button"
            onClick={() => setSheetOpen(true)}
            className="flex items-center gap-3 w-full text-start rounded-glass bg-surface-elevated border border-edge shadow-glass px-4 py-3.5"
          >
            <StepBadge icon={MapPin} complete={hasConfirmedAddress} />
            <div className="flex-1 flex flex-col justify-center min-w-0">
              <p className="text-[13px] text-ink-muted">{t('consumer.home.pickupLocation')}</p>
              {displayAddress ? (
                <>
                  <p className="text-[16px] font-semibold text-ink mt-0.5 truncate">{displayAddress}</p>
                  {!hasConfirmedAddress
                    ? <p className="text-[13px] font-semibold text-warning-700 mt-0.5">{t('consumer.home.addHouseNumber')}</p>
                    : geoError
                      ? <p className="text-[13px] text-warning-700 mt-0.5">{t('consumer.home.locationError')}</p>
                      : null
                  }
                </>
              ) : (
                <p className="text-[16px] font-semibold text-ink-muted mt-0.5">{t('consumer.home.tapToSetLocation')}</p>
              )}
            </div>
            <ArrowLeft className="h-5 w-5 text-ink-subtle shrink-0 ltr:rotate-180" />
          </MotionButton>
          </Editable>

          {/* Outside every open city → waitlist instead of a dead-end warning.
              The rest of the form fades (nothing to fill in for a city we don't serve). */}
          {outOfServiceArea && (
            <WaitlistCard
              city={outsideCity}
              pin={effectivePin}
              addressCity={pin?.address_city ?? null}
              onChangeAddress={() => setSheetOpen(true)}
            />
          )}

          <div
            className={outOfServiceArea ? 'flex flex-col gap-3 opacity-40 pointer-events-none select-none' : 'contents'}
            aria-hidden={outOfServiceArea || undefined}
          >
          {/* ── Vehicle card ── */}
          <Editable id="consumer.home.vehiclePicker">
          <GlassCard className="px-4 pt-3.5 pb-4">
            <div className="flex items-center gap-3 mb-3">
              <StepBadge icon={Car} complete={licenseData.isValid} />
              <p className="text-[16px] font-semibold text-ink flex-1">
                {t('consumer.home.vehicle')}
              </p>
              {vehiclesLoaded && !showPicker && (
                <button
                  type="button"
                  onClick={() => setPickerSheetOpen(true)}
                  className="text-[14px] font-semibold text-primary-700 px-1 min-h-[36px]"
                >
                  {t('consumer.home.changeVehicle')}
                </button>
              )}
            </div>

            {!vehiclesLoaded ? (
              <div className="h-[44px] rounded-xl bg-surface animate-pulse" />
            ) : showPicker ? (
              <div className="flex flex-col gap-3">
                {savedVehicles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setPickerSheetOpen(true)}
                    className="text-[14px] font-semibold text-primary-700 self-start"
                  >
                    {t('consumer.home.pickVehicle.chooseSaved')}
                  </button>
                )}
                <LicensePlatePicker
                  onChange={data => { setLicenseData(data); setVehicleId(null) }}
                />
              </div>
            ) : (
              <ConfirmedVehicleDisplay licenseData={licenseData} t={t} />
            )}
          </GlassCard>
          </Editable>

          {/* ── Photos card ── */}
          <Editable id="consumer.home.carPhotoSection">
          <GlassCard className="px-4 pt-3.5 pb-4">
            <div className="flex items-center gap-3 mb-3">
              <StepBadge icon={Camera} complete={allPhotosUploaded} />
              <div className="flex-1 min-w-0">
                <p className="text-[16px] font-semibold text-ink">{t('consumer.home.carPhotos.title')}</p>
                <p className="text-[13px] text-ink-muted mt-0.5">{t('consumer.home.carPhotos.subtitle')}</p>
              </div>
              <span
                dir="ltr"
                className={`h-[26px] px-2.5 rounded-full text-[13px] font-bold inline-flex items-center shrink-0 ${
                  allPhotosUploaded ? 'bg-primary-50 text-primary-800' : 'bg-black/[0.05] text-ink-muted'
                }`}
              >
                {uploadedCount}/4
              </span>
            </div>
            <CarPhotoUpload
              orderId={orderId}
              userId={user.id}
              showLabel={false}
              onChange={(newPhotos) => setPhotos(newPhotos)}
            />
            {!allPhotosUploaded && (
              <p className="text-[13px] text-ink-muted mt-2.5">{t('consumer.home.submit.needsPhotos')}</p>
            )}
          </GlassCard>
          </Editable>

          {/* ── Underground parking toggle ── */}
          <GlassCard className="px-4 py-3.5">
            <button
              type="button"
              onClick={() => setIsUnderground(v => !v)}
              aria-pressed={isUnderground}
              className="flex items-center gap-3 w-full text-start"
            >
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                isUnderground ? 'bg-primary-500 text-onbrand' : 'bg-black/[0.05] text-ink-muted'
              }`}>
                <ParkingSquare className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-ink leading-tight">{t('consumer.home.underground.label')}</p>
                <p className="text-[13px] text-ink-muted mt-0.5 leading-snug">{t('consumer.home.underground.hint')}</p>
              </div>
              {/* Switch — flex justify keeps the knob on the correct inline edge in RTL */}
              <span className={`flex items-center w-12 h-7 rounded-full p-[3px] transition-colors shrink-0 ${
                isUnderground ? 'justify-end bg-primary-500' : 'justify-start bg-[#D5DDD8]'
              }`}>
                <span className="w-[22px] h-[22px] rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)]" />
              </span>
            </button>
          </GlassCard>

          {/* ── Access notes — required when underground ── */}
          <GlassCard className="px-4 pt-3.5 pb-4">
            <label className="label" htmlFor="order-access-notes">
              {t('consumer.home.fields.accessNotes')}{' '}
              <span className={`font-normal ${isUnderground ? 'text-danger-600' : 'text-ink-subtle'}`}>
                {isUnderground ? t('consumer.home.requiredField') : t('consumer.home.optional')}
              </span>
            </label>
            <textarea
              id="order-access-notes"
              className="input min-h-[84px] resize-none bg-surface border-transparent"
              maxLength={300}
              placeholder={t('consumer.home.fields.accessNotesPlaceholder')}
              value={accessNotes}
              onChange={e => setAccessNotes(e.target.value)}
            />
            {undergroundNotesMissing && (
              <p className="text-[13px] text-ink-muted mt-2">{t('consumer.home.underground.notesRequired')}</p>
            )}
          </GlassCard>

          </div>

          {/* Error */}
          {error && (
            <p role="alert" className="text-danger-600 text-[14px] bg-danger-50 border border-danger-400/30 rounded-glass p-3.5">{error}</p>
          )}
        </div>
      </div>

      {/* ── Floating pay bar — always reachable at the bottom of the flow (hidden
            only outside the service area, where the waitlist card is the action) ── */}
      {!outOfServiceArea && (
      <div
        className="fixed inset-x-3 z-30 rounded-[26px] bg-surface-elevated border border-edge shadow-float"
        style={{ bottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="ps-4 pe-3 py-3 flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-baseline gap-2 whitespace-nowrap">
              <span dir="ltr" className="text-[28px] font-extrabold text-ink tracking-[-0.6px] leading-none tabular-nums">₪{consumerTotal}</span>
              {(firstWashEligible || hasCredit) && (
                <span dir="ltr" className="text-[15px] font-medium text-ink-subtle line-through tabular-nums">₪{fullTotal}</span>
              )}
            </div>
            {firstWashEligible && (
              <span className="inline-flex items-center gap-1 mt-1.5 h-[22px] px-2 rounded-full bg-primary-50 text-primary-800 text-[12px] font-bold whitespace-nowrap">
                <Gift className="h-3 w-3" strokeWidth={2.4} />
                {t('consumer.home.price.firstWashBadge', { percent: FIRST_WASH_DISCOUNT_PERCENT })}
              </span>
            )}
            {hasCredit && (
              <span className="inline-flex items-center gap-1 mt-1.5 h-[22px] px-2 rounded-full bg-primary-50 text-primary-800 text-[12px] font-bold whitespace-nowrap">
                <Gift className="h-3 w-3" strokeWidth={2.4} />
                {t('consumer.home.price.referralCreditBadge', { amount: creditPreview.discount })}
              </span>
            )}
          </div>
          <Editable id="consumer.home.bookCta">
            <MotionButton
              onClick={handleBook}
              disabled={submitting || !canSubmit}
              className="h-14 px-5 shrink-0 whitespace-nowrap rounded-full border-none bg-primary-500 text-onbrand font-bold text-[16px] flex items-center gap-2 disabled:opacity-45"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {submitting ? t('consumer.home.booking') : t('consumer.home.bookNow')}
              {!submitting && <ArrowLeft className="h-[18px] w-[18px] ltr:rotate-180" strokeWidth={2.4} />}
            </MotionButton>
          </Editable>
        </div>
      </div>
      )}

      <LocationSheet
        open={sheetOpen}
        initialPosition={effectivePin}
        onConfirm={result => { setPin(result); setSheetOpen(false) }}
        onClose={() => setSheetOpen(false)}
      />

      <VehiclePickerSheet
        open={pickerSheetOpen}
        vehicles={savedVehicles}
        selectedId={vehicleId}
        onSelectVehicle={handleSelectSavedVehicle}
        onEnterNew={handleEnterNewPlate}
        onClose={() => setPickerSheetOpen(false)}
      />

      <SaveVehicleDialog
        open={!!saveDialogData}
        plateData={saveDialogData}
        consumerId={user.id}
        onSaved={handleDialogSaved}
        onDismiss={navigateToOrder}
      />

      <FirstWashGiftModal
        open={showGift}
        percent={FIRST_WASH_DISCOUNT_PERCENT}
        onClose={dismissGift}
      />
    </PageShell>
  )
}
