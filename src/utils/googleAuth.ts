import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  browserPopupRedirectResolver,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { AppUser } from '../types';

// Initialize Firebase App instance singleton
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);

export const REQUIRED_SHEETS_SCOPE =
  'https://www.googleapis.com/auth/spreadsheets';
export const REQUIRED_CALENDAR_EVENTS_SCOPE =
  'https://www.googleapis.com/auth/calendar.events';
export const REQUIRED_CALENDAR_LIST_SCOPE =
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly';

// Unified scopes for Google Calendar, Google Sheets, & user profile
export const WORKSPACE_SCOPES = [
  REQUIRED_CALENDAR_EVENTS_SCOPE,
  REQUIRED_CALENDAR_LIST_SCOPE,
  REQUIRED_SHEETS_SCOPE,
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

export const SPREADSHEET_SCOPES = WORKSPACE_SCOPES;

function buildGoogleProvider(forceConsent = false): GoogleAuthProvider {
  const p = new GoogleAuthProvider();
  WORKSPACE_SCOPES.forEach((scope) => p.addScope(scope));
  p.setCustomParameters({
    prompt: forceConsent ? 'select_account consent' : 'select_account',
    include_granted_scopes: 'true',
  });
  return p;
}

export const OAUTH_CONFIG_INFO = {
  projectId: firebaseConfig.projectId,
  authDomain: firebaseConfig.authDomain,
  clientId: firebaseConfig.oAuthClientId,
};

// Clear any legacy localStorage-persisted tokens (tokens must stay in-memory only)
const LEGACY_SESSION_KEYS = [
  'gpf_google_auth_user_v2',
  'gpf_google_auth_token_v2',
  'gpf_google_auth_expires_at_v2',
  'gpf_google_auth_linked_v2',
];

function clearLegacyLocalStorageSession(): void {
  if (typeof window === 'undefined') return;
  try {
    LEGACY_SESSION_KEYS.forEach((k) => localStorage.removeItem(k));
  } catch {}
}

if (typeof window !== 'undefined') {
  clearLegacyLocalStorageSession();
}

// In-memory auth cache (access tokens are never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let tokenExpiresAt = 0;
let cachedAppUser: AppUser | null = null;
let isSigningIn = false;

let authStateListeners: Array<
  (user: AppUser | null, token: string | null) => void
> = [];

export function notifyAuthListeners(
  user: AppUser | null,
  token: string | null,
  expiresInSeconds?: number
) {
  cachedAppUser = user;
  cachedAccessToken = token;
  tokenExpiresAt =
    user && token ? Date.now() + (expiresInSeconds || 3600) * 1000 : 0;

  authStateListeners.forEach((fn) => fn(user, token));
}

/**
 * Checks if the in-memory cached access token is valid and not expired
 */
export function isAccessTokenValid(): boolean {
  if (!cachedAccessToken) return false;
  if (!tokenExpiresAt) return true;
  return Date.now() < tokenExpiresAt - 30000;
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getFullBrowserTabUrl(tab?: string): string {
  if (typeof window === 'undefined') return '#';
  try {
    const url = new URL(window.location.href);
    if (tab) {
      url.searchParams.set('tab', tab);
    }
    return url.toString();
  } catch {
    return window.location.href;
  }
}

export function isGisLoaded(): boolean {
  if (typeof window === 'undefined') return false;
  const g = (window as unknown as { google?: any }).google;
  return Boolean(g?.accounts?.oauth2?.initTokenClient);
}

/**
 * Verifies via Google's tokeninfo endpoint whether the OAuth token actually
 * carries Google Sheets read/write permission.
 */
export async function verifyTokenHasSheetsScope(
  token: string
): Promise<{ checked: boolean; hasSheetsScope: boolean; grantedScopes: string[] }> {
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`
    );
    if (!res.ok) {
      return { checked: false, hasSheetsScope: true, grantedScopes: [] };
    }
    const data = await res.json();
    const grantedScopes = String(data.scope || '')
      .split(/\s+/)
      .filter(Boolean);
    const hasSheetsScope =
      grantedScopes.includes(REQUIRED_SHEETS_SCOPE) ||
      grantedScopes.includes('https://www.googleapis.com/auth/drive');
    return { checked: true, hasSheetsScope, grantedScopes };
  } catch {
    return { checked: false, hasSheetsScope: true, grantedScopes: [] };
  }
}

/**
 * Fetch Google User Profile using standard OAuth userinfo endpoint
 */
export async function fetchGoogleUserProfile(
  token: string,
  throwOnFailure = false
): Promise<AppUser> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      const data = await res.json();
      return {
        uid: data.sub || `google-${Date.now()}`,
        email: data.email || null,
        displayName: data.name || data.email || 'Google User',
        photoURL: data.picture || null,
      };
    }
    if (throwOnFailure) {
      throw new Error(`Token rejected by Google (${res.status})`);
    }
  } catch (e: any) {
    if (throwOnFailure) throw e;
    console.warn('Failed to fetch userinfo from Google API:', e);
  }

  return {
    uid: `google-${Date.now()}`,
    email: null,
    displayName: 'Google Workspace User',
    photoURL: null,
  };
}

/**
 * Initialize auth listener on application startup.
 */
export const initAuth = (
  onAuthSuccess?: (user: AppUser, token: string | null) => void,
  onAuthFailure?: () => void
) => {
  const listener = (user: AppUser | null, token: string | null) => {
    if (user) {
      if (onAuthSuccess) onAuthSuccess(user, token);
    } else {
      if (onAuthFailure) onAuthFailure();
    }
  };
  authStateListeners.push(listener);

  // Immediately notify if an active in-memory session exists
  if (cachedAppUser) {
    listener(cachedAppUser, isAccessTokenValid() ? cachedAccessToken : null);
  }

  // Sync with Firebase Auth state and keep account connected across reloads until Disconnect
  const fbUnsub = onAuthStateChanged(auth, (fbUser) => {
    if (isSigningIn) return;
    if (fbUser) {
      const appUser: AppUser = {
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        photoURL: fbUser.photoURL,
      };
      const validToken = isAccessTokenValid() ? cachedAccessToken : null;
      notifyAuthListeners(appUser, validToken);
    } else if (!cachedAccessToken) {
      cachedAppUser = null;
      tokenExpiresAt = 0;
      if (onAuthFailure) onAuthFailure();
    }
  });

  return () => {
    authStateListeners = authStateListeners.filter((l) => l !== listener);
    fbUnsub();
  };
};

export interface AuthTriggerError extends Error {
  code?: string;
}

function createAuthError(message: string, code?: string): AuthTriggerError {
  const err = new Error(message) as AuthTriggerError;
  err.code = code;
  return err;
}

/**
 * Primary Google Sign-In Trigger (Firebase Auth Popup)
 * Called synchronously in click handler to satisfy Chrome popup blockers.
 */
export function triggerGoogleSignIn(
  onSuccess: (user: AppUser, token: string) => void,
  onError: (err: AuthTriggerError) => void,
  forceConsent = false
) {
  isSigningIn = true;
  const activeProvider = buildGoogleProvider(forceConsent);

  signInWithPopup(auth, activeProvider, browserPopupRedirectResolver)
    .then(async (result) => {
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw createAuthError(
          'Google sign-in completed, but no Google Sheets access token was returned. Please grant Google Sheets permission when prompted and try again.',
          'auth/missing-access-token'
        );
      }

      const token = credential.accessToken;
      const appUser: AppUser = {
        uid: result.user.uid,
        email: result.user.email,
        displayName: result.user.displayName,
        photoURL: result.user.photoURL,
      };
      notifyAuthListeners(appUser, token, 3600);
      onSuccess(appUser, token);
    })
    .catch((error: any) => {
      console.error('Firebase Google Sign-In Error:', error);
      const code: string | undefined = error?.code;
      const hostname =
        typeof window !== 'undefined' ? window.location.hostname : 'this domain';

      if (code === 'auth/insufficient-scopes') {
        onError(error);
      } else if (code === 'auth/unauthorized-domain') {
        onError(
          createAuthError(
            `This deployed domain ("${hostname}") is not yet listed in Firebase Authorized Domains (auth/unauthorized-domain). Add "${hostname}" in Firebase Console → Authentication → Settings → Authorized domains, then click Retry below.`,
            code
          )
        );
      } else if (code === 'auth/popup-blocked') {
        onError(
          createAuthError(
            'Chrome blocked the Google sign-in popup (auth/popup-blocked). Allow popups for this site in the address bar and click Retry Connect Google Account, or open in a full browser tab.',
            code
          )
        );
      } else if (
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/internal-error' ||
        code === 'auth/web-storage-unsupported'
      ) {
        onError(
          createAuthError(
            `The Google sign-in window closed before completing (${code}). In Chrome, third-party cookie restrictions inside an embedded preview iframe can block Firebase's sign-in handshake. Click "Open App in Full Browser Tab to Sign In" below, or allow third-party cookies for firebaseapp.com and accounts.google.com.`,
            code
          )
        );
      } else if (code === 'auth/cancelled-popup-request') {
        onError(
          createAuthError(
            'Another sign-in window was already open (auth/cancelled-popup-request). Please close any open Google sign-in tabs/popups and try again.',
            code
          )
        );
      } else if (code === 'auth/operation-not-allowed') {
        onError(
          createAuthError(
            'Google Sign-In is not enabled in Firebase Authentication (auth/operation-not-allowed). Enable the Google provider in Firebase Console Authentication → Sign-in method.',
            code
          )
        );
      } else {
        onError(
          createAuthError(
            error?.message || 'Failed to authenticate with Google.',
            code
          )
        );
      }
    })
    .finally(() => {
      isSigningIn = false;
    });
}

/**
 * Direct Google Identity Services (GIS) OAuth 2.0 Token Popup + Firebase signInWithCredential.
 * Bypasses Firebase's cross-origin firebaseapp.com/__/auth/iframe handshake so Google Sign-In
 * can succeed even when Chrome restricts third-party cookies in iframes or strict profiles.
 * Must be called synchronously inside a user click handler.
 */
export function triggerDirectGisSignIn(
  onSuccess: (user: AppUser, token: string) => void,
  onError: (err: AuthTriggerError) => void,
  forceConsent = false
) {
  const g =
    typeof window !== 'undefined'
      ? (window as unknown as { google?: any }).google
      : undefined;

  if (!g?.accounts?.oauth2?.initTokenClient) {
    onError(
      createAuthError(
        'Google Identity Services script is still loading or blocked by network rules. Try again in a moment or click "Open App in Full Browser Tab to Sign In".',
        'auth/gis-not-loaded'
      )
    );
    return;
  }

  if (!firebaseConfig.oAuthClientId) {
    onError(
      createAuthError(
        'OAuth Client ID is missing in Firebase configuration.',
        'auth/missing-client-id'
      )
    );
    return;
  }

  isSigningIn = true;

  try {
    const tokenClient = g.accounts.oauth2.initTokenClient({
      client_id: firebaseConfig.oAuthClientId,
      scope: SPREADSHEET_SCOPES.join(' '),
      prompt: forceConsent ? 'select_account consent' : 'select_account',
      callback: async (resp: {
        access_token?: string;
        expires_in?: number | string;
        error?: string;
        error_description?: string;
      }) => {
        try {
          if (resp.error || !resp.access_token) {
            throw createAuthError(
              resp.error_description ||
                `Google authorization failed (${resp.error || 'no_token'}).`,
              resp.error || 'auth/gis-error'
            );
          }

          const token = resp.access_token;
          let appUser: AppUser | null = null;
          try {
            const cred = GoogleAuthProvider.credential(null, token);
            const fbRes = await signInWithCredential(auth, cred);
            appUser = {
              uid: fbRes.user.uid,
              email: fbRes.user.email,
              displayName: fbRes.user.displayName,
              photoURL: fbRes.user.photoURL,
            };
          } catch (fbErr) {
            console.warn(
              'Direct GIS obtained Google Sheets token, Firebase credential link fallback:',
              fbErr
            );
            appUser = await fetchGoogleUserProfile(token, false);
          }

          const expiresSec = Number(resp.expires_in) || 3600;
          notifyAuthListeners(appUser, token, expiresSec);
          onSuccess(appUser, token);
        } catch (err: any) {
          onError(
            err instanceof Error
              ? (err as AuthTriggerError)
              : createAuthError(String(err), 'auth/gis-callback-error')
          );
        } finally {
          isSigningIn = false;
        }
      },
      error_callback: (err: { type?: string; message?: string }) => {
        isSigningIn = false;
        const type = err?.type || 'unknown';
        if (type === 'popup_failed_to_open') {
          onError(
            createAuthError(
              'Browser blocked the Google OAuth popup. Allow popups for this site or open the app in a full browser tab.',
              'auth/popup-blocked'
            )
          );
        } else if (type === 'popup_closed') {
          onError(
            createAuthError(
              'The direct Google OAuth window closed before completing. If you saw an origin error or cookie block, click "Open App in Full Browser Tab to Sign In" below.',
              'auth/gis-popup-closed'
            )
          );
        } else {
          onError(
            createAuthError(
              err?.message || `Direct Google OAuth error (${type}).`,
              `auth/gis-${type}`
            )
          );
        }
      },
    });

    tokenClient.requestAccessToken();
  } catch (err: any) {
    isSigningIn = false;
    onError(
      createAuthError(
        err?.message || 'Unable to launch Direct Google OAuth.',
        'auth/gis-init-failed'
      )
    );
  }
}

/**
 * Single-step Google Account Linker:
 * - Inside an embedded iframe where Google Identity Services is ready, uses Direct GIS OAuth
 *   immediately on the first click to avoid Chrome's Firebase iframe third-party cookie failure.
 * - Outside an iframe (full browser tab) or when GIS is unavailable, uses single-step Firebase popup.
 */
export function triggerSingleStepGoogleLink(
  onSuccess: (user: AppUser, token: string) => void,
  onError: (err: AuthTriggerError) => void,
  forceConsent = false
) {
  if (isRunningInIframe() && isGisLoaded()) {
    triggerDirectGisSignIn(onSuccess, onError, forceConsent);
    return;
  }
  triggerGoogleSignIn(onSuccess, onError, forceConsent);
}

/**
 * Allows entering a valid Google OAuth Access Token manually (e.g. from gcloud or OAuth Playground)
 */
export async function setManualAccessToken(token: string): Promise<AppUser> {
  const clean = token.trim();
  if (!clean) throw new Error('Token cannot be empty');

  const scopeCheck = await verifyTokenHasSheetsScope(clean);
  if (scopeCheck.checked && !scopeCheck.hasSheetsScope) {
    throw createAuthError(
      'This access token does not include Google Sheets permission (https://www.googleapis.com/auth/spreadsheets). Please generate a token with the Google Sheets scope and try again.',
      'auth/insufficient-scopes'
    );
  }

  let user: AppUser | null = null;
  try {
    const cred = GoogleAuthProvider.credential(null, clean);
    const fbRes = await signInWithCredential(auth, cred);
    user = {
      uid: fbRes.user.uid,
      email: fbRes.user.email,
      displayName: fbRes.user.displayName,
      photoURL: fbRes.user.photoURL,
    };
  } catch {
    user = await fetchGoogleUserProfile(clean, !scopeCheck.checked);
  }

  notifyAuthListeners(user, clean, 3600);
  return user;
}

/**
 * Returns the active Google Sheets access token synchronously
 */
export const getCachedAccessToken = (): string | null => {
  return isAccessTokenValid() ? cachedAccessToken : null;
};

/**
 * Returns the active in-memory Google Sheets access token
 */
export const getAccessToken = async (): Promise<string | null> => {
  return getCachedAccessToken();
};

/**
 * Sets or updates the in-memory token
 */
export const setCachedAccessToken = (token: string | null) => {
  cachedAccessToken = token;
};

/**
 * Sign out user and clear cached token from memory
 */
export const googleSignOut = async (): Promise<void> => {
  try {
    await signOut(auth);
  } catch {}
  clearLegacyLocalStorageSession();
  notifyAuthListeners(null, null);
};

/**
 * Returns current user
 */
export const getCurrentUser = (): AppUser | null => {
  return cachedAppUser;
};
