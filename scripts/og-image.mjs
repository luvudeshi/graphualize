/**
 * Draws public/og.png, the picture shown when a link to the site is shared.
 * Run by hand when the name or the look changes:
 *
 *   node scripts/og-image.mjs
 *
 * Needs Playwright's Chromium, or PLAYWRIGHT_CHROMIUM_PATH pointing at one.
 */
import { chromium } from '@playwright/test'

const ring = (radius, offset = 0) =>
  Array.from({ length: 5 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5 + offset
    return [880 + radius * Math.cos(angle), 330 + radius * Math.sin(angle)]
  })
const outer = ring(218)
const inner = ring(104)
const edges = outer.flatMap((p, i) => [
  [p, outer[(i + 1) % 5]],
  [p, inner[i]],
  [inner[i], inner[(i + 2) % 5]],
])

const html = `<!doctype html><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@400;600&display=block">
<style>
  * { margin: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; background: #171614; color: #f1ede4; font-family: Outfit, sans-serif; overflow: hidden; position: relative;
    background-image: radial-gradient(420px 420px at 880px 330px, rgb(255 107 44 / .2), transparent), radial-gradient(circle, rgb(255 255 255 / .08) 1px, transparent 1.6px); background-size: auto, 30px 30px; }
  svg { position: absolute; inset: 0; }
  .copy { position: absolute; left: 72px; top: 0; height: 630px; width: 540px; display: flex; flex-direction: column; justify-content: center; }
  h1 { font-size: 104px; font-weight: 600; letter-spacing: -.055em; line-height: 1; }
  p { margin-top: 26px; font-size: 35px; line-height: 1.3; color: #c9c3b8; letter-spacing: -.01em; }
</style>
<svg viewBox="0 0 1200 630" width="1200" height="630">
  ${edges.map(([a, b]) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#f1ede4" stroke-opacity=".6" stroke-width="4"/>`).join('')}
  ${[...outer, ...inner].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="40" fill="#ff6b2c" fill-opacity=".16"/><circle cx="${x}" cy="${y}" r="19" fill="#ff6b2c" stroke="#100f0e" stroke-width="3"/>`).join('')}
</svg>
<div class="copy"><h1>Graphualize</h1><p>Draw a graph and see its properties as you edit. A free graph theory workbench.</p></div>`

const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
})
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await page.setContent(html, { waitUntil: 'networkidle' })
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: 'public/og.png' })
await browser.close()
