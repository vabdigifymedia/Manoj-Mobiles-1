'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react'
import {
  completeOAuthLogin,
  formatOAuthErrorMessage,
  parseOAuthCallbackParams,
  type OAuthCallbackParams,
} from '@/lib/googleOAuth'

// Preserves the initially captured callback params across React StrictMode remounts
// or Next.js router updates after stripping sensitive tokens from the browser URL.
let cachedInitialParse: { pathname: string; parsed: OAuthCallbackParams } | null = null

export function GoogleOAuthCallback() {
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
  const [errorMessage, setErrorMessage] = useState('')
  const [userName, setUserName] = useState('')

  useEffect(() => {
    let isMounted = true

    const finishLogin = async () => {
      if (typeof window === 'undefined') return

      const currentPath = window.location.pathname
      let parsed = parseOAuthCallbackParams(window.location.search, window.location.hash)

      if (parsed.token || parsed.error) {
        cachedInitialParse = { pathname: currentPath, parsed }
        // Strip sensitive query/hash parameters once safely cached in memory
        try {
          window.history.replaceState({}, document.title, currentPath)
        } catch {}
      } else if (cachedInitialParse && cachedInitialParse.pathname === currentPath) {
        parsed = cachedInitialParse.parsed
      }

      if (parsed.error) {
        if (!isMounted) return
        setErrorMessage(formatOAuthErrorMessage(parsed.error))
        setStatus('error')
        return
      }

      if (!parsed.token) {
        if (!isMounted) return
        setErrorMessage('Google sign-in did not return an access token. Please try again.')
        setStatus('error')
        return
      }

      try {
        const result = await completeOAuthLogin(parsed)
        if (!isMounted) return
        setUserName(result.name)
        setStatus('success')
        setTimeout(() => {
          window.location.replace(result.redirectTarget)
        }, 500)
      } catch (err: any) {
        if (!isMounted) return
        setErrorMessage(err?.message || 'Unable to complete Google sign-in. Please try again.')
        setStatus('error')
      }
    }

    finishLogin()
    return () => {
      isMounted = false
    }
  }, [])

  return (
    <div className="min-h-[70vh] w-full flex items-center justify-center px-4 py-12 bg-[var(--login-color-bg)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--login-color-border)] bg-[var(--login-color-surface)] p-8 text-center shadow-sm">
        {status === 'loading' && (
          <div className="space-y-4">
            <div className="mx-auto size-12 rounded-full border-4 border-blue-600/20 border-t-blue-600 animate-spin" />
            <h1 className="text-lg font-bold text-[var(--login-color-heading)]">
              Completing Google Sign-In...
            </h1>
            <p className="text-xs text-[var(--login-color-text-secondary)]">
              Please wait while we verify your account and load your session.
            </p>
          </div>
        )}

        {status === 'success' && (
          <div className="space-y-3">
            <div className="mx-auto size-12 rounded-full bg-emerald-500/10 text-emerald-500 flex items-center justify-center">
              <CheckCircle2 size={28} />
            </div>
            <h1 className="text-lg font-bold text-[var(--login-color-heading)]">
              Signed In with Google
            </h1>
            <p className="text-xs text-[var(--login-color-text-secondary)]">
              Welcome{userName ? `, ${userName}` : ''}. Redirecting you to your account...
            </p>
            <div className="w-36 h-1 bg-slate-200 dark:bg-zinc-800 rounded-full mx-auto mt-3 overflow-hidden">
              <div className="h-full bg-emerald-500 rounded-full animate-pulse w-full" />
            </div>
          </div>
        )}

        {status === 'error' && (
          <div className="space-y-4">
            <div className="mx-auto size-12 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center">
              <AlertCircle size={26} />
            </div>
            <h1 className="text-lg font-bold text-[var(--login-color-heading)]">
              Google Sign-In Failed
            </h1>
            <p className="text-xs text-red-600 dark:text-red-400 font-medium leading-relaxed">
              {errorMessage}
            </p>
            <div className="pt-2">
              <Link
                href="/auth"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 px-5 py-2.5 text-xs font-semibold text-white transition-colors"
              >
                <ArrowLeft size={14} />
                <span>Back to Sign In</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
