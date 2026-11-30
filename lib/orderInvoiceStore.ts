import fs from 'node:fs'
import path from 'node:path'
import type {
  BillingAddressSnapshot,
  CustomerInfoSnapshot,
  InvoiceBusinessSettings,
  OrderMetadataRecord,
  SavedOrderLineMeta,
  StoredAddressProfile,
  StructuredAddressSnapshot,
} from './invoiceCalculator'

interface OrderInvoiceDatabase {
  version: number
  counters: Record<string, number>
  ordersById: Record<string, OrderMetadataRecord>
  orderIdByNumber: Record<string, string>
  addressProfiles: Record<string, StoredAddressProfile>
  invoiceSettings: Partial<InvoiceBusinessSettings>
}

const DEFAULT_DB: OrderInvoiceDatabase = {
  version: 1,
  counters: {},
  ordersById: {},
  orderIdByNumber: {},
  addressProfiles: {},
  invoiceSettings: {},
}

const PRIMARY_DATA_DIR = path.join(process.cwd(), 'data')
const FALLBACK_DATA_DIR = path.join(process.cwd(), '.cache', 'manoj-data')
const FILE_NAME = 'order-invoices.json'
const LOCK_NAME = 'order-invoices.lock'

let inProcessQueue: Promise<unknown> = Promise.resolve()

function resolveActiveDataDir(): string {
  for (const dir of [PRIMARY_DATA_DIR, FALLBACK_DATA_DIR]) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      const probe = path.join(dir, '.write-test')
      fs.writeFileSync(probe, 'ok', 'utf8')
      fs.unlinkSync(probe)
      return dir
    } catch {
      // Try next writable directory
    }
  }
  return PRIMARY_DATA_DIR
}

function readDbFromDisk(): OrderInvoiceDatabase {
  const candidates = [
    path.join(PRIMARY_DATA_DIR, FILE_NAME),
    path.join(FALLBACK_DATA_DIR, FILE_NAME),
  ]

  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue
      const raw = fs.readFileSync(filePath, 'utf8')
      const parsed = JSON.parse(raw) as Partial<OrderInvoiceDatabase>
      return {
        version: 1,
        counters: parsed.counters && typeof parsed.counters === 'object' ? { ...parsed.counters } : {},
        ordersById: parsed.ordersById && typeof parsed.ordersById === 'object' ? { ...parsed.ordersById } : {},
        orderIdByNumber:
          parsed.orderIdByNumber && typeof parsed.orderIdByNumber === 'object' ? { ...parsed.orderIdByNumber } : {},
        addressProfiles:
          parsed.addressProfiles && typeof parsed.addressProfiles === 'object' ? { ...parsed.addressProfiles } : {},
        invoiceSettings:
          parsed.invoiceSettings && typeof parsed.invoiceSettings === 'object' ? { ...parsed.invoiceSettings } : {},
      }
    } catch {
      // Fallback to next copy
    }
  }

  return {
    version: 1,
    counters: {},
    ordersById: {},
    orderIdByNumber: {},
    addressProfiles: {},
    invoiceSettings: {},
  }
}

function writeDbAtomically(db: OrderInvoiceDatabase): void {
  const serialized = JSON.stringify(db, null, 2)
  const targets = [
    path.join(PRIMARY_DATA_DIR, FILE_NAME),
    path.join(FALLBACK_DATA_DIR, FILE_NAME),
  ]

  let anyWritten = false
  for (const filePath of targets) {
    try {
      const dir = path.dirname(filePath)
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true })
      }
      const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
      fs.writeFileSync(tmpPath, serialized, 'utf8')
      fs.renameSync(tmpPath, filePath)
      anyWritten = true
    } catch {
      // Continue attempting mirror directory
    }
  }

  if (!anyWritten) {
    throw new Error('Unable to persist order invoice store to writable storage')
  }
}

function sleepSync(ms: number): void {
  const end = Date.now() + ms
  while (Date.now() < end) {
    // brief spin only under contention
  }
}

async function withDbLock<T>(fn: (db: OrderInvoiceDatabase) => { result: T; dirty: boolean }): Promise<T> {
  const run = async (): Promise<T> => {
    const dir = resolveActiveDataDir()
    const lockPath = path.join(dir, LOCK_NAME)
    let lockFd: number | null = null

    for (let attempt = 0; attempt < 40; attempt++) {
      try {
        lockFd = fs.openSync(lockPath, 'wx')
        break
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code
        if (code === 'EEXIST') {
          try {
            const stat = fs.statSync(lockPath)
            if (Date.now() - stat.mtimeMs > 10000) {
              fs.unlinkSync(lockPath)
              continue
            }
          } catch {}
          sleepSync(25)
          continue
        }
        break
      }
    }

    try {
      const db = readDbFromDisk()
      const { result, dirty } = fn(db)
      if (dirty) {
        writeDbAtomically(db)
      }
      return result
    } finally {
      if (lockFd !== null) {
        try {
          fs.closeSync(lockFd)
        } catch {}
        try {
          fs.unlinkSync(lockPath)
        } catch {}
      }
    }
  }

  const next = inProcessQueue.then(run, run)
  inProcessQueue = next.catch(() => {})
  return next
}

export function getIndianFinancialYear(dateInput?: string | Date | null): string {
  const date = dateInput ? new Date(dateInput) : new Date()
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(safeDate)

  const year = Number(parts.find(p => p.type === 'year')?.value || safeDate.getFullYear())
  const month = Number(parts.find(p => p.type === 'month')?.value || safeDate.getMonth() + 1)

  const fyStart = month >= 4 ? year : year - 1
  const fyEndShort = String((fyStart + 1) % 100).padStart(2, '0')
  return `${fyStart}-${fyEndShort}`
}

function allocateNextInvoiceNumber(
  db: OrderInvoiceDatabase,
  prefixInput?: string,
  dateInput?: string | null
): string {
  const prefix = (prefixInput || db.invoiceSettings?.invoicePrefix || 'EMI')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '') || 'EMI'
  const fy = getIndianFinancialYear(dateInput)
  const counterKey = `${prefix}/${fy}`

  const existingNumbers = new Set(
    Object.values(db.ordersById)
      .map(r => r.invoiceNumber)
      .filter((n): n is string => Boolean(n))
  )

  let seq = Number(db.counters[counterKey] || 0)
  let candidate = ''
  do {
    seq += 1
    candidate = `${prefix}/${fy}/${String(seq).padStart(4, '0')}`
  } while (existingNumbers.has(candidate))

  db.counters[counterKey] = seq
  return candidate
}

export async function saveAddressProfile(profile: StoredAddressProfile): Promise<StoredAddressProfile> {
  return withDbLock(db => {
    const existing = db.addressProfiles[profile.addressId]
    const merged: StoredAddressProfile = {
      ...existing,
      ...profile,
      fullName: profile.fullName?.trim() || existing?.fullName || '',
      mobile: profile.mobile?.trim() || existing?.mobile || '',
      email: profile.email?.trim() || existing?.email || '',
      houseNumber: profile.houseNumber?.trim() || existing?.houseNumber || '',
      streetArea: profile.streetArea?.trim() || existing?.streetArea || '',
      landmark: profile.landmark?.trim() ?? existing?.landmark ?? '',
      updatedAt: new Date().toISOString(),
    }
    db.addressProfiles[profile.addressId] = merged
    return { result: merged, dirty: true }
  })
}

export function getAddressProfile(addressId?: string | null): StoredAddressProfile | null {
  if (!addressId) return null
  const db = readDbFromDisk()
  return db.addressProfiles[addressId] || null
}

export interface RecordOrderInput {
  orderId: string
  orderNumber: string
  existingBackendInvoiceNumber?: string | null
  placedAt?: string | null
  paidAt?: string | null
  customer?: Partial<CustomerInfoSnapshot>
  shippingAddress?: Partial<StructuredAddressSnapshot>
  billingAddress?: Partial<BillingAddressSnapshot>
  addressId?: string
  couponCode?: string | null
  couponDiscount?: number
  itemMeta?: Record<string, SavedOrderLineMeta>
  paymentSnapshot?: {
    method?: string
    status?: string
    txnId?: string
    paidAt?: string
  }
  generateInvoice?: boolean
}

export async function recordOrderMetadataAndInvoice(
  input: RecordOrderInput
): Promise<OrderMetadataRecord> {
  return withDbLock(db => {
    const now = new Date().toISOString()
    const existing = db.ordersById[input.orderId]
    const addrProfile = input.addressId ? db.addressProfiles[input.addressId] : undefined

    const customer: CustomerInfoSnapshot = {
      fullName:
        input.customer?.fullName?.trim() ||
        existing?.customer?.fullName?.trim() ||
        addrProfile?.fullName?.trim() ||
        '',
      mobile:
        input.customer?.mobile?.trim() ||
        existing?.customer?.mobile?.trim() ||
        addrProfile?.mobile?.trim() ||
        '',
      email:
        input.customer?.email?.trim() ||
        existing?.customer?.email?.trim() ||
        addrProfile?.email?.trim() ||
        '',
    }

    const shippingAddress: StructuredAddressSnapshot = {
      label: input.shippingAddress?.label || existing?.shippingAddress?.label || addrProfile?.label || '',
      houseNumber:
        input.shippingAddress?.houseNumber?.trim() ||
        existing?.shippingAddress?.houseNumber?.trim() ||
        addrProfile?.houseNumber?.trim() ||
        '',
      streetArea:
        input.shippingAddress?.streetArea?.trim() ||
        existing?.shippingAddress?.streetArea?.trim() ||
        addrProfile?.streetArea?.trim() ||
        '',
      landmark:
        input.shippingAddress?.landmark?.trim() ??
        existing?.shippingAddress?.landmark ??
        addrProfile?.landmark ??
        '',
      addressLine:
        input.shippingAddress?.addressLine?.trim() ||
        existing?.shippingAddress?.addressLine?.trim() ||
        addrProfile?.addressLine?.trim() ||
        '',
      city:
        input.shippingAddress?.city?.trim() ||
        existing?.shippingAddress?.city?.trim() ||
        addrProfile?.city?.trim() ||
        '',
      state:
        input.shippingAddress?.state?.trim() ||
        existing?.shippingAddress?.state?.trim() ||
        addrProfile?.state?.trim() ||
        '',
      pincode:
        input.shippingAddress?.pincode?.trim() ||
        existing?.shippingAddress?.pincode?.trim() ||
        addrProfile?.pincode?.trim() ||
        '',
      lat: input.shippingAddress?.lat ?? existing?.shippingAddress?.lat ?? addrProfile?.lat,
      lng: input.shippingAddress?.lng ?? existing?.shippingAddress?.lng ?? addrProfile?.lng,
    }

    const incomingBilling = input.billingAddress
    const billingAddress: BillingAddressSnapshot =
      incomingBilling && incomingBilling.sameAsShipping === false
        ? {
            sameAsShipping: false,
            fullName: incomingBilling.fullName?.trim() || customer.fullName,
            mobile: incomingBilling.mobile?.trim() || customer.mobile,
            email: incomingBilling.email?.trim() || customer.email,
            houseNumber: incomingBilling.houseNumber?.trim() || '',
            streetArea: incomingBilling.streetArea?.trim() || '',
            landmark: incomingBilling.landmark?.trim() || '',
            addressLine: incomingBilling.addressLine?.trim() || '',
            city: incomingBilling.city?.trim() || '',
            state: incomingBilling.state?.trim() || '',
            pincode: incomingBilling.pincode?.trim() || '',
          }
        : existing?.billingAddress && !existing.billingAddress.sameAsShipping
        ? existing.billingAddress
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

    // Preserve any previously allocated or backend-assigned invoice number!
    let invoiceNumber =
      existing?.invoiceNumber ||
      (input.existingBackendInvoiceNumber && input.existingBackendInvoiceNumber.trim()) ||
      undefined

    let invoiceDate =
      existing?.invoiceDate ||
      (invoiceNumber ? input.paidAt || input.placedAt || now : undefined)

    if (!invoiceNumber && input.generateInvoice !== false) {
      invoiceNumber = allocateNextInvoiceNumber(
        db,
        db.invoiceSettings?.invoicePrefix,
        input.paidAt || input.placedAt || now
      )
      invoiceDate = input.paidAt || input.placedAt || now
    }

    const mergedItemMeta: Record<string, SavedOrderLineMeta> = {
      ...(existing?.itemMeta || {}),
      ...(input.itemMeta || {}),
    }

    const record: OrderMetadataRecord = {
      orderId: input.orderId,
      orderNumber: input.orderNumber || existing?.orderNumber || '',
      invoiceNumber,
      invoiceDate,
      customer,
      shippingAddress,
      billingAddress,
      couponCode: input.couponCode ?? existing?.couponCode ?? null,
      couponDiscount: input.couponDiscount ?? existing?.couponDiscount,
      itemMeta: mergedItemMeta,
      paymentSnapshot: {
        ...existing?.paymentSnapshot,
        ...input.paymentSnapshot,
      },
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    }

    db.ordersById[input.orderId] = record
    if (record.orderNumber) {
      db.orderIdByNumber[record.orderNumber] = input.orderId
    }

    return { result: record, dirty: true }
  })
}

export async function ensureInvoiceNumberForOrder(params: {
  orderId: string
  orderNumber: string
  existingBackendInvoiceNumber?: string | null
  placedAt?: string | null
  paidAt?: string | null
}): Promise<OrderMetadataRecord> {
  const existing = getOrderMetadata(params.orderId)
  if (existing?.invoiceNumber) {
    return existing
  }
  return recordOrderMetadataAndInvoice({
    orderId: params.orderId,
    orderNumber: params.orderNumber,
    existingBackendInvoiceNumber: params.existingBackendInvoiceNumber,
    placedAt: params.placedAt,
    paidAt: params.paidAt,
    generateInvoice: true,
  })
}

export function getOrderMetadata(orderId?: string | null): OrderMetadataRecord | null {
  if (!orderId) return null
  const db = readDbFromDisk()
  if (db.ordersById[orderId]) return db.ordersById[orderId]
  const mappedId = db.orderIdByNumber[orderId]
  return mappedId ? db.ordersById[mappedId] || null : null
}

export function getOrderMetadataBatch(orderIds: string[]): Record<string, OrderMetadataRecord> {
  const db = readDbFromDisk()
  const out: Record<string, OrderMetadataRecord> = {}
  for (const id of orderIds) {
    if (!id) continue
    if (db.ordersById[id]) {
      out[id] = db.ordersById[id]
    } else if (db.orderIdByNumber[id] && db.ordersById[db.orderIdByNumber[id]]) {
      out[id] = db.ordersById[db.orderIdByNumber[id]]
    }
  }
  return out
}

export function getStoredInvoiceBusinessSettings(): Partial<InvoiceBusinessSettings> {
  const db = readDbFromDisk()
  return db.invoiceSettings || {}
}

export async function saveStoredInvoiceBusinessSettings(
  updates: Partial<InvoiceBusinessSettings>
): Promise<Partial<InvoiceBusinessSettings>> {
  return withDbLock(db => {
    const merged: Partial<InvoiceBusinessSettings> = {
      ...db.invoiceSettings,
      ...updates,
      gstin: updates.gstin !== undefined ? updates.gstin.trim().toUpperCase() : db.invoiceSettings?.gstin,
      invoicePrefix:
        updates.invoicePrefix !== undefined
          ? updates.invoicePrefix.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'EMI'
          : db.invoiceSettings?.invoicePrefix,
      updatedAt: new Date().toISOString(),
    }
    db.invoiceSettings = merged
    return { result: merged, dirty: true }
  })
}
