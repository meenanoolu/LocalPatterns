import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaV3Provider, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, Schema } from "firebase/ai";
import { getRemoteConfig, fetchAndActivate, getValue } from "firebase/remote-config";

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
export let plainCloudModel = null;
export let hybridModel = null;
export let remoteConfig = null;
export let cloudPromptVersion = '1.0';

export const insightSchema = Schema.object({
  properties: {
    headline: Schema.string(),
    insights: Schema.array({
      items: Schema.object({
        properties: { title: Schema.string(), detail: Schema.string(), action: Schema.string() },
      }),
    }),
    questions: Schema.array({ items: Schema.string() }),
    experiment: Schema.string(),
  },
});

if (firebaseConfigured) {
  const app = initializeApp(firebaseConfig);

  // A real key always wins in production builds, even if the debug flag is
  // still set in .env. Debug tokens are for local dev, or when no key exists yet.
  // Fraud Defense (formerly reCAPTCHA Enterprise) is preferred; reCAPTCHA v3 is deprecated.
  const enterpriseKey = env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY;
  const hasKey = Boolean(enterpriseKey || env.VITE_RECAPTCHA_V3_SITE_KEY);
  const useDebug = env.VITE_APPCHECK_DEBUG === 'true' && (env.DEV || !hasKey);
  if (useDebug) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    initializeAppCheck(app, {
      provider: enterpriseKey
        ? new ReCaptchaEnterpriseProvider(enterpriseKey)
        : new ReCaptchaV3Provider(env.VITE_RECAPTCHA_V3_SITE_KEY || 'unused-in-debug'),
      isTokenAutoRefreshEnabled: true,
    });
    appCheckMode = 'debug';
  } else if (enterpriseKey) {
    initializeAppCheck(app, {
      provider: new ReCaptchaEnterpriseProvider(enterpriseKey),
      isTokenAutoRefreshEnabled: true,
    });
    appCheckMode = 'fraud-defense';
  } else if (env.VITE_RECAPTCHA_V3_SITE_KEY) {
    initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(env.VITE_RECAPTCHA_V3_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
    appCheckMode = 'recaptcha';
  }

  const ai = getAI(app, { backend: new GoogleAIBackend() });

  onDeviceModel = getGenerativeModel(ai, { mode: InferenceMode.ONLY_ON_DEVICE });

  const cloudName = env.VITE_CLOUD_MODEL || "gemini-2.5-flash";
  cloudModel = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: cloudName,
      generationConfig: { responseMimeType: "application/json", responseSchema: insightSchema },
    },
  });

  hybridModel = getGenerativeModel(ai, {
    mode: InferenceMode.PREFER_ON_DEVICE,
    inCloudParams: { model: cloudName },
  });

  plainCloudModel = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: cloudName },
  });

  remoteConfig = getRemoteConfig(app);
  remoteConfig.settings = { minimumFetchIntervalMillis: 3600000 };
  remoteConfig.defaultConfig = { cloud_prompt_version: '1.0' };

  fetchAndActivate(remoteConfig).then(() => {
    cloudPromptVersion = getValue(remoteConfig, 'cloud_prompt_version').asString() || '1.0';
  }).catch(() => {
    cloudPromptVersion = '1.0';
  });
}
