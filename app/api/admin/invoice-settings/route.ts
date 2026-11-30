import { NextRequest, NextResponse } from 'next/server'
import { fetchResolvedSellerSettings, verifyAdminToken } from '@/lib/serverAuth'
import { saveStoredInvoiceBusinessSettings } from '@/lib/orderInvoiceStore'

export async function GET(req: NextRequest) {
  const auth = await verifyAdminToken(req)
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
  }

  const seller = await fetchResolvedSellerSettings()
  return NextResponse.json({ success: true, data: seller })
}

export async function PUT(req: NextRequest) {
  const auth = await verifyAdminToken(req)
  if (!auth.ok) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 })
  }

  try {
    const body = await req.json()
    await saveStoredInvoiceBusinessSettings({
      legalBusinessName: typeof body?.legalBusinessName === 'string' ? body.legalBusinessName : undefined,
      storeAddress: typeof body?.storeAddress === 'string' ? body.storeAddress : undefined,
      sellerState: typeof body?.sellerState === 'string' ? body.sellerState : undefined,
      supportPhone: typeof body?.supportPhone === 'string' ? body.supportPhone : undefined,
      supportEmail: typeof body?.supportEmail === 'string' ? body.supportEmail : undefined,
      gstin: typeof body?.gstin === 'string' ? body.gstin : undefined,
      invoicePrefix: typeof body?.invoicePrefix === 'string' ? body.invoicePrefix : undefined,
      pricesIncludeTax:
        typeof body?.pricesIncludeTax === 'boolean' ? body.pricesIncludeTax : undefined,
      termsAndConditions:
        typeof body?.termsAndConditions === 'string' ? body.termsAndConditions : undefined,
    })

    const resolved = await fetchResolvedSellerSettings()
    return NextResponse.json({ success: true, data: resolved })
  } catch (err: unknown) {
    return NextResponse.json(
      { success: false, message: (err as Error)?.message || 'Failed to save invoice configuration' },
      { status: 500 }
    )
  }
}
