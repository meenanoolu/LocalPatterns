import { initializeApp } from "firebase/app";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode } from "firebase/ai";

// TODO: Replace with your Firebase config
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
export const ai = getAI(app, { backend: new GoogleAIBackend() });

export const onDeviceModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_ON_DEVICE,
});

export const cloudModel = getGenerativeModel(ai, {
  mode: InferenceMode.ONLY_IN_CLOUD,
  inCloudParams: { model: "gemini-2.5-flash" }
});