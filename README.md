# LocalPatterns

Privacy-first personal health and finance logger, built for the #BuildHybridAI 2026 hackathon (Web/Chrome).

**Live demo:** https://local-patterns.web.app

Raw entries stay in your browser (`localStorage`). Gemini Nano, running inside Chrome, turns a coarse aggregate of the log into patterns. You review and edit those patterns, and only then does the app send them to a cloud Gemini model through Firebase AI Logic for general insights.

## How the hybrid works

| Step | Where | Firebase AI Logic mode | Sees |
|------|-------|------------------------|------|
| Quick log | On-device (Gemini Nano) | `ONLY_ON_DEVICE` | Your free-text sentence. Never sent to the cloud. Local rules parse it if Nano is missing. |
| 1. Extract patterns | On-device (Gemini Nano) | `ONLY_ON_DEVICE` | Category groups and rounded shares. No notes, no exact amounts. |
| 1b. Optional fallback | Nano, else cloud | `PREFER_ON_DEVICE` | Same coarse aggregate. Off by default. |
| 2. Insights | Cloud (Gemini) | `ONLY_IN_CLOUD` | Only the pattern text you reviewed, with emails, numbers and amounts redacted. |

- Cloud insights return as structured JSON and render as action cards.
- A privacy ledger lists every AI call, where it ran, and the bytes sent to the cloud.
- Every result shows its `inferenceSource` badge and latency.
- Not medical or financial advice.

## Setup

1. Create a Firebase project, add a Web app, and enable **AI Logic** (Gemini Developer API) and **App Check**.
2. `cp .env.example .env` and fill in the values. `.env` is git-ignored.
3. For local dev set `VITE_APPCHECK_DEBUG=true`, run the app, and register the debug token under App Check > Manage debug tokens. For production set `VITE_RECAPTCHA_V3_SITE_KEY`.
4. Install and run:
   ```bash
   npm install
   npm run dev
   ```
5. Enable Gemini Nano in Chrome: `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` set to Enabled, then restart Chrome.

## Notes

- `localStorage` is not encrypted. Do not store sensitive data you would not want on the device.
- Cloud payload is redacted with regex before it leaves the browser.
- Firebase web API keys are not secret; restrict them by HTTP referrer and enforce App Check.

## Deploy

```bash
npm run build
firebase deploy --only hosting
```
