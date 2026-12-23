// Draws the app icons with the test browser. Run again only if the design changes.
import { chromium } from '@playwright/test'
import { mkdirSync } from 'node:fs'
const svg = (pad) => {
  const s = 1 - pad * 2
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%">
  <rect width="100" height="100" fill="#15171c"/>
  <g transform="translate(${pad * 100} ${pad * 100}) scale(${s})">
    <rect x="12" y="22" width="76" height="5" fill="#a32c3c"/>
    <rect x="12" y="27" width="24" height="51" rx="2" fill="#fbfbfa"/>
    <rect x="38" y="27" width="24" height="51" rx="2" fill="#fbfbfa"/>
    <rect x="64" y="27" width="24" height="51" rx="2" fill="#4cc9bf"/>
    <rect x="29.5" y="27" width="15" height="30" rx="1.5" fill="#15171c"/>
    <rect x="55.5" y="27" width="15" height="30" rx="1.5" fill="#15171c"/>
  </g></svg>`
}
mkdirSync('public/icons', { recursive: true })
const b = await chromium.launch()
for (const [name, size, pad] of [['192', 192, 0], ['512', 512, 0], ['180', 180, 0], ['maskable', 512, 0.1]]) {
  const p = await b.newPage({ viewport: { width: size, height: size } })
  await p.setContent(`<style>body{margin:0;height:100vh}svg{display:block}</style>${svg(pad)}`)
  await p.screenshot({ path: `public/icons/${name}.png` })
}
await b.close()
