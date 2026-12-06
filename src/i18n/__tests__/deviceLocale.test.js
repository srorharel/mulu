import { describe, it, expect } from 'vitest'
import { detectDeviceLocale } from '../index.js'

// M-03: first launch follows the phone's language (English phone → English).
describe('detectDeviceLocale', () => {
  it('English phone → en', () => {
    expect(detectDeviceLocale(['en-US'])).toBe('en')
    expect(detectDeviceLocale(['en-GB', 'he-IL'])).toBe('en')
  })
  it('Hebrew phone (incl. legacy iw) → he', () => {
    expect(detectDeviceLocale(['he-IL'])).toBe('he')
    expect(detectDeviceLocale(['iw-IL', 'en-US'])).toBe('he')
  })
  it('first supported language in the preference list wins', () => {
    expect(detectDeviceLocale(['ru-RU', 'en-US'])).toBe('en')
    expect(detectDeviceLocale(['ar', 'he'])).toBe('he')
  })
  it('unsupported or missing → Hebrew default', () => {
    expect(detectDeviceLocale(['ru-RU'])).toBe('he')
    expect(detectDeviceLocale([])).toBe('he')
    expect(detectDeviceLocale(undefined)).toBe('he')
  })
})
