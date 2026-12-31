import { expect, test } from '@playwright/test'

test('the home page and the search pages can be read without any script', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Graphualize')
  await page.getByRole('link', { name: /^Petersen graph/ }).click()
  await expect(page).toHaveURL(/\/petersen-graph$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Petersen graph')
  await expect(page.getByText('hypohamiltonian')).toBeVisible()
  await expect(page).toHaveTitle(/^Petersen graph/)
  expect(await page.locator('link[rel=canonical]').getAttribute('href')).toMatch(/\/petersen-graph$/)
  await context.close()
})

test('every address in the sitemap is a page with its own title', async ({ request }) => {
  const robots = await (await request.get('/robots.txt')).text()
  expect(robots).toMatch(/^Sitemap: https:\/\/.+\/sitemap\.xml$/m)
  const sitemap = await (await request.get('/sitemap.xml')).text()
  const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]!).pathname)
  expect(paths.length).toBeGreaterThan(10)
  const titles = new Set<string>()
  for (const path of paths) {
    const html = await (await request.get(path)).text()
    expect(html, path).toContain('<h1')
    titles.add(/<title>([^<]+)/.exec(html)![1]!)
  }
  expect(titles.size).toBe(paths.length)
  expect((await request.get('/og.png')).headers()['content-type']).toBe('image/png')
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the written pages are taken over without a mismatch, in ${colorScheme}`, async ({ browser }) => {
    const context = await browser.newContext({ colorScheme })
    const page = await context.newPage()
    const problems: string[] = []
    page.on('pageerror', (error) => problems.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') problems.push(message.text())
    })
    for (const path of ['/', '/chromatic-number-calculator', '/seven-bridges-of-konigsberg']) {
      await page.goto(path)
      await expect(page.locator('.gz-stage-node').first()).toHaveAttribute('transform', /translate/)
    }
    expect(problems).toEqual([])
    await context.close()
  })
}

test('a graph typed on a calculator opens in the workbench', async ({ page }) => {
  await page.goto('/chromatic-number-calculator')
  await page.getByRole('textbox', { name: 'Graph' }).fill('A-B, B-C, C-D')
  await expect(page.getByText('Chromatic number 2')).toBeVisible()
  const open = page.getByRole('link', { name: 'Open in the workbench' })
  await expect(open).toHaveAttribute('href', /\?d=/)
  await open.click()
  await expect
    .poll(() => page.evaluate(() => window.graphualize?.getState().doc.vertices.length))
    .toBe(4)
})

test('a link to the workbench never shows the home page on the way', async ({ page }) => {
  await page.route(/entry-app.*\.js/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600))
    await route.continue()
  })
  await page.goto('/#/graph', { waitUntil: 'commit' })
  await page.waitForSelector('#root > *', { state: 'attached' })
  await expect(page.getByRole('heading', { level: 1, name: 'Graphualize' })).toBeHidden()
  await expect(page.getByTestId('graph-canvas')).toBeVisible()
})
