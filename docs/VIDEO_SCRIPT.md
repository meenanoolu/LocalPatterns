# Demo video script (under 3 minutes)

Target length: about 2:45. Read the "Say" lines; do the "Show" actions.

## Before recording
1. Use Chrome with **Nano ready**. Open the site once and click **Extract patterns** to warm Nano up, so it isn't slow on camera.
2. In Settings, set **Force cloud** off. Click **Reset demo** so the sample data is fresh.
3. Make sure the consent prompt will show: in DevTools Console run `localStorage.removeItem('localpatterns-cloud-consent')`, then reload.
5. Zoom the browser to 110-125% so text is readable. Close other tabs and notifications.
6. Upload to YouTube as **Public**, in English, and turn on captions (auto-captions are fine, but check them).

---

## 0:00–0:15 · Problem
**Show:** Overview page.
**Say:** "I wanted AI to help with my spending and my headaches. But every app that offers this wants my raw data: amounts, merchants, symptoms, who I was with. LocalPatterns keeps all of that in the browser."

## 0:15–0:40 · Log on the device
**Show:** Finance tab. Type `spent 15 on oat milk latte`, click Add. Point at "$15 · Coffee" and the "On-device" badge with the time.
**Say:** "I log in plain English. Gemini Nano, running in Chrome through Firebase AI Logic with ONLY_ON_DEVICE, turns it into an entry. This sentence never leaves my laptop."

## 0:40–1:05 · Patterns on the device
**Show:** Click **Extract patterns**. Point at the green **Nano** badge and the time.
**Say:** "Next, Nano finds patterns. It only sees rounded category shares and a trend, never notes or exact amounts. This uses PREFER_ON_DEVICE, so on my machine it stays local."

## 1:05–1:35 · Fallback with consent
**Show:** Open Settings and turn on **Force cloud (simulate no Nano)**. Click **Extract patterns**. Show the purple consent card with the JSON. Click **Allow cloud**. Point at "Nano unavailable → Cloud".
**Say:** "Many people don't have Nano yet. Then the SDK falls back to the cloud, but the app asks first and shows the exact data it would send. No amounts, notes or names. After I allow it, the badge shows the fallback."

## 1:35–2:05 · Review and scrub
**Show:** In the review box, type: `Priya and I ate at McDonalds near Koramangala; she emailed priya@gmail.com about $42.` Point at the warning, then at **Sent to cloud** showing `[name]`, `[merchant]`, `[email]`, `[amount]`. Click **Scrub**.
**Say:** "Before anything goes to the cloud, I can edit the summary. If I add something personal, the app flags it. Names, places, merchants, emails and amounts are removed, and the diff shows exactly what would be sent. Scrub also hides health terms."

## 2:05–2:30 · Cloud insights
**Show:** Replace the text with a clean pattern, click **Get insights**. Scroll through the cards. Click **Pin 7-day experiment**.
**Say:** "Only the reviewed text goes to Gemini in the cloud, with ONLY_IN_CLOUD and a JSON schema. I get insights, actions and a seven-day experiment I can pin."

## 2:30–2:45 · Proof and close
**Show:** Scroll to the **Privacy** card: "0 raw entries sent · N cloud calls · N B" and the ledger rows. Optionally show the Health tab for one second.
**Say:** "Every AI call is in this ledger, with where it ran and how many bytes left. Zero raw entries sent. LocalPatterns: hybrid AI where the private parts stay private. Built with Firebase AI Logic, App Check with Fraud Defense, and Remote Config."

---

## If something goes wrong while recording
- Nano is slow: wait, then cut the pause in editing.
- Consent card doesn't appear: you already allowed the cloud. Run `localStorage.removeItem('localpatterns-cloud-consent')` in the console and reload.
- Insights fail: check you're online and try again.
