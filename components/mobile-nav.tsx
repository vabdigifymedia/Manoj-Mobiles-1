'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { FaHouse, FaTableCellsLarge, FaBagShopping, FaUser } from 'react-icons/fa6'
import { useAuth } from '@/lib/auth-context'
import { useFooterObserver } from '@/lib/use-footer-observer'

export function MobileNav() {
  const pathname = usePathname()
  const { isAuthenticated } = useAuth()
  const isFooterVisible = useFooterObserver()
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  useEffect(() => {
    const handleMenuToggle = (e: CustomEvent<boolean>) => {
      setIsMenuOpen(!!e.detail)
    }
    window.addEventListener('mobile_menu_toggled', handleMenuToggle as EventListener)

    if (typeof document !== 'undefined' && document.body.hasAttribute('data-mobile-menu-open')) {
      setIsMenuOpen(true)
    }

    return () => {
      window.removeEventListener('mobile_menu_toggled', handleMenuToggle as EventListener)
    }
  }, [])

  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  // Hide on admin pages and product pages (which have their own fixed bar)
  if (pathname?.startsWith('/admin') || pathname?.startsWith('/product/') || pathname?.startsWith('/auth') || pathname?.startsWith('/staff-login')) return null

  const accountHref = mounted && isAuthenticated ? '/account' : '/auth'

  const isHomeActive = pathname === '/'
  const isCategoryActive = pathname?.startsWith('/categories') || isMenuOpen
  const isOrdersActive = pathname?.startsWith('/account/orders')
  const isAccountActive = pathname === '/account' || pathname?.startsWith('/account/profile') || pathname === '/auth'

  const isHidden = isFooterVisible || isMenuOpen

  return (
    <div 
      className={`fixed bottom-3 left-3 right-3 z-40 md:hidden transition-all duration-300 ease-in-out ${
        isHidden 
          ? 'translate-y-[150%] opacity-0 pointer-events-none' 
          : 'translate-y-0 opacity-100'
      }`}
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <nav
        aria-label="Mobile bottom navigation"
        className="pointer-events-auto relative mx-auto max-w-md rounded-full border border-border/80 bg-background/95 dark:bg-zinc-900/95 backdrop-blur-xl shadow-2xl px-2 sm:px-3 py-1.5 flex items-center justify-between"
      >
        
        {/* 1. Home */}
        <Link
          href="/"
          className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 py-1 text-center transition-all duration-150 active:scale-95 ${
            isHomeActive ? 'text-primary' : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FaHouse size={19} />
          <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">Home</span>
        </Link>

        {/* 2. Category */}
        <Link
          href="/categories"
          className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 py-1 text-center transition-all duration-150 active:scale-95 ${
            isCategoryActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
          }`}
          aria-label="Category"
        >
          <FaTableCellsLarge size={18} />
          <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">Category</span>
        </Link>

        {/* 3. Center Raised SPECIAL OFFER Sticker */}
        <div className="flex-1 flex justify-center relative -top-4">
          <Link
            href="/shop"
            className="relative flex size-[62px] items-center justify-center transition-transform duration-200 hover:scale-105 active:scale-95 drop-shadow-[0_6px_14px_rgba(37,99,235,0.48)]"
            aria-label="Special Offer"
            title="Special Offer"
          >
            <svg
              viewBox="-2 -2 68 68"
              className="absolute inset-0 size-full overflow-visible"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="specialOfferStickerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#3b82f6" />
                  <stop offset="55%" stopColor="#2563eb" />
                  <stop offset="100%" stopColor="#1d4ed8" />
                </linearGradient>
              </defs>
              <path
                d="M 32.00 7.50 Q 40.39 0.70 44.25 10.78 Q 54.91 9.09 53.22 19.75 Q 63.30 23.61 56.50 32.00 Q 63.30 40.39 53.22 44.25 Q 54.91 54.91 44.25 53.22 Q 40.39 63.30 32.00 56.50 Q 23.61 63.30 19.75 53.22 Q 9.09 54.91 10.78 44.25 Q 0.70 40.39 7.50 32.00 Q 0.70 23.61 10.78 19.75 Q 9.09 9.09 19.75 10.78 Q 23.61 0.70 32.00 7.50 Z"
                fill="url(#specialOfferStickerGrad)"
                stroke="#ffffff"
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </svg>
            <span className="relative z-10 flex flex-col items-center justify-center text-white leading-[0.95] text-center select-none pointer-events-none">
              <span className="text-[8.5px] font-black uppercase tracking-[0.06em]">SPECIAL</span>
              <span className="text-[10px] font-black uppercase tracking-[0.04em] mt-[1px]">OFFER</span>
            </span>
          </Link>
        </div>

        {/* 4. My Orders */}
        <Link
          href="/account/orders"
          className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 py-1 text-center transition-all duration-150 active:scale-95 ${
            isOrdersActive ? 'text-primary' : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FaBagShopping size={18} />
          <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">My Orders</span>
        </Link>

        {/* 5. Profile */}
        <Link
          href={accountHref}
          className={`flex-1 min-w-0 flex flex-col items-center gap-0.5 py-1 text-center transition-all duration-150 active:scale-95 ${
            isAccountActive ? 'text-primary' : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          <FaUser size={18} />
          <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">Profile</span>
        </Link>

      </nav>
    </div>
  )
}
