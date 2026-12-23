// Copies the piano samples the app needs out of the npm package, named by MIDI number.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
const src = 'node_modules/@audio-samples/piano-mp3-velocity8/audio'
const pc = { C: 0, 'D#': 3, 'F#': 6, A: 9 }
mkdirSync('public/samples', { recursive: true })
const out = []
for (const f of readdirSync(src)) {
  const m = /^([A-G]#?)(\d)v8\.mp3$/.exec(f)
  if (!m) continue
  const midi = 12 * (Number(m[2]) + 1) + pc[m[1]]
  if (midi < 30 || midi > 99) continue
  copyFileSync(`${src}/${f}`, `public/samples/${midi}.mp3`)
  out.push(midi)
}
console.log(out.sort((a, b) => a - b).join(','))
