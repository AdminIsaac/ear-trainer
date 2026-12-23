import { expect, test, type Page } from '@playwright/test'
import { begin as open, heard, phraseCount, press, setup, type Win } from './support'

test.beforeEach(({ page }) => setup(page))
const begin = (page: Page, route = '1') => open(page, `intervals/${route}`)

test('right answer, wrong answer, compare, replay', async ({ page }) => {
  await begin(page)
  await press(page, '.prompt .primary') // Replay
  await expect.poll(() => phraseCount(page)).toBe(2)

  const first = await heard(page)
  await press(page, `[data-id=${first.id}]`)
  await expect(page.locator('.verdict')).toContainText('Right')
  for (const n of first.notes) await expect(page.locator(`[data-midi="${n.midi}"]`)).toHaveClass(/mark-/)

  await press(page, '.prompt .primary') // Next
  await expect.poll(() => phraseCount(page)).toBe(3)
  const second = await heard(page)
  const wrong = second.id === 'P5' ? 'M3' : 'P5'
  await press(page, `[data-id=${wrong}]`)
  await expect(page.locator('.verdict')).toContainText('Not quite')
  await expect(page.locator('.key.mark-wrong')).toBeVisible()
  await expect(page.locator('.key.mark-right')).toBeVisible()
  await press(page, '.hear.wrong')
  await expect.poll(async () => (await heard(page)).id).toBe(wrong)
  await press(page, '.hear.right')
  await expect.poll(async () => (await heard(page)).id).toBe(second.id)
  await expect(page.locator('.tally')).toContainText('1/2')
})

test('the A4 key really sounds at 440 Hz', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'No Web Audio in Playwright WebKit on Windows')
  await begin(page)
  await page.waitForTimeout(2500) // let the question fade out
  const key = page.locator('[data-midi="69"]')
  while (!(await key.count())) {
    const low = Number(await page.locator('.key.white').first().getAttribute('data-midi'))
    await press(page, `[aria-label="${low > 69 ? 'Lower' : 'Higher'} octave"]`)
  }
  await key.dispatchEvent('pointerdown', { pointerId: 5, button: 0, bubbles: true, ...(await centre(page, 69)) })
  await page.waitForTimeout(350)
  const { hz, rms } = await page.evaluate(() => {
    const a = (window as unknown as Win).tap!
    const d = new Float32Array(a.fftSize)
    a.getFloatTimeDomainData(d)
    const rate = a.context.sampleRate
    let best = 0, lag = 0
    for (let l = Math.floor(rate / 900); l < rate / 200; l++) {
      let s = 0
      for (let i = 0; i < 4096; i++) s += d[i] * d[i + l]
      if (s > best) { best = s; lag = l }
    }
    return { hz: rate / lag, rms: Math.sqrt(d.reduce((s, x) => s + x * x, 0) / d.length) }
  })
  expect(rms).toBeGreaterThan(0.01)
  expect(Math.abs(hz - 440)).toBeLessThan(6)
  await key.dispatchEvent('pointerup', { pointerId: 5, bubbles: true })
  await expect(key).not.toHaveClass(/down/)
})

const centre = async (page: Page, midi: number) => {
  const b = (await page.locator(`[data-midi="${midi}"]`).boundingBox())!
  return { clientX: b.x + b.width / 2, clientY: b.y + b.height * 0.85 }
}

test('two fingers hold two keys at once', async ({ page }) => {
  await begin(page)
  const whites = page.locator('.key.white')
  const [a, b] = [1, 4].map((i) => whites.nth(i))
  for (const [i, k] of [a, b].entries()) {
    const m = Number(await k.getAttribute('data-midi'))
    await k.dispatchEvent('pointerdown', { pointerId: 10 + i, button: 0, bubbles: true, ...(await centre(page, m)) })
  }
  await expect(page.locator('.key.down')).toHaveCount(2)
  await a.dispatchEvent('pointerup', { pointerId: 10, bubbles: true })
  await expect(page.locator('.key.down')).toHaveCount(1)
})

test('20 good answers open level 2, and it survives a reload', async ({ page }) => {
  await page.goto('/#/practice/intervals/2')
  await expect(page.locator('.levels')).toBeVisible() // locked levels fall back to the list
  await begin(page)
  for (let i = 1; i <= 20; i++) {
    await press(page, `[data-id=${(await heard(page)).id}]`)
    if (i === 20) break
    await press(page, '.prompt .primary')
    await expect.poll(() => phraseCount(page)).toBe(i + 1)
  }
  await expect(page.locator('.unlocked')).toHaveText('Level 2 is open')
  await page.waitForTimeout(200)
  await page.goto('/#/')
  await page.reload()
  await expect(page.locator('a[href="#/practice/intervals/2"]')).toBeVisible()
  await page.goto('/#/progress')
  await expect(page.locator('.facts')).toContainText('100%')
})

test('settings shape custom practice', async ({ page }) => {
  await page.goto('/#/settings')
  await page.locator('select').first().selectOption('7') // always G
  for (const n of ['Minor 3rd', 'Major 3rd']) await page.getByRole('button', { name: n }).click()
  await expect(page.getByRole('button', { name: 'Perfect 4th' })).toBeDisabled()
  await page.getByRole('button', { name: 'Together' }).click()
  await page.getByRole('button', { name: 'Ascending' }).click()
  await begin(page, 'custom')
  await expect(page.locator('.choices button')).toHaveCount(2)
  const { notes } = await heard(page)
  expect(notes[0].midi % 12).toBe(7)
  expect(notes[1].at).toBe(notes[0].at)
})

test('nothing is cut off or too small to tap', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByLabel('Open every level').check()
  await begin(page, '9')
  const sizes = [page.viewportSize()!, { width: 320, height: 568 }, { width: 375, height: 600 }, { width: 844, height: 390 }]
  const check = async () => {
    for (const size of sizes) {
      await page.setViewportSize(size)
      await page.waitForTimeout(150)
      const r = await page.evaluate(() => {
        const box = (s: string) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect())
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          minButton: Math.min(...box('.choices button').map((b) => b.height)),
          minKey: Math.min(...box('.key.white').map((b) => b.width)),
          keysBottom: Math.max(...box('.keys').map((b) => b.bottom)) - innerHeight,
        }
      })
      expect(r.overflow, JSON.stringify(size)).toBeLessThanOrEqual(0)
      expect(r.minButton).toBeGreaterThanOrEqual(44)
      expect(r.minKey).toBeGreaterThanOrEqual(32)
      // The very smallest phones may scroll; everything else must fit.
      if (size.width > 320) expect(r.keysBottom, JSON.stringify(size)).toBeLessThanOrEqual(1)
    }
  }
  await check()
  const { id } = await heard(page)
  await press(page, `[data-id=${id === 'P5' ? 'M3' : 'P5'}]`) // the wrong-answer view is the tallest
  await check()
})

test('a tap straight after opening is not lost', async ({ page }) => {
  await page.addInitScript(() => {
    // Change screen the moment the first one appears, before anything has settled.
    new MutationObserver((_, o) => {
      if (document.querySelector('.levels')) {
        o.disconnect()
        location.hash = '#/progress'
      }
    }).observe(document, { childList: true, subtree: true })
  })
  await page.goto('/')
  await expect(page.locator('h1')).toHaveText('Progress')
})

test('works offline after the first load', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot run service workers offline in WebKit')
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await begin(page)
  await press(page, `[data-id=${(await heard(page)).id}]`)
  await expect(page.locator('.verdict')).toContainText('Right')
})
