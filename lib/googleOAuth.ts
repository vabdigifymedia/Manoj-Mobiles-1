import Cookies from 'js-cookie'
import { apiClient } from './apiClient'
import { API_BASE_URL } from './apiConfig'

export const OAUTH_REDIRECT_STORAGE_KEY = 'manoj_oauth_post_login_redirect'

export interface OAuthCallbackParams {
  token: string | null
  refreshToken: string | null
  userId: string | null
  name: string | null
  email: string | null
  role: string | null
  error: string | null
}

/**
 * Allows only relative in-app paths starting with '/' to prevent open redirects.
 */
export function sanitizeRedirectPath(raw?: string | null): string {
  const candidate = (raw || '').trim()
  if (!candidate || !candidate.startsWith('/') || candidate.startsWith('//')) {
    return '/account'
  }
  return candidate
}

/**
 * Resolves the backend Google OAuth2 authorization initiation URL.
 * Override via NEXT_PUBLIC_GOOGLE_OAUTH_URL if the backend uses a non-default path.
 */
export function resolveGoogleOAuthAuthorizeUrl(callbackUrl?: string): string {
  const customUrl =
    typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_GOOGLE_OAUTH_URL?.trim() : ''
  const baseUrl = (customUrl || `${API_BASE_URL}/oauth2/authorization/google`).replace(/\/+$/, '')

  if (!callbackUrl) return baseUrl

  try {
    const parsed = new URL(baseUrl)
    if (!parsed.searchParams.has('redirect_uri')) {
      parsed.searchParams.set('redirect_uri', callbackUrl)
    }
    return parsed.toString()
  } catch {
    return baseUrl
  }
}

/**
 * Reads OAuth tokens or error parameters from both query string and hash fragment.
 */
export function parseOAuthCallbackParams(search: string, hash: string): OAuthCallbackParams {
  const searchParams = new URLSearchParams(search || '')
  const cleanHash = (hash || '').replace(/^#/, '')
  const hashParams = new URLSearchParams(cleanHash.includes('=') ? cleanHash : '')

  const pick = (...keys: string[]): string | null => {
    for (const key of keys) {
      const val = searchParams.get(key) || hashParams.get(key)
      if (val && val.trim() && val !== 'undefined' && val !== 'null') {
        return val.trim()
      }
    }
    return null
  }

  const token = pick('token', 'accessToken', 'access_token', 'jwt')
  const refreshToken = pick('refreshToken', 'refresh_token')
  const userId = pick('userId', 'user_id', 'id')
  const name = pick('name', 'userName', 'fullName')
  const email = pick('email')
  const role = pick('role', 'userRole')
  const rawError = token ? null : pick('error_description', 'error', 'message')

  return {
    token,
    refreshToken,
    userId,
    name,
    email,
    role,
    error: rawError,
  }
}

export function formatOAuthErrorMessage(rawError: string): string {
  const normalized = rawError.trim().toLowerCase()
  if (normalized === 'access_denied') {
    return 'Google sign-in was cancelled. Please try again.'
  }
  return rawError.replace(/_/g, ' ')
}

/**
 * Persists OAuth JWT cookies, hydrates missing profile metadata from `/api/users/profile`,
 * clears the stored post-login redirect key, and returns the destination URL + display name.
 */
export async function completeOAuthLogin(
  params: OAuthCallbackParams
): Promise<{ name: string; redirectTarget: string }> {
  if (!params.token) {
    throw new Error('Missing authentication token from Google OAuth callback.')
  }

  Cookies.set('accessToken', params.token, { expires: 1 })
  if (params.refreshToken) {
    Cookies.set('refreshToken', params.refreshToken, { expires: 7 })
  }

  let resolvedUserId = params.userId
  let resolvedName = params.name
  const resolvedRole = params.role || 'CUSTOMER'

  if (!resolvedUserId || !resolvedName) {
    try {
      const profileRes = await apiClient.getUserProfile()
      const profile = profileRes.data?.data
      if (profile) {
        resolvedUserId = resolvedUserId || profile.id
        resolvedName = resolvedName || profile.name
      }
    } catch {
      // Proceed cleanly even if profile fetch is unavailable or optional
    }
  }

  if (resolvedUserId) {
    Cookies.set('userId', resolvedUserId, { expires: 7 })
  }
  const finalName = resolvedName || 'Customer'
  Cookies.set('userName', finalName, { expires: 7 })
  Cookies.set('userRole', resolvedRole, { expires: 7 })

  let redirectTarget = '/account'
  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem(OAUTH_REDIRECT_STORAGE_KEY)
      sessionStorage.removeItem(OAUTH_REDIRECT_STORAGE_KEY)
      redirectTarget = sanitizeRedirectPath(stored)
    } catch {
      redirectTarget = '/account'
    }
  }

  return { name: finalName, redirectTarget }
}
