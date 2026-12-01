'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import Cookies from 'js-cookie'
import {
  FaArrowRight,
  FaBan,
  FaBoxOpen,
  FaCircleCheck,
  FaCircleXmark,
  FaClock,
  FaCreditCard,
  FaLock,
  FaRotate,
  FaRotateLeft,
  FaShieldHalved,
  FaSpinner,
  FaTruckFast,
} from 'react-icons/fa6'
import { apiClient, formatINR } from '@/lib/apiClient'
import { useAuth } from '@/lib/auth-context'
import { useStore } from '@/components/store-provider'
import { CancelOrderModal } from '@/components/orders/cancel-order-modal'
import type { OrderResponseDTO } from '@/lib/types'

export const PENDING_PAYMENT_ORDER_KEY = 'pendingPaymentOrderId'
const LEGACY_ORDER_KEY = 'lastOrderId'
const MAX_PENDING_POLLS = 3
const POLL_INTERVAL_MS = 3000

type VerificationPhase =
  | 'loading'
  | 'confirmed'
  | 'pending'
  | 'failed'
  | 'cancelled'
  | 'error'
  | 'auth_required'
  | 'missing'

interface PaymentVerifyPayload extends Partial<OrderResponseDTO> {
  orderId?: string
  message?: string
}

function classifyPaymentOutcome(
  data: PaymentVerifyPayload | null | undefined
): 'SUCCESS' | 'PENDING' | 'FAILED' {
  const paymentStatus = String(data?.paymentStatus || '').toUpperCase()
  const orderStatus = String(data?.orderStatus || '').toUpperCase()

  if (
    paymentStatus === 'FAILED' ||
    orderStatus === 'PAYMENT_FAILED' ||
    orderStatus === 'CANCELLED'
  ) {
    return 'FAILED'
  }

  if (
    paymentStatus === 'SUCCESS' ||
    paymentStatus === 'PAID' ||
    paymentStatus === 'CAPTURED' ||
    ['CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'].includes(orderStatus)
  ) {
    return 'SUCCESS'
  }

  return 'PENDING'
}

function clearPendingSessionOrderId() {
  if (typeof window === 'undefined') return
  sessionStorage.removeItem(PENDING_PAYMENT_ORDER_KEY)
  sessionStorage.removeItem(LEGACY_ORDER_KEY)
}

function formatSafeVerificationError(rawMessage: unknown, fallback: string): string {
  const msg = typeof rawMessage === 'string' ? rawMessage.trim() : ''
  if (!msg) return fallback
  if (
    /(constraint|violates|sql\s*\[|insert\s+into|hibernate|jdbc|database|exception|relation\s+"|duplicate\s+entry|pluralpay|svc\.cluster\.local|DUPLICATE_REQUEST|422\s+Unprocessable)/i.test(
      msg
    )
  ) {
    return fallback
  }
  return msg
}

interface PaymentStatusVerifierProps {
  orderIdFromRoute?: string
}

export function PaymentStatusVerifier({ orderIdFromRoute }: PaymentStatusVerifierProps) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { isAuthenticated, loading: authLoading } = useAuth()
  const { cart, clearCart, showToast } = useStore()

  const [phase, setPhase] = useState<VerificationPhase>('loading')
  const [order, setOrder] = useState<PaymentVerifyPayload | null>(null)
  const [resolvedOrderId, setResolvedOrderId] = useState<string | null>(orderIdFromRoute ?? null)
  const [orderIdResolved, setOrderIdResolved] = useState(Boolean(orderIdFromRoute))
  const [pollAttempt, setPollAttempt] = useState(0)
  const [autoPolling, setAutoPolling] = useState(false)
  const [retryingPayment, setRetryingPayment] = useState(false)
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [runNonce, setRunNonce] = useState(0)

  const clearCartRef = useRef(clearCart)
  const showToastRef = useRef(showToast)
  const abortTimerRef = useRef<NodeJS.Timeout | null>(null)
  const cancelledRef = useRef(false)

  useEffect(() => {
    clearCartRef.current = clearCart
  }, [clearCart])

  useEffect(() => {
    showToastRef.current = showToast
  }, [showToast])

  useEffect(() => {
    const queryOrderId = searchParams.get('orderId')?.trim() || ''
    const merchantRef = searchParams.get('merchant_order_reference')?.trim() || ''
    const gatewayOrderId = searchParams.get('order_id')?.trim() || ''
    const sessionOrderId =
      typeof window !== 'undefined'
        ? sessionStorage.getItem(PENDING_PAYMENT_ORDER_KEY) ||
          sessionStorage.getItem(LEGACY_ORDER_KEY) ||
          ''
        : ''

    const targetId =
      orderIdFromRoute?.trim() ||
      queryOrderId ||
      merchantRef ||
      sessionOrderId ||
      gatewayOrderId ||
      null

    setResolvedOrderId(targetId)
    setOrderIdResolved(true)
  }, [orderIdFromRoute, searchParams])

  const clearPendingTimer = useCallback(() => {
    if (abortTimerRef.current) {
      clearTimeout(abortTimerRef.current)
      abortTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (authLoading || !orderIdResolved) return

    cancelledRef.current = false
    clearPendingTimer()

    if (!resolvedOrderId) {
      setPhase('missing')
      return
    }

    const hasToken =
      isAuthenticated ||
      (typeof window !== 'undefined' &&
        Boolean(Cookies.get('accessToken') || Cookies.get('refreshToken')))

    if (!hasToken) {
      setPhase('auth_required')
      return
    }

    const waitMs = (ms: number) =>
      new Promise<void>((resolve) => {
        abortTimerRef.current = setTimeout(resolve, ms)
      })

    const performVerifyCall = async (id: string): Promise<PaymentVerifyPayload> => {
      const res = await apiClient.verifyPayment(id)
      return ((res.data as any)?.data ?? res.data) as PaymentVerifyPayload
    }

    const syncOrderInvoiceSnapshot = async (data: PaymentVerifyPayload) => {
      const orderId = data?.id || data?.orderId || resolvedOrderId
      if (!orderId) return
      try {
        let pendingMeta: Record<string, unknown> = {}
        try {
          const raw = sessionStorage.getItem(`pendingOrderMeta_${orderId}`)
          if (raw) {
            pendingMeta = JSON.parse(raw)
            sessionStorage.removeItem(`pendingOrderMeta_${orderId}`)
          }
        } catch {}

        const token = Cookies.get('accessToken')
        await fetch('/api/orders/record', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            ...pendingMeta,
            orderId,
            orderNumber: data.orderNumber || (pendingMeta.orderNumber as string) || '',
            paymentSnapshot: {
              method: data.paymentMethod,
              status: data.paymentStatus,
              txnId: data.pgTransactionId || data.txnId,
              paidAt: data.paidAt,
            },
          }),
        }).catch(() => {})
      } catch {}
    }

    const runVerificationFlow = async () => {
      setPhase('loading')
      setPollAttempt(0)
      setAutoPolling(false)
      setErrorMessage('')

      try {
        const initialData = await performVerifyCall(resolvedOrderId)
        if (cancelledRef.current) return

        setOrder(initialData)
        const outcome = classifyPaymentOutcome(initialData)

        if (outcome === 'SUCCESS') {
          await syncOrderInvoiceSnapshot(initialData)
          clearPendingSessionOrderId()
          await clearCartRef.current()
          if (!cancelledRef.current) {
            setPhase('confirmed')
          }
          return
        }

        if (outcome === 'FAILED') {
          setPhase('failed')
          return
        }

        // PLACED + PENDING: Keep loader/polling screen active every 3 seconds (up to 3 times)
        setPhase('pending')
        setAutoPolling(true)

        for (let attempt = 1; attempt <= MAX_PENDING_POLLS; attempt++) {
          if (cancelledRef.current) return
          setPollAttempt(attempt)
          await waitMs(POLL_INTERVAL_MS)
          if (cancelledRef.current) return

          try {
            const polledData = await performVerifyCall(resolvedOrderId)
            if (cancelledRef.current) return

            setOrder(polledData)
            const polledOutcome = classifyPaymentOutcome(polledData)

            if (polledOutcome === 'SUCCESS') {
              await syncOrderInvoiceSnapshot(polledData)
              clearPendingSessionOrderId()
              await clearCartRef.current()
              if (!cancelledRef.current) {
                setAutoPolling(false)
                setPhase('confirmed')
              }
              return
            }

            if (polledOutcome === 'FAILED') {
              setAutoPolling(false)
              setPhase('failed')
              return
            }
          } catch (pollErr: any) {
            if (cancelledRef.current) return
            if (pollErr?.response?.status === 401 || pollErr?.response?.status === 403) {
              setAutoPolling(false)
              setPhase('auth_required')
              return
            }
            setAutoPolling(false)
            const rawPollErr = pollErr?.response?.data?.message
            if (rawPollErr) console.error('Payment verification polling error:', rawPollErr)
            setErrorMessage(
              formatSafeVerificationError(
                rawPollErr,
                'Unable to confirm payment status right now. Please try verifying again or check My Orders.'
              )
            )
            setPhase('error')
            return
          }
        }

        if (!cancelledRef.current) {
          setAutoPolling(false)
        }
      } catch (err: any) {
        if (cancelledRef.current) return
        const status = err?.response?.status
        if (status === 401 || status === 403) {
          setPhase('auth_required')
          return
        }
        const rawErr = err?.response?.data?.message
        if (rawErr) console.error('Payment verification error:', rawErr)
        setErrorMessage(
          formatSafeVerificationError(
            rawErr,
            'We could not finalize payment verification right now. If payment was cancelled, you can retry below or check My Orders.'
          )
        )
        setPhase('error')
      }
    }

    runVerificationFlow()

    return () => {
      cancelledRef.current = true
      clearPendingTimer()
    }
  }, [authLoading, orderIdResolved, isAuthenticated, resolvedOrderId, runNonce, clearPendingTimer])

  const handleCompletePendingPayment = async () => {
    if (!resolvedOrderId) return
    cancelledRef.current = true
    clearPendingTimer()
    setAutoPolling(false)
    setRetryingPayment(true)
    setErrorMessage('')

    try {
      sessionStorage.setItem(PENDING_PAYMENT_ORDER_KEY, resolvedOrderId)
      const retryReturnUrl = `${window.location.origin}/orders/${resolvedOrderId}/payment-status`
      const res = await apiClient.retryPayment(resolvedOrderId, retryReturnUrl)
      const payload = ((res.data as any)?.data ?? res.data) as PaymentVerifyPayload
      const nextPaymentUrl = payload?.paymentUrl || (res.data as any)?.paymentUrl

      if (nextPaymentUrl) {
        showToastRef.current({
          message: 'Redirecting to Pine Labs payment gateway...',
          type: 'info',
        })
        window.location.href = nextPaymentUrl
        return
      }

      if (classifyPaymentOutcome(payload) === 'SUCCESS') {
        clearPendingSessionOrderId()
        await clearCartRef.current()
        setOrder(payload)
        setPhase('confirmed')
        return
      }

      showToastRef.current({
        message: 'Could not generate a new Pine Labs payment link. Please place a fresh order.',
        type: 'error',
      })
      setRetryingPayment(false)
    } catch (err: any) {
      const rawMsg = err?.response?.data?.message
      if (rawMsg) console.error('Retry payment error:', rawMsg)
      const msg = formatSafeVerificationError(
        rawMsg,
        'Failed to initiate payment retry. Please check My Orders or place a fresh order.'
      )
      setErrorMessage(msg)
      showToastRef.current({ message: msg, type: 'error' })
      setRetryingPayment(false)
    }
  }

  const handlePlaceFreshOrder = () => {
    clearPendingSessionOrderId()
    const hasCartItems = (cart?.items?.length || 0) > 0
    router.push(hasCartItems ? '/checkout' : '/shop')
  }

  const effectiveId = order?.id || order?.orderId || resolvedOrderId || ''
  const trackingHref = effectiveId ? `/orders/${effectiveId}/tracking` : '/account/orders'
  const orderDetailHref = effectiveId ? `/account/orders/${effectiveId}` : '/account/orders'
  const pgTxnId = order?.pgTransactionId || order?.txnId || null

  const loginRedirectUrl = (() => {
    const base = pathname || '/payment/callback'
    const query =
      resolvedOrderId && !orderIdFromRoute
        ? `?orderId=${encodeURIComponent(resolvedOrderId)}`
        : ''
    return `/auth?redirect=${encodeURIComponent(`${base}${query}`)}`
  })()

  // State 1: Loading / Auto-Polling Loader ("Verifying your payment with Pine Labs...")
  if (authLoading || !orderIdResolved || phase === 'loading' || (phase === 'pending' && autoPolling)) {
    return (
      <div className="mx-auto flex min-h-[68vh] max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
        <div className="w-full rounded-3xl border border-border bg-card p-8 sm:p-10 shadow-sm">
          <div className="mx-auto mb-6 flex size-20 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-zinc-800 dark:text-white shadow-inner">
            <FaSpinner size={34} className="animate-spin" />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">
            {phase === 'pending' && autoPolling
              ? 'Confirming your payment with Pine Labs...'
              : 'Verifying your payment with Pine Labs...'}
          </h1>
          <p className="mt-2.5 text-sm font-medium text-muted-foreground leading-relaxed">
            {phase === 'pending' && autoPolling
              ? `Pine Labs is finalizing your transaction. Automatically checking (${pollAttempt} of ${MAX_PENDING_POLLS})...`
              : 'Please wait while we securely confirm your transaction. Do not close or refresh this page.'}
          </p>
          <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-border bg-muted/40 px-4 py-1.5 text-xs font-semibold text-muted-foreground">
            <FaLock size={11} /> Encrypted Pine Labs Verification
          </div>
        </div>
      </div>
    )
  }

  // Missing Order ID
  if (phase === 'missing') {
    return (
      <div className="mx-auto flex min-h-[68vh] max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
        <div className="w-full rounded-3xl border border-border bg-card p-8 sm:p-10 shadow-sm">
          <div className="mx-auto mb-6 flex size-20 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-zinc-800 dark:text-zinc-200">
            <FaBoxOpen size={32} />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">No Pending Payment Found</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            We couldn&apos;t find an active order reference in this session. Check your orders to view status.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/account/orders"
              className="w-full sm:w-auto rounded-xl bg-primary px-6 py-3.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              View My Orders
            </Link>
            <Link
              href="/shop"
              className="w-full sm:w-auto rounded-xl border border-border bg-background px-6 py-3.5 text-sm font-bold text-foreground hover:bg-muted transition-colors"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Sign In Required
  if (phase === 'auth_required') {
    return (
      <div className="mx-auto flex min-h-[68vh] max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
        <div className="w-full rounded-3xl border border-border bg-card p-8 sm:p-10 shadow-sm">
          <div className="mx-auto mb-6 flex size-20 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-zinc-800 dark:text-white">
            <FaShieldHalved size={34} />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">Sign In to Verify Payment</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your session needs to be verified before we can fetch your payment status from Pine Labs.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href={loginRedirectUrl}
              className="w-full sm:w-auto rounded-xl bg-primary px-6 py-3.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              Sign In &amp; Verify
            </Link>
            <Link
              href="/account/orders"
              className="w-full sm:w-auto rounded-xl border border-border bg-background px-6 py-3.5 text-sm font-bold text-foreground hover:bg-muted transition-colors"
            >
              Go to My Orders
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // State 2: CONFIRMED + SUCCESS (Green checkmark + Order summary + "Track Order")
  if (phase === 'confirmed') {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
        <div className="w-full rounded-3xl border border-emerald-500/30 bg-card p-8 sm:p-10 shadow-sm">
          <div className="mx-auto mb-6 flex size-24 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shadow-inner">
            <FaCircleCheck size={48} />
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-3">
            Payment Verified • Pine Labs
          </span>

          <h1 className="text-3xl font-black tracking-tight text-foreground">Order Confirmed!</h1>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            Thank you for shopping with Manoj Mobiles. Your online payment succeeded
            {order?.orderNumber ? ` for order ${order.orderNumber}` : ''} and your order is confirmed.
          </p>

          <div className="mt-8 rounded-2xl border border-border bg-muted/30 p-5 text-left space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground font-semibold">Order Number</span>
              <span className="font-mono font-bold text-foreground">
                {order?.orderNumber || effectiveId}
              </span>
            </div>
            {order?.totalAmount != null && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground font-semibold">Amount Paid</span>
                <span className="font-black text-foreground">{formatINR(order.totalAmount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground font-semibold">Delivery</span>
              <span className="font-bold text-foreground">Standard Courier (3–5 Business Days)</span>
            </div>
            {pgTxnId && (
              <div className="flex items-center justify-between text-sm gap-4">
                <span className="text-muted-foreground font-semibold shrink-0">Transaction ID</span>
                <span className="font-mono text-xs font-bold text-foreground truncate">{pgTxnId}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm pt-2 border-t border-border/60">
              <span className="text-muted-foreground font-semibold">Status</span>
              <span className="rounded-md bg-emerald-500/15 px-2.5 py-0.5 text-xs font-black uppercase text-emerald-700 dark:text-emerald-400">
                {order?.orderStatus || 'CONFIRMED'} • {order?.paymentStatus || 'SUCCESS'}
              </span>
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <Link
              href={trackingHref}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-sm font-black text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors"
            >
              <FaTruckFast size={15} /> View / Track Order <FaArrowRight size={13} />
            </Link>
            <Link
              href={orderDetailHref}
              className="inline-flex items-center justify-center rounded-xl border border-border bg-background px-6 py-3.5 text-sm font-bold text-foreground hover:bg-muted transition-colors"
            >
              Order Details
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // State 3: PLACED + PENDING (after polling -> Yellow Card "Payment Pending / Incomplete")
  if (phase === 'pending') {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
        <div className="w-full rounded-3xl border-2 border-amber-400/50 bg-amber-50/40 dark:bg-card dark:border-amber-500/40 p-8 sm:p-10 shadow-sm">
          <div className="mx-auto mb-6 flex size-24 items-center justify-center rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 shadow-inner">
            <FaClock size={42} />
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300 mb-3">
            Awaiting Confirmation
          </span>

          <h1 className="text-3xl font-black tracking-tight text-foreground">
            Payment Pending / Incomplete
          </h1>

          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            Your payment confirmation was not completed with Pine Labs. Complete the payment below to confirm your order, or cancel it if you wish to start over.
          </p>

          {errorMessage && (
            <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
              {errorMessage}
            </div>
          )}

          <div className="mt-7 rounded-2xl border border-amber-300/50 dark:border-zinc-800 bg-white dark:bg-zinc-950/50 p-5 text-left space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground font-semibold">Order Number</span>
              <span className="font-mono font-bold text-foreground">
                {order?.orderNumber || effectiveId}
              </span>
            </div>
            {order?.totalAmount != null && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground font-semibold">Amount Due</span>
                <span className="font-black text-foreground">{formatINR(order.totalAmount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm pt-2 border-t border-border/60">
              <span className="text-muted-foreground font-semibold">Status</span>
              <span className="rounded-md bg-amber-500/15 px-2.5 py-0.5 text-xs font-black uppercase text-amber-800 dark:text-amber-300">
                Payment Pending
              </span>
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={handleCompletePendingPayment}
              disabled={retryingPayment}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-600 px-6 py-3.5 text-sm font-black text-white shadow-sm transition-colors disabled:opacity-50"
            >
              {retryingPayment ? (
                <>
                  <FaSpinner size={14} className="animate-spin" /> Redirecting...
                </>
              ) : (
                <>
                  <FaCreditCard size={14} /> Complete Payment
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setShowCancelModal(true)}
              disabled={retryingPayment}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-5 py-3.5 text-sm font-bold text-rose-700 dark:text-rose-400 transition-colors disabled:opacity-50"
            >
              <FaBan size={13} /> Cancel Order
            </button>
          </div>

          <div className="mt-5 flex items-center justify-center gap-4 text-xs">
            <button
              type="button"
              onClick={() => setRunNonce((n) => n + 1)}
              className="font-bold text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              <FaRotate size={11} /> Re-verify Status
            </button>
            <span className="text-border">•</span>
            <Link
              href={orderDetailHref}
              className="font-bold text-muted-foreground hover:text-foreground underline underline-offset-4"
            >
              View Order Details
            </Link>
          </div>
        </div>

        <CancelOrderModal
          open={showCancelModal}
          onOpenChange={setShowCancelModal}
          order={
            effectiveId
              ? {
                  id: effectiveId,
                  orderNumber: order?.orderNumber || effectiveId,
                  totalAmount: order?.totalAmount || 0,
                  paymentStatus: 'PENDING',
                }
              : null
          }
          onCancelled={(updated) => {
            clearPendingSessionOrderId()
            if (updated) setOrder(updated)
            setPhase('cancelled')
            showToastRef.current({ message: 'Order cancelled successfully.', type: 'info' })
          }}
        />
      </div>
    )
  }

  // Cancelled cleanly from pending state
  if (phase === 'cancelled') {
    return (
      <div className="mx-auto flex min-h-[68vh] max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
        <div className="w-full rounded-3xl border border-border bg-card p-8 sm:p-10 shadow-sm">
          <div className="mx-auto mb-6 flex size-20 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400">
            <FaBan size={36} />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-foreground">Order Cancelled</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your unpaid order {order?.orderNumber ? `#${order.orderNumber} ` : ''}has been closed and reserved stock has been released.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <button
              type="button"
              onClick={handlePlaceFreshOrder}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-sm font-black text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              <FaRotateLeft size={13} /> Place a Fresh Order
            </button>
            <Link
              href="/account/orders"
              className="inline-flex items-center justify-center rounded-xl border border-border bg-background px-6 py-3.5 text-sm font-bold text-foreground hover:bg-muted transition-colors"
            >
              My Orders
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // State 4: PAYMENT_FAILED / FAILED (Red card "Payment Failed or Cancelled — No money deducted / Auto-restocked")
  if (phase === 'failed') {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
        <div className="w-full rounded-3xl border-2 border-rose-500/40 bg-rose-50/40 dark:bg-card dark:border-rose-500/40 p-8 sm:p-10 shadow-sm">
          <div className="mx-auto mb-6 flex size-24 items-center justify-center rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 shadow-inner">
            <FaCircleXmark size={48} />
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-3 py-1 text-xs font-black uppercase tracking-wider text-rose-700 dark:text-rose-400 mb-3">
            Transaction Failed
          </span>

          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
            Payment Failed — Stock Released
          </h1>
          <p className="mt-3 text-sm text-muted-foreground leading-relaxed">
            {order?.message ||
              'No order was confirmed and stock has been automatically restocked. No money was deducted (any temporary bank hold will auto-refund).'}
          </p>

          <div className="mt-7 rounded-2xl border border-rose-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/50 p-5 text-left space-y-3">
            {(order?.orderNumber || effectiveId) && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground font-semibold">Order Reference</span>
                <span className="font-mono font-bold text-foreground">
                  {order?.orderNumber || effectiveId}
                </span>
              </div>
            )}
            {order?.totalAmount != null && (
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground font-semibold">Amount</span>
                <span className="font-bold text-foreground">{formatINR(order.totalAmount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-sm pt-2 border-t border-border/60">
              <span className="text-muted-foreground font-semibold">Status</span>
              <span className="rounded-md bg-rose-500/15 px-2.5 py-0.5 text-xs font-black uppercase text-rose-700 dark:text-rose-400">
                {order?.orderStatus || 'PAYMENT_FAILED'}
              </span>
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={handlePlaceFreshOrder}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 px-6 py-3.5 text-sm font-black text-white shadow-sm transition-colors"
            >
              <FaRotateLeft size={14} /> Shop Again / Reorder
            </button>
            <Link
              href="/account/orders"
              className="inline-flex items-center justify-center rounded-xl border border-border bg-background px-6 py-3.5 text-sm font-bold text-foreground hover:bg-muted transition-colors"
            >
              My Orders
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Unexpected Verification Request Error
  return (
    <div className="mx-auto flex min-h-[68vh] max-w-xl flex-col items-center justify-center px-4 py-12 text-center">
      <div className="w-full rounded-3xl border border-border bg-card p-8 sm:p-10 shadow-sm">
        <div className="mx-auto mb-6 flex size-20 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 shadow-inner">
          <FaCircleXmark size={36} />
        </div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">Verification Error</h1>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">{errorMessage}</p>
        <div className="mt-8 flex flex-col sm:flex-row justify-center gap-3">
          <button
            type="button"
            onClick={() => setRunNonce((n) => n + 1)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-6 py-3.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            <FaRotate size={13} /> Verify Again
          </button>
          <button
            type="button"
            onClick={handleCompletePendingPayment}
            disabled={retryingPayment || !resolvedOrderId}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-border bg-background px-6 py-3.5 text-sm font-bold text-foreground hover:bg-muted transition-colors disabled:opacity-50"
          >
            <FaCreditCard size={13} /> Complete Payment Now
          </button>
          <Link
            href="/account/orders"
            className="inline-flex items-center justify-center rounded-xl border border-border bg-background px-6 py-3.5 text-sm font-bold text-foreground hover:bg-muted transition-colors"
          >
            My Orders
          </Link>
        </div>
      </div>
    </div>
  )
}
