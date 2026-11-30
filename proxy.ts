import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

/**
 * Intercepts browser form POST callbacks returned by Pine Labs Plural to `/payment/callback`
 * or `/orders/[id]/payment-status` and converts them into a 303 GET redirect.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const isPaymentCallback =
    pathname === '/payment/callback' ||
    /^\/orders\/[^/]+\/payment-status$/.test(pathname)

  if (request.method === 'POST' && isPaymentCallback) {
    const target = new URL(pathname, request.url)
    try {
      const formData = await request.formData()
      const explicitOrderId =
        formData.get('orderId')?.toString() ||
        formData.get('merchant_order_reference')?.toString() ||
        ''
      if (pathname === '/payment/callback' && explicitOrderId.trim()) {
        target.searchParams.set('orderId', explicitOrderId.trim())
      }
    } catch {
      // Proceed with clean GET redirect; client falls back to route param or sessionStorage
    }
    return NextResponse.redirect(target, 303)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/payment/callback', '/orders/:path*/payment-status'],
}
