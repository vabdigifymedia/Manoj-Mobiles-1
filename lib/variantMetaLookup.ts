import { API_BASE_URL } from './apiConfig'
import type { SavedOrderLineMeta } from './invoiceCalculator'
import type { PageResponse, ProductListResponseDTO, ProductResponseDTO } from './types'

interface CachedVariantMap {
  expiresAt: number
  byVariantId: Record<string, SavedOrderLineMeta>
}

const CACHE_TTL_MS = 5 * 60 * 1000
let cacheEntry: CachedVariantMap | null = null

export async function resolveVariantMetaMap(
  neededVariantIds?: string[]
): Promise<Record<string, SavedOrderLineMeta>> {
  const now = Date.now()
  if (cacheEntry && cacheEntry.expiresAt > now) {
    if (!neededVariantIds || neededVariantIds.every(id => Boolean(cacheEntry?.byVariantId[id]))) {
      return cacheEntry.byVariantId
    }
  }

  const map: Record<string, SavedOrderLineMeta> = { ...(cacheEntry?.byVariantId || {}) }

  try {
    const productIds: string[] = []
    for (let page = 0; page < 10; page++) {
      const res = await fetch(`${API_BASE_URL}/api/public/products?page=${page}&size=100`, {
        cache: 'no-store',
      })
      if (!res.ok) break
      const json = (await res.json()) as { data?: PageResponse<ProductListResponseDTO> }
      const rows = json?.data?.content || []
      rows.forEach(p => {
        if (p?.id) productIds.push(p.id)
      })
      if (json?.data?.last !== false || rows.length < 100) break
    }

    const batchSize = 10
    for (let i = 0; i < productIds.length; i += batchSize) {
      if (neededVariantIds && neededVariantIds.length > 0 && neededVariantIds.every(id => Boolean(map[id]))) {
        break
      }
      const batch = productIds.slice(i, i + batchSize)
      const details = await Promise.all(
        batch.map(async id => {
          try {
            const res = await fetch(`${API_BASE_URL}/api/public/products/${encodeURIComponent(id)}`, {
              cache: 'no-store',
            })
            if (!res.ok) return null
            const json = (await res.json()) as { data?: ProductResponseDTO }
            return json?.data || null
          } catch {
            return null
          }
        })
      )

      for (const product of details) {
        for (const variant of product?.variants || []) {
          if (!variant?.id) continue
          map[variant.id] = {
            variantId: variant.id,
            sku: variant.sku || undefined,
            mrp: typeof variant.mrp === 'number' ? variant.mrp : undefined,
            gstPercent: typeof variant.gstPercent === 'number' ? variant.gstPercent : undefined,
          }
        }
      }
    }

    cacheEntry = {
      expiresAt: now + CACHE_TTL_MS,
      byVariantId: map,
    }
  } catch {
    // Non-fatal fallback
  }

  return map
}
