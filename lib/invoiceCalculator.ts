import type {
  BackendOrderInvoiceDTO,
  OrderResponseDTO,
  StoreSettingResponseDTO,
} from './types'

export interface CustomerInfoSnapshot {
  fullName: string
  mobile: string
  email: string
}

export interface StructuredAddressSnapshot {
  label?: string
  houseNumber?: string
  streetArea?: string
  landmark?: string
  addressLine: string
  city: string
  state: string
  pincode: string
  lat?: number
  lng?: number
}

export interface BillingAddressSnapshot {
  sameAsShipping: boolean
  fullName?: string
  mobile?: string
  email?: string
  houseNumber?: string
  streetArea?: string
  landmark?: string
  addressLine: string
  city: string
  state: string
  pincode: string
}

export interface StoredAddressProfile extends StructuredAddressSnapshot {
  addressId: string
  fullName?: string
  mobile?: string
  email?: string
  updatedAt: string
}

export interface InvoiceBusinessSettings {
  legalBusinessName: string
  storeAddress: string
  sellerState: string
  supportPhone: string
  supportEmail: string
  gstin: string
  invoicePrefix: string
  pricesIncludeTax: boolean
  termsAndConditions: string
  updatedAt?: string
}

export interface SavedOrderLineMeta {
  variantId: string
  sku?: string
  mrp?: number
  gstPercent?: number
}

export interface OrderMetadataRecord {
  orderId: string
  orderNumber: string
  invoiceNumber?: string
  invoiceDate?: string
  customer: CustomerInfoSnapshot
  shippingAddress: StructuredAddressSnapshot
  billingAddress: BillingAddressSnapshot
  couponCode?: string | null
  couponDiscount?: number
  itemMeta?: Record<string, SavedOrderLineMeta>
  paymentSnapshot?: {
    method?: string
    status?: string
    txnId?: string
    paidAt?: string
  }
  createdAt: string
  updatedAt: string
}

export interface InvoiceLineItem {
  serialNo: number
  id: string
  variantId: string
  productName: string
  variantName: string
  sku: string
  qty: number
  mrp: number
  unitPrice: number
  discountAmount: number
  taxRatePercent: number | null
  taxableValue: number
  taxAmount: number
  lineTotal: number
  primaryImageUrl?: string
}

export type GstTaxMode = 'INTRA_STATE' | 'INTER_STATE' | 'COMBINED_GST' | 'NONE'

export interface InvoiceTaxSummary {
  subtotal: number
  mrpTotal: number
  productDiscount: number
  couponDiscount: number
  couponCode: string | null
  appliedCardName?: string | null
  discountLabel?: string | null
  deliveryCharge: number
  taxableAmount: number
  totalTax: number
  taxMode: GstTaxMode
  cgstAmount: number
  sgstAmount: number
  igstAmount: number
  effectiveTaxPercent: number | null
  pricesIncludeTax: boolean
  grandTotal: number
  amountPaid: number
  balanceDue: number
}

export interface ResolvedOrderInvoiceData {
  orderId: string
  orderNumber: string
  invoiceTitle: 'TAX INVOICE' | 'INVOICE'
  invoiceNumber: string | null
  invoiceDate: string | null
  placedAt: string
  orderStatus: OrderResponseDTO['orderStatus']
  seller: InvoiceBusinessSettings
  customer: CustomerInfoSnapshot
  shippingAddress: StructuredAddressSnapshot
  billingAddress: BillingAddressSnapshot
  payment: {
    method: string
    status: string
    txnId: string | null
    paidAt: string | null
  }
  items: InvoiceLineItem[]
  summary: InvoiceTaxSummary
  hasStoredCustomerDetails: boolean
}

export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
}

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Delhi',
  'Chandigarh',
  'Puducherry',
  'Jammu and Kashmir',
  'Ladakh',
]

export function normalizeIndianState(state?: string | null): string {
  const clean = (state || '').trim().toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim()
  if (!clean) return ''
  if (clean === 'new delhi' || clean === 'nct of delhi' || clean === 'delhi ncr') return 'delhi'
  if (clean === 'orissa') return 'odisha'
  if (clean === 'pondicherry') return 'puducherry'
  return clean
}

export function extractStateFromAddress(address?: string | null): string {
  const text = (address || '').trim()
  if (!text) return ''
  const upper = text.toUpperCase()
  for (const state of INDIAN_STATES) {
    if (upper.includes(state.toUpperCase())) {
      return state
    }
  }
  return ''
}

export function buildCombinedAddressLine(parts: {
  houseNumber?: string
  streetArea?: string
  landmark?: string | null
  addressLine?: string
}): string {
  const house = (parts.houseNumber || '').trim()
  const street = (parts.streetArea || '').trim()
  const landmark = (parts.landmark || '').trim()
  if (house || street) {
    return [house, street, landmark ? `Landmark: ${landmark}` : ''].filter(Boolean).join(', ')
  }
  return (parts.addressLine || '').trim()
}

export function parseStructuredAddress(
  orderAddress?: (Omit<Partial<StructuredAddressSnapshot>, 'landmark'> & { landmark?: string | null }) | null,
  storedAddress?: (Omit<Partial<StructuredAddressSnapshot>, 'landmark'> & { landmark?: string | null }) | null
): StructuredAddressSnapshot {
  const rawLine = (storedAddress?.addressLine || orderAddress?.addressLine || '').trim()
  let landmark = (storedAddress?.landmark || orderAddress?.landmark || '').trim() || undefined

  if (!landmark && rawLine) {
    const landmarkMatch = rawLine.match(/(?:Landmark\s*:\s*|Near\s+)([^,]+)$/i)
    if (landmarkMatch?.[1]) {
      landmark = landmarkMatch[1].trim()
    }
  }

  return {
    label: storedAddress?.label || orderAddress?.label || undefined,
    houseNumber: (storedAddress?.houseNumber || '').trim() || undefined,
    streetArea: (storedAddress?.streetArea || '').trim() || undefined,
    landmark,
    addressLine: rawLine,
    city: (storedAddress?.city || orderAddress?.city || '').trim(),
    state: (storedAddress?.state || orderAddress?.state || '').trim(),
    pincode: (storedAddress?.pincode || orderAddress?.pincode || '').trim(),
    lat: storedAddress?.lat ?? orderAddress?.lat,
    lng: storedAddress?.lng ?? orderAddress?.lng,
  }
}

export function formatCompleteAddress(addr: Partial<StructuredAddressSnapshot>): string {
  const line = buildCombinedAddressLine({
    houseNumber: addr.houseNumber,
    streetArea: addr.streetArea,
    landmark: addr.landmark,
    addressLine: addr.addressLine,
  })
  const cityState = [addr.city, addr.state].filter(Boolean).join(', ')
  const withPin = [line, cityState].filter(Boolean).join(', ')
  return addr.pincode ? `${withPin}${withPin ? ' - ' : ''}${addr.pincode}` : withPin
}

export function isSameBillingAsShipping(
  shipping: StructuredAddressSnapshot,
  billing?: BillingAddressSnapshot | null
): boolean {
  if (!billing || billing.sameAsShipping) return true
  const sStr = formatCompleteAddress(shipping).toLowerCase()
  const bStr = formatCompleteAddress(billing).toLowerCase()
  return sStr === bStr && Boolean(bStr)
}

export function buildSellerDetails(
  publicSettings?: StoreSettingResponseDTO | null,
  invoiceSettings?: Partial<InvoiceBusinessSettings> | null
): InvoiceBusinessSettings {
  const storeAddress =
    invoiceSettings?.storeAddress?.trim() ||
    publicSettings?.storeAddress?.trim() ||
    ''

  const parsedState = extractStateFromAddress(storeAddress)

  return {
    legalBusinessName:
      invoiceSettings?.legalBusinessName?.trim() ||
      publicSettings?.storeName?.trim() ||
      'MANOJ MOBILE RETAIL STORES PVT LTD',
    storeAddress,
    sellerState: invoiceSettings?.sellerState?.trim() || parsedState,
    supportPhone:
      invoiceSettings?.supportPhone?.trim() ||
      publicSettings?.supportPhone?.trim() ||
      '',
    supportEmail:
      invoiceSettings?.supportEmail?.trim() ||
      publicSettings?.supportEmail?.trim() ||
      '',
    gstin: (invoiceSettings?.gstin || '').trim().toUpperCase(),
    invoicePrefix: (invoiceSettings?.invoicePrefix || 'EMI').trim().toUpperCase() || 'EMI',
    pricesIncludeTax: invoiceSettings?.pricesIncludeTax !== false,
    termsAndConditions: (invoiceSettings?.termsAndConditions || '').trim(),
    updatedAt: invoiceSettings?.updatedAt || publicSettings?.updatedAt,
  }
}

export function resolveOrderInvoiceData(params: {
  order: OrderResponseDTO
  metadata?: OrderMetadataRecord | null
  variantMetaById?: Record<string, SavedOrderLineMeta>
  seller: InvoiceBusinessSettings
}): ResolvedOrderInvoiceData {
  const { order, metadata, variantMetaById = {}, seller } = params

  const customer: CustomerInfoSnapshot = {
    fullName:
      metadata?.customer?.fullName?.trim() ||
      order.customerName?.trim() ||
      order.address?.recipientName?.trim() ||
      '',
    mobile:
      metadata?.customer?.mobile?.trim() ||
      order.customerPhone?.trim() ||
      order.address?.phone?.trim() ||
      '',
    email: metadata?.customer?.email?.trim() || order.customerEmail?.trim() || '',
  }

  const shippingAddress = parseStructuredAddress(order.address, metadata?.shippingAddress)
  const billingAddress: BillingAddressSnapshot =
    metadata?.billingAddress && !metadata.billingAddress.sameAsShipping
      ? metadata.billingAddress
      : {
          sameAsShipping: true,
          fullName: customer.fullName,
          mobile: customer.mobile,
          email: customer.email,
          houseNumber: shippingAddress.houseNumber,
          streetArea: shippingAddress.streetArea,
          landmark: shippingAddress.landmark,
          addressLine: shippingAddress.addressLine,
          city: shippingAddress.city,
          state: shippingAddress.state,
          pincode: shippingAddress.pincode,
        }

  const rawItems = Array.isArray(order.orderItems) ? order.orderItems : []

  // First pass: collect item prices, MRP, SKU, configured variant GST
  const prelimItems = rawItems.map((item, idx) => {
    const savedMeta = metadata?.itemMeta?.[item.variantId] || variantMetaById[item.variantId]
    const qty = Math.max(1, Number(item.qty || 1))
    const protectionUnit = Number(item.protectionPlanPrice || 0)
    const unitPrice = round2(Number(item.price || 0) + protectionUnit)
    const lineSelling = round2(Number(item.subtotal || unitPrice * qty))
    const mrpBase = savedMeta?.mrp && savedMeta.mrp > Number(item.price || 0) ? round2(savedMeta.mrp) : Number(item.price || 0)
    const mrpUnit = round2(mrpBase + protectionUnit)
    const productDiscount = mrpUnit > unitPrice ? round2((mrpUnit - unitPrice) * qty) : 0
    const sku = (savedMeta?.sku || item.sku || '').trim()
    const taxRatePercent =
      savedMeta?.gstPercent != null && Number(savedMeta.gstPercent) > 0
        ? Number(savedMeta.gstPercent)
        : null
    const variantLabel = item.protectionPlanName
      ? `${item.variantName || 'Default'} + ${item.protectionPlanProvider || 'Onsitego'} ${item.protectionPlanName}${item.protectionPlanTenure ? ` (${item.protectionPlanTenure})` : ''}`
      : item.variantName || 'Default'

    return {
      serialNo: idx + 1,
      id: item.id,
      variantId: item.variantId,
      productName: item.productName,
      variantName: variantLabel,
      sku,
      qty,
      mrp: mrpUnit,
      unitPrice,
      productDiscount,
      lineSelling,
      taxRatePercent,
      primaryImageUrl: item.primaryImageUrl,
    }
  })

  const subtotal = round2(prelimItems.reduce((acc, i) => acc + i.lineSelling, 0))
  const productDiscount = round2(prelimItems.reduce((acc, i) => acc + i.productDiscount, 0))
  const mrpTotal = round2(subtotal + productDiscount)
  const couponDiscount = round2(Number(order.discountAmount ?? metadata?.couponDiscount ?? 0))
  const deliveryCharge = round2(Number(order.deliveryCharge ?? 0))
  const savedGstAmount = round2(Number(order.gstAmount ?? 0))
  const grandTotal = round2(Number(order.totalAmount ?? Math.max(0, subtotal - couponDiscount + deliveryCharge)))

  const netBeforeTaxIfExclusive = round2(Math.max(0, subtotal - couponDiscount + deliveryCharge))
  const isTaxExclusive =
    savedGstAmount > 0 && Math.abs(netBeforeTaxIfExclusive + savedGstAmount - grandTotal) <= 1.5
  const pricesIncludeTax = isTaxExclusive ? false : seller.pricesIncludeTax !== false

  const netGoodsPaid = round2(Math.max(0, grandTotal - deliveryCharge))

  let totalTax = 0
  const itemTaxAmounts: number[] = prelimItems.map(() => 0)
  const itemTaxableValues: number[] = prelimItems.map(() => 0)

  if (savedGstAmount > 0) {
    totalTax = savedGstAmount
    const weightBase = prelimItems.reduce((acc, i) => acc + i.lineSelling, 0) || 1
    let allocatedTax = 0
    prelimItems.forEach((item, idx) => {
      const lineShareOfGoods = round2(netGoodsPaid * (item.lineSelling / weightBase))
      const lineTax =
        idx === prelimItems.length - 1
          ? round2(totalTax - allocatedTax)
          : round2(totalTax * (item.lineSelling / weightBase))
      allocatedTax = round2(allocatedTax + lineTax)
      itemTaxAmounts[idx] = lineTax
      itemTaxableValues[idx] = isTaxExclusive
        ? round2(Math.max(0, item.lineSelling - round2(couponDiscount * (item.lineSelling / weightBase))))
        : round2(Math.max(0, lineShareOfGoods - lineTax))
    })
  } else if (prelimItems.some(i => i.taxRatePercent != null && i.taxRatePercent > 0)) {
    const weightBase = prelimItems.reduce((acc, i) => acc + i.lineSelling, 0) || 1
    prelimItems.forEach((item, idx) => {
      const rate = item.taxRatePercent || 0
      const lineShareOfGoods = round2(netGoodsPaid * (item.lineSelling / weightBase))
      if (rate > 0 && lineShareOfGoods > 0) {
        if (pricesIncludeTax) {
          const taxable = round2(lineShareOfGoods / (1 + rate / 100))
          const tax = round2(lineShareOfGoods - taxable)
          itemTaxableValues[idx] = taxable
          itemTaxAmounts[idx] = tax
        } else {
          // If backend already saved order without adding GST, do NOT invent extra GST on top of grandTotal
          itemTaxableValues[idx] = lineShareOfGoods
          itemTaxAmounts[idx] = 0
        }
      } else {
        itemTaxableValues[idx] = lineShareOfGoods
        itemTaxAmounts[idx] = 0
      }
    })
    totalTax = round2(itemTaxAmounts.reduce((acc, t) => acc + t, 0))
  } else {
    const weightBase = prelimItems.reduce((acc, i) => acc + i.lineSelling, 0) || 1
    prelimItems.forEach((item, idx) => {
      itemTaxableValues[idx] = round2(netGoodsPaid * (item.lineSelling / weightBase))
      itemTaxAmounts[idx] = 0
    })
    totalTax = 0
  }

  const taxableAmount = round2(itemTaxableValues.reduce((acc, v) => acc + v, 0))

  const items: InvoiceLineItem[] = prelimItems.map((item, idx) => ({
    serialNo: item.serialNo,
    id: item.id,
    variantId: item.variantId,
    productName: item.productName,
    variantName: item.variantName,
    sku: item.sku || 'Not Available',
    qty: item.qty,
    mrp: item.mrp,
    unitPrice: item.unitPrice,
    discountAmount: item.productDiscount,
    taxRatePercent: item.taxRatePercent,
    taxableValue: itemTaxableValues[idx],
    taxAmount: itemTaxAmounts[idx],
    lineTotal: isTaxExclusive
      ? round2(itemTaxableValues[idx] + itemTaxAmounts[idx])
      : round2(item.lineSelling),
    primaryImageUrl: item.primaryImageUrl,
  }))

  const sellerStateNorm = normalizeIndianState(seller.sellerState)
  const buyerStateNorm = normalizeIndianState(billingAddress.state || shippingAddress.state)

  let taxMode: GstTaxMode = 'NONE'
  let cgstAmount = 0
  let sgstAmount = 0
  let igstAmount = 0

  if (totalTax > 0) {
    if (sellerStateNorm && buyerStateNorm) {
      if (sellerStateNorm === buyerStateNorm) {
        taxMode = 'INTRA_STATE'
        cgstAmount = round2(totalTax / 2)
        sgstAmount = round2(totalTax - cgstAmount)
      } else {
        taxMode = 'INTER_STATE'
        igstAmount = totalTax
      }
    } else {
      taxMode = 'COMBINED_GST'
    }
  }

  const distinctRates = Array.from(
    new Set(prelimItems.map(i => i.taxRatePercent).filter((r): r is number => r != null && r > 0))
  )
  const effectiveTaxPercent =
    distinctRates.length === 1
      ? distinctRates[0]
      : taxableAmount > 0 && totalTax > 0
      ? round2((totalTax / taxableAmount) * 100)
      : null

  const paymentStatus = String(order.paymentStatus || metadata?.paymentSnapshot?.status || 'PENDING')
  const isPaid = paymentStatus === 'SUCCESS'
  const isCancelledOrRefunded =
    order.orderStatus === 'CANCELLED' || paymentStatus === 'REFUNDED'

  const amountPaid = isPaid ? grandTotal : 0
  const balanceDue = isPaid || isCancelledOrRefunded ? 0 : grandTotal

  const assignedInvoiceNumber = order.invoiceNumber || metadata?.invoiceNumber || null
  const invoiceDate =
    order.invoiceDate ||
    metadata?.invoiceDate ||
    order.paidAt ||
    (assignedInvoiceNumber ? order.placedAt : null)
  const invoiceTitle: 'TAX INVOICE' | 'INVOICE' = seller.gstin ? 'TAX INVOICE' : 'INVOICE'
  const appliedCardName = order.appliedCardName || null
  const discountLabel = appliedCardName
    ? `Card Discount (${appliedCardName})`
    : metadata?.couponCode
      ? `Coupon Discount (${metadata.couponCode})`
      : 'Discount'

  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    invoiceTitle,
    invoiceNumber: assignedInvoiceNumber,
    invoiceDate,
    placedAt: order.placedAt,
    orderStatus: order.orderStatus,
    seller,
    customer,
    shippingAddress,
    billingAddress,
    payment: {
      method: order.paymentMethod || metadata?.paymentSnapshot?.method || 'ONLINE',
      status: paymentStatus,
      txnId: order.txnId || metadata?.paymentSnapshot?.txnId || null,
      paidAt: order.paidAt || metadata?.paymentSnapshot?.paidAt || null,
    },
    items,
    summary: {
      subtotal,
      mrpTotal,
      productDiscount,
      couponDiscount,
      couponCode: metadata?.couponCode || null,
      appliedCardName,
      discountLabel,
      deliveryCharge,
      taxableAmount,
      totalTax,
      taxMode,
      cgstAmount,
      sgstAmount,
      igstAmount,
      effectiveTaxPercent,
      pricesIncludeTax,
      grandTotal,
      amountPaid,
      balanceDue,
    },
    hasStoredCustomerDetails: Boolean(customer.fullName || customer.mobile || customer.email),
  }
}

/**
 * Adapts the structured backend GST Invoice DTO into ResolvedOrderInvoiceData for preview & PDF generation.
 */
export function mapBackendInvoiceToResolved(
  dto: BackendOrderInvoiceDTO,
  fallbackOrder?: OrderResponseDTO | null
): ResolvedOrderInvoiceData {
  const seller = buildSellerDetails(null, dto.seller || undefined)

  const shippingAddress = parseStructuredAddress(
    fallbackOrder?.address || null,
    (dto.shippingAddress as Partial<StructuredAddressSnapshot>) || null
  )
  const customer: CustomerInfoSnapshot = {
    fullName:
      dto.customer?.fullName?.trim() ||
      fallbackOrder?.customerName?.trim() ||
      fallbackOrder?.address?.recipientName?.trim() ||
      '',
    mobile:
      dto.customer?.mobile?.trim() ||
      fallbackOrder?.customerPhone?.trim() ||
      fallbackOrder?.address?.phone?.trim() ||
      '',
    email: dto.customer?.email?.trim() || fallbackOrder?.customerEmail?.trim() || '',
  }

  const rawBilling = dto.billingAddress as Partial<BillingAddressSnapshot> | null
  const billingAddress: BillingAddressSnapshot =
    rawBilling && rawBilling.sameAsShipping === false
      ? {
          sameAsShipping: false,
          fullName: rawBilling.fullName || customer.fullName,
          mobile: rawBilling.mobile || customer.mobile,
          email: rawBilling.email || customer.email,
          houseNumber: rawBilling.houseNumber,
          streetArea: rawBilling.streetArea,
          landmark: rawBilling.landmark,
          addressLine: rawBilling.addressLine || '',
          city: rawBilling.city || '',
          state: rawBilling.state || '',
          pincode: rawBilling.pincode || '',
        }
      : {
          sameAsShipping: true,
          fullName: customer.fullName,
          mobile: customer.mobile,
          email: customer.email,
          houseNumber: shippingAddress.houseNumber,
          streetArea: shippingAddress.streetArea,
          landmark: shippingAddress.landmark,
          addressLine: shippingAddress.addressLine,
          city: shippingAddress.city,
          state: shippingAddress.state,
          pincode: shippingAddress.pincode,
        }

  const dtoItems = Array.isArray(dto.items) ? dto.items : []
  const items: InvoiceLineItem[] =
    dtoItems.length > 0
      ? dtoItems.map((item, idx) => {
          const qty = Math.max(1, Number(item.qty || 1))
          const unitPrice = round2(Number(item.unitPrice || 0))
          const lineTotal = round2(Number(item.lineTotal || unitPrice * qty))
          const taxableValue = round2(Number(item.taxableValue ?? lineTotal))
          const taxAmount = round2(Number(item.taxAmount ?? 0))
          const mrp = item.mrp && item.mrp > unitPrice ? round2(item.mrp) : unitPrice
          return {
            serialNo: item.serialNo || idx + 1,
            id: item.id || `${dto.orderId}-item-${idx}`,
            variantId: item.variantId || '',
            productName: item.productName,
            variantName: item.variantName || 'Default',
            sku: item.sku?.trim() || 'Not Available',
            qty,
            mrp,
            unitPrice,
            discountAmount: round2(Number(item.discountAmount ?? Math.max(0, (mrp - unitPrice) * qty))),
            taxRatePercent: item.taxRatePercent != null ? Number(item.taxRatePercent) : null,
            taxableValue,
            taxAmount,
            lineTotal,
            primaryImageUrl: item.primaryImageUrl,
          }
        })
      : fallbackOrder
        ? resolveOrderInvoiceData({ order: fallbackOrder, seller }).items
        : []

  const sum = dto.summary || {}
  const subtotal = round2(
    Number(
      sum.subtotalSelling ??
        items.reduce((acc, item) => acc + round2(item.unitPrice * item.qty), 0)
    )
  )
  const productDiscount = round2(
    Number(sum.mrpSavings ?? items.reduce((acc, item) => acc + item.discountAmount, 0))
  )
  const mrpTotal = round2(subtotal + productDiscount)
  const discountAmount = round2(
    Number(sum.discountAmount ?? dto.discountAmount ?? fallbackOrder?.discountAmount ?? 0)
  )
  const deliveryCharge = round2(
    Number(sum.deliveryCharge ?? dto.deliveryCharge ?? fallbackOrder?.deliveryCharge ?? 0)
  )
  const totalTax = round2(
    Number(
      sum.taxTotal ??
        dto.gstAmount ??
        fallbackOrder?.gstAmount ??
        items.reduce((acc, item) => acc + item.taxAmount, 0)
    )
  )
  const taxableAmount = round2(
    Number(sum.taxableValue ?? items.reduce((acc, item) => acc + item.taxableValue, 0))
  )
  const grandTotal = round2(
    Number(
      sum.grandTotal ??
        dto.totalAmount ??
        fallbackOrder?.totalAmount ??
        Math.max(0, subtotal - discountAmount + deliveryCharge)
    )
  )

  const paymentStatus = String(dto.paymentStatus || fallbackOrder?.paymentStatus || 'PENDING')
  const orderStatus = (dto.orderStatus || fallbackOrder?.orderStatus || 'PLACED') as OrderResponseDTO['orderStatus']
  const isPaid = paymentStatus === 'SUCCESS'
  const isCancelledOrRefunded = orderStatus === 'CANCELLED' || paymentStatus === 'REFUNDED'
  const amountPaid = round2(Number(sum.amountPaid ?? (isPaid ? grandTotal : 0)))
  const balanceDue = round2(
    Number(sum.balanceDue ?? (isPaid || isCancelledOrRefunded ? 0 : grandTotal))
  )

  let cgstAmount = round2(Number(sum.cgstTotal ?? 0))
  let sgstAmount = round2(Number(sum.sgstTotal ?? 0))
  let igstAmount = round2(Number(sum.igstTotal ?? 0))
  let taxMode: GstTaxMode = 'NONE'

  if (igstAmount > 0 || (dto.isInterstate && totalTax > 0)) {
    taxMode = 'INTER_STATE'
    if (igstAmount <= 0) igstAmount = totalTax
  } else if (cgstAmount > 0 || sgstAmount > 0) {
    taxMode = 'INTRA_STATE'
  } else if (totalTax > 0) {
    const sellerNorm = normalizeIndianState(seller.sellerState)
    const buyerNorm = normalizeIndianState(billingAddress.state || shippingAddress.state)
    if (sellerNorm && buyerNorm) {
      if (sellerNorm === buyerNorm) {
        taxMode = 'INTRA_STATE'
        cgstAmount = round2(totalTax / 2)
        sgstAmount = round2(totalTax - cgstAmount)
      } else {
        taxMode = 'INTER_STATE'
        igstAmount = totalTax
      }
    } else {
      taxMode = 'COMBINED_GST'
    }
  }

  const distinctRates = Array.from(
    new Set(items.map((i) => i.taxRatePercent).filter((r): r is number => r != null && r > 0))
  )
  const effectiveTaxPercent =
    distinctRates.length === 1
      ? distinctRates[0]
      : taxableAmount > 0 && totalTax > 0
        ? round2((totalTax / taxableAmount) * 100)
        : null

  const appliedCardName = dto.appliedCardName || fallbackOrder?.appliedCardName || null
  const discountLabel = appliedCardName ? `Card Discount (${appliedCardName})` : 'Card / Instant Discount'

  return {
    orderId: dto.orderId || fallbackOrder?.id || '',
    orderNumber: dto.orderNumber || fallbackOrder?.orderNumber || '',
    invoiceTitle: seller.gstin ? 'TAX INVOICE' : 'INVOICE',
    invoiceNumber: dto.invoiceNumber ?? fallbackOrder?.invoiceNumber ?? null,
    invoiceDate: dto.invoiceDate ?? fallbackOrder?.invoiceDate ?? dto.paidAt ?? null,
    placedAt: dto.placedAt || fallbackOrder?.placedAt || new Date().toISOString(),
    orderStatus,
    seller,
    customer,
    shippingAddress,
    billingAddress,
    payment: {
      method: dto.paymentMethod || fallbackOrder?.paymentMethod || 'ONLINE',
      status: paymentStatus,
      txnId: dto.txnId || fallbackOrder?.txnId || null,
      paidAt: dto.paidAt || fallbackOrder?.paidAt || null,
    },
    items,
    summary: {
      subtotal,
      mrpTotal,
      productDiscount,
      couponDiscount: discountAmount,
      couponCode: null,
      appliedCardName,
      discountLabel,
      deliveryCharge,
      taxableAmount,
      totalTax,
      taxMode,
      cgstAmount,
      sgstAmount,
      igstAmount,
      effectiveTaxPercent,
      pricesIncludeTax: seller.pricesIncludeTax,
      grandTotal,
      amountPaid,
      balanceDue,
    },
    hasStoredCustomerDetails: Boolean(customer.fullName || customer.mobile || customer.email),
  }
}
