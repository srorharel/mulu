import { useState } from 'react'
import { Camera, X, Loader2, Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase.js'
import { resizeToBlob, MAX_BYTES } from '../../lib/imageResize.js'
import InAppCamera from '../shared/InAppCamera.jsx'
import { useToast } from '../ui/Toast.jsx'

const BUCKET = 'car-photos'
const SLOTS  = ['front', 'back', 'driver', 'passenger']

function PhotoSlot({ slot, label, orderId, userId, photo, onUploaded, onRemoved }) {
  const { t }           = useTranslation()
  const showToast       = useToast()
  const [busy, setBusy] = useState(false)
  const [err, setErr]   = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)

  async function uploadBlob(blob) {
    setErr('')
    if (blob.size > MAX_BYTES) { setErr(t('consumer.home.photos.tooLarge')); return }
    setBusy(true)

    let resized
    try {
      resized = await resizeToBlob(blob)
    } catch {
      const msg = t('consumer.home.photos.uploadFailed')
      setErr(msg)
      showToast(msg, 'error')
      setBusy(false)
      return
    }

    const path = `${userId}/${orderId}/${slot}.jpg`
    const { error: uploadErr } = await supabase.storage
      .from(BUCKET)
      .upload(path, resized, { upsert: true, contentType: 'image/jpeg' })

    setBusy(false)
    if (uploadErr) {
      const msg = t('consumer.home.photos.uploadFailed')
      setErr(msg)
      showToast(msg, 'error')
      return
    }
    onUploaded(slot, path, URL.createObjectURL(resized))
  }

  async function handleRemove() {
    if (photo?.path) await supabase.storage.from(BUCKET).remove([photo.path])
    if (photo?.previewUrl) URL.revokeObjectURL(photo.previewUrl)
    onRemoved(slot)
  }

  if (photo) {
    return (
      <div className="flex flex-col items-center gap-1.5">
        <div className="relative w-full aspect-square rounded-[14px] overflow-hidden border border-edge">
          <img src={photo.previewUrl} alt="" className="w-full h-full object-cover" />
          <span className="absolute top-1 start-1 w-5 h-5 rounded-full bg-primary-500 text-onbrand flex items-center justify-center" aria-hidden="true">
            <Check className="h-3 w-3" strokeWidth={3.5} />
          </span>
          <button
            type="button"
            onClick={handleRemove}
            aria-label={t('consumer.home.photos.removing')}
            className="absolute top-1 end-1 flex items-center justify-center w-6 h-6 rounded-full bg-black/60 text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
        <span className="text-[12px] font-medium text-ink-muted text-center truncate max-w-full">{label}</span>
      </div>
    )
  }

  return (
    <div className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => setCameraOpen(true)}
        aria-label={`${label}: ${busy ? t('common.uploading') : t('consumer.home.photos.addPhoto')}`}
        className="w-full aspect-square rounded-[14px] border-[1.5px] border-dashed border-[#C5CFC9] dark:border-edge bg-surface flex items-center justify-center hover:border-primary-500 hover:bg-primary-50 transition-colors disabled:opacity-60"
      >
        {busy
          ? <Loader2 className="h-6 w-6 animate-spin text-ink-subtle" />
          : <Camera className="h-6 w-6 text-primary-700" />
        }
      </button>
      <span className="text-[12px] font-medium text-ink-muted text-center truncate max-w-full">{label}</span>
      {err && <p className="text-[12px] text-danger-600 text-center">{err}</p>}
      {cameraOpen && (
        <InAppCamera
          title={label}
          onCapture={blob => { setCameraOpen(false); uploadBlob(blob) }}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  )
}

// onChange(photos, allUploaded)
// photos: { front, back, driver, passenger } — each value is { path, previewUrl } | null
// userId: consumer's auth.uid() — first path segment so consumer RLS policies apply
export default function CarPhotoUpload({ orderId, userId, onChange, showLabel = true }) {
  const { t } = useTranslation()
  const [photos, setPhotos] = useState({ front: null, back: null, driver: null, passenger: null })

  function handleUploaded(slot, path, previewUrl) {
    setPhotos(prev => {
      const next = { ...prev, [slot]: { path, previewUrl } }
      onChange(next, SLOTS.every(s => next[s] !== null))
      return next
    })
  }

  function handleRemoved(slot) {
    setPhotos(prev => {
      const next = { ...prev, [slot]: null }
      onChange(next, false)
      return next
    })
  }

  return (
    <div>
      {showLabel && (
        <div className="mb-2">
          <p className="label">{t('consumer.home.carPhotos.title')}</p>
          <p className="text-xs text-ink-muted mt-0.5">{t('consumer.home.carPhotos.subtitle')}</p>
        </div>
      )}
      <div className="grid grid-cols-4 gap-2">
        {SLOTS.map(slot => (
          <PhotoSlot
            key={slot}
            slot={slot}
            label={t(`washer.drawer.photoSlots.${slot}`)}
            orderId={orderId}
            userId={userId}
            photo={photos[slot]}
            onUploaded={handleUploaded}
            onRemoved={handleRemoved}
          />
        ))}
      </div>
    </div>
  )
}
