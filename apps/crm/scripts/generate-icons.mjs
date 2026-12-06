// Renders the app's icons from the logo mark (src/assets/brand/logo-mark.svg)
// into public/: the favicon (SVG and ICO), the PWA icons and the Apple touch
// icon. Run after changing the mark: `pnpm --filter @auto-crm/crm icons`.
// Uses Playwright's Chromium, already installed for the end-to-end tests.
// Afterwards, re-embed each PNG's origin for Impeccable's provenance check:
// `impeccable embed-prompt public/<file>.png --prompt "Origin: rendered by ..."`.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

const root = fileURLToPath(new URL('..', import.meta.url))
const GRAPHITE = '#1e2430' // --color-rail in src/styles/main.css
const MARK_COLOUR = '#ffffff'

const source = await readFile(`${root}src/assets/brand/logo-mark.svg`, 'utf8')

// The mark in a given colour; small sizes get a heavier stroke so the
// letters survive at 16 px.
const mark = (strokeWidth) => source
  .replace('stroke="currentColor"', `stroke="${MARK_COLOUR}"`)
  .replace('stroke-width="6"', `stroke-width="${strokeWidth}"`)

// A graphite tile with the mark centred at `markShare` of its width.
// Rounded for icons the system shows as they are; square where the system
// crops (maskable) or rounds the corners itself (Apple).
const tile = ({ size, markShare, radius, strokeWidth }) => `<!doctype html>
<html><body style="margin:0;background:transparent">
<div style="width:${size}px;height:${size}px;border-radius:${radius * size}px;background:${GRAPHITE};display:grid;place-items:center">
<div style="width:${markShare * size}px;display:grid">${mark(strokeWidth)}</div>
</div></body></html>`

const outputs = [
  // Shown as they are: rounded tile, mark at 60%.
  { file: 'pwa-192x192.png', size: 192, markShare: 0.6, radius: 0.22, strokeWidth: 6 },
  { file: 'pwa-512x512.png', size: 512, markShare: 0.6, radius: 0.22, strokeWidth: 6 },
  // Cropped by the phone: full-bleed square, mark inside the 80% safe zone.
  { file: 'maskable-icon-512x512.png', size: 512, markShare: 0.56, radius: 0, strokeWidth: 6 },
  // iOS rounds the corners itself and needs no transparency.
  { file: 'apple-touch-icon-180x180.png', size: 180, markShare: 0.62, radius: 0, strokeWidth: 6 },
]
// The favicon is the mark's letters alone, heavier: a browser tab is often
// a real 16 px on a shop's desk monitor, where the frame and letters blur.
const letters = (strokeWidth) => mark(strokeWidth)
  .replace(/<rect[^>]*\/>/, '')
  .replace('viewBox="0 0 96 56"', 'viewBox="19 11 66 34"')
const faviconTile = (size) => `<!doctype html>
<html><body style="margin:0;background:transparent">
<div style="width:${size}px;height:${size}px;border-radius:${0.18 * size}px;background:${GRAPHITE};display:grid;place-items:center">
<div style="width:${0.78 * size}px;display:grid">${letters(9)}</div>
</div></body></html>`
const favicon = [16, 32, 48].map((size) => ({ size }))

const browser = await chromium.launch()
const page = await browser.newPage()
const render = async (spec, html = tile(spec)) => {
  await page.setViewportSize({ width: spec.size, height: spec.size })
  await page.setContent(html)
  return page.screenshot({ omitBackground: true })
}

for (const spec of outputs) {
  await writeFile(`${root}public/${spec.file}`, await render(spec))
}

// favicon.ico holds PNG images (supported by every current browser): a
// 6-byte header, a 16-byte entry per image, then the images.
const images = []
for (const spec of favicon) images.push({ size: spec.size, png: await render(spec, faviconTile(spec.size)) })
const header = Buffer.alloc(6 + 16 * images.length)
header.writeUInt16LE(0, 0)
header.writeUInt16LE(1, 2)
header.writeUInt16LE(images.length, 4)
let offset = header.length
images.forEach(({ size, png }, index) => {
  const entry = 6 + 16 * index
  header.writeUInt8(size, entry)
  header.writeUInt8(size, entry + 1)
  header.writeUInt16LE(1, entry + 4)
  header.writeUInt16LE(32, entry + 6)
  header.writeUInt32LE(png.length, entry + 8)
  header.writeUInt32LE(offset, entry + 12)
  offset += png.length
})
await writeFile(`${root}public/favicon.ico`, Buffer.concat([header, ...images.map(({ png }) => png)]))

// favicon.svg: sharp at any size in browsers that take SVG icons.
await writeFile(`${root}public/favicon.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="12" fill="${GRAPHITE}"/>
${letters(9).replace('<svg ', '<svg x="7" y="15.5" width="50" height="25.8" ')}
</svg>
`)

await browser.close()
console.log('Icons written to public/.')
