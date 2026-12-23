import { expect, test, type Page } from '@playwright/test'
import { begin, heard, phraseCount, press, setup, type Win } from './support'

const sing = (page: Page, midi: number | null) => page.evaluate((m) => (window as unknown as Win).sing(m), midi)
const SEMIS: Record<string, number> = { 'Major 2nd': 2, 'Major 3rd': 4, 'Perfect 5th': 7 }

/** What "Sing it" is asking for, read from the screen. */
const asked = async (page: Page) => {
  const text = (await page.locator('.prompt h2').textContent())!
  const name = Object.keys(SEMIS).find((n) => text.startsWith(n))!
  return { start: (await heard(page)).notes[0].midi, semis: SEMIS[name], name }
}

test.describe('with a singer', () => {
  test.beforeEach(({ page }) => setup(page, true))

  test('sing it: right in another octave, then wrong, then skipped', async ({ page }) => {
    await begin(page, 'sing/1')
    let q = await asked(page)
    await sing(page, q.start + q.semis - 12) // an octave low
    await expect(page.locator('.verdict')).toContainText('Right', { timeout: 8000 })
    await expect(page.locator('.prompt')).toContainText(q.name)
    await expect(page.locator('.key.mark-right')).toBeVisible()

    await sing(page, null)
    await press(page, '.prompt .primary')
    await expect.poll(() => phraseCount(page)).toBe(2)
    q = await asked(page)
    await sing(page, q.start + 5)
    await expect(page.locator('.verdict')).toContainText('Not quite', { timeout: 8000 })
    await expect(page.locator('.prompt')).toContainText('You sang a perfect 4th')
    await press(page, '.hear.wrong')
    await expect.poll(async () => (await heard(page)).id).toBe('P4')

    await sing(page, null)
    await press(page, '.prompt .primary')
    await expect(page.locator('.prompt')).toContainText('Sing it and hold')
    await page.getByRole('button', { name: 'Show answer' }).click()
    await expect(page.locator('.verdict')).toContainText('Answer')
    await expect(page.locator('.tally')).toContainText('1/3')
  })

  test('a flat note is coached, not failed', async ({ page }) => {
    await page.goto('/#/settings')
    await page.getByLabel(/Tuning allowed/).fill('15')
    await begin(page, 'sing/1')
    const q = await asked(page)
    await sing(page, q.start + q.semis - 0.3)
    await expect(page.locator('.hint')).toContainText('A little flat', { timeout: 8000 })
    await expect(page.locator('.tuner-read span')).toContainText(/(2[4-9]|3[0-6]) cents flat/)
    await sing(page, q.start + q.semis)
    await expect(page.locator('.verdict')).toContainText('Right')
  })

  test('sing it back: both notes, with direction checked', async ({ page }) => {
    await begin(page, 'echo/1')
    const { notes } = await heard(page)
    await sing(page, notes[0].midi)
    await expect(page.locator('.prompt h2')).toHaveText('Now the second note', { timeout: 8000 })
    await sing(page, notes[1].midi - 12) // right name, wrong way
    await expect(page.locator('.hint')).toContainText('above the first')
    await sing(page, notes[1].midi)
    await expect(page.locator('.verdict')).toContainText('Right')
  })

  test('leaving turns the microphone off', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Uses a real media stream')
    await page.addInitScript(() => {
      const real = navigator.mediaDevices.getUserMedia
      navigator.mediaDevices.getUserMedia = async (c) => ((window as any).stream = await real(c))
    })
    await begin(page, 'sing/1')
    const live = () => page.evaluate(() => (window as any).stream.getTracks()[0].readyState)
    expect(await live()).toBe('live')
    await press(page, '.back')
    await expect.poll(live).toBe('ended')
  })

  test('layout fits before and after answering', async ({ page }) => {
    await begin(page, 'echo/1')
    const check = async () => {
      for (const size of [page.viewportSize()!, { width: 375, height: 600 }, { width: 844, height: 390 }]) {
        await page.setViewportSize(size)
        await page.waitForTimeout(150)
        const r = await page.evaluate(() => ({
          across: document.documentElement.scrollWidth - innerWidth,
          down: document.querySelector('.keys')!.getBoundingClientRect().bottom - innerHeight,
          stage: (() => { const s = document.querySelector('.stage')!; return s.scrollHeight - s.clientHeight })(),
        }))
        expect(r.across, JSON.stringify(size)).toBeLessThanOrEqual(0)
        expect(r.down, JSON.stringify(size)).toBeLessThanOrEqual(1)
        expect(r.stage, JSON.stringify(size)).toBeLessThanOrEqual(1)
      }
    }
    await check()
    const { notes } = await heard(page)
    await sing(page, notes[0].midi)
    await expect(page.locator('.prompt h2')).toHaveText('Now the second note', { timeout: 8000 })
    await sing(page, notes[0].midi + 1)
    await expect(page.locator('.verdict')).toContainText('Not quite', { timeout: 8000 })
    await check()
  })
})

for (const [name, text] of [['NotAllowedError', 'blocked'], ['NotFoundError', 'No microphone was found']])
  test(`mic trouble (${name}) is explained and the other exercise still works`, async ({ page }) => {
    await setup(page)
    await page.addInitScript((n) => {
      Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => { throw new DOMException('no', n) } } })
    }, name)
    await page.goto('/#/practice/sing/1')
    await expect(page.locator('.primary')).toHaveText('Start', { timeout: 20_000 })
    await press(page, '.primary')
    await expect(page.locator('[role=alert]')).toContainText(text)
    await press(page, 'a.button')
    await press(page, 'a[href="#/practice/intervals/1"]')
    await press(page, '.primary')
    await expect.poll(() => phraseCount(page)).toBe(1)
    await press(page, `[data-id=${(await heard(page)).id}]`)
    await expect(page.locator('.verdict')).toContainText('Right')
  })
