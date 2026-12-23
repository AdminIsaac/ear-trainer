import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { begin, setup } from './support'

// Chromium's own fake microphone, playing a steady A3 (220 Hz). Nothing in the page is replaced.
const wav = join(tmpdir(), 'ear-trainer-a3.wav')
const RATE = 48000
const pcm = Buffer.alloc(44 + RATE * 2 * 2)
pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + RATE * 4, 4); pcm.write('WAVEfmt ', 8)
pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22); pcm.writeUInt32LE(RATE, 24)
pcm.writeUInt32LE(RATE * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(RATE * 4, 40)
for (let i = 0; i < RATE * 2; i++) {
  const p = (2 * Math.PI * 220 * i) / RATE
  pcm.writeInt16LE(Math.round(6000 * (Math.sin(p) + 0.6 * Math.sin(2 * p) + 0.4 * Math.sin(3 * p))), 44 + i * 2)
}
writeFileSync(wav, pcm)

test.use({ launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`] } })

test('reads a note from the browser microphone', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Chromium only')
  await setup(page)
  await begin(page, 'sing/1')
  await expect(page.getByTestId('sung')).toHaveText('A', { timeout: 8000 })
  await expect(page.locator('.tuner-read span')).toHaveText(/in tune|[3-6] cents/)
})
