import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  browserPopupRedirectResolver,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { AppUser } from '../types';

// Global declarations for Google Identity Services (GIS)
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: any) => void;
            error_callback?: (err: any) => void;
          }) => {
            requestAccessToken: (overrideConfig?: {
              prompt?: string;
              hint?: string;
            }) => void;
          };
        };
      };
    };
  }
}

// Initialize Firebase App instance singleton
const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);

export const REQUIRED_SHEETS_SCOPE =
  'https://www.googleapis.com/auth/spreadsheets';

// Scopes for Google Sheets & user profile
export const SPREADSHEET_SCOPES = [
  REQUIRED_SHEETS_SCOPE,
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
];

function buildGoogleProvider(forceConsent = true): GoogleAuthProvider {
  const p = new GoogleAuthProvider();
  SPREADSHEET_SCOPES.forEach((scope) => p.addScope(scope));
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
  onAuthSuccess?: (user: AppUser, token: string) => void,
  onAuthFailure?: () => void
) => {
  const listener = (user: AppUser | null, token: string | null) => {
    if (user && token) {
      if (onAuthSuccess) onAuthSuccess(user, token);
    } else {
      if (onAuthFailure) onAuthFailure();
    }
  };
  authStateListeners.push(listener);

  // Immediately notify if an active in-memory session exists
  if (cachedAppUser && cachedAccessToken && isAccessTokenValid()) {
    listener(cachedAppUser, cachedAccessToken);
  }

  // Sync with Firebase Auth state and clear cached token on sign-out
  const fbUnsub = onAuthStateChanged(auth, (fbUser) => {
    if (isSigningIn) return;
    if (fbUser) {
      if (cachedAccessToken && isAccessTokenValid()) {
        const appUser: AppUser = {
          uid: fbUser.uid,
          email: fbUser.email,
          displayName: fbUser.displayName,
          photoURL: fbUser.photoURL,
        };
        notifyAuthListeners(appUser, cachedAccessToken);
      } else {
        // Signed into Firebase previously, but no active in-memory Sheets access token
        cachedAccessToken = null;
        tokenExpiresAt = 0;
        if (onAuthFailure) onAuthFailure();
      }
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
  forceConsent = true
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
      const scopeCheck = await verifyTokenHasSheetsScope(token);
      if (scopeCheck.checked && !scopeCheck.hasSheetsScope) {
        throw createAuthError(
          `Signed in as ${result.user.email || 'your Google account'}, but Google Sheets permission was not granted. On the Google consent screen, make sure to check the box for "See, edit, create, and delete all your Google Sheets spreadsheets" and click Continue.`,
          'auth/insufficient-scopes'
        );
      }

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
            `Domain "${hostname}" is not in Firebase Authorized Domains (auth/unauthorized-domain). Add "${hostname}" in Firebase Authentication → Settings → Authorized domains, or try Direct Google Sign-In (GIS).`,
            code
          )
        );
      } else if (code === 'auth/popup-blocked') {
        onError(
          createAuthError(
            'Chrome blocked the Google sign-in popup (auth/popup-blocked). Allow popups for this site in the address bar, or try Direct Google Sign-In (GIS) below.',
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
            `The Google sign-in window closed before completing (${code}). In Chrome, third-party cookie restrictions inside an embedded preview iframe can block Firebase's sign-in handshake. Try Direct Google Sign-In (GIS) below, allow third-party cookies for firebaseapp.com / accounts.google.com, or open in a full browser tab.`,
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
            'Google Sign-In is not enabled in Firebase Authentication (auth/operation-not-allowed). Enable Google provider in Firebase Console or try Direct Google Sign-In (GIS).',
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
 * Direct Google Identity Services (GIS) Sign-In
 * Bypasses Firebase's cross-origin firebaseapp.com auth iframe when Chrome third-party
 * cookies are blocked inside an iframe. Requires the current origin in GCP OAuth Client
 * Authorized JavaScript origins.
 * Must be called synchronously from a user click event.
 */
export function triggerGISSignIn(
  onSuccess: (user: AppUser, token: string) => void,
  onError: (err: AuthTriggerError) => void,
  forceConsent = true
) {
  if (typeof window === 'undefined' || !window.google?.accounts?.oauth2) {
    onError(
      createAuthError(
        'Google Identity Services script has not finished loading or is blocked by your browser/extension. Please refresh or paste an Access Token below.',
        'gis/not-ready'
      )
    );
    return;
  }

  try {
    const client = window.google.accounts.oauth2.initTokenClient({
      client_id: firebaseConfig.oAuthClientId,
      scope: SPREADSHEET_SCOPES.join(' '),
      callback: async (tokenResponse: any) => {
        if (tokenResponse?.error) {
          const errCode =
            tokenResponse.error === 'origin_mismatch'
              ? 'gis/origin-mismatch'
              : `gis/${tokenResponse.error}`;
          const errMsg =
            tokenResponse.error_description || tokenResponse.error;
          onError(createAuthError(errMsg, errCode));
          return;
        }
        const token = tokenResponse?.access_token;
        if (!token) {
          onError(
            createAuthError(
              'No access token was returned from Google.',
              'gis/missing-access-token'
            )
          );
          return;
        }

        const scopeCheck = await verifyTokenHasSheetsScope(token);
        if (scopeCheck.checked && !scopeCheck.hasSheetsScope) {
          onError(
            createAuthError(
              'Google sign-in succeeded, but Google Sheets permission was not granted. Please click again and check the Google Sheets permission box on the consent screen.',
              'auth/insufficient-scopes'
            )
          );
          return;
        }

        const expiresIn = tokenResponse.expires_in
          ? parseInt(tokenResponse.expires_in, 10)
          : 3600;

        const user = await fetchGoogleUserProfile(token);
        notifyAuthListeners(user, token, expiresIn);
        onSuccess(user, token);
      },
      error_callback: (err: any) => {
        console.warn('GIS Error Callback:', err);
        const type = err?.type || 'unknown';
        if (type === 'popup_failed_to_open') {
          onError(
            createAuthError(
              'Chrome blocked the Direct Google Sign-In popup. Please allow popups in your address bar and try again.',
              'gis/popup-blocked'
            )
          );
        } else if (type === 'popup_closed') {
          onError(
            createAuthError(
              'The Direct Google Sign-In window was closed before completing.',
              'gis/popup-closed'
            )
          );
        } else {
          onError(
            createAuthError(
              err?.message || 'Direct Google Sign-In could not be completed.',
              `gis/${type}`
            )
          );
        }
      },
    });

    client.requestAccessToken({
      prompt: forceConsent ? 'consent' : 'select_account',
    });
  } catch (e: any) {
    onError(
      createAuthError(
        e?.message || 'Failed to launch Google Identity Services popup.',
        'gis/launch-failed'
      )
    );
  }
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

  const user = await fetchGoogleUserProfile(clean, !scopeCheck.checked);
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
