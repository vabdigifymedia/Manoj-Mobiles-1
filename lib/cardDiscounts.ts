import type { ProductCardDiscountDTO } from './types'

export interface ComputedCardOffer {
  rule: ProductCardDiscountDTO
  savings: number
  effectivePrice: number
  meetsMinAmount: boolean
}

/**
 * Computes exact ₹ savings for a single unit/line price under a ProductCardDiscount rule.
 */
export function computeCardDiscountSavings(
  sellingPrice: number,
  rule?: Partial<ProductCardDiscountDTO> | null
): number {
  if (!rule || rule.isActive === false) return 0
  const price = Number(sellingPrice) || 0
  const value = Number(rule.discountValue) || 0
  if (price <= 0 || value <= 0) return 0

  const minAmount = rule.minOrderAmount != null ? Number(rule.minOrderAmount) : 0
  if (minAmount > 0 && price < minAmount) return 0

  if (rule.discountType === 'FLAT') {
    return Math.min(price, Math.round(value))
  }

  const rawPercent = Math.round((price * value) / 100)
  const cap = rule.maxDiscountAmount != null ? Number(rule.maxDiscountAmount) : 0
  const capped = cap > 0 ? Math.min(rawPercent, Math.round(cap)) : rawPercent
  return Math.min(price, Math.max(0, capped))
}

/**
 * Resolves all active card discount offers sorted by highest instant savings for a price.
 */
export function resolveProductCardOffers(
  sellingPrice: number,
  discounts?: ProductCardDiscountDTO[] | null,
  fallbackBest?: ProductCardDiscountDTO | null
): ComputedCardOffer[] {
  const source =
    Array.isArray(discounts) && discounts.length > 0
      ? discounts
      : fallbackBest
        ? [fallbackBest]
        : []

  const price = Number(sellingPrice) || 0

  return source
    .filter((rule) => rule && rule.isActive !== false && Number(rule.discountValue) > 0)
    .map((rule) => {
      const minAmount = rule.minOrderAmount != null ? Number(rule.minOrderAmount) : 0
      const meetsMinAmount = !(minAmount > 0 && price < minAmount)
      const savings = computeCardDiscountSavings(price, rule)
      return {
        rule,
        savings,
        effectivePrice: Math.max(0, price - savings),
        meetsMinAmount,
      }
    })
    .sort((a, b) => b.savings - a.savings)
}

/**
 * Formats a concise single-line offer string for Shop / Listing cards.
 * Returns empty string when no active card discount exists.
 */
export function formatCardOfferBadge(
  sellingPrice: number,
  discounts?: ProductCardDiscountDTO[] | null,
  fallbackBest?: ProductCardDiscountDTO | null
): string {
  const offers = resolveProductCardOffers(sellingPrice, discounts, fallbackBest)
  const best = offers.find((item) => item.savings > 0) || offers[0]
  if (!best) return ''

  const cardLabel = best.rule.bankCardName || best.rule.cardName || best.rule.bankCode || 'Bank Card'
  if (best.savings > 0) {
    return `Save ₹${best.savings.toLocaleString('en-IN')} on ${cardLabel}`
  }

  if (best.rule.discountType === 'FLAT') {
    return `₹${Number(best.rule.discountValue).toLocaleString('en-IN')} Off on ${cardLabel}`
  }

  const capText = best.rule.maxDiscountAmount
    ? ` (Upto ₹${Number(best.rule.maxDiscountAmount).toLocaleString('en-IN')})`
    : ''
  return `${Number(best.rule.discountValue)}% Off${capText} on ${cardLabel}`
}
