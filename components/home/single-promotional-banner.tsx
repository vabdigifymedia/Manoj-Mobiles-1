'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { BannerResponseDTO } from '@/lib/types'
import { parseBanner } from '@/lib/bannerUtils'
import { optimizeCloudinaryUrl } from '@/lib/imageUtils'

interface SinglePromotionalBannerProps {
  banner: BannerResponseDTO | null
  className?: string
}

function BannerLink({
  href,
  children,
  className,
}: {
  href?: string
  children: React.ReactNode
  className?: string
}) {
  if (!href) return <div className={className}>{children}</div>
  if (href.startsWith('http://') || href.startsWith('https://')) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {children}
      </a>
    )
  }
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  )
}

export function SinglePromotionalBanner({ banner, className }: SinglePromotionalBannerProps) {
  const [aspectRatio, setAspectRatio] = useState<number | null>(null)

  if (!banner || !banner.isActive || !banner.imageUrl) {
    return null
  }

  const parsed = parseBanner(banner)

  return (
    <section className={`mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 xl:px-10 py-3 sm:py-4 ${className || ''}`}>
      <div
        className="group relative overflow-hidden rounded-2xl sm:rounded-3xl border border-border bg-card shadow-sm hover:shadow-md transition-all duration-300 w-full"
        style={{
          aspectRatio: aspectRatio ? `${aspectRatio}` : undefined,
        }}
      >
        <BannerLink href={parsed.linkUrl} className="block w-full h-full group/link">
          <picture className="block w-full h-full">
            {parsed.mobileImageUrl && (
              <source media="(max-width: 639px)" srcSet={optimizeCloudinaryUrl(parsed.mobileImageUrl, { width: 900 })} />
            )}
            <img
              src={optimizeCloudinaryUrl(parsed.imageUrl, { width: 1500 })}
              alt={parsed.title || 'Promotional Offer'}
              className="w-full h-auto max-h-full block object-contain object-center transition-transform duration-500 ease-out group-hover/link:scale-[1.006]"
              loading="lazy"
              decoding="async"
              onLoad={(e) => {
                const img = e.currentTarget
                if (img.naturalWidth && img.naturalHeight) {
                  setAspectRatio(img.naturalWidth / img.naturalHeight)
                }
              }}
            />
          </picture>
        </BannerLink>
      </div>
    </section>
  )
}
