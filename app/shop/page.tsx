import { Metadata } from 'next'
import { Suspense } from 'react'
import { ShopResultsList, type SerializedShopCardItem } from '@/components/shop/shop-results-list'
import { FilterSidebar } from '@/components/shop/filter-sidebar'
import { FilterSheet } from '@/components/shop/filter-sheet'
import { serverFetch } from '@/lib/apiClient'
import { optimizeCloudinaryUrl } from '@/lib/imageUtils'
import { formatCardOfferBadge } from '@/lib/cardDiscounts'
import {
  CATALOG_CACHE_TAG,
  fetchCatalogServer,
  fetchProductDetailsServer,
  fetchSearchServer,
  filterCatalog,
  findBrand,
  findCategory,
  selectVisible,
  isMobileProduct,
  selectTrendingPhones,
  matchesBrand,
  matchesCategory,
  dedupeById,
  type CatalogProduct,
} from '@/lib/productCatalog'
import {
  parseNaturalLanguageSearch,
  filterCatalogWithSmartSearch,
  extractRamValue,
  extractStorageValue,
  type ParsedSearchQuery,
} from '@/lib/smartSearch'
import { FaMagnifyingGlass, FaXmark } from 'react-icons/fa6'
import type { PageResponse, BrandResponseDTO, CategoryResponseDTO, ProductResponseDTO } from '@/lib/types'
import { getTrendingProductIds } from '@/lib/trendingStore'
import { getProductRatingMap } from '@/lib/reviewStore'

function getIndiaDateKey() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function seededHash(value: string) {
  let hash = 0

  for (let i = 0; i < value.length; i++) {
    hash = (hash << 5) - hash + value.charCodeAt(i)
    hash |= 0
  }

  return Math.abs(hash)
}

function seededShuffle<T>(items: T[], seed: string): T[] {
  const result = [...items]
  let randomSeed = seededHash(seed)

  for (let i = result.length - 1; i > 0; i--) {
    randomSeed = (randomSeed * 9301 + 49297) % 233280
    const j = Math.floor((randomSeed / 233280) * (i + 1))

      ;[result[i], result[j]] = [result[j], result[i]]
  }

  return result
}


export const metadata: Metadata = {
  title: 'Shop Phones | Manoj Mobiles',
  description: 'Browse our collection of genuine smartphones from top brands.',
}

function buildShopSpecsFromHighlights(
  rawHighlights: string[],
  ramSpec?: string,
  romSpec?: string
): string[] {
  const hasRamRomTemplate = rawHighlights.some(
    h => h.toLowerCase().includes('{ram}') || h.toLowerCase().includes('{rom}')
  )

  const dynamicSpecs = rawHighlights
    .map(h => {
      let text = h
      if (text.toLowerCase().includes('{ram}') || text.toLowerCase().includes('{rom}')) {
        if (!ramSpec && !romSpec) return null
        text = text.replace(/\{ram\}/i, ramSpec || '').replace(/\{rom\}/i, romSpec || '')
        if (!ramSpec) text = text.replace(/RAM\s*\|\s*/i, '').replace(/\|\s*RAM/i, '')
        if (!romSpec) text = text.replace(/ROM\s*\|\s*/i, '').replace(/\|\s*ROM/i, '')
        text = text.replace(/\|\s*$/, '').replace(/^\s*\|\s*/, '').trim()
      }
      return text
    })
    .filter(Boolean) as string[]

  if (!hasRamRomTemplate && (ramSpec || romSpec)) {
    if (ramSpec && romSpec) {
      dynamicSpecs.unshift(`${ramSpec} RAM | ${romSpec} ROM`)
    } else if (ramSpec) {
      dynamicSpecs.unshift(`${ramSpec} RAM`)
    } else if (romSpec) {
      dynamicSpecs.unshift(`${romSpec} ROM`)
    }
  }

  return dynamicSpecs.slice(0, 5)
}

export default async function ShopPage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const { q, brand, category, minPrice, maxPrice, trending, priceBracket, priceRange } = await searchParams
  const searchQuery = typeof q === 'string' ? q.trim() : ''
  const brandQuery = typeof brand === 'string' ? brand.trim() : ''
  const categoryQuery = typeof category === 'string' ? category.trim() : ''
  const minPriceQuery = typeof minPrice === 'string' ? minPrice.trim() : ''
  const maxPriceQuery = typeof maxPrice === 'string' ? maxPrice.trim() : ''
  const isTrendingQuery = trending === 'true'
  const rawPriceBracket = typeof priceBracket === 'string'
    ? priceBracket.trim().toLowerCase()
    : typeof priceRange === 'string'
      ? priceRange.trim().toLowerCase()
      : ''

  const [brandsRes, categoriesRes] = await Promise.all([
    serverFetch<PageResponse<BrandResponseDTO>>('/api/public/brands?page=0&size=100', { revalidate: 60, tags: [CATALOG_CACHE_TAG] }),
    serverFetch<CategoryResponseDTO[]>('/api/public/categories', { revalidate: 60, tags: [CATALOG_CACHE_TAG] }),
  ])

  const brands = brandsRes?.content || []
  const categories = categoriesRes || []

  // Parse natural language search if search query is provided
  const parsedSearch: ParsedSearchQuery | null = searchQuery
    ? parseNaturalLanguageSearch(searchQuery, brands, categories)
    : null

  const resolvedBrandSlug = brandQuery || parsedSearch?.brandSlug || ''
  const resolvedCategorySlug = categoryQuery || (parsedSearch?.categoryType === 'mobiles' ? 'mobiles' : '')

  const activeBrandObj = findBrand(brands, resolvedBrandSlug)
  const activeCategoryObj = findCategory(categories, resolvedCategorySlug)

  const explicitMinPrice = minPriceQuery && !isNaN(Number(minPriceQuery)) ? Number(minPriceQuery) : undefined
  const explicitMaxPrice = maxPriceQuery && !isNaN(Number(maxPriceQuery)) ? Number(maxPriceQuery) : undefined

  const effectiveMinPrice = explicitMinPrice !== undefined ? explicitMinPrice : parsedSearch?.minPrice
  const effectiveMaxPrice = explicitMaxPrice !== undefined ? explicitMaxPrice : parsedSearch?.maxPrice

  // ------------------------------------------------------------------
  // Master catalog is read (every page of the public API)
  // When search query is present, we load full catalog to allow
  // deep attribute & variant matching, plus backend search results.
  // ------------------------------------------------------------------
  const [fullCatalog, searchApiResults] = await Promise.all([
    fetchCatalogServer(),
    searchQuery ? fetchSearchServer(searchQuery).catch(() => []) : Promise.resolve([])
  ])

  const trendingIds = new Set(getTrendingProductIds())
  const ratingsMap = getProductRatingMap()

  const catalog: CatalogProduct[] = dedupeById([...fullCatalog, ...searchApiResults]).map(p => {
    const stored = ratingsMap.get(p.id)
    return {
      ...p,
      isTrending: trendingIds.has(p.id),
      avgRating: stored ? stored.avgRating : p.avgRating,
      totalReviews: stored ? stored.totalReviews : p.totalReviews,
    }
  })

  // Pre-filter candidate products based on brand, category, and price buffer
  let candidateProducts = selectVisible(catalog)

  if (isTrendingQuery) {
    candidateProducts = selectTrendingPhones(candidateProducts, trendingIds, 200)
  }

  if (activeBrandObj) {
    candidateProducts = candidateProducts.filter(p => matchesBrand(p, activeBrandObj))
  } else if (parsedSearch?.brandName) {
    const bName = parsedSearch.brandName.toLowerCase()
    candidateProducts = candidateProducts.filter(p => {
      const prodBrand = (p.brandName || '').toLowerCase()
      const prodName = (p.name || '').toLowerCase()
      if (parsedSearch.isApple) {
        return prodBrand.includes('apple') || prodName.includes('iphone') || prodName.includes('ipad')
      }
      return prodBrand.includes(bName) || prodName.includes(bName)
    })
  }

  if (activeCategoryObj) {
    candidateProducts = candidateProducts.filter(p => matchesCategory(p, activeCategoryObj))
  } else if (
    parsedSearch?.categoryType === 'mobiles' ||
    ['mobiles', 'mobile', 'smartphones', 'smart-mobile', 'smart-mobiles', 'phones', 'phone'].includes(resolvedCategorySlug.toLowerCase()) ||
    Boolean(rawPriceBracket)
  ) {
    candidateProducts = candidateProducts.filter(isMobileProduct)
  }

  // Pre-filter candidate products based on brand, category, and price buffer
  if (rawPriceBracket === 'below-15000') {
    candidateProducts = candidateProducts.filter(p => isMobileProduct(p) && (p.price || p.startingPrice) < 15000 * 1.5)
  } else if (rawPriceBracket === '15000-30000') {
    candidateProducts = candidateProducts.filter(p => isMobileProduct(p) && (p.price || p.startingPrice) <= 30000 * 1.5)
  } else if (rawPriceBracket === 'above-30000') {
    candidateProducts = candidateProducts.filter(p => isMobileProduct(p))
  } else if (effectiveMaxPrice !== undefined) {
    candidateProducts = candidateProducts.filter(p => (p.price || p.startingPrice) <= effectiveMaxPrice! * 1.5)
  }

  const todayIndia = getIndiaDateKey()
  const needsFullVariantDetails = Boolean(
    parsedSearch?.ramGb ||
    parsedSearch?.storageGb ||
    parsedSearch?.is5G ||
    parsedSearch?.isGaming ||
    rawPriceBracket ||
    effectiveMinPrice !== undefined ||
    effectiveMaxPrice !== undefined
  )

  let shopCardItems: SerializedShopCardItem[] = []

  if (needsFullVariantDetails) {
    // Deep attribute / exact variant-price filters require variant specs
    const candidateIds = candidateProducts.map(p => p.id)
    const fullProducts = await fetchProductDetailsServer(candidateIds)
    const detailsMap = new Map<string, ProductResponseDTO>()
    fullProducts.forEach(fp => {
      if (fp?.id) detailsMap.set(fp.id, fp)
    })

    let productsResData: CatalogProduct[] = candidateProducts
    if (parsedSearch) {
      productsResData = filterCatalogWithSmartSearch(candidateProducts, parsedSearch, detailsMap)
    } else if (!rawPriceBracket) {
      productsResData = filterCatalog(candidateProducts, {
        brand: activeBrandObj ?? (brandQuery || null),
        category: activeCategoryObj ?? (categoryQuery || null),
        minPrice: effectiveMinPrice,
        maxPrice: effectiveMaxPrice,
      })
    }

    const allowedProductIds = new Set(productsResData.map(p => p.id))
    const listInfoMap = new Map(productsResData.map(p => [p.id, p]))
    const matchedFullProducts = fullProducts.filter(fp => allowedProductIds.has(fp.id))

    const displayVariants = matchedFullProducts.flatMap(p => {
      if (!p || !p.variants || p.variants.length === 0) return []

      const filteredVariants = p.variants.filter(v => {
        if (rawPriceBracket === 'below-15000') {
          if (v.sellingPrice >= 15000) return false
        } else if (rawPriceBracket === '15000-30000') {
          if (v.sellingPrice < 15000 || v.sellingPrice > 30000) return false
        } else if (rawPriceBracket === 'above-30000') {
          if (v.sellingPrice <= 30000) return false
        } else {
          if (effectiveMinPrice !== undefined && v.sellingPrice < effectiveMinPrice) {
            return false
          }
          if (effectiveMaxPrice !== undefined && v.sellingPrice > effectiveMaxPrice) {
            return false
          }
        }

        if (parsedSearch?.ramGb && !parsedSearch.isApple) {
          let vRam: number | undefined
          const ramSpec = v.specifications?.find(s => s.specKey.toLowerCase() === 'ram')?.specValue
          vRam = extractRamValue(ramSpec)

          if (!vRam && v.variantName) {
            const match = v.variantName.match(/([0-9]+)\s*(?:gb|g)?\s*(?:\/|\+|,|\s+ram)/i)
            if (match) vRam = parseInt(match[1], 10)
            if (!vRam) vRam = extractRamValue(v.variantName)
          }

          if (!vRam && p.highlights) {
            const ramHl = p.highlights.find(h => /ram/i.test(h?.text || ''))
            vRam = extractRamValue(ramHl?.text)
          }

          if (vRam !== parsedSearch.ramGb) {
            return false
          }
        }

        if (parsedSearch?.storageGb) {
          let vStorage: number | undefined
          const romSpec = v.specifications?.find(s => {
            const k = s.specKey.toLowerCase()
            return k === 'rom' || k === 'storage' || k === 'internal storage'
          })?.specValue
          vStorage = extractStorageValue(romSpec)

          if (!vStorage && v.variantName) {
            const match = v.variantName.match(/(?:\/|\+|,|\s|^)\s*([0-9]+)\s*(gb|tb)\b/i)
            if (match) {
              const rawVal = parseInt(match[1], 10)
              vStorage = match[2].toLowerCase() === 'tb' ? rawVal * 1024 : rawVal
            }
            if (!vStorage) vStorage = extractStorageValue(v.variantName)
          }

          if (!vStorage && p.highlights) {
            const romHl = p.highlights.find(h => /rom|storage/i.test(h?.text || ''))
            vStorage = extractStorageValue(romHl?.text)
          }

          if (vStorage !== parsedSearch.storageGb) {
            return false
          }
        }

        return true
      })

      if (filteredVariants.length === 0) return []

      const variantNames = new Set<string>()
      p.variants.forEach(v => {
        const variantName = (v as typeof v & { variantName?: string }).variantName?.trim() || ''
        if (variantName) {
          variantNames.add(variantName.toLowerCase())
        }
      })

      const variantsByColor = new Map<string, typeof filteredVariants[0]>()
      filteredVariants.forEach(v => {
        const color = v.color?.trim() || 'Default'
        if (!variantsByColor.has(color)) {
          variantsByColor.set(color, v)
        }
      })

      const allColors = Array.from(variantsByColor.entries())
      const shuffledColors = seededShuffle(allColors, `${p.id}-${todayIndia}-colors`)
      const selectedColors = shuffledColors.slice(0, 2)

      return selectedColors.map(([, v]): SerializedShopCardItem => {
        const parentListInfo = listInfoMap.get(p.id)
        const ramSpec = v.specifications?.find(s => s.specKey.toUpperCase() === 'RAM')?.specValue
        const romSpec = v.specifications?.find(s => s.specKey.toUpperCase() === 'ROM' || s.specKey.toUpperCase() === 'STORAGE')?.specValue
        const rawHighlights = parentListInfo?.highlights?.length
          ? parentListInfo.highlights
          : p.highlights?.length
            ? p.highlights.map(h => h.text)
            : [`Brand: ${p.brandName}`, `Category: ${p.categoryName}`, '1 Year Warranty']

        return {
          id: v.id,
          imageUrl: optimizeCloudinaryUrl(
            v.imageUrls?.[0] || v.images?.[0]?.url || parentListInfo?.primaryImageUrl || '/placeholder.png',
            { width: 480 }
          ),
          title: p.name,
          rating: p.avgRating || 4.5,
          ratingsCount: p.totalReviews || 1200,
          reviewsCount: Math.floor((p.totalReviews || 1200) / 10),
          specifications: buildShopSpecsFromHighlights(rawHighlights, ramSpec, romSpec),
          price: v.sellingPrice,
          originalPrice: v.mrp || Math.round(v.sellingPrice * 1.2),
          isAssured: true,
          exchangeOffer: '5,000',
          bankOffer: formatCardOfferBadge(v.sellingPrice, p.cardDiscounts, parentListInfo?.bestCardOffer),
          href: `/product/${p.id}?variant=${v.id}`,
          variantsCount: variantNames.size,
          colorsCount: variantsByColor.size,
        }
      })
    })

    shopCardItems = seededShuffle(displayVariants, `shop-products-${todayIndia}`)
  } else {
    // Fast path for default /shop, brand, category & text search: avoid N+1 fetching all 100+ full product trees
    const productsResData: CatalogProduct[] = parsedSearch
      ? filterCatalogWithSmartSearch(candidateProducts, parsedSearch, new Map())
      : filterCatalog(candidateProducts, {
        brand: activeBrandObj ?? (brandQuery || null),
        category: activeCategoryObj ?? (categoryQuery || null),
        minPrice: effectiveMinPrice,
        maxPrice: effectiveMaxPrice,
      })

    const orderedProducts = seededShuffle(productsResData, `shop-products-${todayIndia}`)
    // Fetch cached detail only for the above-the-fold batch so cold SSR fits in a single parallel batch
    const initialSliceIds = orderedProducts.slice(0, 12).map(p => p.id)
    const initialFullProducts = initialSliceIds.length > 0 ? await fetchProductDetailsServer(initialSliceIds) : []
    const detailsMap = new Map<string, ProductResponseDTO>()
    initialFullProducts.forEach(fp => {
      if (fp?.id) detailsMap.set(fp.id, fp)
    })

    shopCardItems = orderedProducts.map((p): SerializedShopCardItem => {
      const full = detailsMap.get(p.id)
      const activeVariant = full?.variants?.[0]
      const ramSpec = activeVariant?.specifications?.find(s => s.specKey.toUpperCase() === 'RAM')?.specValue
      const romSpec = activeVariant?.specifications?.find(s => s.specKey.toUpperCase() === 'ROM' || s.specKey.toUpperCase() === 'STORAGE')?.specValue

      const variantNames = new Set<string>()
      const colorNames = new Set<string>()
      full?.variants?.forEach(v => {
        if (v.variantName?.trim()) variantNames.add(v.variantName.trim().toLowerCase())
        colorNames.add(v.color?.trim() || 'Default')
      })

      const rawHighlights = p.highlights?.length
        ? p.highlights
        : full?.highlights?.length
          ? full.highlights.map(h => h.text)
          : [`Brand: ${p.brandName || 'Branded'}`, `Category: ${p.categoryName || 'Smartphones'}`, '1 Year Warranty']

      const price = activeVariant?.sellingPrice || p.startingPrice || p.price || 0
      const originalPrice = activeVariant?.mrp || p.mrp || Math.round(price * 1.2)

      return {
        id: activeVariant ? `${p.id}-${activeVariant.id}` : p.id,
        imageUrl: optimizeCloudinaryUrl(
          activeVariant?.imageUrls?.[0] || activeVariant?.images?.[0]?.url || p.primaryImageUrl || '/placeholder.png',
          { width: 480 }
        ),
        title: p.name,
        rating: p.avgRating || full?.avgRating || 4.5,
        ratingsCount: p.totalReviews || full?.totalReviews || 1200,
        reviewsCount: Math.floor((p.totalReviews || full?.totalReviews || 1200) / 10),
        specifications: buildShopSpecsFromHighlights(rawHighlights, ramSpec, romSpec),
        price,
        originalPrice,
        isAssured: true,
        exchangeOffer: '5,000',
        bankOffer: formatCardOfferBadge(price, full?.cardDiscounts, p.bestCardOffer),
        href: activeVariant ? `/product/${p.id}?variant=${activeVariant.id}` : `/product/${p.id}`,
        variantsCount: variantNames.size || undefined,
        colorsCount: colorNames.size || undefined,
      }
    })
  }

  const hasFilters = brandQuery || categoryQuery || searchQuery || minPriceQuery || maxPriceQuery || rawPriceBracket

  const activeCriteria: { label: string; value: string }[] = []
  if (parsedSearch?.brandName) activeCriteria.push({ label: 'Brand', value: parsedSearch.brandName })
  if (rawPriceBracket === 'below-15000') activeCriteria.push({ label: 'Price Range', value: 'Below ₹15,000' })
  else if (rawPriceBracket === '15000-30000') activeCriteria.push({ label: 'Price Range', value: '₹15,000 – ₹30,000' })
  else if (rawPriceBracket === 'above-30000') activeCriteria.push({ label: 'Price Range', value: 'Above ₹30,000' })
  else {
    if (parsedSearch?.maxPrice) activeCriteria.push({ label: 'Budget', value: `Under ₹${parsedSearch.maxPrice.toLocaleString('en-IN')}` })
    if (parsedSearch?.minPrice) activeCriteria.push({ label: 'Min Price', value: `Above ₹${parsedSearch.minPrice.toLocaleString('en-IN')}` })
  }
  if (parsedSearch?.ramLabel) activeCriteria.push({ label: 'RAM', value: parsedSearch.ramLabel })
  else if (parsedSearch?.ramGb && !parsedSearch.isApple) activeCriteria.push({ label: 'RAM', value: `${parsedSearch.ramGb}GB` })
  if (parsedSearch?.storageLabel) activeCriteria.push({ label: 'Storage', value: parsedSearch.storageLabel })
  else if (parsedSearch?.storageGb) activeCriteria.push({ label: 'Storage', value: parsedSearch.storageGb >= 1024 ? `${parsedSearch.storageGb / 1024}TB` : `${parsedSearch.storageGb}GB` })
  if (parsedSearch?.is5G) activeCriteria.push({ label: 'Network', value: '5G' })
  if (parsedSearch?.isGaming) activeCriteria.push({ label: 'Feature', value: 'Gaming' })
  if (parsedSearch?.isBest) activeCriteria.push({ label: 'Sort', value: 'Top Rated' })

  const pageTitle = searchQuery
    ? `Results for "${searchQuery}"`
    : isTrendingQuery
      ? 'Trending Phones'
      : rawPriceBracket === 'below-15000'
        ? 'Phones Below ₹15,000'
        : rawPriceBracket === '15000-30000'
          ? 'Phones Between ₹15,000 – ₹30,000'
          : rawPriceBracket === 'above-30000'
            ? 'Premium Phones Above ₹30,000'
            : activeBrandObj
              ? `${activeBrandObj.name} Mobiles`
              : categoryQuery
                ? `${activeCategoryObj?.name || categoryQuery}`
                : 'Find your next phone'

  const pageSubtitle = searchQuery
    ? 'Search Results'
    : isTrendingQuery
      ? 'Featured & Trending'
      : rawPriceBracket
        ? 'Shop By Price'
        : activeBrandObj
          ? 'Brand Store'
          : hasFilters
            ? 'Filtered results'
            : 'The collection'

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
      {/* Brand Header Section if filtering by Brand */}
      {activeBrandObj ? (
        <div className="mb-8 rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
            {activeBrandObj.logoUrl ? (
              <div className="flex h-20 w-32 shrink-0 items-center justify-center rounded-2xl bg-muted/50 p-3 border border-border">
                <img
                  src={activeBrandObj.logoUrl}
                  alt={activeBrandObj.name}
                  className="max-h-full max-w-full object-contain dark:invert dark:hue-rotate-180"
                />
              </div>
            ) : (
              <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary font-black text-2xl border border-primary/20">
                {activeBrandObj.name.substring(0, 2).toUpperCase()}
              </div>
            )}
            <div className="text-center sm:text-left flex-1 min-w-0">
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-foreground">
                {activeBrandObj.name}
              </h1>
              {activeBrandObj.description && activeBrandObj.description.trim() !== '' && (
                <p className="mt-3 max-w-3xl text-sm sm:text-base text-muted-foreground leading-relaxed whitespace-pre-line border-l-2 border-primary/40 pl-4 py-1">
                  "{activeBrandObj.description.trim()}"
                </p>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Standard Page Header */
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-primary">
              {pageSubtitle}
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-black">
              {pageTitle}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">{shopCardItems.length} phones found</p>
          </div>

          {/* Mobile Filter Button */}
          <FilterSheet brands={brands} categories={categories} />
        </div>
      )}

      {/* 2-Column Layout: Sidebar (Desktop) + Grid */}
      <div className="flex gap-8">
        {/* Desktop Sidebar */}
        <aside className="hidden md:block w-[260px] shrink-0">
          <div className="sticky top-24 overflow-y-auto max-h-[calc(100dvh-8rem)] rounded-2xl border border-border bg-card p-5 shadow-sm">
            <Suspense fallback={<div className="animate-pulse h-64 bg-muted rounded-xl" />}>
              <FilterSidebar brands={brands} categories={categories} />
            </Suspense>
          </div>
        </aside>

        {/* Product Grid */}
        <div className="flex-1 min-w-0">
          {/* Active Search & Filter Criteria Badges */}
          {activeCriteria.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl bg-muted/40 p-3 border border-border">
              <span className="text-xs font-semibold text-muted-foreground mr-1">Active filters:</span>
              {activeCriteria.map((c, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary/10 border border-primary/25 px-3 py-1 text-xs font-bold text-primary"
                >
                  <span className="opacity-70 font-medium">{c.label}:</span> {c.value}
                </span>
              ))}
              <a
                href="/shop"
                className="inline-flex items-center gap-1 rounded-full border border-border bg-card hover:bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors ml-auto"
              >
                <FaXmark size={11} /> Clear all
              </a>
            </div>
          )}

          {/* Quick Brand Pills (horizontal scroll) */}
          <div className="flex gap-2 overflow-x-auto pb-3 mb-4 text-sm scrollbar-hide">
            <a
              href="/shop"
              className={`whitespace-nowrap rounded-full px-4 py-2 font-semibold transition-colors ${!brandQuery && !categoryQuery && !searchQuery ? 'bg-primary text-primary-foreground' : 'border border-border text-muted-foreground hover:border-primary/50 hover:text-foreground'}`}
            >
              All phones
            </a>
            {brands.map(b => (
              <a
                key={b.id}
                href={`/shop?brand=${b.slug}`}
                className={`whitespace-nowrap rounded-full px-4 py-2 font-semibold transition-colors ${brandQuery === b.slug ? 'bg-primary text-primary-foreground' : 'border border-border text-muted-foreground hover:border-primary/50 hover:text-foreground'}`}
              >
                {b.name}
              </a>
            ))}
          </div>

          {/* Section Subheading for Brand Mobiles */}
          {activeBrandObj && (
            <div className="mb-4 pb-2 border-b border-border flex items-center justify-between">
              <h3 className="text-xl font-extrabold tracking-tight text-foreground">
                {activeBrandObj.name} Mobiles
              </h3>
              <span className="text-xs font-semibold text-muted-foreground">
                {shopCardItems.length} products
              </span>
            </div>
          )}

          {/* Products */}
          {shopCardItems.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-dashed border-border bg-card p-8 sm:p-12 text-center shadow-sm">
              <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-muted/80 text-muted-foreground mb-4">
                <FaMagnifyingGlass size={26} />
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-foreground">
                {searchQuery ? `No phones found for "${searchQuery}"` : 'No phones match your filters'}
              </h3>
              <p className="mt-2 text-sm text-muted-foreground max-w-md mx-auto">
                We couldn&apos;t find any phones matching your exact criteria. Try broadening your search or explore popular collections below.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-2 max-w-xl mx-auto">
                <span className="w-full text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                  Popular Searches
                </span>
                <a
                  href="/shop?q=mobiles+under+20000"
                  className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold hover:border-primary hover:text-primary transition-colors"
                >
                  Mobiles Under ₹20,000
                </a>
                <a
                  href="/shop?q=phones+with+8GB+RAM"
                  className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold hover:border-primary hover:text-primary transition-colors"
                >
                  Phones with 8GB RAM
                </a>
                <a
                  href="/shop?q=5G+phones+under+20000"
                  className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold hover:border-primary hover:text-primary transition-colors"
                >
                  5G Phones Under ₹20,000
                </a>
                <a
                  href="/shop?q=Samsung+phones"
                  className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold hover:border-primary hover:text-primary transition-colors"
                >
                  Samsung Phones
                </a>
                <a
                  href="/shop?q=iPhone+256GB"
                  className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold hover:border-primary hover:text-primary transition-colors"
                >
                  iPhones with 256GB Storage
                </a>
                <a
                  href="/shop?q=gaming+phones+under+30000"
                  className="rounded-full border border-border bg-background px-4 py-2 text-xs font-bold hover:border-primary hover:text-primary transition-colors"
                >
                  Gaming Phones Under ₹30,000
                </a>
              </div>

              <div className="mt-8">
                <a
                  href="/shop"
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 transition-colors shadow-sm"
                >
                  Clear all filters & browse all phones
                </a>
              </div>
            </div>
          ) : (
            <ShopResultsList items={shopCardItems} />
          )}
        </div>
      </div>
    </main>
  )
}
