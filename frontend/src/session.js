/** Verify a signed-in Firebase user against the server-side product gate. */
export function clearAccessOnAuthStateError({ setTokenProvider, setEntitled, clearProductData }) {
  setTokenProvider(null)
  setEntitled(false)
  clearProductData()
}

export async function verifyEntitlementForUser(user, { setTokenProvider, checkEntitlement, isCurrent = () => true }) {
  if (!user) {
    if (isCurrent()) setTokenProvider(null)
    return { state: 'signed-out' }
  }

  // Firebase refreshes the ID token as needed; it remains owned by its SDK.
  setTokenProvider(() => user.getIdToken())
  try {
    const payload = await checkEntitlement()
    return { state: 'entitled', payload }
  } catch (error) {
    if (isCurrent()) setTokenProvider(null)
    if (error?.status === 401) return { state: 'reauthenticate' }
    if (error?.status === 403) return { state: 'denied' }
    return { state: 'unavailable' }
  }
}
