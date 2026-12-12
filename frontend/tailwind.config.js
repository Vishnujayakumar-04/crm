/** @type {import('tailwindcss').Config} */
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Semantic tokens (values live in index.css, light + dark)
        paper: token('paper'),
        surface: token('surface'),
        sunken: token('sunken'),
        line: token('line'),
        ink: token('ink'),
        muted: token('muted'),
        faint: token('faint'),
        leaf: token('leaf'),
        brick: token('brick'),
        amber: token('amber'),
        brand: {
          50: '#ecfdf5',
          100: '#d1fae5',
          200: '#a7f3d0',
          300: '#6ee7b7',
          400: '#34d399',
          500: '#10b981',
          600: '#059669',
          700: '#047857',
          800: '#065f46',
          900: '#064e3b',
          DEFAULT: token('brand')
        }
      },
      fontFamily: {
        sans: ['Manrope', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Manrope', 'system-ui', 'sans-serif']
      },
      fontSize: {
        // Type scale (1.25 ratio from 15px body)
        hero: ['3rem', { lineHeight: '1', letterSpacing: '-0.035em', fontWeight: '800' }],
        title: ['1.5rem', { lineHeight: '1.2', letterSpacing: '-0.02em', fontWeight: '800' }]
      },
      boxShadow: {
        card: '0 1px 2px rgb(16 24 22 / 0.04)',
        lift: '0 12px 32px -12px rgb(16 24 22 / 0.22)',
        sheet: '0 -8px 40px -12px rgb(16 24 22 / 0.28)'
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.16, 1, 0.3, 1)'
      }
    }
  },
  plugins: []
}
