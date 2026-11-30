'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  FaArrowLeft,
  FaHouse,
  FaMagnifyingGlass,
  FaCartShopping,
  FaChevronRight,
  FaMobileScreenButton,
  FaTabletScreenButton,
  FaClock,
  FaHeadphones,
  FaLaptop,
  FaTableCellsLarge,
  FaTags,
} from 'react-icons/fa6'
import type { BrandResponseDTO, CategoryResponseDTO } from '@/lib/types'
import { useStore } from '@/components/store-provider'
import { SearchOverlay } from '@/components/search-overlay'
import { resolveBrandsForCategory } from '@/lib/categoryNavigation'
import { normalizeKey } from '@/lib/productCatalog'
import { optimizeCloudinaryUrl } from '@/lib/imageUtils'

interface CategoriesClientProps {
  categories: CategoryResponseDTO[]
  brands: BrandResponseDTO[]
  brandCategoriesMap: Record<string, string[]>
  catalogBrandIdsByCategory: Record<string, string[]>
  initialCategorySlug?: string
}

function CategoryFallbackIcon({ name, className }: { name: string; className?: string }) {
  const lower = (name || '').toLowerCase()
  if (lower.includes('mobile') || lower.includes('phone')) {
    return <FaMobileScreenButton className={className} />
  }
  if (lower.includes('tablet') || lower.includes('ipad')) {
    return <FaTabletScreenButton className={className} />
  }
  if (lower.includes('watch')) {
    return <FaClock className={className} />
  }
  if (lower.includes('audio') || lower.includes('wearable') || lower.includes('ear') || lower.includes('sound')) {
    return <FaHeadphones className={className} />
  }
  if (lower.includes('laptop')) {
    return <FaLaptop className={className} />
  }
  return <FaTableCellsLarge className={className} />
}

export function CategoriesClient({
  categories,
  brands,
  brandCategoriesMap,
  catalogBrandIdsByCategory,
  initialCategorySlug,
}: CategoriesClientProps) {
  const router = useRouter()
  const { cartCount } = useStore()
  const [showSearch, setShowSearch] = useState(false)
  const [brokenCatImages, setBrokenCatImages] = useState<Record<string, boolean>>({})
  const [brokenBrandImages, setBrokenBrandImages] = useState<Record<string, boolean>>({})

  const initialSelectedKey = useMemo(() => {
    if (!categories.length) return ''
    if (initialCategorySlug) {
      const target = normalizeKey(initialCategorySlug)
      const found = categories.find(
        c => normalizeKey(c.slug) === target || normalizeKey(c.name) === target || c.id === initialCategorySlug
      )
      if (found) return found.id || found.slug || found.name
    }
    return categories[0].id || categories[0].slug || categories[0].name
  }, [categories, initialCategorySlug])

  const [selectedKey, setSelectedKey] = useState<string>(initialSelectedKey)

  const selectedCategory = useMemo(() => {
    if (!categories.length) return null
    return (
      categories.find(c => (c.id || c.slug || c.name) === selectedKey) || categories[0]
    )
  }, [categories, selectedKey])

  const selectedBrands = useMemo(() => {
    if (!selectedCategory) return []
    return resolveBrandsForCategory(
      selectedCategory,
      brands,
      brandCategoriesMap,
      catalogBrandIdsByCategory
    )
  }, [selectedCategory, brands, brandCategoriesMap, catalogBrandIdsByCategory])

  const selectedCatParam = selectedCategory
    ? selectedCategory.slug || selectedCategory.name.toLowerCase().replace(/\s+/g, '-')
    : ''

  return (
    <div className="fixed inset-0 z-30 md:static md:z-auto flex flex-col h-[100dvh] md:h-auto md:min-h-[75vh] bg-background text-foreground overflow-hidden md:overflow-visible">
      {/* Dedicated Mobile Top Bar (matches desktop-hidden header rule on /categories) */}
      <header className="md:hidden shrink-0 border-b border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3 h-14 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => router.back()}
            aria-label="Go back"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 active:scale-95 transition-colors cursor-pointer"
          >
            <FaArrowLeft size={16} />
          </button>

          <Link
            href="/"
            aria-label="Home"
            className="flex size-9 shrink-0 items-center justify-center rounded-full text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 active:scale-95 transition-colors"
          >
            <FaHouse size={16} />
          </Link>

          <span className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-white truncate pl-0.5">
            Categories
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSearch(true)}
            aria-label="Search products"
            className="flex size-9 items-center justify-center rounded-full text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 active:scale-95 transition-colors cursor-pointer"
          >
            <FaMagnifyingGlass size={16} />
          </button>

          <Link
            href="/cart"
            aria-label="Shopping Cart"
            className="relative flex size-9 items-center justify-center rounded-full text-slate-700 dark:text-zinc-200 hover:bg-slate-100 dark:hover:bg-zinc-800 active:scale-95 transition-colors"
          >
            <FaCartShopping size={17} />
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-sm">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </Link>
        </div>
      </header>

      {/* Main Heading Strip */}
      <div className="shrink-0 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-900/60 px-3.5 sm:px-6 py-2.5 md:py-4">
        <div className="mx-auto max-w-[1440px] flex items-center justify-between gap-2">
          <h1 className="text-base sm:text-lg md:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Categories
          </h1>
          <Link
            href="/shop"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
          >
            <span>All Products</span>
            <FaChevronRight size={10} />
          </Link>
        </div>
      </div>

      {/* Two-Column Category + Brand Explorer */}
      {categories.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center">
          <FaTableCellsLarge className="text-slate-300 dark:text-zinc-700 mb-3" size={34} />
          <p className="text-sm font-semibold text-slate-700 dark:text-zinc-300">
            Categories are currently unavailable.
          </p>
          <Link
            href="/shop"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 transition-colors"
          >
            Browse All Products
          </Link>
        </div>
      ) : (
        <div className="flex-1 min-h-0 w-full mx-auto max-w-[1440px] flex bg-white dark:bg-zinc-950">
          {/* Left Independently Scrollable Category Sidebar */}
          <aside
            aria-label="Product Categories"
            className="w-[96px] min-[360px]:w-[104px] sm:w-[132px] md:w-[220px] shrink-0 overflow-y-auto overscroll-contain border-r border-slate-200 dark:border-zinc-800 bg-slate-50/80 dark:bg-zinc-900/50 pb-24 md:pb-8"
          >
            <div className="flex flex-col divide-y divide-slate-200/70 dark:divide-zinc-800/80">
              {categories.map(category => {
                const key = category.id || category.slug || category.name
                const isSelected = selectedCategory
                  ? (selectedCategory.id || selectedCategory.slug || selectedCategory.name) === key
                  : false
                const hasImage = Boolean(category.imageUrl) && !brokenCatImages[key]

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSelectedKey(key)}
                    aria-pressed={isSelected}
                    className={`relative w-full px-2 sm:px-3 md:px-4 py-3 sm:py-3.5 flex flex-col md:flex-row items-center md:justify-start gap-1.5 md:gap-3 text-center md:text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-zinc-950 text-blue-600 dark:text-blue-400 font-bold'
                        : 'text-slate-600 dark:text-zinc-300 hover:bg-white/70 dark:hover:bg-zinc-900/70 font-medium'
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[3.5px] rounded-r-full bg-blue-600 dark:bg-blue-500"
                      />
                    )}

                    <div
                      className={`size-11 sm:size-12 md:size-10 shrink-0 rounded-xl bg-white p-1.5 flex items-center justify-center border transition-all ${
                        isSelected
                          ? 'border-blue-500 ring-2 ring-blue-500/15 shadow-xs'
                          : 'border-slate-200/90 dark:border-zinc-700'
                      }`}
                    >
                      {hasImage ? (
                        <img
                          src={optimizeCloudinaryUrl(category.imageUrl!, { width: 160 })}
                          alt={category.name}
                          className="h-full w-full object-contain"
                          loading="lazy"
                          decoding="async"
                          onError={() =>
                            setBrokenCatImages(prev => ({ ...prev, [key]: true }))
                          }
                        />
                      ) : (
                        <CategoryFallbackIcon
                          name={category.name}
                          className={`size-5 ${
                            isSelected ? 'text-blue-600' : 'text-slate-500'
                          }`}
                        />
                      )}
                    </div>

                    <span className="text-[11px] sm:text-xs md:text-[13px] leading-tight line-clamp-2 break-words w-full">
                      {category.name}
                    </span>
                  </button>
                )
              })}
            </div>
          </aside>

          {/* Right Independently Scrollable Brand Grid */}
          <section
            aria-label={selectedCategory ? `${selectedCategory.name} brands` : 'Category brands'}
            className="flex-1 min-w-0 overflow-y-auto overscroll-contain bg-white dark:bg-zinc-950 px-3 sm:px-5 md:px-7 py-3 sm:py-4 pb-24 md:pb-10"
          >
            {selectedCategory && (
              <div className="space-y-4">
                {/* Active Category Header + Direct Category Link */}
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100 dark:border-zinc-800/80">
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                      {selectedCategory.name}
                    </h2>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {selectedBrands.length > 0
                        ? `${selectedBrands.length} ${selectedBrands.length === 1 ? 'brand' : 'brands'} available`
                        : 'Browse category products'}
                    </p>
                  </div>

                  <Link
                    href={`/shop?category=${encodeURIComponent(selectedCatParam)}`}
                    className="shrink-0 inline-flex items-center gap-1 rounded-full border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 text-[11px] sm:text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/60 transition-colors"
                  >
                    <span>Explore All</span>
                    <FaChevronRight size={9} />
                  </Link>
                </div>

                {/* Optional Sub-Categories */}
                {selectedCategory.subCategories && selectedCategory.subCategories.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedCategory.subCategories.map(sub => (
                      <Link
                        key={sub.id || sub.slug}
                        href={`/shop?category=${encodeURIComponent(sub.slug || sub.name.toLowerCase())}`}
                        className="inline-flex items-center rounded-full border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-zinc-300 hover:border-blue-500 hover:text-blue-600 transition-colors"
                      >
                        {sub.name}
                      </Link>
                    ))}
                  </div>
                )}

                {/* 2-Column Brand Cards Grid (Genuine Brand Logos, No Circles) */}
                {selectedBrands.length > 0 ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
                    {selectedBrands.map(brand => {
                      const brandKey = brand.id || brand.slug || brand.name
                      const brandParam = brand.slug || brand.name.toLowerCase()
                      const showImg = Boolean(brand.logoUrl) && !brokenBrandImages[brandKey]

                      return (
                        <Link
                          key={brandKey}
                          href={`/shop?category=${encodeURIComponent(selectedCatParam)}&brand=${encodeURIComponent(brandParam)}`}
                          className="group flex flex-col items-center rounded-xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 sm:p-2.5 transition-all hover:border-blue-500 dark:hover:border-blue-500 hover:shadow-sm active:scale-[0.98]"
                        >
                          <div className="w-full aspect-[16/10] rounded-lg bg-white border border-slate-100 dark:border-zinc-200/80 p-2 sm:p-2.5 flex items-center justify-center overflow-hidden">
                            {showImg ? (
                              <img
                                src={optimizeCloudinaryUrl(brand.logoUrl!, { width: 240 })}
                                alt={`${brand.name} logo`}
                                className="max-h-full max-w-full w-auto h-auto object-contain transition-transform duration-200 group-hover:scale-105"
                                loading="lazy"
                                decoding="async"
                                onError={() =>
                                  setBrokenBrandImages(prev => ({ ...prev, [brandKey]: true }))
                                }
                              />
                            ) : (
                              <span className="text-xs sm:text-sm font-bold text-slate-800 text-center">
                                {brand.name}
                              </span>
                            )}
                          </div>

                          <span className="mt-2 w-full text-center text-[11px] sm:text-xs font-semibold text-slate-800 dark:text-zinc-100 group-hover:text-blue-600 dark:group-hover:text-blue-400 truncate transition-colors">
                            {brand.name}
                          </span>
                        </Link>
                      )
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-zinc-900/40 px-4 py-8 text-center">
                    <div className="mx-auto mb-2.5 flex size-10 items-center justify-center rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400">
                      <FaTags size={16} />
                    </div>
                    <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-zinc-200">
                      Explore {selectedCategory.name}
                    </p>
                    <p className="mt-1 text-[11px] sm:text-xs text-slate-500 dark:text-zinc-400">
                      View all available models and EMI plans in this category.
                    </p>
                    <Link
                      href={`/shop?category=${encodeURIComponent(selectedCatParam)}`}
                      className="mt-3.5 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-700 transition-colors shadow-xs"
                    >
                      <span>View {selectedCategory.name}</span>
                      <FaChevronRight size={10} />
                    </Link>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      <SearchOverlay open={showSearch} onClose={() => setShowSearch(false)} />
    </div>
  )
}
