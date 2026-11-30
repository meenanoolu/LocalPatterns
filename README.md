# LocalPatterns

Privacy-first health and spending tracker for the #BuildHybridAI 2026 hackathon (Web/Chrome).

**Live demo:** https://local-patterns.web.app  
**Demo video:** VIDEO_LINK_HERE  
**Repo:** https://github.com/meenanoolu/LocalPatterns

I track my daily spending and my migraines, and wanted AI to surface patterns in each—without handing my bank SMS logs or symptom notes to a cloud server. Most apps treat that data as the product. LocalPatterns keeps the raw log in the browser. Gemini Nano finds the patterns on the device, you review and redact them, and only a cleaned summary can reach the cloud after you explicitly agree.

![Overview](docs/screenshots/overview.png)
![Consent](docs/screenshots/consent.png)
![Redaction](docs/screenshots/redaction.png)
![Insights](docs/screenshots/insights.png)

## Quick Test Guide for Judges

**How to test in 30 seconds:**

1. Click **Load story data** (or **Load sample history**) to populate realistic Finance & Health logs.
2. With Gemini Nano enabled: Log any note (e.g., "spent 15 on latte with Priya") and watch the green `On-device · Nano (0 B sent)` badge appear.
3. Without Nano (or to test fallback): Toggle **Force cloud** in Settings / header to trigger the explicit consent modal and inspect the exact scrubbed payload before it leaves your browser.

Live site: https://local-patterns.web.app

## Who it's for

People tracking migraines, fatigue or a tight budget who want patterns they can act on, but won't give a health or finance app their raw data, their friends' names, or their bank details. No account, no bank linking.

## How the hybrid works

```
Raw Log (localStorage)
    → ONLY_ON_DEVICE (Nano parse + PII scrub + local audit)
    → Human Diff Review Gate
    → ONLY_IN_CLOUD (Typed JSON Insights)
```

All AI runs through **Firebase AI Logic** (`firebase/ai`).

### Code map
- [`src/firebase.js`](src/firebase.js) — Firebase AI Logic setup, App Check (Fraud Defense), Remote Config, and the three inference modes (`ONLY_ON_DEVICE`, `PREFER_ON_DEVICE`, `ONLY_IN_CLOUD`)
- [`src/App.jsx`](src/App.jsx) — Call sites for the inference modes, consent modal, privacy diff, and ledger
- [`src/patterns.js`](src/patterns.js) — Local pattern detection and quick-log parsing
- Privacy redaction and leak scanning live in the App component (search for `redact` and `LEAK_RE`)

| Step | Firebase AI Logic mode | Where it runs | What it sees |
|------|------------------------|---------------|--------------|
| Quick log ("spent 15 on oat milk latte") | `ONLY_ON_DEVICE` | Gemini Nano in Chrome | Your sentence. Never sent to the cloud. Local rules parse it if Nano is missing. |
| Extract patterns, What-if | `PREFER_ON_DEVICE` | Nano when available, otherwise cloud (with consent) | Rounded category shares, trend and count. No notes, names or exact amounts. |
| Get insights | `ONLY_IN_CLOUD` with a JSON schema | Gemini in the cloud | Only the pattern text you reviewed, after redaction. |
| Scrub, Why, Red-team | `ONLY_ON_DEVICE` | Gemini Nano | Your pattern text. Nano also looks for names the rules missed. |

### Ask before the cloud
When Nano isn't available, `PREFER_ON_DEVICE` falls back to the cloud only after an explicit consent modal that shows the exact scrubbed payload. You can allow it or use local rules only.

## Firebase products used

- **Firebase AI Logic** with the Gemini Developer API, using all three inference modes.
- **App Check** with **Fraud Defense** (formerly reCAPTCHA Enterprise) in production. Debug tokens for local development.
- **Remote Config** delivers the cloud prompt version.
- **Firebase Hosting** for the live site.

## Built during the hackathon

Built from scratch for #BuildHybridAI 2026. The first commit is from 27 November 2026. Everything in this repo—including the hybrid flow, consent step, redaction, privacy ledger, and structured cloud insights—was built during the submission period. Built with coding agents and Firebase agent skills (compatible with Antigravity, Claude, Cursor, etc.).

## Run it yourself

1. Create a Firebase project, add a Web app, and enable **AI Logic** (Gemini Developer API) and **App Check**.
2. `cp .env.example .env` and fill in the values. `.env` is git-ignored.
3. App Check: Production uses Fraud Defense. Local uses debug tokens.
4. `npm install && npm run dev`
5. Enable Gemini Nano in Chrome: `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → Enabled → restart Chrome.

## License

MIT. See [LICENSE](LICENSE).
