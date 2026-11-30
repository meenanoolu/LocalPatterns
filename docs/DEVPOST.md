# Devpost submission text

Copy each section into the matching Devpost field. Replace VIDEO_LINK_HERE first.

## How judges can test (paste near the top of the description)

**How to test in 30 seconds:**

- Click **Load story data** / **Load sample history** to populate realistic Finance & Health logs.
- With Gemini Nano enabled: Log any note (e.g., "spent 15 on latte with Priya") and watch the green `On-device · Nano (0 B sent)` badge appear.
- Without Nano (or to test fallback): Toggle **Force cloud** in the header / Settings to trigger the explicit consent modal and inspect the exact scrubbed payload before it leaves your browser.

Live site: https://local-patterns.web.app

---

## Project name
LocalPatterns

## Tagline (short description)
Private AI for your health and spending. Gemini Nano finds patterns on your device, and nothing reaches the cloud until you've reviewed it.

## Platform
Web (Chrome)

## Built with
firebase-ai-logic, gemini-nano, gemini, firebase-app-check, fraud-defense, firebase-remote-config, firebase-hosting, react, vite, javascript, web-speech-api, pwa

## Links
- Live demo: https://local-patterns.web.app
- Code: https://github.com/meenanoolu/LocalPatterns
- Video: VIDEO_LINK_HERE

---

## Inspiration
I track my daily spending and my migraines, and wanted AI to surface patterns in each—without handing my bank SMS logs or symptom notes to a cloud server. Every app that offered this treated the data as the product.

On-device models change that. Gemini Nano can find patterns in the browser, so the raw log never needs to leave. The cloud model is still better for structured advice, so the question became: how little does the cloud need to see, and can the user check it first?

## What it does
LocalPatterns is a tracker with two tabs, Finance and Health.

1. **Log privately.** Type "spent 15 on oat milk latte" or "headache 7/10", speak it, or paste bank SMS lines. Gemini Nano turns the sentence into an entry on the device. Entries live only in the browser.
2. **Find patterns on the device.** Nano reads rounded category shares and trends (never notes or exact amounts) and writes the patterns it sees.
3. **Review before anything leaves.** You can edit the patterns. The app removes names, places, merchants, emails, phone numbers and amounts, and blocks any word that appears in your private notes. A side-by-side privacy diff shows exactly what stays local and what would be sent.
4. **Get insights from the cloud.** Only the reviewed, scrubbed summary reaches Firebase AI Logic in the cloud for structured insights. You see the exact payload, the inference source badge, and a full privacy ledger.

## How I used Firebase AI Logic
```
Raw Log (localStorage)
    → ONLY_ON_DEVICE (Nano parse + PII scrub + local audit)
    → Human Diff Review Gate
    → ONLY_IN_CLOUD (Typed JSON Insights)
```

- `ONLY_ON_DEVICE` for raw text parsing, scrubbing, and red-teaming.
- `PREFER_ON_DEVICE` for pattern extraction (with explicit consent modal on cloud fallback).
- `ONLY_IN_CLOUD` for final structured insights from the reviewed summary only.

App Check (Fraud Defense) protects the cloud path. Remote Config versions the prompt. Every call shows inference source, latency, and bytes sent.

## How I built it
Built with coding agents and Firebase agent skills (compatible with Antigravity, Claude Code, Cursor, and similar tools). React + Vite, Firebase JS SDK (`firebase/ai`, `firebase/app-check`, `firebase/remote-config`), Firebase Hosting. Entries stay in `localStorage`. Service worker for offline PWA support. Local redaction combines regex rules, merchant lists, context-aware name detection, and an optional Nano pass.

## Challenges
- First cloud fallback leaked residual names from quick-log labels — fixed by generic labeling + double scrub + consent gate.
- Redaction rules and leak warnings were out of sync — unified into one scanner.
- Nano availability varies — made the consent and privacy-diff path crystal clear for judges without Nano.
- App Check in production moved to Fraud Defense after reCAPTCHA v3 deprecation.

## Accomplishments
- Raw log never leaves the browser.
- Visible data boundary on every AI call (source + bytes).
- All three Firebase AI Logic modes used for the right reason.
- One-click sample data so judges can test instantly.

## What I learned
Hybrid inference is a privacy design tool. Choosing the mode per task makes the data flow easy to explain and verify.

## What's next
- On-device health correlations.
- Printable doctor/accountant summary.
- Multimodal receipt parsing with Nano.
- Encrypted local storage.

## Built during the hackathon
LocalPatterns was built from scratch during the submission period. The first commit is from 27 November 2026.

## Disclaimer
Not medical or financial advice.
