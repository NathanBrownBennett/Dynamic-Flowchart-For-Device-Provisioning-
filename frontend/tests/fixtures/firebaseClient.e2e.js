// Replaces the external Firebase popup only in the isolated Playwright build.
// This adapter is selected only when DPT_E2E_AUTH=true during Vite compilation.
const listeners = new Set()

export function initializeFirebaseAuth() {
  return { __dptE2eAuth: true, currentUser: null }
}

export function observeFirebaseUser(auth, callback) {
  listeners.add(callback)
  queueMicrotask(() => callback(auth.currentUser))
  return () => listeners.delete(callback)
}

export async function signInWithGoogle(auth) {
  auth.currentUser = {
    uid: 'dpt-e2e-entitled-user',
    email: 'licensed-user@example.invalid',
    emailVerified: true,
    getIdToken: async () => 'dpt-e2e-entitled-token',
  }
  for (const listener of listeners) listener(auth.currentUser)
  return { user: auth.currentUser }
}

export async function signInWithEmail(auth, email, _password) {
  if (typeof email !== 'string') throw Object.assign(new Error('Invalid email'), { code: 'auth/invalid-email' })
  auth.currentUser = {
    uid: 'dpt-e2e-email-user',
    email,
    emailVerified: email !== 'unverified@example.invalid',
    providerData: [{ providerId: 'password' }],
    getIdToken: async () => 'dpt-e2e-entitled-token',
  }
  for (const listener of listeners) listener(auth.currentUser)
  return { user: auth.currentUser }
}

export async function signOutFirebaseUser(auth) {
  auth.currentUser = null
  for (const listener of listeners) listener(null)
}
