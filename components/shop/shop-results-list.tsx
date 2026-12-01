'use client'

import { useState } from 'react'
import { ProductCard as ListProductCard } from '@/components/ui/product-card-1'

export interface SerializedShopCardItem {
  id: string
  imageUrl: string
  title: string
  rating: number
  ratingsCount: number
  reviewsCount: number
  specifications: string[]
  price: number
  originalPrice: number
  isAssured: boolean
  exchangeOffer: string
  bankOffer?: string
  href: string
  variantsCount?: number
  colorsCount?: number
}

const INITIAL_BATCH_SIZE = 24
const LOAD_MORE_STEP = 24

export function ShopResultsList({ items }: { items: SerializedShopCardItem[] }) {
  const [visibleCount, setVisibleCount] = useState(INITIAL_BATCH_SIZE)

  const visibleItems = items.slice(0, visibleCount)
  const remainingCount = Math.max(0, items.length - visibleCount)

  return (
    <div className="flex flex-col gap-4 w-full">
      {visibleItems.map((item, idx) => (
        <ListProductCard
          key={item.id}
          imageUrl={item.imageUrl}
          title={item.title}
          rating={item.rating}
          ratingsCount={item.ratingsCount}
          reviewsCount={item.reviewsCount}
          specifications={item.specifications}
          price={item.price}
          originalPrice={item.originalPrice}
          isAssured={item.isAssured}
          exchangeOffer={item.exchangeOffer}
          bankOffer={item.bankOffer}
          href={item.href}
          variantsCount={item.variantsCount}
          colorsCount={item.colorsCount}
          priority={idx < 4}
        />
      ))}

      {remainingCount > 0 && (
        <div className="pt-4 flex flex-col items-center gap-2">
          <p className="text-xs text-muted-foreground font-medium">
            Showing {visibleItems.length} of {items.length} products
          </p>
          <button
            type="button"
            onClick={() => setVisibleCount(prev => prev + LOAD_MORE_STEP)}
            className="inline-flex items-center justify-center rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900/60 px-6 py-3 text-sm font-bold text-blue-700 dark:text-blue-300 transition-colors cursor-pointer"
          >
            Load More ({Math.min(LOAD_MORE_STEP, remainingCount)} more)
          </button>
        </div>
      )}
    </div>
  )
}
