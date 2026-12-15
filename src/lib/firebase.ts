import { Capacitor, registerPlugin } from "@capacitor/core";
import { FirebaseApp, getApps, initializeApp } from "firebase/app";
import {
  Auth,
  GoogleAuthProvider,
  User as FirebaseUser,
  createUserWithEmailAndPassword,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from "firebase/auth";

interface NativeGoogleAuthPlugin {
  signIn(): Promise<{
    idToken: string;
    email?: string;
    displayName?: string;
    photoUrl?: string;
  }>;
  signOut(): Promise<void>;
}

const NativeGoogleAuth = registerPlugin<NativeGoogleAuthPlugin>("NativeGoogleAuth");
import {
  Firestore,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";

export interface FirebasePublicConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

export function getFirebasePublicConfig(): FirebasePublicConfig | null {
  const apiKey = (process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "").trim();
  const authDomain = (process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "").trim();
  const projectId = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "").trim();
  const storageBucket = (process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "").trim();
  const messagingSenderId = (process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "").trim();
  const appId = (process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "").trim();

  if (!apiKey || !authDomain || !projectId) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    ...(storageBucket ? { storageBucket } : {}),
    ...(messagingSenderId ? { messagingSenderId } : {}),
    ...(appId ? { appId } : {}),
  };
}

export function isFirebaseConfigured(): boolean {
  return getFirebasePublicConfig() !== null;
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;

export function getFirebaseApp(): FirebaseApp {
  const config = getFirebasePublicConfig();
  if (!config) {
    throw new Error("FIREBASE_NOT_CONFIGURED");
  }
  if (!cachedApp) {
    cachedApp = getApps().length > 0 ? getApps()[0] : initializeApp(config);
  }
  return cachedApp;
}

export function getFirebaseAuth(): Auth {
  const app = getFirebaseApp();
  if (!cachedAuth) {
    cachedAuth = getAuth(app);
  }
  return cachedAuth;
}

/**
 * Initializes Cloud Firestore with offline IndexedDB persistence for seamless mobile/APK play.
 */
export function getFirebaseDb(): Firestore {
  const app = getFirebaseApp();
  if (!cachedDb) {
    try {
      cachedDb =
        typeof window !== "undefined"
          ? initializeFirestore(app, {
              localCache: persistentLocalCache({
                tabManager: persistentMultipleTabManager(),
              }),
            })
          : getFirestore(app);
    } catch {
      cachedDb = getFirestore(app);
    }
  }
  return cachedDb;
}

export function usernameToSyntheticEmail(username: string): string {
  const clean = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
  return `${clean}@users.chessclone.app`;
}

export async function signUpWithUsernamePassword(
  username: string,
  password: string
): Promise<FirebaseUser> {
  const auth = getFirebaseAuth();
  const cred = await createUserWithEmailAndPassword(
    auth,
    usernameToSyntheticEmail(username),
    password
  );
  return cred.user;
}

export async function signInWithUsernamePassword(
  username: string,
  password: string
): Promise<FirebaseUser> {
  const auth = getFirebaseAuth();
  const cred = await signInWithEmailAndPassword(
    auth,
    usernameToSyntheticEmail(username),
    password
  );
  return cred.user;
}

export async function signInWithFirebaseGoogle(): Promise<{
  firebaseUser: FirebaseUser;
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}> {
  const auth = getFirebaseAuth();

  if (typeof window !== "undefined" && Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
    const nativeRes = await NativeGoogleAuth.signIn();
    if (!nativeRes?.idToken) {
      throw new Error("Google sign-in did not return an ID token.");
    }
    const credential = GoogleAuthProvider.credential(nativeRes.idToken);
    const result = await signInWithCredential(auth, credential);
    return {
      firebaseUser: result.user,
      uid: result.user.uid,
      email: result.user.email || nativeRes.email || null,
      displayName: result.user.displayName || nativeRes.displayName || null,
      photoURL: result.user.photoURL || nativeRes.photoUrl || null,
    };
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });

  const result = await signInWithPopup(auth, provider);
  return {
    firebaseUser: result.user,
    uid: result.user.uid,
    email: result.user.email,
    displayName: result.user.displayName,
    photoURL: result.user.photoURL,
  };
}

export async function startFirebaseGoogleRedirect(): Promise<void> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await signInWithRedirect(auth, provider);
}

export async function consumeFirebaseRedirectSignIn(): Promise<{
  firebaseUser: FirebaseUser;
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
} | null> {
  if (!isFirebaseConfigured() || typeof window === "undefined") return null;
  try {
    const result = await getRedirectResult(getFirebaseAuth());
    if (!result?.user) return null;
    return {
      firebaseUser: result.user,
      uid: result.user.uid,
      email: result.user.email,
      displayName: result.user.displayName,
      photoURL: result.user.photoURL,
    };
  } catch {
    return null;
  }
}

export function subscribeFirebaseAuthState(
  callback: (user: FirebaseUser | null) => void
): () => void {
  if (!isFirebaseConfigured()) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(getFirebaseAuth(), callback);
}

/**
 * Waits until Firebase Auth has finished restoring persistence so Firestore
 * writes never run before request.auth is populated.
 */
export async function waitForFirebaseAuthUser(): Promise<FirebaseUser | null> {
  if (!isFirebaseConfigured()) return null;
  const auth = getFirebaseAuth();
  if (typeof auth.authStateReady === "function") {
    await auth.authStateReady();
  }
  return auth.currentUser;
}

export async function signOutFirebaseIfActive(): Promise<void> {
  if (typeof window !== "undefined" && Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android") {
    try {
      await NativeGoogleAuth.signOut();
    } catch {
      // ignore native Google sign-out errors
    }
  }
  if (!isFirebaseConfigured()) return;
  try {
    await signOut(getFirebaseAuth());
  } catch {
    // ignore signout errors
  }
}
