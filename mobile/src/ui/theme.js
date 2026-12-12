import { createContext, useContext } from 'react'

// Same colour tokens as the web app (frontend/src/index.css)
export const palettes = {
  light: {
    paper: '#F4F5F2',
    surface: '#FFFFFF',
    sunken: '#ECEEEA',
    line: '#E1E5E0',
    ink: '#172026',
    muted: '#626D68',
    faint: '#929B97',
    leaf: '#0D8058',
    brick: '#C4342A',
    amber: '#B57400',
    brand: '#EA620C',
    onBrand: '#FFFFFF',
    scrim: 'rgba(23,32,38,0.45)'
  },
  dark: {
    paper: '#0E1211',
    surface: '#161C1A',
    sunken: '#1E2522',
    line: '#28302D',
    ink: '#E9EEEA',
    muted: '#9CA7A2',
    faint: '#6C7772',
    leaf: '#3DC98F',
    brick: '#F5766A',
    amber: '#ECB240',
    brand: '#F97D28',
    onBrand: '#FFFFFF',
    scrim: 'rgba(0,0,0,0.6)'
  }
}

export const ThemeContext = createContext({ scheme: 'light', c: palettes.light, pref: 'system', setPref: () => {} })
export const useTheme = () => useContext(ThemeContext)

/** Adds an alpha channel to a #RRGGBB colour: tint('#EA620C', 0.12) */
export function tint(hex, alpha) {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0')
  return `${hex}${a}`
}

export const radius = { sm: 10, md: 14, lg: 20, pill: 999 }
