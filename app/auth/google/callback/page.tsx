'use client'

import { Suspense } from 'react'
import { GoogleOAuthCallback } from '@/components/auth/google-oauth-callback'

function OAuthLoadingFallback() {
  return (
    <div className="min-h-[70vh] w-full flex items-center justify-center px-4 py-12 bg-[var(--login-color-bg)]">
      <div className="w-full max-w-md rounded-2xl border border-[var(--login-color-border)] bg-[var(--login-color-surface)] p-8 text-center shadow-sm space-y-4">
        <div className="mx-auto size-12 rounded-full border-4 border-blue-600/20 border-t-blue-600 animate-spin" />
        <h1 className="text-lg font-bold text-[var(--login-color-heading)]">
          Completing Google Sign-In...
        </h1>
      </div>
    </div>
  )
}

export default function GoogleOAuthCallbackPage() {
  return (
    <Suspense fallback={<OAuthLoadingFallback />}>
      <GoogleOAuthCallback />
    </Suspense>
  )
}
