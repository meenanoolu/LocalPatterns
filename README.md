# LocalPatterns

Privacy-first personal health and finance logger for the #BuildHybridAI 2026 hackathon (Web/Chrome).

**Live demo:** https://local-patterns.web.app  
**Repo:** https://github.com/meenanoolu/LocalPatterns

I wanted AI insights on my spending and health without handing over the raw numbers or notes. Most apps treat that data as the product. LocalPatterns treats it as something that should stay on the device.

Gemini Nano looks at the local history and finds the patterns. I review them. Only a cleaned summary ever leaves the browser. The rest never does.

## Who it’s for

Anyone who wants useful AI on their money or symptoms but won’t give a health or finance app their raw data. People tracking headaches or fatigue, or watching a tight budget, who still want patterns they can act on.

## How the hybrid works

| Step | Where | Firebase AI Logic mode | What it sees |
|------|-------|------------------------|--------------|
| Quick log | On-device (Gemini Nano) | `ONLY_ON_DEVICE` | Your free-text sentence. Never sent to the cloud. Local rules parse it if Nano is missing. |
| Extract patterns | Hybrid | `PREFER_ON_DEVICE` | Coarse category shares and trend. No notes, no exact amounts. Falls back to cloud only when Nano is unavailable. |
| Insights | Cloud | `ONLY_IN_CLOUD` | Only the pattern text you reviewed and scrubbed. |

- Cloud insights return as structured JSON and render as action cards.
- A privacy ledger lists every AI call, where it ran, and the bytes sent.
- Every result shows its inference source badge and latency.
- App Check is enabled. Remote Config controls the cloud prompt version.
- Not medical or financial advice.

## Built during the hackathon

This project was built from scratch for #BuildHybridAI 2026. The hybrid inference flow (on-device extraction with consent-aware fallback, user-controlled redaction, privacy ledger, and structured cloud insights) was implemented during the submission window.

## Setup

1. Create a Firebase project, add a Web app, and enable AI Logic and App Check.
2. `cp .env.example .env` and fill in the values. `.env` is git-ignored.
3. For local dev set `VITE_APPCHECK_DEBUG=true`, run the app, and register the debug token. For production set `VITE_RECAPTCHA_V3_SITE_KEY`.
4. `npm install && npm run dev`
5. Enable Gemini Nano in Chrome: `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` set to Enabled, then restart.

## How to test without Nano

Turn on “Force cloud (simulate no Nano)” in Settings. Pattern extraction will use the cloud and show the “Nano unavailable → Cloud” badge.

## Notes

- Data is stored only in this browser profile (`localStorage`). It is not encrypted.
- Cloud payload is redacted before it leaves the browser.
- Firebase web API keys are not secret; restrict them by HTTP referrer and enforce App Check.

## Deploy

```bash
npm run build
firebase deploy --only hosting
```
