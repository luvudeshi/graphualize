/**
 * Writes the pages a search engine should find as finished HTML, so they can
 * be read without running any script:
 *
 *   dist/index.html          the home page
 *   dist/<slug>.html         each page in src/pages/content.ts
 *   dist/sitemap.xml, dist/robots.txt
 *
 * Runs after both builds: the browser's (`dist`) and the one this script
 * loads to do the writing (`dist-ssr`).
 */
import { readFile, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const server = await import(pathToFileURL(resolve('dist-ssr/entry-server.js')).href)
const { PAGES, SITE_URL, renderHome, renderPage } = server
const template = await readFile('dist/index.html', 'utf8')
const manifest = JSON.parse(await readFile('dist/.vite/manifest.json', 'utf8'))

const escape = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Swaps one piece of the template, and refuses to carry on if it is not there. */
const swap = (html, find, replacement) => {
  if (!find.test(html)) throw new Error(`The page template has no match for ${find}.`)
  // A function, so that `$` in the replacement is left alone.
  return html.replace(find, () => replacement)
}

/** The styles and code an entry needs, so the browser asks for them at once. */
const assetsFor = (entry) => {
  const styles = new Set()
  const scripts = new Set()
  const visit = (key) => {
    const chunk = manifest[key]
    if (!chunk) throw new Error(`The build has no chunk for "${key}".`)
    if (scripts.has(chunk.file)) return
    scripts.add(chunk.file)
    // What a chunk builds on comes first, so its own rules have the last word.
    for (const next of chunk.imports ?? []) visit(next)
    for (const file of chunk.css ?? []) styles.add(file)
  }
  visit(entry)
  return [
    ...[...styles].map((file) => `<link rel="stylesheet" crossorigin href="/${file}">`),
    ...[...scripts].map((file) => `<link rel="modulepreload" crossorigin href="/${file}">`),
  ].filter((tag) => !template.includes(tag))
}

const write = async ({ file, path, title, description, data, entry, body }) => {
  const url = `${SITE_URL}${path}`
  const image = `${SITE_URL}/og.png`
  const head = [
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Graphualize" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${escape(title)}" />`,
    `<meta property="og:description" content="${escape(description)}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="The Graphualize name beside a graph on a dark display" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ')

  let html = template
  html = swap(html, /<html lang="en">/, '<html lang="en" data-route="home">')
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${escape(title)}</title>`)
  html = swap(
    html,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/>/,
    `<meta name="description" content="${escape(description)}" />`,
  )
  html = swap(html, /<!--head-->/, head)
  // After the base styles: the cascade layers take their order from the first
  // stylesheet to name them.
  html = swap(html, /<\/head>/, `  ${assetsFor(entry).join('\n    ')}\n  </head>`)
  html = swap(html, /<div id="root"><\/div>/, `<div id="root">${body}</div>`)
  await writeFile(`dist/${file}`, html, 'utf8')
}

const app = (extra) => ({
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  applicationCategory: 'EducationalApplication',
  operatingSystem: 'Any',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  ...extra,
})

const home = {
  title: 'Graphualize: free online graph theory tool',
  description:
    'Draw a graph and see its properties update as you edit: chromatic number, planarity, Eulerian and Hamiltonian cycles and more. Free, with no account needed.',
}
await write({
  ...home,
  file: 'index.html',
  path: '/',
  data: app({ name: 'Graphualize', url: `${SITE_URL}/`, description: home.description }),
  entry: 'src/entry-app.tsx',
  body: renderHome(),
})

for (const page of PAGES) {
  const url = `${SITE_URL}/${page.slug}`
  const about = { name: page.heading, url, description: page.description }
  await write({
    file: `${page.slug}.html`,
    path: `/${page.slug}`,
    title: page.title,
    description: page.description,
    data: page.tries
      ? app(about)
      : {
          '@context': 'https://schema.org',
          '@type': 'LearningResource',
          isAccessibleForFree: true,
          inLanguage: 'en',
          ...about,
        },
    entry: 'src/entry-page.tsx',
    body: renderPage(page.slug),
  })
}

const addresses = [`${SITE_URL}/`, ...PAGES.map((page) => `${SITE_URL}/${page.slug}`)]
await writeFile(
  'dist/sitemap.xml',
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${addresses.map((url) => `  <url><loc>${url}</loc></url>`).join('\n')}
</urlset>
`,
)
await writeFile('dist/robots.txt', `User-agent: *\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`)

await rm('dist-ssr', { recursive: true, force: true })
await rm('dist/.vite', { recursive: true, force: true })
console.log(`Wrote ${addresses.length} pages, sitemap.xml and robots.txt for ${SITE_URL}`)
