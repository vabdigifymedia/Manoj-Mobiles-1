'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { apiClient, formatINR } from '@/lib/apiClient'
import type { ReturnRequestResponseDTO } from '@/lib/types'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  FaArrowUpRightFromSquare,
  FaBoxOpen,
  FaCircleCheck,
  FaClock,
  FaCopy,
  FaEye,
  FaRotate,
  FaRotateLeft,
  FaSpinner,
  FaTruckFast,
  FaTriangleExclamation,
} from 'react-icons/fa6'

const STATUS_BADGE_MAP: Record<string, string> = {
  REQUESTED: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  PENDING: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
  APPROVED: 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300',
  PICKED: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300',
  PICKED_UP: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300',
  RECEIVED: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300',
  REFUNDED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300',
  REJECTED: 'bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-300',
}

function getReturnGuidance(ret: ReturnRequestResponseDTO): string {
  const status = String(ret.status || '').toUpperCase()
  switch (status) {
    case 'APPROVED':
      return 'Return approved — keep product packed for reverse pickup'
    case 'PICKED':
    case 'PICKED_UP':
    case 'RECEIVED':
      return 'Picked up — refund will be initiated after quality check'
    case 'REFUNDED':
      return `Refund of ${ret.refundAmount != null ? formatINR(ret.refundAmount) : 'order item'} triggered to original payment source`
    case 'REJECTED':
      return 'Return request was not approved. Review the admin note below or contact support.'
    default:
      return 'Return request submitted — our team is reviewing your request.'
  }
}

export default function CustomerReturnsPage() {
  const [returnsList, setReturnsList] = useState<ReturnRequestResponseDTO[]>([])
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [selectedReturn, setSelectedReturn] = useState<ReturnRequestResponseDTO | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)

  const loadReturns = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiClient.getUserReturns(0, 50)
      const raw = res.data?.data as any
      if (Array.isArray(raw)) {
        setReturnsList(raw)
      } else {
        setReturnsList(raw?.content || [])
      }
    } catch {
      setReturnsList([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadReturns()
  }, [loadReturns])

  const handleCopy = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {})
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 1800)
  }

  const handleViewReturnDetails = async (ret: ReturnRequestResponseDTO) => {
    setSelectedReturn(ret)
    setLoadingDetail(true)
    try {
      const res = await apiClient.getUserReturnById(ret.id)
      if (res.data?.data) {
        setSelectedReturn(res.data.data)
      }
    } catch {
      // Keep card snapshot cleanly if detail fetch fails
    } finally {
      setLoadingDetail(false)
    }
  }

  const filtered = returnsList.filter((item) => {
    if (statusFilter === 'ALL') return true
    return String(item.status || '').toUpperCase() === statusFilter
  })

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="size-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      {/* Header + Sub-nav Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight flex items-center gap-2.5">
            <FaRotateLeft className="text-blue-600 dark:text-blue-400" />
            <span>My Returns</span>
          </h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Track reverse pickups, courier AWB codes, and return refunds
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex rounded-xl border border-border bg-white dark:bg-zinc-900 p-1">
            <Link
              href="/account/orders"
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
            >
              My Orders
            </Link>
            <span className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-blue-600 text-white dark:bg-white dark:text-zinc-950">
              My Returns
            </span>
          </div>

          <button
            type="button"
            onClick={loadReturns}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-bold hover:bg-muted transition-colors"
            title="Refresh returns"
          >
            <FaRotate size={11} />
          </button>
        </div>
      </div>

      {/* Status Filter Pills */}
      {returnsList.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {['ALL', 'REQUESTED', 'APPROVED', 'PICKED', 'REFUNDED', 'REJECTED'].map((st) => {
            const active = statusFilter === st
            return (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-zinc-950'
                    : 'bg-white dark:bg-zinc-900 border border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {st}
              </button>
            )
          })}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900 border border-border rounded-3xl p-12 text-center shadow-sm">
          <div className="size-16 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-muted-foreground mx-auto mb-4">
            <FaBoxOpen size={26} />
          </div>
          <h3 className="text-xl font-black mb-2">
            {returnsList.length === 0 ? 'No return requests yet' : `No ${statusFilter.toLowerCase()} returns`}
          </h3>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mb-6">
            {returnsList.length === 0
              ? 'Delivered orders can be returned directly from your order details page.'
              : 'Try selecting another status filter above.'}
          </p>
          <Link
            href="/account/orders"
            className="inline-flex items-center gap-2 rounded-full bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:text-zinc-950 px-6 py-2.5 text-sm font-bold transition-colors"
          >
            View My Orders
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((ret) => {
            const statusUpper = String(ret.status || 'REQUESTED').toUpperCase()
            const badgeClass =
              STATUS_BADGE_MAP[statusUpper] || 'bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300'
            const dateStr = ret.requestedAt || ret.createdAt

            return (
              <div
                key={ret.id}
                className="bg-white dark:bg-zinc-900 border border-border rounded-3xl p-5 sm:p-6 shadow-sm space-y-4"
              >
                {/* Top Header Strip */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-border/70">
                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    {ret.orderId ? (
                      <Link
                        href={`/account/orders/${ret.orderId}`}
                        className="font-mono font-bold bg-muted hover:bg-muted/80 px-2.5 py-1 rounded-lg text-foreground inline-flex items-center gap-1"
                      >
                        <span>Order #{ret.orderNumber || ret.orderId.slice(0, 8)}</span>
                        <FaArrowUpRightFromSquare size={9} />
                      </Link>
                    ) : (
                      <span className="font-mono font-bold bg-muted px-2.5 py-1 rounded-lg text-foreground">
                        Order #{ret.orderNumber || ret.id.slice(0, 8)}
                      </span>
                    )}
                    {dateStr && (
                      <span className="text-muted-foreground font-medium">
                        Requested {new Date(dateStr).toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>

                  <span className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider ${badgeClass}`}>
                    {statusUpper.replace(/_/g, ' ')}
                  </span>
                </div>

                {/* Product & Refund Info */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <h3 className="text-base font-black text-foreground">
                      {ret.productName || 'Order Item'}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {ret.variantName && <span>Variant: {ret.variantName}</span>}
                      {ret.variantName && <span className="text-border">•</span>}
                      <span>Qty: {ret.qty ?? 1}</span>
                      {ret.sku && (
                        <>
                          <span className="text-border">•</span>
                          <span className="font-mono font-bold text-foreground bg-muted px-2 py-0.5 rounded">
                            SKU: {ret.sku}
                          </span>
                        </>
                      )}
                    </div>
                    {ret.reason && (
                      <p className="text-xs sm:text-sm text-foreground/90 font-medium pt-1">
                        <span className="text-muted-foreground">Reason: </span>
                        {ret.reason}
                      </p>
                    )}
                  </div>

                  <div className="sm:text-right shrink-0 space-y-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Refund Amount
                    </p>
                    <p className="text-lg font-black text-foreground">
                      {ret.refundAmount != null ? formatINR(ret.refundAmount) : 'Pending Calculation'}
                    </p>
                  </div>
                </div>

                {/* Status Description & Reverse Pickup AWB */}
                <div
                  className={`rounded-2xl border p-3.5 text-xs space-y-2 ${
                    statusUpper === 'REFUNDED'
                      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300'
                      : statusUpper === 'REJECTED'
                        ? 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-300'
                        : 'border-blue-200/80 dark:border-zinc-700 bg-blue-50/70 dark:bg-zinc-800/70 text-foreground'
                  }`}
                >
                  <div className="flex items-start gap-2 font-bold">
                    {statusUpper === 'REFUNDED' ? (
                      <FaCircleCheck size={14} className="shrink-0 mt-0.5" />
                    ) : statusUpper === 'REJECTED' ? (
                      <FaTriangleExclamation size={14} className="shrink-0 mt-0.5" />
                    ) : statusUpper === 'APPROVED' || statusUpper === 'PICKED' ? (
                      <FaTruckFast size={14} className="shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
                    ) : (
                      <FaClock size={14} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                    )}
                    <span>{getReturnGuidance(ret)}</span>
                  </div>

                  {ret.returnAwbCode && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                      <span className="font-semibold opacity-80">Reverse Pickup AWB:</span>
                      <span className="font-mono font-black bg-background/80 px-2 py-0.5 rounded border border-border text-foreground">
                        {ret.returnAwbCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(`awb_${ret.id}`, ret.returnAwbCode!)}
                        className="inline-flex items-center gap-1 font-bold hover:underline"
                      >
                        <FaCopy size={10} />
                        {copiedKey === `awb_${ret.id}` ? 'Copied' : 'Copy AWB'}
                      </button>
                    </div>
                  )}

                  {ret.adminNote && (
                    <p className="text-xs font-medium pt-0.5">
                      <strong className="uppercase text-[10px] tracking-wider opacity-75">Admin Note: </strong>
                      {ret.adminNote}
                    </p>
                  )}
                </div>

                {/* Bottom Footer Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {ret.refundId ? (
                    <span className="font-mono text-[11px] text-muted-foreground">
                      Refund ID: <strong className="text-foreground">{ret.refundId}</strong>
                    </span>
                  ) : (
                    <span className="text-[11px] text-muted-foreground font-mono">
                      Return ID: {ret.id.slice(0, 12)}...
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => handleViewReturnDetails(ret)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:bg-muted px-3.5 py-2 text-xs font-bold transition-colors"
                  >
                    <FaEye size={11} /> View Return Details
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Return Detail Dialog */}
      <Dialog open={Boolean(selectedReturn)} onOpenChange={(open) => !open && setSelectedReturn(null)}>
        <DialogContent className="sm:max-w-md p-6 rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-foreground flex items-center gap-2">
              <FaRotateLeft className="text-blue-600 dark:text-blue-400" />
              Return Details
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
              {selectedReturn?.orderNumber
                ? `Order #${selectedReturn.orderNumber}`
                : 'Return Request Information'}
            </DialogDescription>
          </DialogHeader>

          {selectedReturn && (
            <div className="space-y-4 pt-1 text-xs sm:text-sm">
              {loadingDetail && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground font-semibold">
                  <FaSpinner size={12} className="animate-spin" /> Syncing latest return status...
                </div>
              )}

              <div className="rounded-2xl border border-border bg-muted/25 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Status</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-black uppercase ${
                      STATUS_BADGE_MAP[String(selectedReturn.status || '').toUpperCase()] ||
                      'bg-muted text-foreground'
                    }`}
                  >
                    {selectedReturn.status}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Product</span>
                  <span className="font-bold text-foreground text-right">{selectedReturn.productName || 'Item'}</span>
                </div>
                {selectedReturn.sku && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">SKU</span>
                    <span className="font-mono font-bold text-foreground">{selectedReturn.sku}</span>
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Quantity</span>
                  <span className="font-bold text-foreground">{selectedReturn.qty ?? 1}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground">Refund Amount</span>
                  <span className="font-black text-foreground">
                    {selectedReturn.refundAmount != null ? formatINR(selectedReturn.refundAmount) : 'Pending'}
                  </span>
                </div>
                {selectedReturn.returnAwbCode && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Reverse AWB</span>
                    <span className="font-mono font-bold text-foreground">{selectedReturn.returnAwbCode}</span>
                  </div>
                )}
                {selectedReturn.refundId && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Refund ID</span>
                    <span className="font-mono font-bold text-foreground">{selectedReturn.refundId}</span>
                  </div>
                )}
              </div>

              {selectedReturn.reason && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Submitted Reason
                  </p>
                  <p className="rounded-xl border border-border bg-background p-3 text-xs font-medium">
                    {selectedReturn.reason}
                  </p>
                </div>
              )}

              {selectedReturn.adminNote && (
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-1">
                    Admin Note
                  </p>
                  <p className="rounded-xl border border-border bg-background p-3 text-xs font-medium">
                    {selectedReturn.adminNote}
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setSelectedReturn(null)}
                className="w-full rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:text-zinc-950 font-bold py-2.5 text-xs transition-colors"
              >
                Close
              </button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
