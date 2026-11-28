// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyAndFczoENBAkO9FQLYneurXLlfD3Qh7jo",
  authDomain: "local-patterns.firebaseapp.com",
  projectId: "local-patterns",
  storageBucket: "local-patterns.firebasestorage.app",
  messagingSenderId: "213000714572",
  appId: "1:213000714572:web:efc736b64b4d9efc8a37e9",
  measurementId: "G-MH3GHK174T"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);