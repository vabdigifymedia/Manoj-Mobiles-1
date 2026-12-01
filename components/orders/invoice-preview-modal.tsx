'use client'

import React, { useState } from 'react'
import { FaDownload, FaPrint, FaXmark, FaSpinner } from 'react-icons/fa6'
import {
  formatCompleteAddress,
  isSameBillingAsShipping,
  type ResolvedOrderInvoiceData,
} from '@/lib/invoiceCalculator'
import { downloadInvoicePdf } from '@/lib/invoicePdf'
import { formatINR } from '@/lib/apiClient'

interface InvoicePreviewModalProps {
  open: boolean
  onClose: () => void
  invoice: ResolvedOrderInvoiceData | null
}

function formatDate(dateStr?: string | null): string {
  if (!dateStr) return 'Not Available'
  const d = new Date(dateStr)
  if (Number.isNaN(d.getTime())) return 'Not Available'
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

function formatDateTime(dateStr?: string | null): string {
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

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function printInvoiceSheet(invoice: ResolvedOrderInvoiceData) {
  if (typeof window === 'undefined') return
  const sheet = document.getElementById('emi-invoice-a4-sheet')
  if (!sheet) {
    window.print()
    return
  }

  const printWin = window.open('', '_blank', 'width=900,height=1100')
  if (!printWin) {
    window.print()
    return
  }

  const stylesHtml = Array.from(
    document.querySelectorAll('link[rel="stylesheet"], style')
  )
    .map(el => el.outerHTML)
    .join('\n')

  const title = `Invoice - ${escapeHtml(invoice.invoiceNumber || invoice.orderNumber)}`
  printWin.document.open()
  printWin.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  ${stylesHtml}
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    body { margin: 0; padding: 0; background: #ffffff !important; color: #0f172a !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .a4-print-root { width: 100%; max-width: 190mm; margin: 0 auto; }
  </style>
</head>
<body>
  <div class="a4-print-root">${sheet.outerHTML}</div>
  <script>
    window.addEventListener('load', function() {
      setTimeout(function() {
        window.focus();
        window.print();
      }, 250);
    });
  </script>
</body>
</html>`)
  printWin.document.close()
}

export function InvoiceDocumentSheet({ invoice }: { invoice: ResolvedOrderInvoiceData }) {
  const sameShipping = isSameBillingAsShipping(invoice.shippingAddress, invoice.billingAddress)
  const billingComplete =
    formatCompleteAddress(invoice.billingAddress) ||
    formatCompleteAddress(invoice.shippingAddress) ||
    'Not Available'
  const shippingComplete = formatCompleteAddress(invoice.shippingAddress) || 'Not Available'

  return (
    <div
      id="emi-invoice-a4-sheet"
      className="bg-white text-slate-900 w-full max-w-[794px] mx-auto border border-slate-200 shadow-sm overflow-hidden"
      style={{ fontFamily: 'Inter, system-ui, -apple-system, sans-serif' }}
    >
      {/* Top EMI Store Blue & Orange Brand Strip */}
      <div className="h-2 bg-blue-600 w-full" />
      <div className="h-0.5 bg-orange-500 w-full" />

      <div className="p-6 sm:p-8 space-y-6">
        {/* Invoice Header */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-slate-200">
          <div className="flex items-start gap-3.5">
            <img
              src="/logo.png"
              alt="EMI Store Logo"
              className="h-11 w-auto object-contain shrink-0"
            />
            <div>
              <p className="text-lg font-extrabold tracking-tight text-blue-600 leading-tight">
                EMI Store
              </p>
              <p className="text-xs font-semibold text-slate-600 mt-0.5">
                {invoice.seller.legalBusinessName}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 sm:min-w-[260px]">
            <p className="text-sm font-extrabold tracking-wide text-blue-700 text-right uppercase">
              {invoice.invoiceTitle}
            </p>
            <dl className="mt-2 space-y-1 text-xs">
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 font-medium">Invoice Number</dt>
                <dd className="font-mono font-bold text-slate-900">
                  {invoice.invoiceNumber || 'Pending Generation'}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 font-medium">Invoice Date</dt>
                <dd className="font-semibold text-slate-900">
                  {formatDate(invoice.invoiceDate || invoice.placedAt)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 font-medium">Order ID</dt>
                <dd className="font-mono font-semibold text-slate-900">{invoice.orderNumber}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-slate-500 font-medium">Order Date</dt>
                <dd className="font-semibold text-slate-900">{formatDate(invoice.placedAt)}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Seller Details & Billing Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Seller Details
            </p>
            <p className="text-xs font-bold text-slate-900">
              {invoice.seller.legalBusinessName || 'Not Available'}
            </p>
            {invoice.seller.storeAddress && (
              <p className="text-xs text-slate-600 leading-relaxed break-words">
                {invoice.seller.storeAddress}
              </p>
            )}
            <div className="pt-1 space-y-0.5 text-xs text-slate-700">
              {invoice.seller.supportPhone && (
                <p>
                  <span className="text-slate-500">Contact:</span> {invoice.seller.supportPhone}
                </p>
              )}
              {invoice.seller.supportEmail && (
                <p className="break-all">
                  <span className="text-slate-500">Email:</span> {invoice.seller.supportEmail}
                </p>
              )}
              {invoice.seller.gstin && (
                <p>
                  <span className="text-slate-500">GSTIN:</span>{' '}
                  <span className="font-mono font-bold text-slate-900">{invoice.seller.gstin}</span>
                </p>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Customer / Billing Details
            </p>
            <p className="text-xs font-bold text-slate-900 break-words">
              {invoice.customer.fullName || 'Not Available'}
            </p>
            <p className="text-xs text-slate-700">
              <span className="text-slate-500">Mobile:</span>{' '}
              <span className="font-semibold">{invoice.customer.mobile || 'Not Available'}</span>
            </p>
            <p className="text-xs text-slate-700 break-all">
              <span className="text-slate-500">Email:</span>{' '}
              <span className="font-semibold">{invoice.customer.email || 'Not Available'}</span>
            </p>
            <p className="text-xs text-slate-600 leading-relaxed break-words">
              <span className="text-slate-500">Billing Address:</span> {billingComplete}
            </p>
            <p className="text-xs text-slate-700">
              <span className="text-slate-500">State:</span>{' '}
              {invoice.billingAddress.state || invoice.shippingAddress.state || 'Not Available'} |{' '}
              <span className="text-slate-500">PIN:</span>{' '}
              <span className="font-mono font-semibold">
                {invoice.billingAddress.pincode || invoice.shippingAddress.pincode || 'Not Available'}
              </span>
            </p>
          </div>
        </div>

        {/* Separate Shipping Details Block */}
        <div className="rounded-lg border border-slate-200 bg-white px-4 py-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-orange-600 mb-1">
            Shipping / Delivery Address
          </p>
          {sameShipping ? (
            <p className="text-xs text-slate-700 break-words">
              Same as Billing Address — {shippingComplete}
            </p>
          ) : (
            <div className="text-xs text-slate-700 space-y-0.5 break-words">
              <p className="font-semibold text-slate-900">{shippingComplete}</p>
              {invoice.shippingAddress.landmark && (
                <p className="text-slate-500">Landmark: {invoice.shippingAddress.landmark}</p>
              )}
            </div>
          )}
        </div>

        {/* Product Details Table */}
        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-blue-600 text-white font-bold">
                <th className="py-2.5 px-2.5 text-center border-r border-blue-500/40">S.No.</th>
                <th className="py-2.5 px-3 border-r border-blue-500/40">Product</th>
                <th className="py-2.5 px-2.5 border-r border-blue-500/40">SKU</th>
                <th className="py-2.5 px-2 text-center border-r border-blue-500/40">Qty</th>
                <th className="py-2.5 px-2.5 text-right border-r border-blue-500/40">Unit Price</th>
                <th className="py-2.5 px-2.5 text-right border-r border-blue-500/40">Discount</th>
                <th className="py-2.5 px-2.5 text-right border-r border-blue-500/40">Tax</th>
                <th className="py-2.5 px-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {invoice.items.map(item => (
                <tr key={item.id || item.serialNo} className="even:bg-slate-50/60">
                  <td className="py-2.5 px-2.5 text-center font-medium text-slate-600">
                    {item.serialNo}
                  </td>
                  <td className="py-2.5 px-3 font-semibold text-slate-900 break-words max-w-[200px]">
                    <div>{item.productName}</div>
                    {item.variantName && (
                      <div className="text-[11px] font-normal text-slate-500">{item.variantName}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-2.5 font-mono text-[11px] text-slate-700 break-all">
                    {item.sku || 'Not Available'}
                  </td>
                  <td className="py-2.5 px-2 text-center font-semibold">{item.qty}</td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                    {formatINR(item.unitPrice)}
                  </td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap text-emerald-700">
                    {item.discountAmount > 0 ? `-${formatINR(item.discountAmount)}` : '—'}
                  </td>
                  <td className="py-2.5 px-2.5 text-right whitespace-nowrap text-slate-700">
                    {item.taxAmount > 0 ? (
                      <span>
                        {formatINR(item.taxAmount)}
                        {item.taxRatePercent ? ` (${item.taxRatePercent}%)` : ''}
                      </span>
                    ) : item.taxRatePercent ? (
                      `${item.taxRatePercent}% (Incl.)`
                    ) : (
                      formatINR(0)
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-slate-900 whitespace-nowrap">
                    {formatINR(item.lineTotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Bottom Summary & Payment Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          {/* Payment Information */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Payment Information
            </p>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Payment Method</span>
              <span className="font-bold text-slate-900">
                {invoice.payment.method === 'COD' ? 'Cash on Delivery' : 'Online Payment'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Payment Status</span>
              <span className="font-bold text-slate-900">{invoice.payment.status}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500 shrink-0">Transaction ID</span>
              <span className="font-mono font-semibold text-slate-900 break-all text-right">
                {invoice.payment.txnId || 'Not Available'}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-slate-500">Payment Date</span>
              <span className="font-semibold text-slate-900">
                {formatDateTime(invoice.payment.paidAt)}
              </span>
            </div>
          </div>

          {/* Calculation Summary */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden text-xs">
            <div className="p-3.5 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-semibold">{formatINR(invoice.summary.subtotal)}</span>
              </div>
              {invoice.summary.productDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Product Discounts</span>
                  <span className="font-semibold">-{formatINR(invoice.summary.productDiscount)}</span>
                </div>
              )}
              {invoice.summary.couponDiscount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>
                    {invoice.summary.discountLabel ||
                      (invoice.summary.appliedCardName
                        ? `Card Discount (${invoice.summary.appliedCardName})`
                        : invoice.summary.couponCode
                          ? `Coupon Discount (${invoice.summary.couponCode})`
                          : 'Card / Instant Discount')}
                  </span>
                  <span className="font-semibold">-{formatINR(invoice.summary.couponDiscount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600">Delivery Charges</span>
                <span className="font-semibold">
                  {invoice.summary.deliveryCharge > 0
                    ? formatINR(invoice.summary.deliveryCharge)
                    : 'FREE (₹0)'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Taxable Amount</span>
                <span className="font-semibold">{formatINR(invoice.summary.taxableAmount)}</span>
              </div>
              {invoice.summary.taxMode === 'INTRA_STATE' ? (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-600">
                      CGST
                      {invoice.summary.effectiveTaxPercent
                        ? ` (${Number((invoice.summary.effectiveTaxPercent / 2).toFixed(2))}%)`
                        : ''}
                    </span>
                    <span className="font-semibold">{formatINR(invoice.summary.cgstAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">
                      SGST
                      {invoice.summary.effectiveTaxPercent
                        ? ` (${Number((invoice.summary.effectiveTaxPercent / 2).toFixed(2))}%)`
                        : ''}
                    </span>
                    <span className="font-semibold">{formatINR(invoice.summary.sgstAmount)}</span>
                  </div>
                </>
              ) : invoice.summary.taxMode === 'INTER_STATE' ? (
                <div className="flex justify-between">
                  <span className="text-slate-600">
                    IGST
                    {invoice.summary.effectiveTaxPercent
                      ? ` (${invoice.summary.effectiveTaxPercent}%)`
                      : ''}
                  </span>
                  <span className="font-semibold">{formatINR(invoice.summary.igstAmount)}</span>
                </div>
              ) : (
                <div className="flex justify-between">
                  <span className="text-slate-600">Tax (GST)</span>
                  <span className="font-semibold">{formatINR(invoice.summary.totalTax)}</span>
                </div>
              )}
            </div>

            <div className="bg-blue-600 text-white px-3.5 py-2.5 flex justify-between items-center font-extrabold text-sm">
              <span>Grand Total</span>
              <span>{formatINR(invoice.summary.grandTotal)}</span>
            </div>

            <div className="px-3.5 py-2 bg-slate-50 space-y-1 border-t border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-600">Amount Paid</span>
                <span className="font-bold text-slate-900">
                  {formatINR(invoice.summary.amountPaid)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Balance Due</span>
                <span
                  className={`font-bold ${
                    invoice.summary.balanceDue > 0 ? 'text-orange-600' : 'text-slate-900'
                  }`}
                >
                  {formatINR(invoice.summary.balanceDue)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-slate-200 pt-4 space-y-1.5 text-xs text-slate-600">
          <p className="font-bold text-blue-600 text-sm">
            Thank you for shopping with EMI Store!
          </p>
          {(invoice.seller.supportPhone || invoice.seller.supportEmail) && (
            <p>
              Customer Support:{' '}
              {[invoice.seller.supportPhone, invoice.seller.supportEmail].filter(Boolean).join(' • ')}
            </p>
          )}
          {invoice.seller.termsAndConditions && (
            <p className="text-[11px] text-slate-500 leading-relaxed">
              <strong className="text-slate-700">Terms & Conditions:</strong>{' '}
              {invoice.seller.termsAndConditions}
            </p>
          )}
          <p className="text-[11px] italic text-slate-400 pt-1">
            Computer-generated invoice issued by {invoice.seller.legalBusinessName}.
          </p>
        </div>
      </div>
    </div>
  )
}

export function InvoicePreviewModal({ open, onClose, invoice }: InvoicePreviewModalProps) {
  const [downloading, setDownloading] = useState(false)

  if (!open || !invoice) return null

  const handleDownloadPdf = async () => {
    setDownloading(true)
    try {
      await downloadInvoicePdf(invoice)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex flex-col">
      {/* Toolbar */}
      <div className="shrink-0 bg-white dark:bg-zinc-950 border-b border-border px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-black text-foreground truncate">
            {invoice.invoiceTitle} — {invoice.invoiceNumber || invoice.orderNumber}
          </p>
          <p className="text-xs text-muted-foreground">A4 Portrait Preview</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => printInvoiceSheet(invoice)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:bg-muted px-3.5 py-2 text-xs sm:text-sm font-bold text-foreground transition-colors cursor-pointer"
          >
            <FaPrint size={13} />
            <span className="hidden sm:inline">Print Invoice</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloading}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 px-4 py-2 text-xs sm:text-sm font-bold text-white shadow-sm transition-colors disabled:opacity-60 cursor-pointer"
          >
            {downloading ? <FaSpinner size={13} className="animate-spin" /> : <FaDownload size={13} />}
            <span>{downloading ? 'Generating...' : 'Download PDF'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close invoice preview"
            className="flex size-9 items-center justify-center rounded-xl border border-border hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <FaXmark size={16} />
          </button>
        </div>
      </div>

      {/* Scrollable A4 Document Area */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-100 dark:bg-zinc-900">
        <InvoiceDocumentSheet invoice={invoice} />
      </div>
    </div>
  )
}
