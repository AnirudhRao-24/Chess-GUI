"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { Lock, User as UserIcon } from "lucide-react";
import { ChessComMark } from "@/components/ChessIcons";
import { useApp } from "@/components/AppProvider";
import { COUNTRY_OPTIONS, detectBrowserCountry } from "@/lib/country";
import {
  consumeFirebaseRedirectSignIn,
  isFirebaseConfigured,
  signInWithFirebaseGoogle,
  signInWithUsernamePassword,
  signUpWithUsernamePassword,
  startFirebaseGoogleRedirect,
} from "@/lib/firebase";
import {
  ensureUserProfileFromFirebase,
  isUsernameAvailable,
} from "@/lib/firestore-db";

function AuthFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialMode = searchParams.get("mode") === "register" ? "register" : "login";

  const { user, setUser, refreshUser, logout } = useApp();
  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [country, setCountry] = useState("IN");
  const [countryTouched, setCountryTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  useEffect(() => {
    if (!countryTouched) {
      queueMicrotask(() => setCountry(detectBrowserCountry()));
    }
  }, [countryTouched]);

  // Complete Google Sign-In if returning from mobile/redirect OAuth flow
  useEffect(() => {
    let active = true;
    consumeFirebaseRedirectSignIn()
      .then(async (fbResult) => {
        if (!active || !fbResult) return;
        setGoogleSubmitting(true);
        const profile = await ensureUserProfileFromFirebase(fbResult.firebaseUser, {
          country: detectBrowserCountry(),
        });
        if (active) {
          setUser(profile);
          await refreshUser();
          router.push("/");
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setGoogleSubmitting(false);
      });
    return () => {
      active = false;
    };
  }, [refreshUser, router, setUser]);

  const visibleError = error;

  const [prevUrlMode, setPrevUrlMode] = useState(initialMode);
  if (initialMode !== prevUrlMode) {
    setPrevUrlMode(initialMode);
    setMode(initialMode);
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isFirebaseConfigured()) {
      setError("Firebase is not configured. Check your NEXT_PUBLIC_FIREBASE_* settings.");
      return;
    }

    const cleanUsername = username.trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
      setError("Username must be 3-20 characters (letters, numbers, underscore).");
      return;
    }
    if (mode === "register" && password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      if (mode === "register") {
        const available = await isUsernameAvailable(cleanUsername);
        if (!available) {
          setError("That username is already taken.");
          return;
        }
        const fbUser = await signUpWithUsernamePassword(cleanUsername, password);
        const profile = await ensureUserProfileFromFirebase(fbUser, {
          preferredUsername: cleanUsername,
          displayName: displayName.trim() || cleanUsername,
          country,
        });
        setUser(profile);
        router.push("/");
      } else {
        const fbUser = await signInWithUsernamePassword(cleanUsername, password);
        const profile = await ensureUserProfileFromFirebase(fbUser, {
          preferredUsername: cleanUsername,
        });
        setUser(profile);
        router.push("/");
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || "";
      if (code === "auth/email-already-in-use") {
        setError("That username is already registered.");
      } else if (
        code === "auth/invalid-credential" ||
        code === "auth/wrong-password" ||
        code === "auth/user-not-found"
      ) {
        setError("Invalid username or password.");
      } else if (code === "auth/weak-password") {
        setError("Password must be at least 8 characters.");
      } else if (code === "auth/network-request-failed") {
        setError("Network error. Please check your internet connection.");
      } else {
        setError("Authentication failed. Ensure Email/Password sign-in is enabled in Firebase Authentication.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFirebaseGoogleAuth = async () => {
    setError(null);
    if (!isFirebaseConfigured()) {
      setError(
        "Firebase is not configured yet. Set NEXT_PUBLIC_FIREBASE_API_KEY, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN, and NEXT_PUBLIC_FIREBASE_PROJECT_ID."
      );
      return;
    }

    setGoogleSubmitting(true);
    try {
      const fbResult = await signInWithFirebaseGoogle();
      const profile = await ensureUserProfileFromFirebase(fbResult.firebaseUser, {
        country: detectBrowserCountry(),
      });
      setUser(profile);
      await refreshUser();
      router.push("/");
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || "";
      const message = err instanceof Error ? err.message : "";
      const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";

      if (
        !isNativeAndroid &&
        (code === "auth/popup-blocked" ||
          code === "auth/operation-not-supported-in-this-environment")
      ) {
        try {
          await startFirebaseGoogleRedirect();
          return;
        } catch {
          // fall through to generic message
        }
      }
      if (code === "auth/popup-closed-by-user" || message === "USER_CANCELED") {
        setError("Google sign-in was closed.");
      } else if (code === "auth/unauthorized-domain") {
        setError(
          "This domain is not authorized in Firebase Authentication Settings (add this domain to Authorized domains)."
        );
      } else {
        setError(message || "Google sign-in via Firebase failed. Please try again.");
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto mt-6 sm:mt-12 bg-[#262421] border border-white/10 rounded-xl p-6 sm:p-8 shadow-2xl">
      <div className="flex flex-col items-center text-center mb-6">
        <div className="w-14 h-14 rounded-xl bg-[#2c2b28] border border-white/15 flex items-center justify-center mb-3 shadow-lg">
          <ChessComMark className="w-9 h-9" />
        </div>
        <h1 className="text-2xl font-extrabold text-white">
          {mode === "register" ? "Create your ChessClone Account" : "Welcome Back"}
        </h1>
        <p className="text-sm text-[#bababa] mt-1">
          {mode === "register"
            ? "Track your Elo ratings, save games, and climb the leaderboard."
            : "Sign in to continue playing rated games and reviewing matches."}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-1 p-1 bg-[#21201d] rounded-lg mb-5">
        <button
          type="button"
          onClick={() => {
            setMode("login");
            setError(null);
          }}
          className={`py-2 rounded-md text-sm font-bold transition ${
            mode === "login"
              ? "bg-[#383531] text-white"
              : "text-[#9c9996] hover:text-white"
          }`}
        >
          Log In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode("register");
            setError(null);
          }}
          className={`py-2 rounded-md text-sm font-bold transition ${
            mode === "register"
              ? "bg-[#383531] text-white"
              : "text-[#9c9996] hover:text-white"
          }`}
        >
          Sign Up
        </button>
      </div>

      {visibleError && (
        <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-red-500/15 border border-red-500/40 text-red-300 text-sm font-medium">
          {visibleError}
        </div>
      )}

      {user && (
        <div className="mb-4 px-3.5 py-3 rounded-lg bg-[#81b64c]/15 border border-[#81b64c]/40 flex items-center justify-between gap-2 text-xs">
          <div className="text-white/90 min-w-0">
            Signed in as <strong className="text-white">@{user.username}</strong>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => router.push("/")}
              className="px-2.5 py-1 rounded bg-[#81b64c] text-white font-bold"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="px-2.5 py-1 rounded bg-white/10 hover:bg-red-500/25 text-white font-bold"
            >
              Log Out
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-[#bababa] mb-1.5">
            Username
          </label>
          <div className="relative">
            <UserIcon className="w-4 h-4 text-[#8b8987] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. Grandmaster99"
              className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#21201d] border border-white/10 text-white text-sm focus:outline-none focus:border-[#81b64c]"
            />
          </div>
        </div>

        {mode === "register" && (
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-[#bababa] mb-1.5">
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2.5 rounded-lg bg-[#21201d] border border-white/10 text-white text-sm focus:outline-none focus:border-[#81b64c]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#bababa] mb-1.5">
                Country
              </label>
              <select
                value={country}
                onChange={(e) => {
                  setCountryTouched(true);
                  setCountry(e.target.value);
                }}
                className="w-full px-2.5 py-2.5 rounded-lg bg-[#21201d] border border-white/10 text-white text-sm focus:outline-none focus:border-[#81b64c]"
              >
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code} className="bg-[#262421] text-white">
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-[#bababa] mb-1.5">
            Password
          </label>
          <div className="relative">
            <Lock className="w-4 h-4 text-[#8b8987] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="password"
              required
              minLength={mode === "register" ? 8 : 1}
              maxLength={128}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === "register" ? "Minimum 8 characters" : "••••••••"}
              className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#21201d] border border-white/10 text-white text-sm focus:outline-none focus:border-[#81b64c]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="chess-btn-green w-full py-3 rounded-lg text-base disabled:opacity-60"
        >
          {submitting
            ? "Please wait..."
            : mode === "register"
              ? "Create Free Account"
              : "Log In"}
        </button>
      </form>

      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center">
          <div className="w-full border-t border-white/10" />
        </div>
        <div className="relative flex justify-center text-[11px] font-bold uppercase tracking-wider">
          <span className="bg-[#262421] px-3 text-white/45">OR</span>
        </div>
      </div>

      <button
        type="button"
        onClick={handleFirebaseGoogleAuth}
        disabled={googleSubmitting || submitting}
        className="w-full py-2.5 px-4 rounded-lg bg-white hover:bg-neutral-100 text-[#1f1f1f] font-bold text-sm flex items-center justify-center gap-2.5 shadow transition disabled:opacity-60 cursor-pointer"
      >
        <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
          />
          <path
            fill="#34A853"
            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
          />
          <path
            fill="#FBBC05"
            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
          />
          <path
            fill="#EA4335"
            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
          />
        </svg>
        <span>
          {googleSubmitting
            ? "Connecting to Google..."
            : mode === "register"
              ? "Sign up with Google"
              : "Log in with Google"}
        </span>
      </button>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-md mx-auto mt-12 h-96 rounded-xl bg-[#262421] animate-pulse" />
      }
    >
      <AuthFormInner />
    </Suspense>
  );
}
