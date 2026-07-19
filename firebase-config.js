import { getApp, getApps, initializeApp } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.15.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDUxtc1QBtLzc5e5t4sNHW0f2HMdUV6aVY",
  authDomain: "series-tracker-d030d.firebaseapp.com",
  projectId: "series-tracker-d030d",
  storageBucket: "series-tracker-d030d.firebasestorage.app",
  messagingSenderId: "867276705690",
  appId: "1:867276705690:web:0cfa1beff9d9d951d93423",
  measurementId: "G-TVTM7HYHDD",
};

const firebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);
const googleProvider = new GoogleAuthProvider();

auth.useDeviceLanguage();
googleProvider.setCustomParameters({ prompt: "select_account" });

export { auth, db, firebaseApp, googleProvider };
