# LocalPatterns

Privacy-first personal health and finance logger.

Raw entries stay only in your browser (localStorage). On-device Gemini Nano extracts anonymized patterns. Only those patterns are sent to the cloud for deeper insights via Firebase AI Logic.

## Setup

1. Create a Firebase project and enable AI Logic + App Check
2. Paste your config into `src/firebase.js`
3. ```bash
   npm install
   npm run dev
   ```
4. Enable Gemini Nano: `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input` → Enabled → restart Chrome

## Deploy

```bash
npm run build
firebase deploy --only hosting
```

## How the hybrid works

- **ONLY_ON_DEVICE**: pattern extraction from your private log
- **ONLY_IN_CLOUD**: insights generated only from the anonymized patterns
- `inferenceSource` is shown on every result