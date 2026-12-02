'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import Cookies from 'js-cookie'
import {
  FaBan,
  FaBolt,
  FaChevronLeft,
  FaClock,
  FaCopy,
  FaCreditCard,
  FaDownload,
  FaRotateLeft,
  FaShieldHalved,
  FaSpinner,
} from 'react-icons/fa6'
import { ClipboardCheck, Package, Ship, Bike, Home, CheckCircle2 } from 'lucide-react'
import { apiClient, formatINR } from '@/lib/apiClient'
import type {
  OrderItemResponseDTO,
  OrderResponseDTO,
  ReturnRequestResponseDTO,
  TrackingEventDTO,
} from '@/lib/types'
import { downloadInvoicePdf } from '@/lib/invoicePdf'
import { mapBackendInvoiceToResolved } from '@/lib/invoiceCalculator'
import { HyperlocalTracker } from '@/components/order/HyperlocalTracker'
import { StandardTracker } from '@/components/order/StandardTracker'
import TrackingTimeline from '@/components/ui/order-history'
import { CancelOrderModal } from '@/components/orders/cancel-order-modal'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useStore } from '@/components/store-provider'
import { PENDING_PAYMENT_ORDER_KEY } from '@/components/payment/payment-status-verifier'
import {
  getCustomerOrderStatusBadge,
  getPaymentStatusBadge,
  getPgTransactionId,
  isOrderPaymentFailed,
  isOrderPaymentPending,
} from '@/lib/orderStatusDisplay'

export default function OrderDetailsPage() {
  const { id } = useParams() as { id: string }
  const router = useRouter()
  const { showToast, hyperlocalEnabled } = useStore()
  const [order, setOrder] = useState<OrderResponseDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [downloadingInvoice, setDownloadingInvoice] = useState(false)
  const [payingNow, setPayingNow] = useState(false)
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [copiedField, setCopiedField] = useState<string | null>(null)
  const [returnsByOrderItemId, setReturnsByOrderItemId] = useState<
    Record<string, ReturnRequestResponseDTO>
  >({})
  const [returnTargetItem, setReturnTargetItem] = useState<OrderItemResponseDTO | null>(null)
  const [returnReason, setReturnReason] = useState('')
  const [submittingReturn, setSubmittingReturn] = useState(false)
  const [returnError, setReturnError] = useState<string | null>(null)

  const fetchUserReturns = useCallback(async () => {
    try {
      const res = await apiClient.getUserReturns(0, 100)
      const raw = res.data?.data as any
      const list: ReturnRequestResponseDTO[] = Array.isArray(raw) ? raw : raw?.content || []
      const map: Record<string, ReturnRequestResponseDTO> = {}
      for (const r of list) {
        if (r.orderItemId) {
          map[r.orderItemId] = r
        }
      }
      setReturnsByOrderItemId(map)
    } catch {
      // Optional silently
    }
  }, [])

  const fetchOrder = useCallback(async () => {
    if (!id) return
    try {
      const res = await apiClient.getOrderById(id)
      const loaded = res.data.data
      setOrder(loaded)
      if (loaded?.orderStatus === 'DELIVERED') {
        fetchUserReturns()
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }, [id, fetchUserReturns])

  useEffect(() => {
    fetchOrder()
  }, [fetchOrder])

  const handleDownloadCustomerInvoice = async () => {
    if (!order) return
    setDownloadingInvoice(true)
    try {
      try {
        const res = await apiClient.getCustomerOrderInvoice(order.id)
        const dto = res.data?.data
        if (dto) {
          const resolved = mapBackendInvoiceToResolved(dto, order)
          await downloadInvoicePdf(resolved)
          return
        }
      } catch (err: any) {
        const status = err?.response?.status
        if (status && status !== 404 && status !== 405) {
          showToast({
            message: err?.response?.data?.message || 'Unable to download invoice right now.',
            type: 'error',
          })
          return
        }
      }

      const token = Cookies.get('accessToken')
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/invoice`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (res.ok) {
        const json = await res.json()
        if (json?.data) {
          await downloadInvoicePdf(json.data)
          return
        }
      }
      showToast({ message: 'Invoice is not available for this order yet.', type: 'error' })
    } finally {
      setDownloadingInvoice(false)
    }
  }

  const handlePayNow = async () => {
    if (!order) return
    setPayingNow(true)
    try {
      sessionStorage.setItem(PENDING_PAYMENT_ORDER_KEY, order.id)
      const returnUrl = `${window.location.origin}/orders/${order.id}/payment-status`
      const res = await apiClient.retryPayment(order.id, returnUrl)
      const payload = ((res.data as any)?.data ?? res.data) as Partial<OrderResponseDTO>
      const paymentUrl = payload?.paymentUrl || (res.data as any)?.paymentUrl
      if (paymentUrl) {
        showToast({ message: 'Redirecting to Pine Labs payment gateway...', type: 'info' })
        window.location.href = paymentUrl
        return
      }
      router.push(`/orders/${order.id}/payment-status`)
    } catch (err: any) {
      showToast({
        message: err?.response?.data?.message || 'Unable to initiate payment. Please try again.',
        type: 'error',
      })
      setPayingNow(false)
    }
  }

  const handleCopy = (key: string, val: string) => {
    navigator.clipboard?.writeText(val).catch(() => {})
    setCopiedField(key)
    setTimeout(() => setCopiedField(null), 1800)
  }

  const openReturnModal = (item: OrderItemResponseDTO) => {
    setReturnTargetItem(item)
    setReturnReason('')
    setReturnError(null)
  }

  const handleSubmitReturn = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!returnTargetItem) return
    const trimmed = returnReason.trim()
    if (trimmed.length < 5) {
      setReturnError('Please specify a clear return reason (at least 5 characters).')
      return
    }
    setSubmittingReturn(true)
    setReturnError(null)
    try {
      const res = await apiClient.createUserReturn({
        orderItemId: returnTargetItem.id,
        reason: trimmed,
      })
      const created = res.data?.data
      if (created) {
        setReturnsByOrderItemId((prev) => ({
          ...prev,
          [created.orderItemId || returnTargetItem.id]: created,
        }))
      } else {
        await fetchUserReturns()
      }
      setReturnTargetItem(null)
      setReturnReason('')
      showToast({
        message: 'Return request submitted successfully! Track it under My Returns.',
        type: 'success',
      })
    } catch (err: any) {
      setReturnError(
        err?.response?.data?.message || 'Unable to submit return request right now.'
      )
    } finally {
      setSubmittingReturn(false)
    }
  }

  const handleTrackingEvent = useCallback((event: TrackingEventDTO) => {
    setOrder((prev) => {
      if (!prev) return prev
      const nextStatus = (event.status || prev.orderStatus) as OrderResponseDTO['orderStatus']
      return {
        ...prev,
        orderStatus: nextStatus,
        expectedDeliveryDate: event.eta ?? prev.expectedDeliveryDate,
        deliveryPartnerInfo: event.agent
          ? {
              id: event.agent.id,
              name: event.agent.name,
              phone: event.agent.phone,
              vehicleNo: event.agent.vehicleNo,
            }
          : prev.deliveryPartnerInfo,
      }
    })
  }, [])

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center min-h-[50vh]">
        <div className="size-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
      </div>
    )
  }

  if (!order) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center min-h-[50vh]">
        <h2 className="text-2xl font-black mb-4">Order Not Found</h2>
        <Link href="/account/orders" className="text-primary hover:underline">Return to Orders</Link>
      </div>
    )
  }

  const statusBadge = getCustomerOrderStatusBadge(order)
  const paymentBadge = getPaymentStatusBadge(order)
  const pendingPayment = isOrderPaymentPending(order)
  const paymentFailed = isOrderPaymentFailed(order)
  const canCancel = ['PLACED', 'CONFIRMED', 'PACKED'].includes(order.orderStatus)
  const pgTxnId = getPgTransactionId(order)

  return (
    <div className="space-y-8 animate-in fade-in duration-500">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <Link
            href="/account/orders"
            className="text-sm font-semibold text-muted-foreground hover:text-foreground flex items-center gap-1.5 mb-2 transition-colors"
          >
            <FaChevronLeft size={10} /> Back to Orders
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-3xl font-black tracking-tight">Order #{order.orderNumber}</h2>
            <span
              className={`px-3 py-1 text-xs font-black tracking-wider uppercase rounded-full ${statusBadge.className}`}
            >
              {statusBadge.label}
            </span>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Placed on {new Date(order.placedAt).toLocaleString('en-IN')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {pendingPayment && (
            <button
              type="button"
              onClick={handlePayNow}
              disabled={payingNow}
              className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-white px-4 py-2 rounded-xl font-bold text-sm transition-colors shadow-sm disabled:opacity-50"
            >
              {payingNow ? <FaSpinner size={12} className="animate-spin" /> : <FaCreditCard size={12} />}
              {payingNow ? 'Redirecting...' : 'Pay Now'}
            </button>
          )}

          {canCancel && (
            <button
              type="button"
              onClick={() => setShowCancelModal(true)}
              className="inline-flex items-center gap-2 border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-400 px-4 py-2 rounded-xl font-bold text-sm transition-colors"
            >
              <FaBan size={12} /> Cancel Order
            </button>
          )}

          {hyperlocalEnabled &&
            order.deliveryType === 'HYPERLOCAL' &&
            order.orderStatus !== 'CANCELLED' &&
            !paymentFailed &&
            !pendingPayment && (
              <Link
                href={`/orders/${order.id}/track`}
                className="flex items-center gap-2 bg-[#FC8019] text-white px-4 py-2 rounded-xl font-bold text-sm hover:opacity-90 shadow-sm transition-opacity"
              >
                <FaBolt size={12} /> Live Tracking
              </Link>
            )}

          {!pendingPayment && !paymentFailed && (
            <button
              type="button"
              onClick={handleDownloadCustomerInvoice}
              disabled={downloadingInvoice}
              className="flex items-center gap-2 bg-slate-900 text-white dark:bg-white dark:text-zinc-900 px-4 py-2 rounded-xl font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50 cursor-pointer"
            >
              <FaDownload /> {downloadingInvoice ? 'Preparing...' : 'Invoice'}
            </button>
          )}
        </div>
      </div>

      {/* Payment Pending Banner */}
      {pendingPayment && (
        <div className="rounded-3xl border border-amber-400/50 bg-amber-50/70 dark:bg-amber-500/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <FaClock size={20} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-base font-black text-foreground">Payment Pending / Incomplete</p>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Complete your online payment via Pine Labs to confirm this order, or cancel it if you no longer wish to proceed.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={handlePayNow}
              disabled={payingNow}
              className="rounded-xl bg-amber-500 hover:bg-amber-600 px-4 py-2.5 text-xs font-black text-white transition-colors disabled:opacity-50"
            >
              {payingNow ? 'Redirecting...' : 'Complete Payment Now'}
            </button>
            <button
              type="button"
              onClick={() => setShowCancelModal(true)}
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-4 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-400 transition-colors"
            >
              Cancel Order
            </button>
          </div>
        </div>
      )}

      {/* Payment Failed Banner */}
      {paymentFailed && (
        <div className="rounded-3xl border border-rose-500/30 bg-rose-500/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-base font-black text-foreground">
              Payment Failed or Cancelled — No money deducted / Auto-restocked
            </p>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
              Your transaction could not be completed. Place a fresh order to purchase these items.
            </p>
          </div>
          <Link
            href="/shop"
            className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-5 py-2.5 text-xs font-black text-white transition-colors"
          >
            <FaRotateLeft size={12} /> Retry / Reorder
          </Link>
        </div>
      )}

      {/* Refund Status Banner Card */}
      {order.paymentStatus === 'REFUND_PENDING' && (
        <div className="rounded-3xl border border-blue-200 dark:border-zinc-700 bg-blue-50/80 dark:bg-zinc-900 p-5 sm:p-6 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-blue-100 dark:bg-blue-500/20 px-3 py-1 text-xs font-black text-blue-800 dark:text-blue-300">
              <FaShieldHalved size={12} /> Refund Initiated (Processing)
            </span>
            {order.refundId && (
              <button
                type="button"
                onClick={() => handleCopy('refundId', order.refundId!)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1 text-xs font-mono font-bold text-foreground hover:bg-muted"
              >
                Refund ID: {order.refundId}
                <FaCopy size={11} />
                {copiedField === 'refundId' && <span className="text-emerald-600">Copied</span>}
              </button>
            )}
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground font-medium">
            UPI refunds reflect quickly; Cards/NetBanking take 5–7 business days.
          </p>
        </div>
      )}

      {order.paymentStatus === 'REFUNDED' && (
        <div className="rounded-3xl border border-emerald-500/30 bg-emerald-500/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-black text-emerald-700 dark:text-emerald-400">
              Refunded {formatINR(order.refundAmount ?? order.totalAmount)}
            </span>
            <p className="text-xs sm:text-sm text-muted-foreground mt-2">
              Refund processed to your original payment method
              {order.refundedAt ? ` on ${new Date(order.refundedAt).toLocaleString('en-IN')}` : ''}.
            </p>
          </div>
          {order.refundId && (
            <button
              type="button"
              onClick={() => handleCopy('refundId', order.refundId!)}
              className="self-start sm:self-center inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-background px-3 py-1.5 text-xs font-mono font-bold text-foreground"
            >
              Refund ID: {order.refundId}
              <FaCopy size={11} />
              {copiedField === 'refundId' && <span className="text-emerald-600">Copied</span>}
            </button>
          )}
        </div>
      )}

      {order.paymentStatus === 'REFUND_FAILED' && (
        <div className="rounded-3xl border border-rose-500/30 bg-rose-500/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-rose-500/20 px-3 py-1 text-xs font-black text-rose-700 dark:text-rose-400">
              Refund Failed — Contact Support
            </span>
            <p className="text-xs sm:text-sm text-muted-foreground mt-2">
              We encountered an issue processing your automatic refund. Please reach out to Manoj Mobiles support with your order number.
            </p>
          </div>
          <Link
            href="/contact"
            className="shrink-0 rounded-xl bg-rose-600 hover:bg-rose-700 px-5 py-2.5 text-xs font-black text-white transition-colors text-center"
          >
            Contact Support
          </Link>
        </div>
      )}

      {/* Dynamic Tracker (only once payment is confirmed & order active) */}
      {order.orderStatus !== 'CANCELLED' && !paymentFailed && !pendingPayment && (
        hyperlocalEnabled && order.deliveryType === 'HYPERLOCAL' ? (
          <HyperlocalTracker order={order} mode="user" onStatusChange={handleTrackingEvent} />
        ) : (
          <StandardTracker order={order} mode="user" />
        )
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div className="md:col-span-2 space-y-8">
          {/* Order Progress Timeline */}
          {order.orderStatus !== 'CANCELLED' && !paymentFailed && !pendingPayment && (
            <div className="bg-white dark:bg-zinc-900 border border-border rounded-3xl p-6 shadow-sm">
              <h3 className="text-lg font-black tracking-tight mb-6">Order Progress</h3>
              <TrackingTimeline
                items={(order.deliveryType === 'HYPERLOCAL'
                  ? ['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED']
                  : ['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']
                ).map((step, idx) => {
                  const statusOrder = ['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']
                  const currentStatusIdx = statusOrder.indexOf(order.orderStatus)
                  const thisStepIdx = statusOrder.indexOf(step)
                  const isCompleted = currentStatusIdx >= thisStepIdx
                  const isNext = currentStatusIdx === thisStepIdx - 1

                  let status: 'completed' | 'in-progress' | 'pending' = 'pending'
                  if (isCompleted) {
                    status = 'completed'
                  } else if (isNext && order.orderStatus !== 'CANCELLED') {
                    status = 'in-progress'
                  }

                  let stepIcon
                  const iconClass = 'h-4 w-4'
                  switch (step) {
                    case 'PLACED': stepIcon = <ClipboardCheck className={iconClass} />; break
                    case 'CONFIRMED': stepIcon = <CheckCircle2 className={iconClass} />; break
                    case 'PACKED': stepIcon = <Package className={iconClass} />; break
                    case 'SHIPPED': stepIcon = <Ship className={iconClass} />; break
                    case 'OUT_FOR_DELIVERY': stepIcon = <Bike className={iconClass} />; break
                    case 'DELIVERED': stepIcon = <Home className={iconClass} />; break
                  }

                  return {
                    id: step,
                    title: step.replace(/_/g, ' '),
                    date: isCompleted ? (idx === 0 ? new Date(order.placedAt).toLocaleString() : 'Done') : 'Pending',
                    status,
                    icon: stepIcon,
                  }
                })}
              />
            </div>
          )}

          {/* Items */}
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-3xl overflow-hidden shadow-sm">
            <div className="p-6 border-b border-border">
              <h3 className="text-lg font-black tracking-tight">Items in Order</h3>
            </div>
            <div className="divide-y divide-border">
              {order.orderItems.map((item) => {
                const existingReturn = returnsByOrderItemId[item.id]
                const isDelivered = order.orderStatus === 'DELIVERED'

                return (
                <div key={item.id} className="p-6 flex flex-col sm:flex-row gap-6">
                  <div className="size-24 bg-slate-50 dark:bg-zinc-950/50 rounded-2xl flex items-center justify-center p-3 shrink-0">
                    {item.primaryImageUrl ? (
                      <img src={item.primaryImageUrl} alt={item.productName} className="object-contain w-full h-full" />
                    ) : (
                      <div className="text-slate-300">No Image</div>
                    )}
                  </div>
                  <div className="flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="font-bold text-base">{item.productName}</h4>
                        {item.sku && (
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-muted text-muted-foreground">
                            SKU: {item.sku}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">Variant: {item.variantName}</p>
                      {item.protectionPlanName && Number(item.protectionPlanPrice || 0) > 0 && (
                        <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-xl border border-teal-200 dark:border-zinc-700 bg-teal-50/70 dark:bg-zinc-800/70 px-3 py-1.5 text-xs">
                          <FaShieldHalved size={12} className="text-teal-600 dark:text-teal-400" />
                          <span className="font-bold text-foreground">
                            {item.protectionPlanProvider || 'Onsitego'} {item.protectionPlanName}
                            {item.protectionPlanTenure ? ` (${item.protectionPlanTenure})` : ''}
                          </span>
                          <span className="font-extrabold text-teal-700 dark:text-teal-300">
                            +{formatINR(Number(item.protectionPlanPrice))} / unit
                          </span>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                              item.protectionActivationStatus === 'ACTIVATED'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                            }`}
                          >
                            {item.protectionActivationStatus === 'ACTIVATED'
                              ? item.protectionPolicyNumber
                                ? `Active · Policy #${item.protectionPolicyNumber}`
                                : 'Policy Active'
                              : 'Activation Pending'}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-sm font-semibold text-muted-foreground">Qty: {item.qty}</div>
                      <div className="flex flex-wrap items-center gap-3">
                        {isDelivered && (
                          existingReturn ? (
                            <Link
                              href="/account/returns"
                              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 dark:border-zinc-700 bg-blue-50/80 dark:bg-zinc-800 px-3 py-1.5 text-xs font-bold text-blue-700 dark:text-blue-300 hover:opacity-90 transition-opacity"
                            >
                              <FaRotateLeft size={10} />
                              <span>
                                Return: {existingReturn.status}
                                {existingReturn.returnAwbCode ? ` (${existingReturn.returnAwbCode})` : ''}
                              </span>
                            </Link>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openReturnModal(item)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:bg-muted px-3.5 py-1.5 text-xs font-bold text-foreground transition-colors"
                            >
                              <FaRotateLeft size={10} />
                              <span>Return Item</span>
                            </button>
                          )
                        )}
                        <div className="font-black text-lg">{formatINR(item.price)}</div>
                      </div>
                    </div>
                  </div>
                </div>
                )
              })}
            </div>
          </div>
        </div>

        {/* Summary Sidebar */}
        <div className="space-y-6">
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-3xl p-6 shadow-sm space-y-4">
            <h3 className="text-lg font-black tracking-tight">Payment Details</h3>
            <div className="space-y-3 text-sm">
              <div className="flex justify-between items-center gap-2">
                <span className="text-muted-foreground">Method</span>
                <span className="font-semibold">
                  {order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Online Payment (Pine Labs)'}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2">
                <span className="text-muted-foreground">Status</span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${paymentBadge.className}`}>
                  {paymentBadge.label}
                </span>
              </div>
              {pgTxnId && (
                <div className="pt-1">
                  <span className="text-xs text-muted-foreground block mb-1">Transaction ID</span>
                  <div className="flex items-center justify-between gap-2 bg-muted/50 px-2.5 py-1.5 rounded-lg">
                    <span className="font-mono text-xs font-semibold truncate">{pgTxnId}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('pgTxnId', pgTxnId)}
                      className="text-muted-foreground hover:text-foreground shrink-0"
                    >
                      <FaCopy size={11} />
                    </button>
                  </div>
                </div>
              )}
              {order.refundId && (
                <div className="pt-1">
                  <span className="text-xs text-muted-foreground block mb-1">Refund ID</span>
                  <div className="flex items-center justify-between gap-2 bg-muted/50 px-2.5 py-1.5 rounded-lg">
                    <span className="font-mono text-xs font-semibold truncate">{order.refundId}</span>
                    <button
                      type="button"
                      onClick={() => handleCopy('sidebarRefundId', order.refundId!)}
                      className="text-muted-foreground hover:text-foreground shrink-0"
                    >
                      <FaCopy size={11} />
                    </button>
                  </div>
                </div>
              )}
              {order.refundedAt && (
                <div className="flex justify-between items-center gap-2">
                  <span className="text-muted-foreground">Refunded At</span>
                  <span className="font-semibold text-xs">
                    {new Date(order.refundedAt).toLocaleString('en-IN')}
                  </span>
                </div>
              )}
            </div>
            <hr className="border-border my-2" />
            <div className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="font-semibold">
                  {formatINR(order.totalAmount - (order.deliveryCharge || 0) + (order.discountAmount || 0))}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Shipping</span>
                <span className="font-semibold">{order.deliveryCharge ? formatINR(order.deliveryCharge) : 'Free'}</span>
              </div>
              {(order.discountAmount || 0) > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>{order.appliedCardName ? `Card Discount (${order.appliedCardName})` : 'Discount'}</span>
                  <span className="font-semibold">-{formatINR(order.discountAmount!)}</span>
                </div>
              )}
            </div>
            <hr className="border-border mt-4 mb-2" />
            <div className="flex justify-between items-center text-lg">
              <span className="font-black">Total</span>
              <span className="font-black text-primary">{formatINR(order.totalAmount)}</span>
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-border rounded-3xl p-6 shadow-sm">
            <h3 className="text-lg font-black tracking-tight mb-4">Delivery Address</h3>
            {order.address ? (
              <div className="text-sm text-muted-foreground leading-relaxed space-y-1">
                <p className="font-bold text-foreground">{order.address.label || 'Delivery Address'}</p>
                {(order.address.recipientName || order.address.phone) && (
                  <p className="font-semibold text-foreground text-xs">
                    {order.address.recipientName}
                    {order.address.phone && (
                      <span className="font-mono text-muted-foreground ml-2">{order.address.phone}</span>
                    )}
                  </p>
                )}
                <p>{order.address.addressLine}</p>
                {order.address.landmark && (
                  <p className="text-xs text-muted-foreground">Landmark: {order.address.landmark}</p>
                )}
                <p>
                  {order.address.city}, {order.address.state} -{' '}
                  <span className="font-mono">{order.address.pincode}</span>
                </p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Address details not available.</p>
            )}
          </div>
        </div>
      </div>

      <CancelOrderModal
        order={order}
        open={showCancelModal}
        onOpenChange={setShowCancelModal}
        onCancelled={(updated) => {
          if (updated) {
            setOrder(updated)
          } else {
            fetchOrder()
          }
          showToast({
            message:
              order.paymentStatus === 'SUCCESS'
                ? 'Order cancelled. Automatic refund initiated via Pine Labs.'
                : 'Order cancelled.',
            type: 'info',
          })
        }}
      />

      {/* Return Item Request Dialog */}
      <Dialog
        open={Boolean(returnTargetItem)}
        onOpenChange={(open) => {
          if (!open) setReturnTargetItem(null)
        }}
      >
        <DialogContent className="sm:max-w-md p-6 rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-foreground flex items-center gap-2">
              <FaRotateLeft className="text-blue-600 dark:text-blue-400" />
              Request Item Return
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
              {returnTargetItem?.productName} ({returnTargetItem?.variantName}) —{' '}
              {returnTargetItem ? formatINR(returnTargetItem.subtotal || returnTargetItem.price) : ''}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitReturn} className="space-y-4 pt-1">
            {returnError && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-bold text-rose-700 dark:text-rose-400">
                {returnError}
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Quick Reason
              </p>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Defective or not working',
                  'Damaged on arrival',
                  'Wrong item delivered',
                  'Missing accessories',
                  'Changed my mind',
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setReturnReason(preset)}
                    className={`rounded-full px-3 py-1 text-xs font-bold border transition-colors ${
                      returnReason === preset
                        ? 'bg-blue-600 text-white border-blue-600 dark:bg-white dark:text-zinc-950 dark:border-white'
                        : 'bg-muted/40 border-border text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Return Reason Details
              </label>
              <textarea
                rows={3}
                required
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="Describe the issue with the product or packaging..."
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-medium outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setReturnTargetItem(null)}
                disabled={submittingReturn}
                className="rounded-xl border border-border bg-background hover:bg-muted px-4 py-2.5 text-xs font-bold transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingReturn}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:text-zinc-950 px-5 py-2.5 text-xs font-bold transition-colors disabled:opacity-50"
              >
                {submittingReturn ? <FaSpinner size={11} className="animate-spin" /> : <FaRotateLeft size={11} />}
                {submittingReturn ? 'Submitting...' : 'Submit Return Request'}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
