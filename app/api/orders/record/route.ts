import { NextRequest, NextResponse } from 'next/server'
import { verifyAndFetchCustomerOrder } from '@/lib/serverAuth'
import { recordOrderMetadataAndInvoice, saveAddressProfile } from '@/lib/orderInvoiceStore'
import { resolveVariantMetaMap } from '@/lib/variantMetaLookup'
import type { SavedOrderLineMeta } from '@/lib/invoiceCalculator'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const orderId = String(body?.orderId || '').trim()
    if (!orderId) {
      return NextResponse.json({ success: false, message: 'orderId is required' }, { status: 400 })
    }

    // Verify customer actually owns this order on backend
    const verified = await verifyAndFetchCustomerOrder(req, orderId)
    if (!verified.ok || !verified.order) {
      return NextResponse.json(
        { success: false, message: 'Unauthorized or order not found' },
        { status: verified.status === 401 ? 401 : 403 }
      )
    }

    const order = verified.order
    const variantIds = (order.orderItems || []).map(i => i.variantId).filter(Boolean)
    const variantMetaMap = await resolveVariantMetaMap(variantIds)

    const mergedItemMeta: Record<string, SavedOrderLineMeta> = {}
    for (const item of order.orderItems || []) {
      const clientItem = body?.itemMeta?.[item.variantId]
      const catalogMeta = variantMetaMap[item.variantId]
      mergedItemMeta[item.variantId] = {
        variantId: item.variantId,
        sku: clientItem?.sku || catalogMeta?.sku || undefined,
        mrp: typeof clientItem?.mrp === 'number' ? clientItem.mrp : catalogMeta?.mrp,
        gstPercent:
          typeof clientItem?.gstPercent === 'number' ? clientItem.gstPercent : catalogMeta?.gstPercent,
      }
    }

    const addressId = body?.addressId || order.address?.id
    if (addressId && (body?.shippingAddress?.houseNumber || body?.shippingAddress?.streetArea)) {
      await saveAddressProfile({
        addressId: String(addressId),
        label: body?.shippingAddress?.label || order.address?.label || 'Home',
        fullName: body?.customer?.fullName,
        mobile: body?.customer?.mobile,
        email: body?.customer?.email,
        houseNumber: body?.shippingAddress?.houseNumber,
        streetArea: body?.shippingAddress?.streetArea,
        landmark: body?.shippingAddress?.landmark,
        addressLine: body?.shippingAddress?.addressLine || order.address?.addressLine || '',
        city: body?.shippingAddress?.city || order.address?.city || '',
        state: body?.shippingAddress?.state || order.address?.state || '',
        pincode: body?.shippingAddress?.pincode || order.address?.pincode || '',
        updatedAt: new Date().toISOString(),
      })
    }

    const record = await recordOrderMetadataAndInvoice({
      orderId: order.id,
      orderNumber: order.orderNumber,
      existingBackendInvoiceNumber: order.invoiceNumber,
      placedAt: order.placedAt,
      paidAt: order.paidAt,
      addressId: addressId ? String(addressId) : undefined,
      customer: body?.customer,
      shippingAddress: {
        addressLine: order.address?.addressLine,
        city: order.address?.city,
        state: order.address?.state,
        pincode: order.address?.pincode,
        label: order.address?.label,
        lat: order.address?.lat,
        lng: order.address?.lng,
        ...body?.shippingAddress,
      },
      billingAddress: body?.billingAddress,
      couponCode: body?.couponCode ?? null,
      couponDiscount: order.discountAmount,
      itemMeta: mergedItemMeta,
      paymentSnapshot: {
        method: order.paymentMethod,
        status: order.paymentStatus,
        txnId: order.txnId,
        paidAt: order.paidAt,
      },
      generateInvoice: true,
    })

    return NextResponse.json({ success: true, data: record })
  } catch (err: unknown) {
    console.error('Error recording order metadata:', err)
    return NextResponse.json(
      { success: false, message: (err as Error)?.message || 'Failed to record order metadata' },
      { status: 500 }
    )
  }
}
