'use client'

import { useState, useEffect } from 'react'
import { useTheme } from 'next-themes'

export const BRAND_LOGOS = {
  light: '/logo.png',
  dark: '/white-logo.png',
} as const

interface BrandLogoProps {
  alt?: string
  className?: string
  priority?: boolean
  variant?: 'auto' | 'light' | 'dark'
}

/**
 * Centralized theme-aware website logo.
 * Displays `/logo.png` in Light Mode and `/white-logo.png` in Dark Mode,
 * reacting immediately to `next-themes` changes without a page reload.
 */
export function BrandLogo({
  alt = 'Manoj Mobiles',
  className = 'h-10 w-auto object-contain shrink-0',
  priority = false,
  variant = 'auto',
}: BrandLogoProps) {
  const { resolvedTheme, theme } = useTheme()
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const isDark =
    variant === 'dark' ||
    (variant === 'auto' && mounted && (resolvedTheme === 'dark' || theme === 'dark'))

  const src = isDark ? BRAND_LOGOS.dark : BRAND_LOGOS.light

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? 'eager' : undefined}
      decoding="async"
      className={`${className}${variant === 'auto' && !mounted ? ' dark:opacity-0' : ''}`}
    />
  )
}
