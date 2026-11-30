import type { OrderResponseDTO } from './types'

export const formatINRCompact = (value: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(value)

export type BadgeTone = 'emerald' | 'amber' | 'blue' | 'rose' | 'indigo' | 'purple' | 'cyan' | 'neutral'

export interface BadgeDescriptor {
  label: string
  className: string
  tone: BadgeTone
}

export function isOrderPaymentPending(order: Pick<OrderResponseDTO, 'orderStatus' | 'paymentStatus'>): boolean {
  return order.orderStatus === 'PLACED' && order.paymentStatus === 'PENDING'
}

export function isOrderPaymentFailed(order: Pick<OrderResponseDTO, 'orderStatus' | 'paymentStatus'>): boolean {
  return order.orderStatus === 'PAYMENT_FAILED' || order.paymentStatus === 'FAILED'
}

export function getCustomerOrderStatusBadge(
  order: Pick<OrderResponseDTO, 'orderStatus' | 'paymentStatus'>
): BadgeDescriptor {
  if (isOrderPaymentPending(order)) {
    return {
      label: 'Payment Pending',
      tone: 'amber',
      className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
    }
  }

  switch (order.orderStatus) {
    case 'DELIVERED':
      return {
        label: 'DELIVERED',
        tone: 'emerald',
        className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400',
      }
    case 'OUT_FOR_DELIVERY':
      return {
        label: 'OUT FOR DELIVERY',
        tone: 'amber',
        className: 'bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-400',
      }
    case 'CANCELLED':
      return {
        label: 'CANCELLED',
        tone: 'rose',
        className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400',
      }
    case 'PAYMENT_FAILED':
      return {
        label: 'PAYMENT FAILED',
        tone: 'rose',
        className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-400',
      }
    case 'RETURNED':
      return {
        label: 'RETURNED',
        tone: 'neutral',
        className: 'bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300',
      }
    default:
      return {
        label: order.orderStatus.replace(/_/g, ' '),
        tone: 'blue',
        className: 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-400',
      }
  }
}

export function getPaymentStatusBadge(
  order: Pick<OrderResponseDTO, 'paymentStatus' | 'refundAmount' | 'totalAmount'>
): BadgeDescriptor {
  const status = String(order.paymentStatus || 'PENDING').toUpperCase()
  const refundedAmt = order.refundAmount ?? order.totalAmount

  switch (status) {
    case 'SUCCESS':
      return {
        label: 'SUCCESS',
        tone: 'emerald',
        className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
      }
    case 'FAILED':
      return {
        label: 'FAILED',
        tone: 'rose',
        className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
      }
    case 'REFUND_PENDING':
      return {
        label: 'Refund Initiated (Processing)',
        tone: 'blue',
        className: 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
      }
    case 'REFUNDED':
      return {
        label: `Refunded ${formatINRCompact(refundedAmt)}`,
        tone: 'emerald',
        className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
      }
    case 'REFUND_FAILED':
      return {
        label: 'Refund Failed — Contact Support',
        tone: 'rose',
        className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
      }
    case 'PENDING':
    default:
      return {
        label: 'Payment Pending',
        tone: 'amber',
        className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
      }
  }
}

export function getAdminPaymentStatusBadge(
  paymentStatus: OrderResponseDTO['paymentStatus'] | string
): BadgeDescriptor {
  const status = String(paymentStatus || 'PENDING').toUpperCase()
  switch (status) {
    case 'SUCCESS':
      return {
        label: 'SUCCESS',
        tone: 'emerald',
        className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
      }
    case 'FAILED':
      return {
        label: 'FAILED',
        tone: 'rose',
        className: 'bg-red-100 text-red-700 dark:bg-red-500/20 dark:text-red-300',
      }
    case 'REFUND_PENDING':
      return {
        label: 'REFUND_PENDING',
        tone: 'amber',
        className: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
      }
    case 'REFUNDED':
      return {
        label: 'REFUNDED',
        tone: 'blue',
        className: 'bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
      }
    case 'REFUND_FAILED':
      return {
        label: 'REFUND_FAILED',
        tone: 'rose',
        className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
      }
    case 'PENDING':
    default:
      return {
        label: 'PENDING',
        tone: 'amber',
        className: 'bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
      }
  }
}

export function getPgTransactionId(order: Pick<OrderResponseDTO, 'pgTransactionId' | 'txnId'>): string | null {
  return order.pgTransactionId || order.txnId || null
}
