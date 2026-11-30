import { NextRequest, NextResponse } from 'next/server'
import { verifyCustomerSession } from '@/lib/serverAuth'
import { getAddressProfile, saveAddressProfile } from '@/lib/orderInvoiceStore'

export async function GET(req: NextRequest) {
  const auth = await verifyCustomerSession(req)
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const rawIds = searchParams.get('addressIds') || ''
  const ids = rawIds
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)

  const profiles: Record<string, ReturnType<typeof getAddressProfile>> = {}
  for (const id of ids) {
    const profile = getAddressProfile(id)
    if (profile) profiles[id] = profile
  }

  return NextResponse.json({ success: true, data: profiles })
}

export async function POST(req: NextRequest) {
  const auth = await verifyCustomerSession(req)
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await req.json()
    const addressId = String(body?.addressId || '').trim()
    if (!addressId) {
      return NextResponse.json({ success: false, message: 'addressId is required' }, { status: 400 })
    }

    const saved = await saveAddressProfile({
      addressId,
      label: String(body?.label || 'Home'),
      fullName: String(body?.fullName || auth.profile?.name || ''),
      mobile: String(body?.mobile || auth.profile?.phone || ''),
      email: String(body?.email || auth.profile?.email || ''),
      houseNumber: String(body?.houseNumber || ''),
      streetArea: String(body?.streetArea || ''),
      landmark: String(body?.landmark || ''),
      addressLine: String(body?.addressLine || ''),
      city: String(body?.city || ''),
      state: String(body?.state || ''),
      pincode: String(body?.pincode || ''),
      lat: typeof body?.lat === 'number' ? body.lat : undefined,
      lng: typeof body?.lng === 'number' ? body.lng : undefined,
      updatedAt: new Date().toISOString(),
    })

    return NextResponse.json({ success: true, data: saved })
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, message: (err as Error)?.message || 'Failed to save address details' },
      { status: 500 }
    )
  }
}
