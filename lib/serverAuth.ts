import type { NextRequest } from 'next/server'
import { API_BASE_URL } from './apiConfig'
import { buildSellerDetails, type InvoiceBusinessSettings } from './invoiceCalculator'
import { getStoredInvoiceBusinessSettings } from './orderInvoiceStore'
import type { OrderResponseDTO, StoreSettingResponseDTO, UserProfileResponseDTO } from './types'

export function extractBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get('authorization') || ''
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim()
    if (token && token !== 'undefined' && token !== 'null') return token
  }
  const cookieToken = req.cookies.get('accessToken')?.value?.trim()
  if (cookieToken && cookieToken !== 'undefined' && cookieToken !== 'null') {
    return cookieToken
  }
  return null
}

export async function verifyAdminToken(req: NextRequest): Promise<{ ok: boolean; token: string | null }> {
  const token = extractBearerToken(req)
  if (!token) return { ok: false, token: null }

  try {
    const res = await fetch(`${API_BASE_URL}/api/admin/orders?page=0&size=1`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
    })
    return { ok: res.ok, token: res.ok ? token : null }
  } catch {
    return { ok: false, token: null }
  }
}

export async function verifyAndFetchAdminOrder(
  req: NextRequest,
  orderId: string
): Promise<{ ok: boolean; status: number; order: OrderResponseDTO | null; token: string | null }> {
  const token = extractBearerToken(req)
  if (!token) return { ok: false, status: 401, order: null, token: null }

  try {
    const res = await fetch(`${API_BASE_URL}/api/admin/orders/${encodeURIComponent(orderId)}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
    })
    if (!res.ok) {
      return { ok: false, status: res.status, order: null, token: null }
    }
    const json = (await res.json()) as { data?: OrderResponseDTO }
    return { ok: Boolean(json?.data), status: json?.data ? 200 : 404, order: json?.data || null, token }
  } catch {
    return { ok: false, status: 502, order: null, token: null }
  }
}

export async function verifyCustomerSession(
  req: NextRequest
): Promise<{ ok: boolean; profile: UserProfileResponseDTO | null; token: string | null }> {
  const token = extractBearerToken(req)
  if (!token) return { ok: false, profile: null, token: null }

  try {
    const res = await fetch(`${API_BASE_URL}/api/users/profile`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
    })
    if (!res.ok) return { ok: false, profile: null, token: null }
    const json = (await res.json()) as { data?: UserProfileResponseDTO }
    return { ok: Boolean(json?.data), profile: json?.data || null, token }
  } catch {
    return { ok: false, profile: null, token: null }
  }
}

export async function verifyAndFetchCustomerOrder(
  req: NextRequest,
  orderId: string
): Promise<{ ok: boolean; status: number; order: OrderResponseDTO | null; token: string | null }> {
  const token = extractBearerToken(req)
  if (!token) return { ok: false, status: 401, order: null, token: null }

  try {
    const res = await fetch(`${API_BASE_URL}/api/user/orders/${encodeURIComponent(orderId)}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
    })
    if (!res.ok) {
      return { ok: false, status: res.status, order: null, token: null }
    }
    const json = (await res.json()) as { data?: OrderResponseDTO }
    return { ok: Boolean(json?.data), status: json?.data ? 200 : 404, order: json?.data || null, token }
  } catch {
    return { ok: false, status: 502, order: null, token: null }
  }
}

export async function fetchResolvedSellerSettings(): Promise<InvoiceBusinessSettings> {
  let publicSettings: StoreSettingResponseDTO | null = null
  try {
    const res = await fetch(`${API_BASE_URL}/api/public/settings`, { cache: 'no-store' })
    if (res.ok) {
      const json = (await res.json()) as { data?: StoreSettingResponseDTO }
      publicSettings = json?.data || null
    }
  } catch {
    // Non-fatal fallback
  }

  const storedInvoice = getStoredInvoiceBusinessSettings()
  return buildSellerDetails(publicSettings, storedInvoice)
}
