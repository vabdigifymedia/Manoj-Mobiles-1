'use client'

import { useState, useEffect, useCallback } from 'react'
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
  FaArrowRotateLeft,
  FaArrowUpRightFromSquare,
  FaCheck,
  FaChevronLeft,
  FaChevronRight,
  FaCircleCheck,
  FaCopy,
  FaEnvelope,
  FaMagnifyingGlass,
  FaPhone,
  FaRotate,
  FaTriangleExclamation,
  FaTruckFast,
  FaUser,
  FaXmark,
} from 'react-icons/fa6'

const RETURN_STATUS_OPTIONS = [
  'REQUESTED',
  'APPROVED',
  'PICKED',
  'REFUNDED',
  'REJECTED',
] as const

const STATUS_BADGE_MAP: Record<string, string> = {
  REQUESTED: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30',
  PENDING: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30',
  APPROVED: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30',
  PICKED: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30',
  PICKED_UP: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30',
  RECEIVED: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border border-cyan-500/30',
  REFUNDED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
  REJECTED: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30',
}

function getTransitionWarning(targetStatus: string, item?: ReturnRequestResponseDTO | null) {
  const upper = targetStatus.toUpperCase()
  if (upper === 'APPROVED') {
    return {
      title: 'Approve Return & Book Reverse Pickup',
      text: 'Approving notifies the customer via SMS/WhatsApp and automatically creates a Shiprocket reverse pickup shipment when eligible.',
      tone: 'border-blue-500/30 bg-blue-500/10 text-blue-800 dark:text-blue-300',
    }
  }
  if (upper === 'PICKED') {
    return {
      title: 'Mark Item Picked Up',
      text: 'Moves this return into PICKED stage after courier pickup so quality check & refund can be completed.',
      tone: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-800 dark:text-indigo-300',
    }
  }
  if (upper === 'REFUNDED') {
    return {
      title: 'Automatic Inventory Restock & Pine Labs Refund',
      text: `Marking this return as REFUNDED will restock ${item?.qty ?? 1} unit(s) back into inventory and trigger a Pine Labs refund${
        item?.refundAmount != null ? ` of ${formatINR(item.refundAmount)}` : ''
      }.`,
      tone: 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300',
    }
  }
  if (upper === 'REJECTED') {
    return {
      title: 'Reject Return Request',
      text: 'Rejecting closes this return request. Enter a clear note so the customer sees why it was declined.',
      tone: 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-300',
    }
  }
  return null
}

export default function AdminReturnsPage() {
  const [returnsList, setReturnsList] = useState<ReturnRequestResponseDTO[]>([])
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(0)
  const [totalPages, setTotalPages] = useState(1)
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [searchTerm, setSearchTerm] = useState('')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [pageNotice, setPageNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  // Modal state
  const [selectedReturn, setSelectedReturn] = useState<ReturnRequestResponseDTO | null>(null)
  const [nextStatus, setNextStatus] = useState<string>('APPROVED')
  const [remarks, setRemarks] = useState('')
  const [updating, setUpdating] = useState(false)
  const [modalError, setModalError] = useState<string | null>(null)

  const fetchReturns = useCallback(async () => {
    setLoading(true)
    try {
      const res = await apiClient.getAdminReturns(
        page,
        20,
        statusFilter !== 'ALL' ? statusFilter : undefined
      )
      const raw = res.data?.data as any
      if (Array.isArray(raw)) {
        setReturnsList(raw)
        setTotalPages(1)
      } else {
        setReturnsList(raw?.content || [])
        setTotalPages(Math.max(1, raw?.totalPages || 1))
      }
      setPageNotice((prev) => (prev?.type === 'error' ? null : prev))
    } catch (err: any) {
      setPageNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to load return requests.',
      })
    } finally {
      setLoading(false)
    }
  }, [page, statusFilter])

  useEffect(() => {
    fetchReturns()
  }, [fetchReturns])

  const openStatusModal = (item: ReturnRequestResponseDTO, targetStatus?: string) => {
    setSelectedReturn(item)
    setNextStatus(targetStatus || item.status || 'APPROVED')
    setRemarks(item.adminNote || '')
    setModalError(null)
  }

  const handleCopy = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {})
    setCopiedId(key)
    setTimeout(() => setCopiedId(null), 1800)
  }

  const handleUpdateReturnStatus = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedReturn) return
    setUpdating(true)
    setModalError(null)
    try {
      const trimmedRemarks = remarks.trim() || undefined
      const res = await apiClient.updateAdminReturnStatus(selectedReturn.id, {
        status: nextStatus,
        remarks: trimmedRemarks,
        reason: trimmedRemarks,
      })
      const updated = (res.data as any)?.data as ReturnRequestResponseDTO | undefined
      if (updated?.id) {
        setReturnsList((prev) => prev.map((r) => (r.id === updated.id ? updated : r)))
      } else {
        await fetchReturns()
      }
      setPageNotice({
        type: 'success',
        text:
          nextStatus === 'REFUNDED'
            ? `Return marked REFUNDED${updated?.refundId ? ` (Refund ID: ${updated.refundId})` : ''}. Inventory restocked and Pine Labs refund initiated.`
            : nextStatus === 'APPROVED'
              ? `Return approved${updated?.returnAwbCode ? ` — Shiprocket Reverse AWB: ${updated.returnAwbCode}` : ''}.`
              : `Return status updated to ${nextStatus.replace(/_/g, ' ')}.`,
      })
      setSelectedReturn(null)
    } catch (err: any) {
      setModalError(
        err?.response?.data?.message || 'Failed to update return status. Please verify details and retry.'
      )
    } finally {
      setUpdating(false)
    }
  }

  const filteredReturns = returnsList.filter((item) => {
    const q = searchTerm.trim().toLowerCase()
    if (!q) return true
    return [
      item.orderNumber,
      item.id,
      item.customerName,
      item.customerEmail,
      item.customerPhone,
      item.productName,
      item.variantName,
      item.sku,
      item.refundId,
      item.returnAwbCode,
      item.returnShiprocketOrderId,
      item.returnShiprocketShipmentId,
    ]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q))
  })

  const modalWarning = getTransitionWarning(nextStatus, selectedReturn)

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground flex items-center gap-2.5">
            <FaArrowRotateLeft className="text-blue-600 dark:text-blue-400" />
            <span>Returns &amp; Reverse Pickups</span>
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Progress returns from Request to Reverse Pickup, Quality Check, and Pine Labs Refund.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchReturns}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-card hover:bg-muted px-4 py-2.5 text-xs font-bold text-foreground transition-colors disabled:opacity-50 self-start sm:self-auto"
        >
          <FaRotate size={12} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {pageNotice && (
        <div
          className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-bold ${
            pageNotice.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : 'bg-destructive/10 border-destructive/30 text-destructive'
          }`}
        >
          {pageNotice.type === 'success' ? (
            <FaCircleCheck size={15} className="shrink-0 mt-0.5" />
          ) : (
            <FaTriangleExclamation size={15} className="shrink-0 mt-0.5" />
          )}
          <span>{pageNotice.text}</span>
        </div>
      )}

      {/* Filters & Search */}
      <div className="bg-card border border-border rounded-2xl p-4 space-y-4 shadow-xs">
        <div className="flex flex-wrap gap-2">
          {['ALL', ...RETURN_STATUS_OPTIONS].map((status) => {
            const active = statusFilter === status
            return (
              <button
                key={status}
                type="button"
                onClick={() => {
                  setStatusFilter(status)
                  setPage(0)
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                  active
                    ? 'bg-blue-600 text-white dark:bg-white dark:text-zinc-950'
                    : 'bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted'
                }`}
              >
                {status}
              </button>
            )
          })}
        </div>

        <div className="relative max-w-md">
          <FaMagnifyingGlass
            size={13}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search order #, customer, phone, email, SKU, return AWB, refund ID..."
            className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-border bg-background text-xs sm:text-sm font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Returns Table */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-12 flex flex-col items-center justify-center gap-3 text-muted-foreground text-sm font-semibold">
            <div className="size-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
            <span>Loading return requests...</span>
          </div>
        ) : filteredReturns.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <p className="text-base font-bold text-foreground">No return requests found</p>
            <p className="text-xs text-muted-foreground">
              Try changing the status filter or search query.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-muted/40 border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="px-4 py-3.5">Order / Return</th>
                  <th className="px-4 py-3.5">Customer</th>
                  <th className="px-4 py-3.5">Product &amp; SKU</th>
                  <th className="px-4 py-3.5">Reverse Pickup (Shiprocket)</th>
                  <th className="px-4 py-3.5">Refund</th>
                  <th className="px-4 py-3.5">Status</th>
                  <th className="px-4 py-3.5 text-right">Progression</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-xs sm:text-sm">
                {filteredReturns.map((ret) => {
                  const statusUpper = String(ret.status || 'REQUESTED').toUpperCase()
                  const statusClass =
                    STATUS_BADGE_MAP[statusUpper] ||
                    'bg-muted text-muted-foreground border border-border'
                  const createdDate = ret.requestedAt || ret.createdAt

                  return (
                    <tr key={ret.id} className="hover:bg-muted/20 transition-colors align-top">
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {ret.orderId ? (
                          <Link
                            href={`/admin/orders/${ret.orderId}`}
                            className="inline-flex items-center gap-1 font-black text-blue-600 dark:text-blue-400 hover:underline"
                          >
                            <span>#{ret.orderNumber || ret.orderId.slice(0, 8)}</span>
                            <FaArrowUpRightFromSquare size={10} />
                          </Link>
                        ) : (
                          <span className="font-black text-foreground">
                            #{ret.orderNumber || ret.id.slice(0, 8)}
                          </span>
                        )}
                        <div className="text-[11px] text-muted-foreground font-mono mt-0.5">
                          Ret: {ret.id.slice(0, 10)}...
                        </div>
                        {createdDate && (
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {new Date(createdDate).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 max-w-[210px]">
                        <div className="flex items-center gap-1.5 font-bold text-foreground">
                          <FaUser size={10} className="text-blue-600 shrink-0" />
                          <span className="truncate">{ret.customerName || 'Not Available'}</span>
                        </div>
                        {ret.customerPhone && (
                          <div className="flex items-center gap-1 text-[11px] text-muted-foreground font-mono mt-1">
                            <FaPhone size={9} className="shrink-0" />
                            <span className="truncate">{ret.customerPhone}</span>
                          </div>
                        )}
                        {ret.customerEmail && (
                          <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5">
                            <FaEnvelope size={9} className="shrink-0" />
                            <span className="truncate" title={ret.customerEmail}>
                              {ret.customerEmail}
                            </span>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 max-w-[220px]">
                        <div className="font-bold text-foreground line-clamp-2">
                          {ret.productName || 'Order Item'}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                          {ret.variantName ? `${ret.variantName} · ` : ''}Qty: {ret.qty ?? 1}
                        </div>
                        <div className="mt-1 inline-block font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-muted text-foreground">
                          SKU: {ret.sku || 'Not Available'}
                        </div>
                        {ret.reason && (
                          <div className="text-[11px] text-muted-foreground mt-1 line-clamp-2" title={ret.reason}>
                            Reason: {ret.reason}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {ret.returnAwbCode || ret.returnShiprocketOrderId || ret.returnShiprocketShipmentId ? (
                          <div className="space-y-1 text-[11px]">
                            {ret.returnAwbCode && (
                              <div className="flex items-center gap-1.5 font-mono font-bold text-foreground">
                                <FaTruckFast size={10} className="text-blue-600 shrink-0" />
                                <span>AWB: {ret.returnAwbCode}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy(`rawb_${ret.id}`, ret.returnAwbCode!)}
                                  className="text-muted-foreground hover:text-foreground"
                                  title="Copy Return AWB"
                                >
                                  {copiedId === `rawb_${ret.id}` ? (
                                    <FaCircleCheck size={10} className="text-emerald-600" />
                                  ) : (
                                    <FaCopy size={10} />
                                  )}
                                </button>
                              </div>
                            )}
                            {ret.returnShiprocketOrderId && (
                              <div className="font-mono text-muted-foreground">
                                SR Order: {ret.returnShiprocketOrderId}
                              </div>
                            )}
                            {ret.returnShiprocketShipmentId && (
                              <div className="font-mono text-muted-foreground">
                                SR Ship: {ret.returnShiprocketShipmentId}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] text-muted-foreground font-medium">
                            Not booked yet
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="font-black text-foreground">
                          {ret.refundAmount != null ? formatINR(ret.refundAmount) : '—'}
                        </div>
                        {ret.refundId && (
                          <div className="flex items-center gap-1 text-[11px] font-mono text-muted-foreground mt-1">
                            <span className="truncate max-w-[110px]" title={ret.refundId}>
                              {ret.refundId}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopy(ret.id, ret.refundId!)}
                              className="hover:text-foreground"
                              title="Copy Refund ID"
                            >
                              {copiedId === ret.id ? (
                                <FaCircleCheck size={10} className="text-emerald-600" />
                              ) : (
                                <FaCopy size={10} />
                              )}
                            </button>
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider ${statusClass}`}
                        >
                          {statusUpper.replace(/_/g, ' ')}
                        </span>
                      </td>

                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          {(statusUpper === 'REQUESTED' || statusUpper === 'PENDING') && (
                            <>
                              <button
                                type="button"
                                onClick={() => openStatusModal(ret, 'APPROVED')}
                                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-2.5 py-1.5 text-xs font-bold transition-colors"
                              >
                                <FaCheck size={10} /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => openStatusModal(ret, 'REJECTED')}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-400 px-2.5 py-1.5 text-xs font-bold transition-colors"
                              >
                                <FaXmark size={10} /> Reject
                              </button>
                            </>
                          )}

                          {statusUpper === 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => openStatusModal(ret, 'PICKED')}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1.5 text-xs font-bold transition-colors"
                            >
                              <FaTruckFast size={10} /> Mark Picked
                            </button>
                          )}

                          {(statusUpper === 'PICKED' || statusUpper === 'PICKED_UP' || statusUpper === 'RECEIVED') && (
                            <button
                              type="button"
                              onClick={() => openStatusModal(ret, 'REFUNDED')}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1.5 text-xs font-bold transition-colors"
                            >
                              <FaCircleCheck size={10} /> Mark Refunded
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => openStatusModal(ret)}
                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-background hover:bg-muted text-foreground px-2.5 py-1.5 text-xs font-bold transition-colors"
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs font-semibold text-muted-foreground">
            Page {page + 1} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 0 || loading}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card text-xs font-bold disabled:opacity-40 hover:bg-muted"
            >
              <FaChevronLeft size={10} /> Previous
            </button>
            <button
              type="button"
              disabled={page + 1 >= totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card text-xs font-bold disabled:opacity-40 hover:bg-muted"
            >
              Next <FaChevronRight size={10} />
            </button>
          </div>
        </div>
      )}

      {/* Update Return Status Dialog */}
      <Dialog
        open={Boolean(selectedReturn)}
        onOpenChange={(open) => {
          if (!open) setSelectedReturn(null)
        }}
      >
        <DialogContent className="sm:max-w-md p-6 rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-foreground">
              Update Return Status
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-muted-foreground font-medium">
              {selectedReturn?.orderNumber
                ? `Order #${selectedReturn.orderNumber} — ${selectedReturn.productName || 'Item'}`
                : selectedReturn?.productName || 'Return Request'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleUpdateReturnStatus} className="space-y-4 pt-2">
            {modalError && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs font-bold text-destructive">
                {modalError}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">
                Target Status
              </label>
              <select
                value={nextStatus}
                onChange={(e) => setNextStatus(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-bold text-foreground outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
              >
                {RETURN_STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {modalWarning && (
              <div className={`rounded-2xl border p-3.5 text-xs space-y-1 ${modalWarning.tone}`}>
                <p className="font-black">{modalWarning.title}</p>
                <p className="font-medium leading-relaxed">{modalWarning.text}</p>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">
                Admin Note / Remarks (Optional)
              </label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Reverse pickup note, quality check status, or rejection reason..."
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setSelectedReturn(null)}
                disabled={updating}
                className="px-4 py-2.5 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updating}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-bold transition-colors disabled:opacity-50"
              >
                {updating ? 'Updating...' : `Confirm ${nextStatus}`}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
