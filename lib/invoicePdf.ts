import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatCompleteAddress, isSameBillingAsShipping, type ResolvedOrderInvoiceData } from './invoiceCalculator'

function formatPdfMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0
  return `Rs. ${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe)}`
}

function formatPdfDate(dateStr?: string | null): string {
  if (!dateStr) return 'Not Available'
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return 'Not Available'
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatPdfDateTime(dateStr?: string | null): string {
  if (!dateStr) return 'Not Available'
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return 'Not Available'
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

async function loadLogoPng(logoPath = '/logo.png'): Promise<{ dataUrl: string; ratio: number } | null> {
  if (typeof window === 'undefined') return null
  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const loaded = await new Promise<HTMLImageElement | null>((resolve) => {
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = logoPath
    })
    if (!loaded || !loaded.naturalWidth || !loaded.naturalHeight) return null

    const canvas = document.createElement('canvas')
    canvas.width = loaded.naturalWidth
    canvas.height = loaded.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(loaded, 0, 0)
    return {
      dataUrl: canvas.toDataURL('image/png'),
      ratio: loaded.naturalWidth / loaded.naturalHeight,
    }
  } catch {
    return null
  }
}

export async function buildInvoicePdfDocument(invoice: ResolvedOrderInvoiceData): Promise<jsPDF> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  })

  const pageWidth = 210
  const pageHeight = 297
  const margin = 14
  const contentWidth = pageWidth - margin * 2 // 182mm

  const BRAND_BLUE: [number, number, number] = [37, 99, 235]
  const DARK_BLUE: [number, number, number] = [29, 78, 216]
  const ACCENT_ORANGE: [number, number, number] = [234, 88, 12]
  const TEXT_DARK: [number, number, number] = [15, 23, 42]
  const TEXT_MUTED: [number, number, number] = [71, 85, 105]
  const BORDER_LIGHT: [number, number, number] = [226, 232, 240]
  const BG_SOFT: [number, number, number] = [248, 250, 252]

  // Top Blue Brand Bar + Subtle Orange Accent Strip
  doc.setFillColor(...BRAND_BLUE)
  doc.rect(0, 0, pageWidth, 4.5, 'F')
  doc.setFillColor(...ACCENT_ORANGE)
  doc.rect(0, 4.5, pageWidth, 1.2, 'F')

  let y = 13

  // Logo + Brand Title
  const logo = await loadLogoPng('/logo.png')
  let textStartX = margin
  if (logo) {
    const logoH = 10
    const logoW = Math.min(36, logoH * logo.ratio)
    doc.addImage(logo.dataUrl, 'PNG', margin, y - 1, logoW, logoH)
    textStartX = margin + logoW + 3.5
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(14)
  doc.setTextColor(...BRAND_BLUE)
  doc.text('EMI Store', textStartX, y + 3.5)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.2)
  doc.setTextColor(...TEXT_MUTED)
  doc.text(invoice.seller.legalBusinessName || 'MANOJ MOBILE RETAIL STORES PVT LTD', textStartX, y + 8)

  // Right Side Invoice Title & Metadata Card
  const metaBoxW = 72
  const metaBoxX = pageWidth - margin - metaBoxW
  doc.setFillColor(...BG_SOFT)
  doc.setDrawColor(...BORDER_LIGHT)
  doc.roundedRect(metaBoxX, y - 2, metaBoxW, 25, 2, 2, 'FD')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11.5)
  doc.setTextColor(...DARK_BLUE)
  doc.text(invoice.invoiceTitle, metaBoxX + metaBoxW - 3.5, y + 3.5, { align: 'right' })

  doc.setFontSize(7.8)
  const metaRows: [string, string][] = [
    ['Invoice No:', invoice.invoiceNumber || 'Not Assigned'],
    ['Invoice Date:', formatPdfDate(invoice.invoiceDate || invoice.placedAt)],
    ['Order ID:', invoice.orderNumber || invoice.orderId],
    ['Order Date:', formatPdfDate(invoice.placedAt)],
  ]
  let metaY = y + 8.5
  for (const [k, v] of metaRows) {
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...TEXT_MUTED)
    doc.text(k, metaBoxX + 3.5, metaY)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...TEXT_DARK)
    doc.text(v, metaBoxX + metaBoxW - 3.5, metaY, { align: 'right' })
    metaY += 4.2
  }

  y += 27

  doc.setDrawColor(...BORDER_LIGHT)
  doc.line(margin, y, pageWidth - margin, y)
  y += 5

  // Seller & Customer / Billing Grid (2 columns, dynamic height for long names/addresses)
  const colGap = 6
  const colW = (contentWidth - colGap) / 2
  const pad = 3.5

  const sellerLines: string[] = [invoice.seller.legalBusinessName || 'Not Available']
  if (invoice.seller.storeAddress) sellerLines.push(invoice.seller.storeAddress)
  if (invoice.seller.supportPhone) sellerLines.push(`Phone: ${invoice.seller.supportPhone}`)
  if (invoice.seller.supportEmail) sellerLines.push(`Email: ${invoice.seller.supportEmail}`)
  if (invoice.seller.gstin) sellerLines.push(`GSTIN: ${invoice.seller.gstin}`)

  const billingAddrText =
    formatCompleteAddress(invoice.billingAddress) ||
    formatCompleteAddress(invoice.shippingAddress) ||
    'Not Available'

  const billingLines: string[] = [
    invoice.customer.fullName || 'Not Available',
    `Mobile: ${invoice.customer.mobile || 'Not Available'}`,
    `Email: ${invoice.customer.email || 'Not Available'}`,
    `Address: ${billingAddrText}`,
    `State: ${invoice.billingAddress.state || invoice.shippingAddress.state || 'Not Available'} | PIN: ${invoice.billingAddress.pincode || invoice.shippingAddress.pincode || 'Not Available'}`,
  ]

  doc.setFontSize(8.2)
  const wrappedSeller = sellerLines.flatMap(line => doc.splitTextToSize(line, colW - pad * 2))
  const wrappedBilling = billingLines.flatMap(line => doc.splitTextToSize(line, colW - pad * 2))
  const boxHeight = Math.max(wrappedSeller.length, wrappedBilling.length) * 3.9 + 11

  // Seller Box
  doc.setFillColor(...BG_SOFT)
  doc.setDrawColor(...BORDER_LIGHT)
  doc.roundedRect(margin, y, colW, boxHeight, 2, 2, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...BRAND_BLUE)
  doc.text('SELLER DETAILS', margin + pad, y + 5)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.2)
  doc.setTextColor(...TEXT_DARK)
  let sy = y + 10
  for (const line of wrappedSeller) {
    doc.text(line, margin + pad, sy)
    sy += 3.9
  }

  // Billing Box
  const rightColX = margin + colW + colGap
  doc.setFillColor(...BG_SOFT)
  doc.setDrawColor(...BORDER_LIGHT)
  doc.roundedRect(rightColX, y, colW, boxHeight, 2, 2, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...BRAND_BLUE)
  doc.text('BILLING DETAILS', rightColX + pad, y + 5)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.2)
  doc.setTextColor(...TEXT_DARK)
  let by = y + 10
  for (const line of wrappedBilling) {
    doc.text(line, rightColX + pad, by)
    by += 3.9
  }

  y += boxHeight + 4.5

  // Separate Shipping Address Box when different (or structured delivery breakdown)
  const sameShipping = isSameBillingAsShipping(invoice.shippingAddress, invoice.billingAddress)
  const shippingComplete = formatCompleteAddress(invoice.shippingAddress) || 'Not Available'
  const shippingInfoText = sameShipping
    ? `Same as Billing Address: ${shippingComplete}`
    : shippingComplete

  doc.setFontSize(8.1)
  const wrappedShipping = doc.splitTextToSize(shippingInfoText, contentWidth - pad * 2)
  const shipBoxH = wrappedShipping.length * 3.9 + 9.5
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...BORDER_LIGHT)
  doc.roundedRect(margin, y, contentWidth, shipBoxH, 2, 2, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...ACCENT_ORANGE)
  doc.text('SHIPPING / DELIVERY ADDRESS', margin + pad, y + 4.8)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.1)
  doc.setTextColor(...TEXT_DARK)
  let shY = y + 9.2
  for (const line of wrappedShipping) {
    doc.text(line, margin + pad, shY)
    shY += 3.9
  }

  y += shipBoxH + 5

  // Product Table
  const tableRows = invoice.items.map(item => [
    String(item.serialNo),
    `${item.productName}${item.variantName ? `\n(${item.variantName})` : ''}`,
    item.sku || 'Not Available',
    String(item.qty),
    formatPdfMoney(item.unitPrice),
    item.discountAmount > 0 ? formatPdfMoney(item.discountAmount) : '-',
    item.taxAmount > 0
      ? `${formatPdfMoney(item.taxAmount)}${item.taxRatePercent ? ` (${item.taxRatePercent}%)` : ''}`
      : item.taxRatePercent
      ? `${item.taxRatePercent}% (Incl.)`
      : 'Rs. 0.00',
    formatPdfMoney(item.lineTotal),
  ])

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 26 },
    head: [['S.No.', 'Product', 'SKU', 'Qty', 'Unit Price', 'Discount', 'Tax (GST)', 'Total']],
    body: tableRows,
    theme: 'grid',
    showHead: 'everyPage',
    styles: {
      font: 'helvetica',
      fontSize: 7.8,
      textColor: TEXT_DARK,
      lineColor: BORDER_LIGHT,
      lineWidth: 0.2,
      cellPadding: 2.3,
      overflow: 'linebreak',
      valign: 'middle',
    },
    headStyles: {
      fillColor: BRAND_BLUE,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.8,
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [250, 252, 255],
    },
    columnStyles: {
      0: { cellWidth: 13, halign: 'center' },
      1: { cellWidth: 46 },
      2: { cellWidth: 26 },
      3: { cellWidth: 11, halign: 'center' },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 20, halign: 'right' },
      6: { cellWidth: 22, halign: 'right' },
      7: { cellWidth: 22, halign: 'right', fontStyle: 'bold' },
    },
  })

  const docWithAutoTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } }
  let afterTableY = (docWithAutoTable.lastAutoTable?.finalY || y + 30) + 6

  // Check if bottom summary + footer fits cleanly on current page
  if (afterTableY + 82 > pageHeight - 16) {
    doc.addPage()
    afterTableY = 16
  }

  // Bottom 2-Column Section: Payment Info (left) & Tax / Calculation Summary (right)
  const leftW = 86
  const rightW = contentWidth - leftW - 6
  const rightX = margin + leftW + 6

  // Build totals rows
  const sumRows: [string, string, boolean?][] = [
    ['Subtotal', formatPdfMoney(invoice.summary.subtotal)],
  ]
  if (invoice.summary.productDiscount > 0) {
    sumRows.push(['Product Discounts', `-${formatPdfMoney(invoice.summary.productDiscount)}`])
  }
  if (invoice.summary.couponDiscount > 0) {
    const label =
      invoice.summary.discountLabel ||
      (invoice.summary.appliedCardName
        ? `Card Discount (${invoice.summary.appliedCardName})`
        : invoice.summary.couponCode
          ? `Coupon Discount (${invoice.summary.couponCode})`
          : 'Instant Discount')
    sumRows.push([label, `-${formatPdfMoney(invoice.summary.couponDiscount)}`])
  }
  sumRows.push([
    'Delivery Charges',
    invoice.summary.deliveryCharge > 0 ? formatPdfMoney(invoice.summary.deliveryCharge) : 'FREE (Rs. 0.00)',
  ])
  sumRows.push(['Taxable Amount', formatPdfMoney(invoice.summary.taxableAmount)])

  if (invoice.summary.taxMode === 'INTRA_STATE') {
    const halfRate = invoice.summary.effectiveTaxPercent
      ? ` (${Number((invoice.summary.effectiveTaxPercent / 2).toFixed(2))}%)`
      : ''
    sumRows.push([`CGST${halfRate}`, formatPdfMoney(invoice.summary.cgstAmount)])
    sumRows.push([`SGST${halfRate}`, formatPdfMoney(invoice.summary.sgstAmount)])
  } else if (invoice.summary.taxMode === 'INTER_STATE') {
    const fullRate = invoice.summary.effectiveTaxPercent ? ` (${invoice.summary.effectiveTaxPercent}%)` : ''
    sumRows.push([`IGST${fullRate}`, formatPdfMoney(invoice.summary.igstAmount)])
  } else if (invoice.summary.totalTax > 0) {
    const fullRate = invoice.summary.effectiveTaxPercent ? ` (${invoice.summary.effectiveTaxPercent}%)` : ''
    sumRows.push([`Tax (GST)${fullRate}`, formatPdfMoney(invoice.summary.totalTax)])
  } else {
    sumRows.push(['Tax (GST)', 'Rs. 0.00'])
  }

  const summaryBoxH = sumRows.length * 4.8 + 24
  const paymentRows: [string, string][] = [
    ['Method', invoice.payment.method === 'COD' ? 'Cash on Delivery' : 'Online Payment'],
    ['Status', invoice.payment.status || 'PENDING'],
    ['Transaction ID', invoice.payment.txnId || 'Not Available'],
    ['Payment Date', formatPdfDateTime(invoice.payment.paidAt)],
  ]

  // Payment Box
  doc.setFillColor(...BG_SOFT)
  doc.setDrawColor(...BORDER_LIGHT)
  doc.roundedRect(margin, afterTableY, leftW, Math.max(42, summaryBoxH), 2, 2, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.2)
  doc.setTextColor(...BRAND_BLUE)
  doc.text('PAYMENT INFORMATION', margin + pad, afterTableY + 5.5)

  let payY = afterTableY + 11.5
  doc.setFontSize(8)
  for (const [k, v] of paymentRows) {
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...TEXT_MUTED)
    doc.text(`${k}:`, margin + pad, payY)
    const wrappedVal = doc.splitTextToSize(v, leftW - 31)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...TEXT_DARK)
    doc.text(wrappedVal, margin + 29, payY)
    payY += wrappedVal.length * 4 + 2.5
  }

  // Summary Box
  doc.setFillColor(255, 255, 255)
  doc.setDrawColor(...BORDER_LIGHT)
  doc.roundedRect(rightX, afterTableY, rightW, summaryBoxH, 2, 2, 'FD')

  let totY = afterTableY + 5.5
  doc.setFontSize(8)
  for (const [label, val] of sumRows) {
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...TEXT_MUTED)
    doc.text(label, rightX + pad, totY)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...TEXT_DARK)
    doc.text(val, rightX + rightW - pad, totY, { align: 'right' })
    totY += 4.8
  }

  // Highlighted Grand Total Row
  doc.setFillColor(...BRAND_BLUE)
  doc.rect(rightX, totY - 1, rightW, 8, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9.5)
  doc.setTextColor(255, 255, 255)
  doc.text('Grand Total', rightX + pad, totY + 4.3)
  doc.text(formatPdfMoney(invoice.summary.grandTotal), rightX + rightW - pad, totY + 4.3, {
    align: 'right',
  })

  totY += 11
  doc.setFontSize(7.8)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...TEXT_MUTED)
  doc.text('Amount Paid', rightX + pad, totY)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...TEXT_DARK)
  doc.text(formatPdfMoney(invoice.summary.amountPaid), rightX + rightW - pad, totY, { align: 'right' })

  totY += 4.2
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...TEXT_MUTED)
  doc.text('Balance Due', rightX + pad, totY)
  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...(invoice.summary.balanceDue > 0 ? ACCENT_ORANGE : TEXT_DARK))
  doc.text(formatPdfMoney(invoice.summary.balanceDue), rightX + rightW - pad, totY, { align: 'right' })

  // Footer Closing Block
  let footerY = Math.max(afterTableY + summaryBoxH, afterTableY + 42) + 8
  if (footerY + 26 > pageHeight - 14) {
    doc.addPage()
    footerY = 18
  }

  doc.setDrawColor(...BORDER_LIGHT)
  doc.line(margin, footerY, pageWidth - margin, footerY)
  footerY += 5

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...BRAND_BLUE)
  doc.text('Thank you for shopping with EMI Store!', margin, footerY)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.8)
  doc.setTextColor(...TEXT_MUTED)
  const supportParts = [
    invoice.seller.supportPhone ? `Support Phone: ${invoice.seller.supportPhone}` : '',
    invoice.seller.supportEmail ? `Support Email: ${invoice.seller.supportEmail}` : '',
  ]
    .filter(Boolean)
    .join('   |   ')
  if (supportParts) {
    footerY += 4.2
    doc.text(supportParts, margin, footerY)
  }

  if (invoice.seller.termsAndConditions) {
    footerY += 4.5
    doc.setFont('helvetica', 'bold')
    doc.text('Terms & Conditions:', margin, footerY)
    doc.setFont('helvetica', 'normal')
    const termsWrapped = doc.splitTextToSize(invoice.seller.termsAndConditions, contentWidth - 36)
    footerY += 3.8
    doc.text(termsWrapped, margin, footerY)
  }

  doc.setFont('helvetica', 'italic')
  doc.setFontSize(7.4)
  doc.text(
    'This is a computer-generated invoice issued by ' +
      (invoice.seller.legalBusinessName || 'MANOJ MOBILE RETAIL STORES PVT LTD') +
      '.',
    margin,
    pageHeight - 11
  )

  // Stamp Page Numbers on Every Page
  const totalPages = doc.getNumberOfPages()
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.6)
    doc.setTextColor(...TEXT_MUTED)
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 11, { align: 'right' })
  }

  return doc
}

export async function downloadInvoicePdf(invoice: ResolvedOrderInvoiceData): Promise<string> {
  const doc = await buildInvoicePdfDocument(invoice)
  const safeName = (invoice.invoiceNumber || invoice.orderNumber || invoice.orderId)
    .replace(/[^a-zA-Z0-9-_]/g, '-')
  const filename = `Invoice-${safeName}.pdf`
  doc.save(filename)
  return filename
}
