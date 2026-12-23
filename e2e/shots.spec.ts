import { expect, test } from '@playwright/test'
import { begin, heard, setup, type Win } from './support'

// Screenshots for a visual check: SHOTS=folder npx playwright test shots
const out = process.env.SHOTS
test.skip(!out, 'Only when SHOTS is set')

for (const [name, size, scheme] of [
  ['phone', { width: 390, height: 664 }, 'light'], ['dark', { width: 390, height: 664 }, 'dark'],
  ['land', { width: 844, height: 390 }, 'light'], ['desk', { width: 1280, height: 800 }, 'light'],
] as const)
  test(name, async ({ page }) => {
    await page.setViewportSize(size)
    await page.emulateMedia({ colorScheme: scheme })
    await setup(page, true)
    const sing = (m: number | null) => page.evaluate((m) => (window as unknown as Win).sing(m), m)
    const shot = (n: string) => page.screenshot({ path: `${out}/${name}-${n}.png` })
    await page.goto('/#/sing')
    await page.locator('.levels').waitFor()
    await shot('home')
    await begin(page, 'sing/1')
    const start = (await heard(page)).notes[0].midi
    await sing(start - 0.2)
    await expect(page.locator('.hint')).not.toBeEmpty({ timeout: 8000 })
    await shot('live')
    await sing(start + 5)
    await expect(page.locator('.verdict')).toContainText('Not quite', { timeout: 8000 })
    await sing(null)
    await page.waitForTimeout(500)
    await shot('wrong')
    await page.goto('/#/settings')
    await page.waitForTimeout(200)
    await shot('settings')
  })
