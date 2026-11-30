import { NextRequest, NextResponse } from 'next/server'
import { fetchResolvedSellerSettings, verifyAndFetchCustomerOrder } from '@/lib/serverAuth'
import { ensureInvoiceNumberForOrder, getAddressProfile, getOrderMetadata } from '@/lib/orderInvoiceStore'
import { resolveOrderInvoiceData } from '@/lib/invoiceCalculator'
import { resolveVariantMetaMap } from '@/lib/variantMetaLookup'

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId } = await context.params
  const verified = await verifyAndFetchCustomerOrder(req, orderId)
  if (!verified.ok || !verified.order) {
    return NextResponse.json(
      { success: false, message: 'Unauthorized or order not found' },
      { status: verified.status === 401 ? 401 : 403 }
    )
  }

  const order = verified.order
  const [variantMetaById, seller] = await Promise.all([
    resolveVariantMetaMap((order.orderItems || []).map(i => i.variantId).filter(Boolean)),
    fetchResolvedSellerSettings(),
  ])

  let metadata = getOrderMetadata(order.id)
  if (!metadata?.invoiceNumber) {
    metadata = await ensureInvoiceNumberForOrder({
      orderId: order.id,
      orderNumber: order.orderNumber,
      existingBackendInvoiceNumber: order.invoiceNumber,
      placedAt: order.placedAt,
      paidAt: order.paidAt,
    })
  }

  if (metadata && !metadata.shippingAddress?.houseNumber && order.address?.id) {
    const addrProfile = getAddressProfile(order.address.id)
    if (addrProfile) {
      metadata = {
        ...metadata,
        shippingAddress: {
          ...addrProfile,
          ...metadata.shippingAddress,
          houseNumber: metadata.shippingAddress?.houseNumber || addrProfile.houseNumber,
          streetArea: metadata.shippingAddress?.streetArea || addrProfile.streetArea,
          landmark: metadata.shippingAddress?.landmark || addrProfile.landmark,
        },
      }
    }
  }

  const resolved = resolveOrderInvoiceData({
    order,
    metadata,
    variantMetaById,
    seller,
  })

  return NextResponse.json({ success: true, data: resolved })
}
