import type {
  CreateProtectionPlanRequestDTO,
  ProductProtectionPlanDTO,
  ProtectionPlanResponseDTO,
} from './types'

export interface ComputedProtectionPlanOffer {
  rule: ProductProtectionPlanDTO
  name: string
  providerName: string
  providerLogoUrl?: string | null
  tenureLabel: string
  coverageSummary?: string | null
  coPayText?: string | null
  launchOfferBadge?: string | null
  computedPrice: number
  isVariantOverride: boolean
}

/**
 * Standard Onsitego rate-sheet presets provided by the store owner.
 */
export const STANDARD_ONSITEGO_PRESETS: CreateProtectionPlanRequestDTO[] = [
  {
    name: 'Screen Protection',
    providerName: 'Onsitego',
    planType: 'SCREEN_PROTECTION',
    tenureLabel: '1 Year',
    tenureMonths: 12,
    coverageSummary: '1 Screen Replacement against accidental & physical cracks',
    coPayInfo: 'Standard brand co-pay applicable if specified',
    defaultPricingType: 'PERCENT',
    defaultPriceValue: 8,
    displayOrder: 0,
    isActive: true,
  },
  {
    name: '1 Year Damage Protection',
    providerName: 'Onsitego',
    planType: 'SPILLS_AND_DROPS',
    tenureLabel: '1 Year',
    tenureMonths: 12,
    coverageSummary: 'Accidental, liquid spills & drops protection',
    coPayInfo: 'Nil / Minimal deductible',
    defaultPricingType: 'PERCENT',
    defaultPriceValue: 12.5,
    displayOrder: 1,
    isActive: true,
  },
  {
    name: '2 Years Total Protection',
    providerName: 'Onsitego',
    planType: 'TOTAL_PROTECTION',
    tenureLabel: '2 Years',
    tenureMonths: 24,
    coverageSummary: 'Comprehensive 2-year accidental damage & malfunction cover',
    coPayInfo: 'Nil / Minimal deductible',
    defaultPricingType: 'PERCENT',
    defaultPriceValue: 17,
    displayOrder: 2,
    isActive: true,
  },
  {
    name: '3 Years Screen Protection Pro',
    providerName: 'Onsitego',
    planType: 'SCREEN_PROTECTION',
    tenureLabel: '3 Years',
    tenureMonths: 36,
    coverageSummary: 'Extended 3-year front display & glass protection',
    coPayInfo: 'Standard deductible',
    defaultPricingType: 'PERCENT',
    defaultPriceValue: 13.99,
    displayOrder: 3,
    isActive: true,
  },
  {
    name: '3 Years MTC Total Protection Pro',
    providerName: 'Onsitego',
    planType: 'TOTAL_PROTECTION',
    tenureLabel: '3 Years',
    tenureMonths: 36,
    coverageSummary: '3 Years all-round screen, liquid spills & extended warranty pro',
    coPayInfo: 'Nil / Standard terms apply',
    defaultPricingType: 'PERCENT',
    defaultPriceValue: 21.99,
    displayOrder: 4,
    isActive: true,
  },
]

/**
 * Computes exact ₹ protection plan price for a single unit of a variant.
 */
export function computeProtectionPlanPrice(
  sellingPrice: number,
  rule?: (Pick<ProductProtectionPlanDTO, 'pricingType' | 'priceValue'> & { isActive?: boolean }) | null
): number {
  if (!rule || rule.isActive === false) return 0
  const val = Number(rule.priceValue) || 0
  if (val <= 0) return 0

  if (rule.pricingType === 'FLAT') {
    return Math.round(val)
  }

  const base = Number(sellingPrice) || 0
  if (base <= 0) return 0
  return Math.round((base * val) / 100)
}

/**
 * Resolves all active protection plans applicable to the selected variant.
 * Variant-specific rules (`rule.variantId === variantId`) take precedence over product-wide rules (`variantId == null`) for the same protectionPlanId.
 */
export function resolveProtectionPlansForVariant(
  variantId: string | null | undefined,
  variantSellingPrice: number,
  rules?: ProductProtectionPlanDTO[] | null,
  masterPlansById?: Map<string, ProtectionPlanResponseDTO>
): ComputedProtectionPlanOffer[] {
  if (!Array.isArray(rules) || rules.length === 0) return []

  const activeRules = rules.filter((r) => r && r.isActive !== false && Number(r.priceValue) > 0)
  const resolvedByPlanId = new Map<string, ProductProtectionPlanDTO>()

  // First apply product-wide rules (variantId == null/empty)
  for (const rule of activeRules) {
    if (!rule.variantId) {
      resolvedByPlanId.set(rule.protectionPlanId, rule)
    }
  }

  // Override with variant-specific rules matching the selected variant
  if (variantId) {
    for (const rule of activeRules) {
      if (rule.variantId === variantId) {
        resolvedByPlanId.set(rule.protectionPlanId, rule)
      }
    }
  }

  return Array.from(resolvedByPlanId.values())
    .map((rule) => {
      const master = masterPlansById?.get(rule.protectionPlanId)
      const computedPrice = computeProtectionPlanPrice(variantSellingPrice, rule)
      return {
        rule,
        name: rule.name || rule.planName || master?.name || 'Device Protection Plan',
        providerName: rule.providerName || master?.providerName || 'Onsitego',
        providerLogoUrl: rule.providerLogoUrl ?? master?.providerLogoUrl ?? null,
        tenureLabel: rule.tenureLabel || master?.tenureLabel || '1 Year',
        coverageSummary: rule.coverageSummary || master?.coverageSummary || null,
        coPayText: rule.coPayNote || rule.coPayInfo || master?.coPayInfo || null,
        launchOfferBadge: rule.launchOfferBadge || null,
        computedPrice,
        isVariantOverride: Boolean(rule.variantId),
      }
    })
    .filter((offer) => offer.computedPrice > 0)
    .sort((a, b) => a.computedPrice - b.computedPrice)
}
