# Devpost submission text

Copy each section into the matching Devpost field. Replace VIDEO_LINK_HERE first.

## How judges can test (paste near the top of the description)

**Try it in under a minute:**

- **With Gemini Nano** (Chrome 139+, flag enabled): Log any sentence. The badge shows **On-device · Nano (0 B sent)**.
- **Without Nano** (or to test fallback): Open Settings → turn on **Force cloud (simulate no Nano)**. The app asks for consent and shows the exact payload before anything leaves.
- **Sample data**: Click **Load sample history** so you don’t have to type entries.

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
I track my spending and my headaches. These are two of the most private things on my phone, and I wanted AI help with both without handing over the raw numbers, merchants, or notes. Every app that offered this treated the data as the product.

On-device models change that. Gemini Nano can find patterns in the browser, so the raw log never needs to leave. The cloud model is still better for structured advice, so the question became: how little does the cloud need to see, and can the user check it first?

## What it does
LocalPatterns is a tracker with two tabs, Finance and Health.

1. **Log privately.** Type "spent 15 on oat milk latte" or "headache 7/10", speak it, or paste bank SMS lines. Gemini Nano turns the sentence into an entry on the device. Entries live only in the browser.
2. **Find patterns on the device.** Nano reads rounded category shares and trends (never notes or exact amounts) and writes the patterns it sees.
3. **Review before anything leaves.** You can edit the patterns. The app removes names, places, merchants, emails, phone numbers and amounts, and blocks any word that appears in your private notes, such as a friend's name. Scrub also hides health terms. A side-by-side diff shows exactly what stays local and what would be sent.
4. **Get insights from the cloud.** Only the reviewed text goes to Gemini, which returns structured insights, actions and a 7-day experiment you can pin.

If Nano isn't available, the app asks before using the cloud and shows the exact data first. Every AI result is labeled with where it ran ("Nano" or "Nano unavailable → Cloud") and how long it took. A privacy ledger lists every call and the bytes sent.

## How I used Firebase AI Logic
The app uses all three inference modes, each for a different privacy level:

- **`ONLY_ON_DEVICE`** for the most sensitive work: parsing free-text logs, scrubbing names, explaining patterns, and a local red-team check where Nano looks for quasi-identifiers (names, places, unique combinations) that the rules missed, so nothing sensitive reaches the cloud. This text never leaves the device.
- **`PREFER_ON_DEVICE`** for pattern extraction and What-if questions. On Chrome with Nano, the work stays local. Without Nano, the SDK falls back to the cloud, but only with rounded shares, trend and count, and only after the user agrees.
- **`ONLY_IN_CLOUD`** with a response schema for insights. The cloud model returns typed JSON (headline, insights with actions, questions, experiment) that renders as cards.

I read `inferenceSource` on every response to show where it ran and to count cloud calls and bytes in the ledger. A "Force cloud" setting lets judges see the fallback even on a machine that has Nano.

Other Firebase products:
- **App Check** with **Fraud Defense (formerly reCAPTCHA Enterprise)** protects the AI Logic calls in production. Debug tokens are used only in local development.
- **Remote Config** delivers the cloud prompt version.
- **Firebase Hosting** serves the live site.

## Who it's for
People tracking migraines, fatigue or a tight budget who want patterns they can act on, but won't give a health or finance app their raw data. No account, no bank linking.

## How I built it
React and Vite, the Firebase JS SDK (`firebase/ai`, `firebase/app-check`, `firebase/remote-config`), and Firebase Hosting. Entries are stored in `localStorage`. A service worker keeps logging and on-device AI working offline. Redaction is a local scanner combining pattern rules, a merchant list, words from the user's private notes, and context rules for names ("Priya and I", "met rahul"). When Nano is available, Nano also lists names and places the rules missed.

## Challenges
- **The fallback leaked more than I expected.** My first version sent a category label like "Priya ate at" to the cloud, because the quick-log parser kept the first words of the sentence. I now map every entry to a generic label, clean labels again before any prompt, and ask before the fallback runs.
- **Warning and redaction disagreed.** The leak warning and the Scrub button used different rules, so pressing Scrub didn't always clear the warning. One scanner now does both.
- **Nano isn't everywhere.** Many judges won't have Nano enabled, so the cloud path had to be as clear and honest as the on-device path.
- **App Check in production.** reCAPTCHA v3 is deprecated in the console, so I moved to Fraud Defense and fixed a key that only allowed localhost.

## Accomplishments
- The raw log never leaves the browser, and the user sees exactly what does.
- Each AI call has a visible location, latency and byte count.
- All three Firebase AI Logic inference modes, each chosen for a reason.

## What I learned
Hybrid inference is a privacy design tool, not just a cost saver. Choosing a mode per task (on-device for raw text, hybrid for coarse data, cloud for reviewed text) made the data flow easy to explain and to check.

## What's next
- Health correlations computed on the device ("headaches are worse on poor-sleep days").
- A printable summary to share with a doctor or accountant.
- Receipt photos parsed by Nano's multimodal input.
- Encrypted local storage.

## Built during the hackathon
LocalPatterns was built from scratch during the submission period. The first commit is from 27 November 2026.

## Disclaimer
Not medical or financial advice.
