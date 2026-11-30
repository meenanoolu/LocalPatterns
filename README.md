# LocalPatterns

Privacy-first health and spending tracker for the #BuildHybridAI 2026 hackathon (Web/Chrome).

**Live demo:** https://local-patterns.web.app
**Demo video:** VIDEO_LINK_HERE
**Repo:** https://github.com/meenanoolu/LocalPatterns

I wanted AI help with my spending and my headaches without handing over the raw numbers or notes. Most apps treat that data as the product. LocalPatterns keeps it in the browser. Gemini Nano finds the patterns on the device, I review them, and only a cleaned summary can reach the cloud, after I agree.

![Overview](docs/screenshots/overview.png)

## Who it's for

People tracking migraines, fatigue or a tight budget who want patterns they can act on, but won't give a health or finance app their raw data, their friends' names, or their bank details.

## How the hybrid works

All AI runs through **Firebase AI Logic** (`firebase/ai`). See [`src/firebase.js`](src/firebase.js) and [`src/App.jsx`](src/App.jsx).

| Step | Firebase AI Logic mode | Where it runs | What it sees |
|------|------------------------|---------------|--------------|
| Quick log ("spent 15 on oat milk latte") | `ONLY_ON_DEVICE` | Gemini Nano in Chrome | Your sentence. Never sent to the cloud. Local rules parse it if Nano is missing. |
| Extract patterns, What-if | `PREFER_ON_DEVICE` | Nano when available, otherwise cloud | Rounded category shares, trend and count. No notes, names or exact amounts. |
| Get insights | `ONLY_IN_CLOUD` with a JSON schema | Gemini in the cloud | Only the pattern text you reviewed, after redaction. |
| Scrub, Why, Red-team | `ONLY_ON_DEVICE` | Gemini Nano | Your pattern text. Nano also looks for names the rules missed. |

### Ask before the cloud
When Nano isn't available, `PREFER_ON_DEVICE` would fall back to the cloud. The app asks first and shows the exact data it will send. You can allow it or use local rules only.

![Consent before cloud fallback](docs/screenshots/consent.png)

### Review and redact before sending
Before anything goes to the cloud, the app removes names, places, merchants, emails, phone numbers and amounts. Words from your private notes, like a friend's name, are always blocked. **Scrub** also hides health terms. The **Privacy diff** shows what stays local and what is sent.

![Redaction before sending](docs/screenshots/redaction.png)

### Insights from the cloud
Cloud insights come back as structured JSON (headline, three insights with actions, questions and a 7-day experiment) and render as cards. You can pin the experiment to the Finance or Health tab.

![Cloud insights](docs/screenshots/insights.png)

## Features

- Finance and Health tabs with a 7-day summary, budget or severity goal, and a weekly chart.
- Logging by typing, voice (Web Speech API), manual form, or pasting bank SMS lines.
- Badges on every AI result showing where it ran (Nano or Cloud), the latency, and "Nano unavailable → Cloud" when the fallback happened.
- **Force cloud (simulate no Nano)** in Settings, to show the fallback on a machine that has Nano.
- Privacy levels for the cloud send: exact shares, ranges (25-50%), or category names only.
- Privacy ledger listing every AI call, where it ran and the bytes sent, with a downloadable proof file.
- Works offline as a PWA: logging and on-device AI keep working, and cloud send is disabled.

## Firebase products used

- **Firebase AI Logic** with the Gemini Developer API, using all three inference modes.
- **App Check** with **Fraud Defense (formerly reCAPTCHA Enterprise)** in production. Debug tokens are used for local development only.
- **Remote Config** delivers the cloud prompt version, shown in the footer.
- **Firebase Hosting** for the live site.

## Built during the hackathon

Built from scratch for #BuildHybridAI 2026. The first commit is from 27 November 2026. Everything in this repo, including the hybrid flow, consent step, redaction, privacy ledger and structured cloud insights, was built during the submission period.

## Run it yourself

1. Create a Firebase project, add a Web app, and enable **AI Logic** (Gemini Developer API) and **App Check**.
2. `cp .env.example .env` and fill in the values. `.env` is git-ignored.
3. App Check:
   - Local development: set `VITE_APPCHECK_DEBUG=true`, run the app, and register the debug token printed in the browser console under App Check > Manage debug tokens.
   - Production: create a Fraud Defense (reCAPTCHA Enterprise) website key that allows your hosting domain, register it in App Check, and set `VITE_RECAPTCHA_ENTERPRISE_SITE_KEY`. A real key overrides the debug flag in production builds.
4. `npm install && npm run dev`
5. Enable Gemini Nano in Chrome: set `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` to Enabled, then restart Chrome.

## Test without Nano

Open any Chrome without Nano, or turn on **Force cloud (simulate no Nano)** in Settings. Extract patterns will ask before using the cloud and then show the "Nano unavailable → Cloud" badge.

## Limits

- Data is stored only in this browser profile (`localStorage`). It is not encrypted.
- Redaction is rule-based, plus a Nano check when Nano is available. It catches common names, places and contact details, but it can't promise to catch everything. Review the privacy diff before sending.
- Not medical or financial advice.

## Deploy

```bash
npm run build
firebase deploy --only hosting
```

## License

MIT. See [LICENSE](LICENSE).
