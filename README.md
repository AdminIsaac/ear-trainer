# Ear Trainer

Ear training for keyboard players. So far: naming intervals, singing a named interval, and singing two notes back.

    npm install
    npm run build
    npm run preview      # then open http://localhost:4173

- `npm run dev`: live-reloading version while changing code (no offline support)
- `npm test`: music, learning and storage logic
- `npm run test:e2e`: browser tests (first run: `npx playwright install chromium webkit`)

Playwright's WebKit on Windows has no Web Audio, so real Safari sound must be checked on a device.
The microphone, installing and offline use need `localhost` or an `https` address.

Piano: Salamander Grand Piano V3 by Alexander Holm, CC BY 3.0, via `@audio-samples/piano-mp3-velocity8`.

Live app: https://adminisaac.github.io/ear-trainer/ (every push to `main` is tested and deployed)
