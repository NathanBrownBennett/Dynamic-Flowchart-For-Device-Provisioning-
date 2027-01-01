let tokenProvider = null
let authFailureHandler = null
let authGeneration = 0

export const setAuthTokenProvider = (provider) => {
  tokenProvider = typeof provider === 'function' ? provider : null
  authGeneration += 1
}

export const setAuthFailureHandler = (handler) => {
  authFailureHandler = typeof handler === 'function' ? handler : null
}

const captureAuthContext = async () => {
  const provider = tokenProvider
  const generation = authGeneration
  let token = null
  try {
    token = provider ? await provider() : null
  } catch (error) {
    if (provider && generation === authGeneration) {
      notifyCurrentAuthFailure({ provider, generation }, 401)
    }
    throw error
  }
  if (generation !== authGeneration) {
    throw new DOMException('Authentication context changed while preparing the request.', 'AbortError')
  }
  return { generation, provider, token }
}

const notifyCurrentAuthFailure = (context, status) => {
  if (context.provider && context.generation === authGeneration &&
      (status === 401 || status === 403 || status === 503)) {
    authFailureHandler?.(status)
  }
}

const api = async (path, options = {}) => {
  const headers = {
    Accept: 'application/json',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers || {}),
  }
  const authContext = await captureAuthContext()
  if (authContext.token) headers.Authorization = `Bearer ${authContext.token}`
  const response = await fetch(path, { ...options, headers })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(payload.error || `Request failed (${response.status})`)
    error.status = response.status
    notifyCurrentAuthFailure(authContext, response.status)
    throw error
  }
  return payload
}

export const fetchFirebaseAuthConfig = () => api('/api/v1/auth/config')
export const fetchDevices = (filters = {}) => api('/api/v1/devices?' + new URLSearchParams(filters))
export const fetchCatalogueStatus = () => api('/api/v1/catalogue/status')
export const fetchCriteria = () => api('/api/v1/criteria')
export const searchDevices = (filters) => api('/api/v1/search', { method: 'POST', body: JSON.stringify(filters) })
export const fetchDevice = (id, context = {}) => api(`/api/v1/devices/${id}?` + new URLSearchParams(context))
export const fetchComparisons = (id, filters) => api(`/api/v1/devices/${id}/comparisons?` + new URLSearchParams(filters))

export const fetchProtectedImage = async (path, options = {}) => {
  const headers = { Accept: 'image/*', ...(options.headers || {}) }
  const authContext = await captureAuthContext()
  if (authContext.token) headers.Authorization = `Bearer ${authContext.token}`
  const response = await fetch(path, { ...options, headers })
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}))
    const error = new Error(payload.error || `Request failed (${response.status})`)
    error.status = response.status
    notifyCurrentAuthFailure(authContext, response.status)
    throw error
  }
  return response.blob()
}
