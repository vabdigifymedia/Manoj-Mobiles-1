import type { BrandResponseDTO, CategoryResponseDTO } from './types'
import { findBrand, normalizeKey, selectVisible, type CatalogProduct } from './productCatalog'

export const KNOWN_CATEGORY_UUID_MAP: Record<string, string> = {
  mobiles: 'f2f25a5d-d0c9-45cb-b6c9-725d524e97b2',
  mobile: 'f2f25a5d-d0c9-45cb-b6c9-725d524e97b2',
  tablets: 'e10a9423-8d22-402f-ae7e-beb301b9301c',
  tablet: 'e10a9423-8d22-402f-ae7e-beb301b9301c',
  smartwatch: '47b9b952-b86a-42c4-bde5-93724832ff39',
  smartwatches: '47b9b952-b86a-42c4-bde5-93724832ff39',
  'smart watch': '47b9b952-b86a-42c4-bde5-93724832ff39',
  'audio & wearables': 'ce946946-260b-4d42-8f0a-cb1782ac748b',
  'audio-wearables': 'ce946946-260b-4d42-8f0a-cb1782ac748b',
  'audio and wearables': 'ce946946-260b-4d42-8f0a-cb1782ac748b',
}

export const SEED_BRAND_CATEGORIES: Record<string, string[]> = {
  // Apple -> Mobiles, Tablets, SmartWatch, Audio & Wearables
  '63b7945a-88cb-4374-99b7-debb33b24e80': [
    'f2f25a5d-d0c9-45cb-b6c9-725d524e97b2',
    'e10a9423-8d22-402f-ae7e-beb301b9301c',
    '47b9b952-b86a-42c4-bde5-93724832ff39',
    'ce946946-260b-4d42-8f0a-cb1782ac748b',
  ],
  // Samsung -> Mobiles, Tablets, SmartWatch
  '32f617d4-5746-4c30-a103-cd37f383f928': [
    'f2f25a5d-d0c9-45cb-b6c9-725d524e97b2',
    'e10a9423-8d22-402f-ae7e-beb301b9301c',
    '47b9b952-b86a-42c4-bde5-93724832ff39',
  ],
  // vivo -> Mobiles
  '8919f8c1-4f11-46ba-b625-1f600418b4a1': ['f2f25a5d-d0c9-45cb-b6c9-725d524e97b2'],
  // Motorola -> Mobiles
  '918ca791-a6cd-4277-9419-6db1efc9282c': ['f2f25a5d-d0c9-45cb-b6c9-725d524e97b2'],
  // Xiaomi -> Mobiles, Tablets
  'abf7b531-2906-4042-9272-4f1e7ac68581': [
    'f2f25a5d-d0c9-45cb-b6c9-725d524e97b2',
    'e10a9423-8d22-402f-ae7e-beb301b9301c',
  ],
  // Techno -> Mobiles
  'f2dfdc9d-c95a-4631-8a88-c5b01a74aef9': ['f2f25a5d-d0c9-45cb-b6c9-725d524e97b2'],
  // POCO -> Mobiles
  '7bba1e0a-ae8b-4ad6-9c2b-fdb0f967c3bd': ['f2f25a5d-d0c9-45cb-b6c9-725d524e97b2'],
  // realme -> Mobiles, Audio & Wearables
  '3371fc53-0268-4f80-a3cc-cb86950bba37': [
    'f2f25a5d-d0c9-45cb-b6c9-725d524e97b2',
    'ce946946-260b-4d42-8f0a-cb1782ac748b',
  ],
  // Oppo -> Mobiles
  'addb27c2-3131-4af0-8ecf-9653501826d9': ['f2f25a5d-d0c9-45cb-b6c9-725d524e97b2'],
  // Redmi -> Mobiles, Tablets
  '25a15bed-7424-4b9f-9da2-9ab135ef1f64': [
    'f2f25a5d-d0c9-45cb-b6c9-725d524e97b2',
    'e10a9423-8d22-402f-ae7e-beb301b9301c',
  ],
}

export function isCategoryActive(category: CategoryResponseDTO): boolean {
  const rawName = (category.name || '').trim()
  if (!rawName) return false

  const meta = category as CategoryResponseDTO & {
    active?: boolean
    isActive?: boolean
    status?: string
  }
  if (meta.active === false || meta.isActive === false) return false
  if (typeof meta.status === 'string' && meta.status.toUpperCase() === 'INACTIVE') return false

  const lowerName = rawName.toLowerCase()
  const lowerDesc = (category.description || '').toLowerCase()

  if (lowerDesc.includes('[inactive]') || lowerName.includes('[inactive]') || lowerName.includes('inactive')) {
    return false
  }
  if (/^test(\s|$|-)/i.test(lowerName) || lowerName.includes('dummy')) {
    return false
  }
  return true
}

export function resolveCategoryUuid(category: CategoryResponseDTO): string {
  if (category.id) return category.id
  return (
    KNOWN_CATEGORY_UUID_MAP[normalizeKey(category.name)] ||
    KNOWN_CATEGORY_UUID_MAP[normalizeKey(category.slug)] ||
    ''
  )
}

export function getCategoryBrandKeysFromCatalog(
  catalog: CatalogProduct[],
  categories: CategoryResponseDTO[],
  brands: BrandResponseDTO[]
): Record<string, string[]> {
  const result: Record<string, Set<string>> = {}

  const addMapping = (catId: string, brandId: string) => {
    if (!catId || !brandId) return
    if (!result[catId]) result[catId] = new Set<string>()
    result[catId].add(brandId)
  }

  for (const product of selectVisible(catalog)) {
    const matchedCat = categories.find(
      c =>
        normalizeKey(c.name) === product.categoryKey ||
        normalizeKey(c.slug) === product.categoryKey ||
        (product.categoryName && normalizeKey(c.name) === normalizeKey(product.categoryName))
    )
    if (!matchedCat) continue

    const matchedBrand =
      (product.brandId ? findBrand(brands, product.brandId) : undefined) ||
      findBrand(brands, product.brandName) ||
      findBrand(brands, product.brandKey)

    if (matchedBrand?.id) {
      addMapping(resolveCategoryUuid(matchedCat), matchedBrand.id)
    }
  }

  const serialized: Record<string, string[]> = {}
  for (const [catId, brandIds] of Object.entries(result)) {
    serialized[catId] = Array.from(brandIds)
  }
  return serialized
}

export function resolveBrandsForCategory(
  category: CategoryResponseDTO,
  brands: BrandResponseDTO[],
  brandCategoriesMap: Record<string, string[]>,
  catalogBrandIdsByCategory?: Record<string, string[]>
): BrandResponseDTO[] {
  const catId = resolveCategoryUuid(category)
  const knownId =
    KNOWN_CATEGORY_UUID_MAP[normalizeKey(category.name)] ||
    KNOWN_CATEGORY_UUID_MAP[normalizeKey(category.slug)] ||
    ''

  const targetCatIds = new Set([category.id, catId, knownId].filter(Boolean))
  const mergedBrandCategoryMap: Record<string, string[]> = {
    ...SEED_BRAND_CATEGORIES,
    ...brandCategoriesMap,
  }

  const catalogBrandIds = new Set<string>()
  if (catalogBrandIdsByCategory) {
    targetCatIds.forEach(id => {
      for (const bId of catalogBrandIdsByCategory[id] || []) {
        catalogBrandIds.add(bId)
      }
    })
  }

  const seen = new Set<string>()
  const matched: BrandResponseDTO[] = []

  for (const brand of brands) {
    const mappedCats = mergedBrandCategoryMap[brand.id] || []
    const mappedViaConfig = mappedCats.some(id => targetCatIds.has(id))
    const mappedViaCatalog = catalogBrandIds.has(brand.id)

    if (!mappedViaConfig && !mappedViaCatalog) continue

    const dedupeKey = brand.id || normalizeKey(brand.name)
    if (seen.has(dedupeKey)) continue
    seen.add(dedupeKey)
    matched.push(brand)
  }

  return matched
}
