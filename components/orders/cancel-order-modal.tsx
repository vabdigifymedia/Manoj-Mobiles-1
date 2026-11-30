'use client'

import { useEffect, useState } from 'react'
import { FaCircleExclamation, FaShieldHalved, FaSpinner } from 'react-icons/fa6'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { apiClient, formatINR } from '@/lib/apiClient'
import type { OrderResponseDTO } from '@/lib/types'

interface CancelOrderModalProps {
  order: Pick<OrderResponseDTO, 'id' | 'orderNumber' | 'totalAmount' | 'paymentStatus'> | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onCancelled: (updatedOrder?: OrderResponseDTO) => void
  onError?: (message: string) => void
}

const CANCEL_REASONS = [
  'Changed my mind',
  'Ordered by mistake',
  'Payment issue / Want to place a fresh order',
  'Need to update delivery address',
]

export function CancelOrderModal({
  order,
  open,
  onOpenChange,
  onCancelled,
  onError,
}: CancelOrderModalProps) {
  const [reason, setReason] = useState(CANCEL_REASONS[0])
  const [submitting, setSubmitting] = useState(false)
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    if (open) {
      setLocalError('')
      setReason(
        order?.paymentStatus === 'PENDING'
          ? 'Payment incomplete / Cancelling unpaid order'
          : CANCEL_REASONS[0]
      )
    }
  }, [open, order?.id, order?.paymentStatus])

  if (!order) return null

  const isPaid = order.paymentStatus === 'SUCCESS'

  const handleConfirmCancel = async () => {
    setSubmitting(true)
    setLocalError('')
    try {
      const res = await apiClient.cancelOrder(order.id, reason.trim() || 'Cancelled by customer')
      const updated = (res.data as any)?.data ?? undefined
      onOpenChange(false)
      onCancelled(updated)
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Failed to cancel order. Please try again.'
      setLocalError(msg)
      onError?.(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md p-6 rounded-3xl">
        <DialogHeader>
          <DialogTitle className="text-xl font-black text-foreground">
            Cancel Order #{order.orderNumber}
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground font-medium">
            Please review cancellation details before confirming.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 pt-2">
          {isPaid ? (
            <div className="rounded-2xl border border-blue-200 dark:border-zinc-700 bg-blue-50/80 dark:bg-zinc-900 p-4 flex items-start gap-3">
              <FaShieldHalved size={18} className="text-blue-600 dark:text-zinc-200 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm space-y-1">
                <p className="font-bold text-foreground">
                  Automatic Pine Labs Refund ({formatINR(order.totalAmount)})
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  Cancelling this order will automatically initiate a refund of{' '}
                  <strong className="text-foreground">{formatINR(order.totalAmount)}</strong> to your
                  original payment method via Pine Labs.
                </p>
                <p className="text-[11px] text-muted-foreground/90">
                  UPI refunds reflect quickly; Cards/NetBanking take 5–7 business days.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-start gap-3">
              <FaCircleExclamation size={18} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm space-y-1">
                <p className="font-bold text-foreground">Unpaid Order Cancellation</p>
                <p className="text-muted-foreground leading-relaxed">
                  This order is unpaid. Cancelling it will close the order immediately and release any reserved items.
                </p>
              </div>
            </div>
          )}

          <div className="space-y-2">
            <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider">
              Reason for Cancellation
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CANCEL_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors ${
                    reason === preset
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-muted/40 text-foreground hover:bg-muted'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional cancellation reason..."
              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-medium outline-none focus:border-primary"
            />
          </div>

          {localError && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-bold text-rose-600 dark:text-rose-400">
              {localError}
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="flex-1 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold text-foreground hover:bg-muted transition-colors disabled:opacity-50"
            >
              Keep Order
            </button>
            <button
              type="button"
              onClick={handleConfirmCancel}
              disabled={submitting}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2.5 text-sm font-bold text-white transition-colors disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <FaSpinner size={13} className="animate-spin" /> Cancelling...
                </>
              ) : isPaid ? (
                'Cancel & Refund'
              ) : (
                'Confirm Cancel'
              )}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
