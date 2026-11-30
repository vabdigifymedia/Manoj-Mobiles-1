'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  FaBan,
  FaBoxOpen,
  FaChevronRight,
  FaCopy,
  FaCreditCard,
  FaSpinner,
} from 'react-icons/fa6'
import { apiClient, formatINR } from '@/lib/apiClient'
import type { OrderResponseDTO } from '@/lib/types'
import {
  getCustomerOrderStatusBadge,
  getPaymentStatusBadge,
  isOrderPaymentPending,
} from '@/lib/orderStatusDisplay'
import { CancelOrderModal } from '@/components/orders/cancel-order-modal'
import { useStore } from '@/components/store-provider'
import { PENDING_PAYMENT_ORDER_KEY } from '@/components/payment/payment-status-verifier'

export default function OrdersPage() {
  const router = useRouter()
  const { showToast } = useStore()
  const [orders, setOrders] = useState<OrderResponseDTO[]>([])
  const [loading, setLoading] = useState(true)
  const [payingOrderId, setPayingOrderId] = useState<string | null>(null)
  const [cancelTarget, setCancelTarget] = useState<OrderResponseDTO | null>(null)
  const [copiedRefundId, setCopiedRefundId] = useState<string | null>(null)

  const loadOrders = useCallback(async () => {
    try {
      const res = await apiClient.getUserOrders(0, 50)
      setOrders(res.data?.data?.content || [])
    } catch {
      setOrders([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadOrders()
  }, [loadOrders])

  const handlePayNow = async (order: OrderResponseDTO) => {
    setPayingOrderId(order.id)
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
      setPayingOrderId(null)
    }
  }

  const handleCopyRefundId = (refundId: string) => {
    navigator.clipboard?.writeText(refundId).catch(() => {})
    setCopiedRefundId(refundId)
    setTimeout(() => setCopiedRefundId(null), 1800)
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="size-8 rounded-full border-4 border-primary border-t-transparent animate-spin" />
      </div>
    )
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-black tracking-tight">My Orders</h2>
          <p className="text-muted-foreground mt-1 text-sm">
            Track, pay, or manage your purchases and refunds
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-white dark:bg-zinc-900 p-1 self-start sm:self-auto">
          <span className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-blue-600 text-white dark:bg-white dark:text-zinc-950">
            My Orders
          </span>
          <Link
            href="/account/returns"
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
          >
            My Returns
          </Link>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center bg-white dark:bg-zinc-900 rounded-3xl border border-border">
          <div className="size-20 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center text-slate-400 mb-4">
            <FaBoxOpen size={32} />
          </div>
          <h3 className="text-xl font-bold">No orders yet</h3>
          <p className="text-muted-foreground mt-2 max-w-sm">
            Looks like you haven&apos;t made your first purchase. Start shopping to see your orders here.
          </p>
          <Link
            href="/shop"
            className="mt-5 inline-flex items-center gap-2 bg-slate-900 hover:bg-slate-800 text-white dark:bg-white dark:text-zinc-900 dark:hover:bg-slate-100 px-5 py-2.5 rounded-full font-bold text-sm transition-colors shadow-xs"
          >
            Start Shopping
          </Link>
        </div>
      ) : (
        <div className="grid gap-4">
          {orders.map((order) => {
            const statusBadge = getCustomerOrderStatusBadge(order)
            const paymentBadge = getPaymentStatusBadge(order)
            const pendingPayment = isOrderPaymentPending(order)
            const isRefundState = ['REFUND_PENDING', 'REFUNDED', 'REFUND_FAILED'].includes(
              order.paymentStatus
            )
            const canCancel = ['PLACED', 'CONFIRMED', 'PACKED'].includes(order.orderStatus)

            return (
              <div
                key={order.id}
                className="group flex flex-col gap-4 p-5 rounded-3xl border border-border bg-white dark:bg-zinc-900 hover:border-primary/40 transition-all shadow-sm"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex-1 space-y-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <Link
                        href={`/account/orders/${order.id}`}
                        className="font-mono font-bold text-sm bg-slate-100 dark:bg-zinc-800 px-3 py-1 rounded-full hover:bg-muted transition-colors"
                      >
                        #{order.orderNumber}
                      </Link>
                      <span
                        className={`px-3 py-1 text-xs font-black tracking-wider uppercase rounded-full ${statusBadge.className}`}
                      >
                        {statusBadge.label}
                      </span>
                      {isRefundState && (
                        <span
                          className={`px-3 py-1 text-xs font-black tracking-wide rounded-full ${paymentBadge.className}`}
                        >
                          {paymentBadge.label}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                      <div className="text-muted-foreground">
                        Date:{' '}
                        <span className="font-semibold text-foreground">
                          {new Date(order.placedAt).toLocaleDateString('en-IN')}
                        </span>
                      </div>
                      <div className="text-muted-foreground">
                        Items:{' '}
                        <span className="font-semibold text-foreground">{order.orderItems.length}</span>
                      </div>
                      <div className="text-muted-foreground">
                        Total:{' '}
                        <span className="font-bold text-foreground text-base">
                          {formatINR(order.totalAmount)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {pendingPayment && (
                      <button
                        type="button"
                        onClick={() => handlePayNow(order)}
                        disabled={payingOrderId === order.id}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 px-4 py-2 text-xs font-black text-white shadow-xs transition-colors disabled:opacity-50"
                      >
                        {payingOrderId === order.id ? (
                          <>
                            <FaSpinner size={12} className="animate-spin" /> Redirecting...
                          </>
                        ) : (
                          <>
                            <FaCreditCard size={12} /> Pay Now
                          </>
                        )}
                      </button>
                    )}

                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(order)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-700 dark:text-rose-400 transition-colors"
                      >
                        <FaBan size={11} /> Cancel
                      </button>
                    )}

                    <Link
                      href={`/account/orders/${order.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-background hover:bg-muted px-4 py-2 text-xs font-bold text-primary transition-colors"
                    >
                      View Details <FaChevronRight size={10} />
                    </Link>
                  </div>
                </div>

                {/* Refund metadata strip on order card */}
                {order.paymentStatus === 'REFUND_PENDING' && (
                  <div className="rounded-2xl border border-blue-200/80 dark:border-zinc-700 bg-blue-50/70 dark:bg-zinc-800/70 px-4 py-3 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-blue-800 dark:text-zinc-100">
                        Refund Initiated (Processing)
                      </span>
                      {order.refundId && (
                        <button
                          type="button"
                          onClick={() => handleCopyRefundId(order.refundId!)}
                          className="inline-flex items-center gap-1.5 font-mono text-[11px] font-bold text-blue-700 dark:text-zinc-200 hover:underline"
                          title="Copy Refund ID"
                        >
                          Refund ID: {order.refundId}
                          <FaCopy size={10} />
                          {copiedRefundId === order.refundId && (
                            <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                          )}
                        </button>
                      )}
                    </div>
                    <p className="text-muted-foreground">
                      UPI refunds reflect quickly; Cards/NetBanking take 5–7 business days.
                    </p>
                  </div>
                )}

                {order.paymentStatus === 'REFUNDED' && (
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">
                      Refunded {formatINR(order.refundAmount ?? order.totalAmount)}
                    </span>
                    <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                      {order.refundId && (
                        <span className="font-mono">Refund ID: {order.refundId}</span>
                      )}
                      {order.refundedAt && (
                        <span>
                          on {new Date(order.refundedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {order.paymentStatus === 'REFUND_FAILED' && (
                  <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-rose-700 dark:text-rose-400">
                      Refund Failed — Contact Support
                    </span>
                    <Link href="/contact" className="font-bold underline text-rose-700 dark:text-rose-300">
                      Contact Support
                    </Link>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      <CancelOrderModal
        order={cancelTarget}
        open={Boolean(cancelTarget)}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null)
        }}
        onCancelled={(updatedOrder) => {
          if (updatedOrder?.id) {
            setOrders((prev) => prev.map((o) => (o.id === updatedOrder.id ? updatedOrder : o)))
          } else {
            loadOrders()
          }
          showToast({
            message:
              cancelTarget?.paymentStatus === 'SUCCESS'
                ? 'Order cancelled. Automatic refund initiated via Pine Labs.'
                : 'Order cancelled.',
            type: 'info',
          })
        }}
      />
    </div>
  )
}
