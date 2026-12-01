'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { FaCreditCard } from 'react-icons/fa6'
import { apiClient } from '@/lib/apiClient'
import type { BankCardResponseDTO } from '@/lib/types'

export function BankOffers() {
  const [cards, setCards] = useState<BankCardResponseDTO[]>([])
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    let active = true
    apiClient
      .getPublicBankCards()
      .then((res) => {
        if (!active) return
        const list = Array.isArray(res.data?.data) ? res.data.data : []
        const activeCards = list
          .filter((c) => c.isActive !== false)
          .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
        setCards(activeCards)
      })
      .catch(() => {
        if (active) setCards([])
      })
      .finally(() => {
        if (active) setLoaded(true)
      })
    return () => {
      active = false
    }
  }, [])

  if (loaded && cards.length === 0) {
    return null
  }

  return (
    <section className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 lg:px-8 xl:px-10">
      <div className="flex gap-4 overflow-x-auto pb-2 snap-x scrollbar-hide md:grid md:grid-cols-2 lg:grid-cols-3 md:overflow-visible md:pb-0">
        {!loaded
          ? [1, 2].map((skeleton) => (
              <div
                key={skeleton}
                className="h-20 rounded-xl border border-border bg-card/60 animate-pulse shrink-0 w-[280px] md:w-auto"
              />
            ))
          : cards.map((card) => (
              <Link
                key={card.id}
                href="/shop"
                className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 shrink-0 w-[280px] snap-start md:w-auto hover:bg-muted/60 transition-colors"
              >
                <div className="shrink-0 bg-white dark:bg-zinc-950 rounded-lg border border-border h-12 w-16 flex items-center justify-center overflow-hidden p-1.5">
                  {card.imageUrl ? (
                    <img
                      src={card.imageUrl}
                      alt={card.name}
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="font-black tracking-tighter text-blue-600 dark:text-white text-xs uppercase text-center leading-none flex items-center gap-1">
                      <FaCreditCard size={13} /> {card.bankCode}
                    </span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs md:text-sm font-bold text-foreground truncate">
                      {card.name}
                    </p>
                    <span className="shrink-0 rounded bg-blue-50 dark:bg-zinc-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-blue-700 dark:text-zinc-300">
                      {card.cardType}
                    </span>
                  </div>
                  <p className="text-[11px] md:text-xs text-muted-foreground mt-1 line-clamp-2">
                    {card.tagline || `Instant Bank Discount available on eligible products · *T&C apply`}
                  </p>
                </div>
              </Link>
            ))}
      </div>
    </section>
  )
}
