import { useRef, useState, useEffect } from 'react'
import { Paperclip, Send, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { validateAttachment } from '../../lib/support.js'
import EmojiPickerButton from './EmojiPickerButton.jsx'

export default function MessageComposer({ onSend, onTyping, disabled }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [attachment, setAttachment] = useState(null) // { file, preview }
  const [sending, setSending] = useState(false)
  const textareaRef = useRef(null)
  const fileInputRef = useRef(null)
  const typingTimerRef = useRef(null)

  // Auto-grow textarea up to 4 lines
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 96)}px`
  }, [text])

  // Keep a ref so the unmount cleanup can see the latest attachment value
  const attachmentRef = useRef(null)
  attachmentRef.current = attachment

  // Clear timer + revoke object URL on unmount
  useEffect(() => {
    return () => {
      clearTimeout(typingTimerRef.current)
      if (attachmentRef.current?.preview) URL.revokeObjectURL(attachmentRef.current.preview)
    }
  }, [])

  function handleTextChange(e) {
    setText(e.target.value)
    onTyping?.(true)
    clearTimeout(typingTimerRef.current)
    typingTimerRef.current = setTimeout(() => onTyping?.(false), 2000)
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0]
    if (!file) return
    const err = validateAttachment(file)
    if (err) { alert(err); return }
    const preview = URL.createObjectURL(file)
    setAttachment({ file, preview })
    e.target.value = ''
  }

  function clearAttachment() {
    if (attachment) URL.revokeObjectURL(attachment.preview)
    setAttachment(null)
  }

  function insertEmojiAtCursor(emoji) {
    const el = textareaRef.current
    if (!el) { setText(prev => prev + emoji); return }
    const start = el.selectionStart ?? el.value.length
    const end   = el.selectionEnd   ?? el.value.length
    const newText = text.substring(0, start) + emoji + text.substring(end)
    setText(newText)
    requestAnimationFrame(() => {
      el.setSelectionRange(start + emoji.length, start + emoji.length)
      el.focus()
    })
  }

  async function handleSend() {
    if (sending || disabled) return
    const trimmed = text.trim()
    if (!trimmed && !attachment) return

    setSending(true)
    clearTimeout(typingTimerRef.current)
    onTyping?.(false)

    await onSend({ body: trimmed || null, attachment: attachment?.file || null })

    setText('')
    clearAttachment()
    setSending(false)
    textareaRef.current?.focus()
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const canSend = (text.trim().length > 0 || !!attachment) && !sending && !disabled

  return (
    <div className="border-t border-edge bg-surface-elevated px-3 py-2 safe-bottom">
      {attachment && (
        <div className="relative inline-block mb-2">
          <img
            src={attachment.preview}
            alt=""
            className="h-16 w-16 rounded-lg object-cover border border-edge"
          />
          <button
            onClick={clearAttachment}
            className="absolute -top-1.5 -end-1.5 rounded-full bg-neutral-700 p-0.5 text-white"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="flex items-end gap-2">
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          className="shrink-0 rounded-xl p-2 text-ink-muted hover:bg-surface transition-colors"
          style={{ minHeight: 44, minWidth: 44 }}
          aria-label={t('support.attachImage')}
        >
          <Paperclip className="h-5 w-5" />
        </button>

        <EmojiPickerButton onEmojiSelect={insertEmojiAtCursor} disabled={disabled} />

        <textarea
          ref={textareaRef}
          value={text}
          onChange={handleTextChange}
          onKeyDown={handleKeyDown}
          placeholder={disabled ? t('support.conversationClosed') : t('support.sendPlaceholder')}
          disabled={disabled}
          rows={1}
          className="flex-1 resize-none rounded-xl border border-edge bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-ink-muted/50 outline-none focus:border-accent focus:ring-1 focus:ring-accent/30 disabled:opacity-50 transition"
          style={{ maxHeight: 96 }}
        />

        <button
          onClick={handleSend}
          disabled={!canSend}
          className="shrink-0 rounded-full p-2.5 bg-primary-500 text-onbrand disabled:opacity-40 transition-opacity hover:bg-primary-600"
          style={{ minHeight: 44, minWidth: 44 }}
          aria-label={t('support.send')}
        >
          <Send className="h-5 w-5" />
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileChange}
      />
    </div>
  )
}
