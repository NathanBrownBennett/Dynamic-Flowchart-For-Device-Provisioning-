import { initializeApp, getApps } from 'firebase/app'
import {
  browserPopupRedirectResolver,
  getAuth,
  GoogleAuthProvider,
  inMemoryPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'

const APP_NAME = 'dpt-product-access'

export function initializeFirebaseAuth(config) {
  const app = getApps().find((candidate) => candidate.name === APP_NAME)
    || initializeApp(config, APP_NAME)
  try {
    return initializeAuth(app, {
      persistence: inMemoryPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    })
  } catch (error) {
    if (error?.code === 'auth/already-initialized') return getAuth(app)
    throw error
  }
}

export function observeFirebaseUser(auth, callback, onError) {
  return onAuthStateChanged(auth, callback, onError)
}

export function signInWithGoogle(auth) {
  const provider = new GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  return signInWithPopup(auth, provider)
}

export function signInWithEmail(auth, email, password) {
  return signInWithEmailAndPassword(auth, String(email || '').trim(), password)
}

export function signOutFirebaseUser(auth) {
  return signOut(auth)
}
