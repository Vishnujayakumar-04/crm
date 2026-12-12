import { useEffect, useState } from 'react'

const TOKENS = ['ink', 'muted', 'faint', 'line', 'surface', 'sunken', 'leaf', 'brick']

function read() {
  const style = getComputedStyle(document.documentElement)
  const out = {}
  for (const t of TOKENS) out[t] = `rgb(${style.getPropertyValue(`--${t}`).trim().split(/\s+/).join(',')})`
  return out
}

/**
 * Resolved token colours for SVG charts (SVG attributes cannot use CSS variables reliably).
 * Re-reads when the light/dark class on <html> changes.
 */
export function useChartColors() {
  const [colors, setColors] = useState(read)
  useEffect(() => {
    const obs = new MutationObserver(() => setColors(read()))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])
  return colors
}

export const axisProps = (c) => ({
  tick: { fill: c.muted, fontSize: 12, fontWeight: 600 },
  axisLine: false,
  tickLine: false
})
