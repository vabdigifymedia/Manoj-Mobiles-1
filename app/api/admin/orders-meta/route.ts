import { NextRequest, NextResponse } from 'next/server'
import { verifyAdminToken } from '@/lib/serverAuth'
import { getAddressProfile, getOrderMetadataBatch } from '@/lib/orderInvoiceStore'

export async function GET(req: NextRequest) {
  const auth = await verifyAdminToken(req)
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: 'Unauthorized. Admin session required.' }, { status: 401 })
  }

  const { searchParams } = new URL(req.url)
  const rawIds = searchParams.get('orderIds') || ''
  const rawAddrIds = searchParams.get('addressIds') || ''
  const ids = rawIds
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)
  const addrIds = rawAddrIds
    .split(',')
    .map(s => s.trim())
    .filter(Boolean)

  const records = getOrderMetadataBatch(ids)
  const addressProfiles: Record<string, NonNullable<ReturnType<typeof getAddressProfile>>> = {}
  for (const addrId of addrIds) {
    const profile = getAddressProfile(addrId)
    if (profile) addressProfiles[addrId] = profile
  }

  return NextResponse.json({ success: true, data: records, addressProfiles })
}
