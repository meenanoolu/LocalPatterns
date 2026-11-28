import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, Schema } from "firebase/ai";

// Config comes from build-time env vars (see .env.example). Firebase web config values are
// identifiers, not secrets, but keeping them out of source lets each deploy use its own
// restricted key. Access is actually enforced by the API key restrictions + App Check.
const env = import.meta.env;

const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID,
};

export const firebaseConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId && firebaseConfig.appId);

export let appCheckMode = 'off';
export let onDeviceModel = null;
export let cloudModel = null;
export let hybridModel = null;

// Structured output for the cloud step so the UI can render cards instead of a text blob.
export const insightSchema = Schema.object({
  properties: {
    headline: Schema.string(),
    insights: Schema.array({
      items: Schema.object({
        properties: { title: Schema.string(), detail: Schema.string(), action: Schema.string() },
      }),
    }),
    questions: Schema.array({ items: Schema.string() }),
  },
});

if (firebaseConfigured) {
  const app = initializeApp(firebaseConfig);

  if (env.VITE_APPCHECK_DEBUG === 'true') {
    // Prints a debug token to the console; register it under App Check > Manage debug tokens.
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(env.VITE_RECAPTCHA_V3_SITE_KEY || 'unused-in-debug'),
      isTokenAutoRefreshEnabled: true,
    });
    appCheckMode = 'debug';
  } else if (env.VITE_RECAPTCHA_V3_SITE_KEY) {
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(env.VITE_RECAPTCHA_V3_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
    appCheckMode = 'recaptcha';
  }

  const ai = getAI(app, { backend: new GoogleAIBackend() });

  // Step 1: raw-log digest never leaves the browser. ONLY_ON_DEVICE guarantees no cloud fallback.
  onDeviceModel = getGenerativeModel(ai, { mode: InferenceMode.ONLY_ON_DEVICE });

  // Step 2: only the user-reviewed, anonymized patterns go to the cloud model.
  const cloudName = env.VITE_CLOUD_MODEL || "gemini-2.5-flash";
  cloudModel = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: cloudName,
      generationConfig: { responseMimeType: "application/json", responseSchema: insightSchema },
    },
  });

  // Opt-in only: the same coarse aggregate as step 1, but allowed to fall back to the cloud when
  // Gemini Nano is missing. This is the SDK's hybrid mode; the user must switch it on.
  hybridModel = getGenerativeModel(ai, {
    mode: InferenceMode.PREFER_ON_DEVICE,
    inCloudParams: { model: cloudName },
  });
}
