import { initializeApp } from "firebase/app";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";

const firebaseConfig = {
  apiKey: "AIzaSyAndFczoENBAkO9FQLYneurXLlfD3Qh7jo",
  authDomain: "local-patterns.firebaseapp.com",
  projectId: "local-patterns",
  storageBucket: "local-patterns.firebasestorage.app",
  messagingSenderId: "213000714572",
  appId: "1:213000714572:web:efc736b64b4d9efc8a37e9",
  measurementId: "G-MH3GHK174T"
};

const app = initializeApp(firebaseConfig);

// App Check — enables debug token printing in local development
if (typeof window !== "undefined") {
  // For local testing: set self.FIREBASE_APPCHECK_DEBUG_TOKEN = true in console, then refresh
  // The debug token will be printed in the console
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider("6Lc_placeholder"), // replace with real key later if needed
    isTokenAutoRefreshEnabled: true
  });
}

export const ai = getAI(app, { backend: new GoogleAIBackend() });

export const onDeviceModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,
});

export const cloudModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_IN_CLOUD,
  inCloudParams: { model: "gemini-2.5-flash" }
});