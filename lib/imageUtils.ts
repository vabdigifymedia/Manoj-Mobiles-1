/**
 * Cloudinary & external image URL optimization helper.
 * Adds responsive width, automatic WebP/AVIF format negotiation (`f_auto`),
 * and balanced visual quality (`q_auto:good`) without altering non-Cloudinary URLs.
 */
export function optimizeCloudinaryUrl(
  url?: string | null,
  options?: { width?: number; quality?: 'auto:best' | 'auto:good' | 'auto:eco' }
): string {
  if (!url) return ''
  const trimmed = url.trim()
  if (!trimmed.includes('res.cloudinary.com') || !trimmed.includes('/image/upload/')) {
    return trimmed
  }

  const marker = '/image/upload/'
  const idx = trimmed.indexOf(marker)
  if (idx === -1) return trimmed

  const prefix = trimmed.slice(0, idx + marker.length)
  const rest = trimmed.slice(idx + marker.length)

  // Avoid double-transforming URLs that already have Cloudinary transformation segments
  const firstSegment = rest.split('/')[0] || ''
  if (
    firstSegment.includes('f_auto') ||
    firstSegment.includes('q_auto') ||
    /^([a-z]{1,2}_[^/,]+)(,[a-z]{1,2}_[^/,]+)*$/.test(firstSegment)
  ) {
    return trimmed
  }

  const width = options?.width ? Math.round(options.width) : 600
  const quality = options?.quality || 'auto:good'
  const transforms = `f_auto,q_${quality},c_limit,w_${width}`

  return `${prefix}${transforms}/${rest}`
}
