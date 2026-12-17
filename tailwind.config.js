/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // ── MULU Fresh green ramp (DESIGN.md §3) ──────────────────────────────
        // 500 = the logo green: button/hero FILL, always with ink text
        //       (text-onbrand, 7.8:1). Never white text on 500/600.
        // 700 = green TEXT/icons on white (4.7:1). 800 = text on 50/100 tints.
        primary: {
          50:  '#ECFAF1',
          100: '#D3F3DF',
          200: '#A8E7C0',
          300: '#7DDBA1',
          400: '#4ED487',
          500: '#2FC46C',
          600: '#1DA85A',
          700: '#0F8544',
          800: '#0A6A36',
          900: '#064A26',
        },
        // Fixed ink for text/icons ON a brand-green fill. Does NOT flip in dark
        // mode (a green button keeps dark text in both themes).
        onbrand: '#0F1A14',
        success: {
          50:  '#f0fdf4',
          500: '#22c55e',
          600: '#16a34a',
        },
        warning: {
          50:  '#fffbeb',
          200: '#fde68a',
          500: '#f59e0b',
          600: '#d97706',
          700: '#b45309',
          800: '#92400e',
        },
        danger: {
          50:  '#fff1f2',
          400: '#f87171',
          500: '#ef4444',
          600: '#dc2626',
        },
        // ── Semantic tokens — resolved by CSS vars in index.css ──────────────────
        // Light defaults live in :root; Worker dark overrides live in .dark {}
        // Usage: bg-surface, bg-surface-elevated, bg-surface-glass
        //        text-ink, text-ink-muted
        //        border-edge
        //        bg-accent, bg-accent-muted
        surface: {
          DEFAULT:  'var(--color-surface)',
          elevated: 'var(--color-surface-elevated)',
          glass:    'var(--color-surface-glass)',
          skeleton: 'var(--color-surface-skeleton)',
        },
        ink: {
          DEFAULT: 'var(--color-ink)',
          muted:   'var(--color-ink-muted)',
          subtle:  'var(--color-ink-subtle)',
        },
        edge:   'var(--color-edge)',
        accent: {
          DEFAULT: 'var(--color-accent)',
          muted:   'var(--color-accent-muted)',
        },
        // Phase C — glass primitives
        // Usage: bg-glass, border-glass-border
        glass: {
          DEFAULT: 'var(--color-glass-surface)',
          border:  'var(--color-glass-border)',
        },
      },
      fontFamily: {
        // Heebo covers Hebrew AND Latin (Inter has no Hebrew glyphs, so every
        // Hebrew string used to fall back to a system font). Chosen over Rubik,
        // whose rounded regular weight read soft/uneven in body text.
        // Bundled as 'Heebo Variable' (@fontsource-variable/heebo, see main.jsx).
        sans: ['"Heebo Variable"', 'Heebo', 'ui-sans-serif', 'system-ui', '-apple-system', 'sans-serif'],
      },
      borderRadius: {
        'glass':    '24px',
        'glass-sm': '18px',
      },
      boxShadow: {
        // Cards: hairline contact + soft drop. Float: tab bar, pay bar, map chrome.
        'glass':      '0 1px 2px rgba(16,26,20,0.04), 0 6px 18px rgba(16,26,20,0.05)',
        'glass-dark': '0 4px 16px rgba(0,0,0,0.35)',
        'float':      '0 10px 30px rgba(15,26,20,0.16)',
        'float-dark': '0 10px 30px rgba(15,26,20,0.30)',
      },
    },
  },
  plugins: [],
}
