# LocalPatterns

Privacy-first personal health and finance logger, built for the #BuildHybridAI 2026 hackathon (Web/Chrome).

Raw entries stay in your browser (`localStorage`). Gemini Nano, running inside Chrome, turns a coarse aggregate of the log into patterns. You review and edit those patterns, and only then does the app send them to a cloud Gemini model through Firebase AI Logic for general insights.

## How the hybrid works

| Step | Where | Firebase AI Logic mode | Sees |
|------|-------|------------------------|------|
| 1. Extract patterns | On-device (Gemini Nano) | `ONLY_ON_DEVICE` | Category groups and rounded shares. No notes, no exact amounts, no free-text names. |
| 2. Insights | Cloud (Gemini) | `ONLY_IN_CLOUD` | Only the pattern text you reviewed, with emails, numbers and amounts redacted. |

| Quick log | On-device (Gemini Nano) | `ONLY_ON_DEVICE` | Your free-text sentence, e.g. "spent 42 on coffee with Sam". Never sent to the cloud. Local rules parse it if Nano is missing. |
| 1b. Optional fallback | Nano, else cloud | `PREFER_ON_DEVICE` | Same coarse aggregate as step 1. Off by default; you switch it on. |

- Cloud insights come back as structured JSON (`responseSchema`) and render as action cards plus questions for a doctor or advisor.
- A privacy ledger lists every AI call, where it ran, and the bytes sent to the cloud.
- Step 1 never falls back to the cloud. If Nano is unavailable, deterministic local rules produce the patterns instead, so the app works in any browser and offline.
- Every result shows its `inferenceSource` badge and latency. Step 2 shows the exact payload and byte size before you send.
- Installable PWA with an offline service worker. Export or delete all data at any time.

## What was built during the submission period

LocalPatterns existed before the hackathon as a basic logger with a two-step flow. New work: free-text quick log parsed by Nano, opt-in `PREFER_ON_DEVICE` fallback, schema-constrained cloud insights rendered as cards, a 7-day chart, and the privacy ledger.

## Setup

1. Create a Firebase project, add a Web app, and enable **AI Logic** (Gemini Developer API) and **App Check**.
2. `cp .env.example .env` and fill in the values. `.env` is git-ignored.
3. For local dev set `VITE_APPCHECK_DEBUG=true`, run the app, and register the debug token printed in the console under App Check > Manage debug tokens. For production set `VITE_RECAPTCHA_V3_SITE_KEY`.
4. Install and run:
   ```bash
   npm install
   npm run dev
   ```
5. Enable Gemini Nano in Chrome 139+ desktop: `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` set to Enabled, restart Chrome.

## API key hygiene

Firebase web API keys identify your project and ship to every browser, so they are not secret in the usual sense. Restrict them so a scraped key is useless:

- In Google Cloud Console > APIs & Services > Credentials, restrict the key to your site's HTTP referrers (including `localhost` for dev) and to the APIs you use.
- Enforce App Check on AI Logic so requests need a valid attestation.
- Keep values in `.env` (never committed) and rotate the key if it was ever committed.

## Deploy

```bash
npm run build
firebase deploy --only hosting
```
