import type { Metadata } from 'next'
import { serverFetch } from '@/lib/apiClient'
import type { BrandResponseDTO, CategoryResponseDTO, PageResponse } from '@/lib/types'
import { getAllBrandCategories } from '@/lib/brandCategoryStorage'
import { CATALOG_CACHE_TAG, fetchCatalogServer } from '@/lib/productCatalog'
import { getCategoryBrandKeysFromCatalog, isCategoryActive } from '@/lib/categoryNavigation'
import { CategoriesClient } from './categories-client'

export const revalidate = 30

export const metadata: Metadata = {
  title: 'Categories | EMI Store - Manoj Mobiles',
  description: 'Browse product categories and official smartphone & electronics brands at EMI Store.',
}

export default async function CategoriesPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const initialCategorySlug = typeof params.category === 'string' ? params.category.trim() : undefined

  const [rawCategories, brandsRes, catalog] = await Promise.all([
    serverFetch<CategoryResponseDTO[]>('/api/public/categories', { revalidate: 60, tags: [CATALOG_CACHE_TAG] }).catch(() => []),
    serverFetch<PageResponse<BrandResponseDTO>>('/api/public/brands?page=0&size=100', { revalidate: 60, tags: [CATALOG_CACHE_TAG] }).catch(() => null),
    fetchCatalogServer().catch(() => []),
  ])

  const activeCategories = (Array.isArray(rawCategories) ? rawCategories : []).filter(isCategoryActive)
  const brands = Array.isArray(brandsRes?.content) ? brandsRes.content : []
  const brandCategoriesMap = getAllBrandCategories()
  const catalogBrandIdsByCategory = getCategoryBrandKeysFromCatalog(catalog, activeCategories, brands)

  return (
    <CategoriesClient
      categories={activeCategories}
      brands={brands}
      brandCategoriesMap={brandCategoriesMap}
      catalogBrandIdsByCategory={catalogBrandIdsByCategory}
      initialCategorySlug={initialCategorySlug}
    />
  )
}
