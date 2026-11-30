import { NextRequest, NextResponse } from 'next/server'
import { fetchResolvedSellerSettings, verifyAndFetchAdminOrder } from '@/lib/serverAuth'
import { ensureInvoiceNumberForOrder, getAddressProfile, getOrderMetadata } from '@/lib/orderInvoiceStore'
import { resolveOrderInvoiceData } from '@/lib/invoiceCalculator'
import { resolveVariantMetaMap } from '@/lib/variantMetaLookup'

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId } = await context.params
  const verified = await verifyAndFetchAdminOrder(req, orderId)
  if (!verified.ok || !verified.order) {
    return NextResponse.json(
      { success: false, message: 'Unauthorized or order not found' },
      { status: verified.status === 401 ? 401 : verified.status === 403 ? 403 : 404 }
    )
  }

  const order = verified.order
  const [variantMetaById, seller] = await Promise.all([
    resolveVariantMetaMap((order.orderItems || []).map(i => i.variantId).filter(Boolean)),
    fetchResolvedSellerSettings(),
  ])

  let metadata = getOrderMetadata(order.id)
  if (order.address?.id) {
    const addrProfile = getAddressProfile(order.address.id)
    if (addrProfile && metadata) {
      metadata = {
        ...metadata,
        customer: {
          fullName: metadata.customer?.fullName || addrProfile.fullName || '',
          mobile: metadata.customer?.mobile || addrProfile.mobile || '',
          email: metadata.customer?.email || addrProfile.email || '',
        },
        shippingAddress: {
          ...addrProfile,
          ...metadata.shippingAddress,
          houseNumber: metadata.shippingAddress?.houseNumber || addrProfile.houseNumber,
          streetArea: metadata.shippingAddress?.streetArea || addrProfile.streetArea,
          landmark: metadata.shippingAddress?.landmark || addrProfile.landmark,
        },
      }
    } else if (addrProfile && !metadata) {
      metadata = {
        orderId: order.id,
        orderNumber: order.orderNumber,
        invoiceNumber: order.invoiceNumber,
        customer: {
          fullName: addrProfile.fullName || '',
          mobile: addrProfile.mobile || '',
          email: addrProfile.email || '',
        },
        shippingAddress: addrProfile,
        billingAddress: {
          sameAsShipping: true,
          ...addrProfile,
        },
        createdAt: order.placedAt,
        updatedAt: order.placedAt,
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

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ orderId: string }> }
) {
  const { orderId } = await context.params
  const verified = await verifyAndFetchAdminOrder(req, orderId)
  if (!verified.ok || !verified.order) {
    return NextResponse.json(
      { success: false, message: 'Unauthorized or order not found' },
      { status: verified.status === 401 ? 401 : verified.status === 403 ? 403 : 404 }
    )
  }

  const order = verified.order
  const record = await ensureInvoiceNumberForOrder({
    orderId: order.id,
    orderNumber: order.orderNumber,
    existingBackendInvoiceNumber: order.invoiceNumber,
    placedAt: order.placedAt,
    paidAt: order.paidAt,
  })

  const [variantMetaById, seller] = await Promise.all([
    resolveVariantMetaMap((order.orderItems || []).map(i => i.variantId).filter(Boolean)),
    fetchResolvedSellerSettings(),
  ])

  const resolved = resolveOrderInvoiceData({
    order,
    metadata: record,
    variantMetaById,
    seller,
  })

  return NextResponse.json({ success: true, data: resolved })
}
