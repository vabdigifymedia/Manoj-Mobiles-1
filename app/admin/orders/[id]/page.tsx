'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import Cookies from 'js-cookie'
import { apiClient, formatINR } from '@/lib/apiClient'
import type {
  OrderResponseDTO,
  DeliveryPartnerDTO,
  DeliveryAgentResponseDTO,
  TrackingEventDTO,
  CourierRateOptionDTO,
  CourierTrackingResponseDTO,
  CourierDispatchRequestDTO,
  CourierScanActivityDTO,
} from '@/lib/types'
import {
  buildSellerDetails,
  formatCompleteAddress,
  isSameBillingAsShipping,
  resolveOrderInvoiceData,
  type ResolvedOrderInvoiceData,
} from '@/lib/invoiceCalculator'
import { downloadInvoicePdf } from '@/lib/invoicePdf'
import { InvoicePreviewModal, InvoiceDocumentSheet, printInvoiceSheet } from '@/components/orders/invoice-preview-modal'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { getAdminPaymentStatusBadge, getPgTransactionId } from '@/lib/orderStatusDisplay'
import TrackingTimeline from '@/components/ui/order-history'
import { HyperlocalTracker } from '@/components/order/HyperlocalTracker'
import { StandardTracker } from '@/components/order/StandardTracker'
import { ClipboardCheck, Package, Ship, Bike, Home } from 'lucide-react'
import { fetchRoadRoute, calculateBearing } from '@/lib/googleMapsConfig'
import {
  FaChevronLeft, FaClock, FaTruck,
  FaMotorcycle, FaWallet, FaMapPin, FaFileInvoice,
  FaCircleCheck, FaTriangleExclamation, FaBox, FaBolt,
  FaLocationCrosshairs, FaArrowUpRightFromSquare, FaRotate,
  FaWeightHanging, FaRulerCombined, FaTag, FaCopy, FaDownload,
  FaTruckFast, FaUser, FaPhone, FaEnvelope, FaPrint, FaEye, FaSpinner,
} from 'react-icons/fa6'

const statusOrder = ['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED'];

export default function AdminOrderDetailsPage() {
  const { id } = useParams() as { id: string }
  const router = useRouter()

  const [order, setOrder] = useState<OrderResponseDTO | null>(null)
  const [loading, setLoading] = useState(true)
  const [deliveryAgents, setDeliveryAgents] = useState<DeliveryAgentResponseDTO[]>([])
  const [activePartners, setActivePartners] = useState<DeliveryPartnerDTO[]>([])
  const [selectedAgentId, setSelectedAgentId] = useState<string>('')
  const [assigning, setAssigning] = useState(false)
  const [autoDispatching, setAutoDispatching] = useState(false)
  const [dispatchMessage, setDispatchMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [simulatingGps, setSimulatingGps] = useState(false)
  const [isSimulatingLive, setIsSimulatingLive] = useState(false)
  const simulationIntervalRef = useRef<NodeJS.Timeout | null>(null)
  const simulationStepRef = useRef(0)

  // --- Shiprocket Courier State ---
  const [lengthCm, setLengthCm] = useState<number | string>(20)
  const [breadthCm, setBreadthCm] = useState<number | string>(15)
  const [heightCm, setHeightCm] = useState<number | string>(10)
  const [weightKg, setWeightKg] = useState<number | string>(0.5)
  const [checkingRates, setCheckingRates] = useState(false)
  const [courierRates, setCourierRates] = useState<CourierRateOptionDTO[]>([])
  const [selectedCourierId, setSelectedCourierId] = useState<number | string>('')
  const [ratesChecked, setRatesChecked] = useState(false)
  const [dispatchingCourier, setDispatchingCourier] = useState(false)
  const [generatingLabel, setGeneratingLabel] = useState(false)
  const [refreshingCourierTracking, setRefreshingCourierTracking] = useState(false)
  const [adminCourierTracking, setAdminCourierTracking] = useState<CourierTrackingResponseDTO | null>(null)
  const [courierError, setCourierError] = useState<string | null>(null)
  const [courierSuccess, setCourierSuccess] = useState<string | null>(null)
  const [copiedAwb, setCopiedAwb] = useState(false)

  // --- Resolved Customer Details & Automatic Invoice State ---
  const [resolvedInvoice, setResolvedInvoice] = useState<ResolvedOrderInvoiceData | null>(null)
  const [loadingInvoiceMeta, setLoadingInvoiceMeta] = useState(false)
  const [generatingInvoice, setGeneratingInvoice] = useState(false)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [showInvoicePreview, setShowInvoicePreview] = useState(false)
  const [copiedContactField, setCopiedContactField] = useState<string | null>(null)
  const [showCancelDialog, setShowCancelDialog] = useState(false)
  const [cancelRemarks, setCancelRemarks] = useState('')
  const [refundActionLoading, setRefundActionLoading] = useState<'sync' | 'retry' | null>(null)
  const [refundNotice, setRefundNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    fetchOrder()
    fetchOrderInvoiceMetadata()
    fetchAgentsAndPartners()
  }, [id])

  const fetchOrder = async () => {
    try {
      const res = await apiClient.getAdminOrderById(id)
      setOrder(res.data.data)
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const fetchOrderInvoiceMetadata = async () => {
    try {
      setLoadingInvoiceMeta(true)
      const token = Cookies.get('accessToken')
      const res = await fetch(`/api/admin/orders-meta/${encodeURIComponent(id)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        cache: 'no-store',
      })
      if (res.ok) {
        const json = await res.json()
        if (json?.data) setResolvedInvoice(json.data)
      }
    } catch {
      // Fallback safely to order DTO
    } finally {
      setLoadingInvoiceMeta(false)
    }
  }

  const handleGenerateInvoice = async (): Promise<ResolvedOrderInvoiceData | null> => {
    if (!order) return null
    setGeneratingInvoice(true)
    try {
      const token = Cookies.get('accessToken')
      const res = await fetch(`/api/admin/orders-meta/${encodeURIComponent(order.id)}`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      if (res.ok) {
        const json = await res.json()
        if (json?.data) {
          setResolvedInvoice(json.data)
          return json.data as ResolvedOrderInvoiceData
        }
      }
      return null
    } finally {
      setGeneratingInvoice(false)
    }
  }

  const activeInvoice: ResolvedOrderInvoiceData | null = useMemo(() => {
    if (resolvedInvoice) return resolvedInvoice
    if (!order) return null
    return resolveOrderInvoiceData({
      order,
      metadata: null,
      seller: buildSellerDetails(null, null),
    })
  }, [resolvedInvoice, order])

  const handlePreviewInvoice = async () => {
    let target = activeInvoice
    if (!target?.invoiceNumber) {
      target = (await handleGenerateInvoice()) || target
    }
    if (target) setShowInvoicePreview(true)
  }

  const handleDownloadInvoicePdf = async () => {
    setDownloadingPdf(true)
    try {
      let target = activeInvoice
      if (!target?.invoiceNumber) {
        target = (await handleGenerateInvoice()) || target
      }
      if (target) await downloadInvoicePdf(target)
    } finally {
      setDownloadingPdf(false)
    }
  }

  const handlePrintInvoice = async () => {
    let target = activeInvoice
    if (!target?.invoiceNumber) {
      target = (await handleGenerateInvoice()) || target
    }
    if (target) {
      setTimeout(() => printInvoiceSheet(target!), 80)
    }
  }

  const handleCopyValue = (key: string, val: string) => {
    if (!val || val === 'Not Available') return
    navigator.clipboard?.writeText(val).catch(() => {})
    setCopiedContactField(key)
    setTimeout(() => setCopiedContactField(null), 1800)
  }

  const fetchAgentsAndPartners = async () => {
    try {
      const agentsRes = await apiClient.getAdminDeliveryAgents(0, 100)
      const list = agentsRes.data?.data?.content || []
      setDeliveryAgents(list)
    } catch {
      setDeliveryAgents([])
    }
    try {
      const res = await apiClient.getActiveDeliveryPartners()
      setActivePartners(res.data?.data || [])
    } catch {
      setActivePartners([])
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

  const handleUpdateStatus = async (status: string, remarks?: string) => {
    if (!order) return
    setUpdatingStatus(true)
    try {
      const res = await apiClient.updateAdminOrderStatus(order.id, { status, remarks })
      if (res.data?.data) {
        setOrder(res.data.data)
      } else {
        setOrder((prev) => (prev ? { ...prev, orderStatus: status as any } : null))
      }
      if (status === 'CANCELLED') {
        await fetchOrder()
      }
    } catch (e: any) {
      console.error('Failed to update status', e)
      alert(e?.response?.data?.message || 'Failed to update order status.')
    } finally {
      setUpdatingStatus(false)
    }
  }

  const handleConfirmAdminCancel = async () => {
    if (!order) return
    await handleUpdateStatus('CANCELLED', cancelRemarks.trim() || undefined)
    setShowCancelDialog(false)
    setCancelRemarks('')
  }

  const handleSyncRefund = async () => {
    if (!order) return
    setRefundActionLoading('sync')
    setRefundNotice(null)
    try {
      const res = await apiClient.syncAdminOrderRefund(order.id)
      const updated = (res.data as any)?.data
      if (updated) setOrder(updated)
      else await fetchOrder()
      setRefundNotice({
        type: 'success',
        text: `Refund status synced (${updated?.paymentStatus || 'Updated'}).`,
      })
    } catch (err: any) {
      setRefundNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to sync refund status with Pine Labs.',
      })
    } finally {
      setRefundActionLoading(null)
    }
  }

  const handleRetryRefund = async () => {
    if (!order) return
    setRefundActionLoading('retry')
    setRefundNotice(null)
    try {
      const res = await apiClient.retryAdminOrderRefund(order.id)
      const updated = (res.data as any)?.data
      if (updated) setOrder(updated)
      else await fetchOrder()
      setRefundNotice({
        type: 'success',
        text: 'Refund retry submitted to Pine Labs.',
      })
    } catch (err: any) {
      setRefundNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to retry refund with Pine Labs.',
      })
    } finally {
      setRefundActionLoading(null)
    }
  }

  const handleAutoDispatch = async () => {
    if (!order) return
    setAutoDispatching(true)
    setDispatchMessage(null)
    try {
      const res = await apiClient.autoDispatchAdminOrder(order.id)
      const shipment = res.data?.data
      const assignedName = shipment?.agent?.name
      setDispatchMessage({
        type: 'success',
        text: assignedName
          ? `Auto-dispatched nearest available agent (${assignedName}) and broadcast live route.`
          : 'Auto-dispatched nearest available agent successfully.',
      })
      await fetchOrder()
    } catch (e: any) {
      setDispatchMessage({
        type: 'error',
        text: e.response?.data?.message || 'No available nearby agent found for auto-dispatch.',
      })
    } finally {
      setAutoDispatching(false)
    }
  }

  // --- Shiprocket Courier Handlers ---
  const handleCheckCourierRates = async () => {
    if (!order?.address?.pincode) {
      setCourierError('Delivery address pincode is required to check courier rates.')
      return
    }
    setCheckingRates(true)
    setCourierError(null)
    setCourierSuccess(null)
    try {
      const isCod = order.paymentMethod === 'COD'
      const res = await apiClient.getCourierServiceability(order.address.pincode, isCod)
      const raw = res.data?.data as any
      const list: CourierRateOptionDTO[] =
        raw?.availableCouriers ||
        raw?.courierCompanies ||
        raw?.data?.available_courier_companies ||
        raw?.available_courier_companies ||
        (Array.isArray(raw) ? raw : [])

      setCourierRates(list)
      setRatesChecked(true)
      if (raw?.recommendedCourierId) {
        setSelectedCourierId(raw.recommendedCourierId)
      } else if (list.length > 0) {
        const first = list[0] as any
        setSelectedCourierId(first.courierCompanyId ?? first.courier_company_id ?? first.id ?? '')
      }
      if (list.length === 0) {
        setCourierError(`No courier service available for pincode ${order.address.pincode}.`)
      }
    } catch (err: any) {
      setCourierError(err.response?.data?.message || 'Failed to check courier rates.')
    } finally {
      setCheckingRates(false)
    }
  }

  const handleDispatchCourier = async () => {
    if (!order) return
    setDispatchingCourier(true)
    setCourierError(null)
    setCourierSuccess(null)
    try {
      const payload: CourierDispatchRequestDTO = {
        courierId: selectedCourierId || undefined,
        lengthCm: Number(lengthCm) || 20,
        breadthCm: Number(breadthCm) || 15,
        heightCm: Number(heightCm) || 10,
        weightKg: Number(weightKg) || 0.5,
      }
      const res = await apiClient.dispatchCourierOrder(order.id, payload)
      setCourierSuccess('Order successfully dispatched with Shiprocket! AWB assigned.')
      await fetchOrder()
    } catch (err: any) {
      setCourierError(err.response?.data?.message || 'Failed to dispatch via Shiprocket.')
    } finally {
      setDispatchingCourier(false)
    }
  }

  const handleDownloadShippingLabel = async () => {
    if (!order) return
    if (order.shippingLabelUrl) {
      window.open(order.shippingLabelUrl, '_blank')
      return
    }
    setGeneratingLabel(true)
    setCourierError(null)
    try {
      const res = await apiClient.getCourierShippingLabel(order.id)
      const labelUrl =
        (res.data?.data as any)?.shippingLabelUrl ||
        (res.data?.data as any)?.labelUrl ||
        (res.data?.data as any)?.label_url ||
        (typeof res.data?.data === 'string' ? res.data.data : null)
      if (labelUrl) {
        window.open(labelUrl, '_blank')
        await fetchOrder()
      } else {
        setCourierError('Shipping label is not ready yet. Please try again shortly.')
      }
    } catch (err: any) {
      setCourierError(err.response?.data?.message || 'Failed to fetch shipping label.')
    } finally {
      setGeneratingLabel(false)
    }
  }

  const handleRefreshCourierTracking = async () => {
    if (!order) return
    setRefreshingCourierTracking(true)
    setCourierError(null)
    try {
      const res = await apiClient.getAdminCourierTracking(order.id)
      const raw = res.data?.data as any
      const scansList: CourierScanActivityDTO[] =
        raw?.scans ||
        raw?.activities ||
        raw?.scanHistory ||
        raw?.tracking_data?.shipment_track_activities ||
        (Array.isArray(raw) ? raw : [])

      setAdminCourierTracking({
        trackingId: raw?.trackingId || raw?.awb_code || order.trackingId || undefined,
        courierPartner: raw?.courierPartner || raw?.courier_name || order.courierPartner || undefined,
        courierTrackingUrl: raw?.courierTrackingUrl || raw?.track_url || order.courierTrackingUrl || undefined,
        shiprocketStatus: raw?.shiprocketStatus || raw?.current_status || raw?.status || order.shiprocketStatus || undefined,
        currentStatus: raw?.currentStatus || raw?.current_status,
        scans: scansList,
        etd: raw?.etd || raw?.expected_delivery_date,
      })
    } catch (err: any) {
      setCourierError(err.response?.data?.message || 'Failed to refresh tracking.')
    } finally {
      setRefreshingCourierTracking(false)
    }
  }

  const handleCopyAwb = (text: string) => {
    navigator.clipboard.writeText(text)
    setCopiedAwb(true)
    setTimeout(() => setCopiedAwb(false), 2000)
  }

  const handleAssignAgent = async () => {
    if (!order || !selectedAgentId) return
    if (order.deliveryType !== 'HYPERLOCAL') {
      alert("Only HYPERLOCAL orders can be assigned to delivery agents.")
      return
    }
    setAssigning(true)
    setDispatchMessage(null)
    try {
      const isDeliveryAgent = deliveryAgents.some((a) => a.id === selectedAgentId)
      if (isDeliveryAgent) {
        await apiClient.assignAdminOrderAgent(order.id, selectedAgentId)
      } else {
        await apiClient.assignAdminOrderPartner(order.id, selectedAgentId)
      }
      setDispatchMessage({
        type: 'success',
        text: 'Agent assigned, route polyline computed, and WebSocket notification sent.',
      })
      await fetchOrder()
    } catch (e: any) {
      console.error(e)
      setDispatchMessage({
        type: 'error',
        text: e.response?.data?.message || 'Failed to assign delivery agent.',
      })
    } finally {
      setAssigning(false)
    }
  }

  const handleSimulateGps = async () => {
    if (!order) return
    setSimulatingGps(true)
    setDispatchMessage(null)
    try {
      const baseLat = 28.5355 + Math.random() * 0.015
      const baseLng = 77.391 - Math.random() * 0.015
      await apiClient.pushDeliveryLiveLocation(order.id, {
        lat: Number(baseLat.toFixed(5)),
        lng: Number(baseLng.toFixed(5)),
        heading: 295,
        speedKmh: 28,
      })
      setDispatchMessage({
        type: 'success',
        text: 'Live GPS test ping sent! Marker will glide smoothly on the customer tracking page in real-time.',
      })
    } catch (e: any) {
      console.error(e)
      setDispatchMessage({
        type: 'error',
        text: e.response?.data?.message || 'Failed to push test GPS ping.',
      })
    } finally {
      setSimulatingGps(false)
    }
  }

  const stopContinuousSimulation = useCallback(() => {
    if (simulationIntervalRef.current) {
      clearInterval(simulationIntervalRef.current)
      simulationIntervalRef.current = null
    }
    setIsSimulatingLive(false)
  }, [])

  useEffect(() => {
    return () => {
      if (simulationIntervalRef.current) {
        clearInterval(simulationIntervalRef.current)
      }
    }
  }, [])

  const toggleContinuousSimulation = async () => {
    if (isSimulatingLive) {
      stopContinuousSimulation()
      setDispatchMessage({
        type: 'success',
        text: 'Live rider simulation stopped.',
      })
      return
    }

    if (!order) return

    // Pul Pehlad Pur, South Delhi 110044 (Store primary location)
    const baseStoreLat = 28.5135
    const baseStoreLng = 77.2913
    const destLat = order.address?.lat ?? 28.5856
    const destLng = order.address?.lng ?? 77.4096

    setDispatchMessage({
      type: 'success',
      text: 'Calculating road route for live rider simulation...',
    })

    // Fetch turn-by-turn road polyline so rider follows the road line exactly
    const roadPoints = await fetchRoadRoute(
      { lat: baseStoreLat, lng: baseStoreLng },
      { lat: destLat, lng: destLng }
    )

    setIsSimulatingLive(true)
    setDispatchMessage({
      type: 'success',
      text: 'Continuous rider movement started along the road! Watch the bike glide in real-time on the customer tracking page.',
    })

    const totalSteps = roadPoints.length > 2 ? Math.min(60, roadPoints.length) : 30

    simulationIntervalRef.current = setInterval(async () => {
      simulationStepRef.current = (simulationStepRef.current + 1) % totalSteps
      const progress = simulationStepRef.current / totalSteps
      let lat: number
      let lng: number
      let heading = 295

      if (roadPoints.length > 2) {
        const idx = Math.min(roadPoints.length - 1, Math.floor(progress * (roadPoints.length - 1)))
        const nextIdx = Math.min(roadPoints.length - 1, idx + 1)
        lat = Number(roadPoints[idx].lat.toFixed(5))
        lng = Number(roadPoints[idx].lng.toFixed(5))
        heading = calculateBearing(roadPoints[idx].lat, roadPoints[idx].lng, roadPoints[nextIdx].lat, roadPoints[nextIdx].lng)
      } else {
        lat = Number((baseStoreLat + (destLat - baseStoreLat) * progress).toFixed(5))
        lng = Number((baseStoreLng + (destLng - baseStoreLng) * progress).toFixed(5))
      }

      try {
        await apiClient.pushDeliveryLiveLocation(order.id, {
          lat,
          lng,
          heading,
          speedKmh: 28,
        })
      } catch (err) {
        console.warn('Simulation ping failed:', err)
      }
    }, 2500)
  }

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
        <Link href="/admin/orders" className="text-primary hover:underline">Return to Orders</Link>
      </div>
    )
  }

  // Calculate Next Action
  let nextStep: string | null = null;
  const currentStatusIdx = statusOrder.indexOf(order.orderStatus);
  if (currentStatusIdx >= 0 && currentStatusIdx < statusOrder.length - 1) {
    nextStep = statusOrder[currentStatusIdx + 1]
    if (order.deliveryType === 'HYPERLOCAL' && nextStep === 'SHIPPED') nextStep = 'OUT_FOR_DELIVERY'
    if (order.deliveryType !== 'HYPERLOCAL' && nextStep === 'OUT_FOR_DELIVERY') nextStep = 'SHIPPED'
  }

  return (
    <div className="max-w-7xl mx-auto space-y-8 animate-in fade-in duration-500 pb-12">

      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 bg-white dark:bg-zinc-900 border border-border p-6 sm:p-8 rounded-3xl shadow-sm">
        <div>
          <Link href="/admin/orders" className="inline-flex items-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground mb-4 transition-colors">
            <FaChevronLeft size={12} /> Back to Orders
          </Link>
          <div className="flex items-center gap-4 mb-2">
            <h1 className="text-3xl font-black tracking-tight">Order #{order.orderNumber}</h1>
            <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${order.deliveryType === 'HYPERLOCAL' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-400' : 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-400'}`}>
              {order.deliveryType}
            </span>
          </div>
          <p className="text-sm text-muted-foreground font-medium">Placed on {new Date(order.placedAt).toLocaleString()}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href="#customer-info-section"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold border border-border bg-background hover:bg-muted px-3.5 py-2.5 rounded-xl transition-colors"
          >
            <FaUser size={12} /> View Customer
          </a>

          <button
            type="button"
            onClick={handlePreviewInvoice}
            disabled={generatingInvoice || loadingInvoiceMeta}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <FaEye size={12} /> View Invoice
          </button>

          <button
            type="button"
            onClick={handleDownloadInvoicePdf}
            disabled={downloadingPdf || generatingInvoice}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl transition-colors shadow-sm cursor-pointer disabled:opacity-50"
          >
            {downloadingPdf ? <FaSpinner size={12} className="animate-spin" /> : <FaDownload size={12} />}
            Download PDF
          </button>

          <button
            type="button"
            onClick={handlePrintInvoice}
            disabled={generatingInvoice}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold border border-border bg-background hover:bg-muted px-3.5 py-2.5 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
          >
            <FaPrint size={12} /> Print
          </button>

          {order.orderStatus !== 'CANCELLED' && order.orderStatus !== 'DELIVERED' && order.orderStatus !== 'PAYMENT_FAILED' && (
            <button
              type="button"
              onClick={() => setShowCancelDialog(true)}
              disabled={updatingStatus}
              className="text-xs sm:text-sm font-bold bg-destructive/10 text-destructive hover:bg-destructive/20 px-4 py-2.5 rounded-xl transition-colors disabled:opacity-50"
            >
              Cancel Order
            </button>
          )}

          {order.orderStatus !== 'CANCELLED' && nextStep && (
            nextStep === 'OUT_FOR_DELIVERY' && order.deliveryType === 'HYPERLOCAL' && !order.deliveryPartnerInfo ? (
              <div className="text-xs sm:text-sm font-bold text-amber-700 bg-amber-100 dark:bg-amber-500/20 dark:text-amber-400 px-4 py-2.5 rounded-xl border border-amber-200 dark:border-amber-500/30 shadow-sm">
                Assign Delivery Partner to Dispatch
              </div>
            ) : (
              <button
                onClick={() => handleUpdateStatus(nextStep!)}
                disabled={updatingStatus}
                className="text-xs sm:text-sm font-bold bg-primary text-primary-foreground hover:bg-primary/90 px-5 py-2.5 rounded-xl transition-all shadow-sm disabled:opacity-50"
              >
                {updatingStatus ? 'Updating...' : `Mark as ${nextStep.replace(/_/g, ' ')}`}
              </button>
            )
          )}
        </div>
      </div>

      {/* HORIZONTAL PROGRESS TRACKER */}
      <div className="bg-white dark:bg-zinc-900 border border-border p-6 sm:p-10 rounded-3xl shadow-sm">
        <h4 className="font-bold text-sm uppercase tracking-wider text-muted-foreground mb-4">Order Status</h4>
        <div className="overflow-x-auto hide-scrollbar w-full pt-4">
          <div className="min-w-[500px]">
            <TrackingTimeline
              direction="horizontal"
              items={(order.deliveryType === 'HYPERLOCAL'
                ? ['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED']
                : ['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']
              ).map((step, idx) => {
                const currentIdx = statusOrder.indexOf(order.orderStatus);
                const stepIdx = statusOrder.indexOf(step);
                const isCompleted = currentIdx >= stepIdx || (order.orderStatus === 'DELIVERED');
                const isCurrent = currentIdx === stepIdx && order.orderStatus !== 'DELIVERED';
                const isNext = currentIdx === stepIdx - 1;

                let status: 'completed' | 'in-progress' | 'pending' = 'pending';
                if (isCompleted) {
                  status = 'completed';
                } else if (isNext && order.orderStatus !== 'CANCELLED') {
                  status = 'in-progress';
                }

                let stepIcon;
                const iconClass = "h-4 w-4";
                switch (step) {
                  case 'PLACED': stepIcon = <ClipboardCheck className={iconClass} />; break;
                  case 'CONFIRMED': stepIcon = <FaCircleCheck className={iconClass} />; break;
                  case 'PACKED': stepIcon = <Package className={iconClass} />; break;
                  case 'SHIPPED': stepIcon = <Ship className={iconClass} />; break;
                  case 'OUT_FOR_DELIVERY': stepIcon = <Bike className={iconClass} />; break;
                  case 'DELIVERED': stepIcon = <Home className={iconClass} />; break;
                }

                let actionNode = undefined;
                if (order.orderStatus !== 'CANCELLED' && order.orderStatus !== 'DELIVERED') {
                  if (isNext && order.deliveryType !== 'HYPERLOCAL' && step !== 'OUT_FOR_DELIVERY') {
                    actionNode = (
                      <button
                        onClick={() => handleUpdateStatus(step)}
                        disabled={updatingStatus}
                        className="text-[10px] font-bold bg-primary text-primary-foreground px-3 py-1.5 rounded-full hover:bg-primary/90 hover:scale-105 transition-all shadow-sm whitespace-nowrap"
                      >
                        {updatingStatus ? '...' : `Mark ${step.split('_')[0]}`}
                      </button>
                    );
                  }

                  if (isNext && order.deliveryType === 'HYPERLOCAL' && step === 'OUT_FOR_DELIVERY' && !order.deliveryPartnerInfo) {
                    actionNode = (
                      <div className="text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-100 dark:bg-amber-900/30 px-2 py-1 rounded-full border border-amber-200 dark:border-amber-900/50 whitespace-nowrap">
                        Assign boy
                      </div>
                    );
                  } else if (isNext && order.deliveryType === 'HYPERLOCAL' && step === 'OUT_FOR_DELIVERY' && order.deliveryPartnerInfo) {
                    actionNode = (
                      <button
                        onClick={() => handleUpdateStatus(step)}
                        disabled={updatingStatus}
                        className="text-[10px] font-bold bg-primary text-primary-foreground px-3 py-1.5 rounded-full hover:bg-primary/90 hover:scale-105 transition-all shadow-sm whitespace-nowrap"
                      >
                        {updatingStatus ? '...' : 'Dispatch'}
                      </button>
                    );
                  } else if (isNext && step === 'DELIVERED') {
                    actionNode = (
                      <button
                        onClick={() => handleUpdateStatus(step)}
                        disabled={updatingStatus}
                        className="text-[10px] font-bold bg-primary text-primary-foreground px-3 py-1.5 rounded-full hover:bg-primary/90 hover:scale-105 transition-all shadow-sm whitespace-nowrap"
                      >
                        {updatingStatus ? '...' : 'Mark Delivered'}
                      </button>
                    );
                  }
                }

                return {
                  id: step,
                  title: step.replace(/_/g, ' '),
                  date: isCompleted ? (idx === 0 ? new Date(order.placedAt).toLocaleString('en-IN', { month: 'short', day: 'numeric' }) : 'Done') : 'Pending',
                  status,
                  icon: stepIcon,
                  actionNode
                }
              })}
            />
          </div>
        </div>
      </div>

      {/* LIVE TRACKING VIEW FOR ADMIN */}
      {order.orderStatus !== 'CANCELLED' && order.orderStatus !== 'PAYMENT_FAILED' && (
        order.deliveryType === 'HYPERLOCAL' ? (
          <HyperlocalTracker order={order} mode="admin" onStatusChange={handleTrackingEvent} />
        ) : (
          <StandardTracker order={order} mode="admin" />
        )
      )}

      {/* TWO COLUMN LAYOUT */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">

        {/* MAIN COLUMN (65-70%) */}
        <div className="lg:col-span-2 space-y-8">

          {/* Section 3: Ordered Products */}
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-3xl overflow-hidden shadow-sm">
            <div className="p-6 border-b border-border flex items-center justify-between gap-2">
              <h3 className="text-lg font-black tracking-tight flex items-center gap-2">
                <FaBox className="text-blue-600" /> Ordered Products ({activeInvoice?.items.length || order.orderItems?.length || 0})
              </h3>
            </div>
            <div className="divide-y divide-border">
              {(activeInvoice?.items || []).map(item => (
                <div key={item.id || item.serialNo} className="p-5 sm:p-6 flex flex-col sm:flex-row gap-5 hover:bg-slate-50 dark:hover:bg-zinc-800/50 transition-colors">
                  <div className="size-20 sm:size-24 bg-muted rounded-2xl flex items-center justify-center shrink-0 overflow-hidden">
                    {item.primaryImageUrl ? (
                      <img src={item.primaryImageUrl} alt={item.productName} className="object-cover w-full h-full" />
                    ) : (
                      <FaBox className="text-muted-foreground text-2xl" />
                    )}
                  </div>
                  <div className="flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="font-bold text-base line-clamp-2">{item.productName}</h4>
                        <span className="font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300">
                          SKU: {item.sku || 'Not Available'}
                        </span>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">Variant: {item.variantName || 'Default'}</p>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border/50">
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground">
                        <span className="bg-muted/60 px-2.5 py-1 rounded-lg">Qty: {item.qty}</span>
                        <span className="bg-muted/60 px-2.5 py-1 rounded-lg">Unit: {formatINR(item.unitPrice)}</span>
                        {item.discountAmount > 0 && (
                          <span className="bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 px-2.5 py-1 rounded-lg">
                            Discount: -{formatINR(item.discountAmount)}
                          </span>
                        )}
                        {item.taxRatePercent != null && (
                          <span className="bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 px-2.5 py-1 rounded-lg">
                            GST: {item.taxRatePercent}% ({formatINR(item.taxAmount)})
                          </span>
                        )}
                      </div>
                      <div className="font-black text-lg">{formatINR(item.lineTotal)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 5: Order Summary */}
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-3xl overflow-hidden shadow-sm">
            <div className="p-6 border-b border-border bg-slate-50 dark:bg-zinc-950/50 flex items-center justify-between">
              <h3 className="text-lg font-black tracking-tight">Order Summary</h3>
              {activeInvoice?.summary.pricesIncludeTax && (
                <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 px-2.5 py-1 rounded-full">
                  Tax-Inclusive Pricing
                </span>
              )}
            </div>
            <div className="p-6 space-y-3.5 text-sm">
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground font-medium">Subtotal</span>
                <span className="font-semibold text-base">{formatINR(activeInvoice?.summary.subtotal ?? 0)}</span>
              </div>
              {(activeInvoice?.summary.productDiscount ?? 0) > 0 && (
                <div className="flex justify-between items-center text-emerald-600">
                  <span className="font-medium">Product Discounts (MRP vs Selling Price)</span>
                  <span className="font-bold">-{formatINR(activeInvoice?.summary.productDiscount ?? 0)}</span>
                </div>
              )}
              {(activeInvoice?.summary.couponDiscount ?? 0) > 0 && (
                <div className="flex justify-between items-center text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 -mx-4 px-4 py-2 rounded-lg">
                  <span className="font-bold">
                    Coupon Discount{activeInvoice?.summary.couponCode ? ` (${activeInvoice.summary.couponCode})` : ''}
                  </span>
                  <span className="font-bold">-{formatINR(activeInvoice?.summary.couponDiscount ?? 0)}</span>
                </div>
              )}
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground font-medium">Delivery Charges</span>
                <span className="font-semibold text-base">
                  {(activeInvoice?.summary.deliveryCharge ?? 0) > 0
                    ? formatINR(activeInvoice!.summary.deliveryCharge)
                    : 'FREE (₹0)'}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground font-medium">Taxable Amount</span>
                <span className="font-semibold text-base">{formatINR(activeInvoice?.summary.taxableAmount ?? 0)}</span>
              </div>
              {activeInvoice?.summary.taxMode === 'INTRA_STATE' ? (
                <>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-medium">
                      CGST{activeInvoice.summary.effectiveTaxPercent ? ` (${Number((activeInvoice.summary.effectiveTaxPercent / 2).toFixed(2))}%)` : ''}
                    </span>
                    <span className="font-semibold text-base">{formatINR(activeInvoice.summary.cgstAmount)}</span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-medium">
                      SGST{activeInvoice.summary.effectiveTaxPercent ? ` (${Number((activeInvoice.summary.effectiveTaxPercent / 2).toFixed(2))}%)` : ''}
                    </span>
                    <span className="font-semibold text-base">{formatINR(activeInvoice.summary.sgstAmount)}</span>
                  </div>
                </>
              ) : activeInvoice?.summary.taxMode === 'INTER_STATE' ? (
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground font-medium">
                    IGST{activeInvoice.summary.effectiveTaxPercent ? ` (${activeInvoice.summary.effectiveTaxPercent}%)` : ''}
                  </span>
                  <span className="font-semibold text-base">{formatINR(activeInvoice.summary.igstAmount)}</span>
                </div>
              ) : (
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground font-medium">Taxes (GST)</span>
                  <span className="font-semibold text-base">{formatINR(activeInvoice?.summary.totalTax ?? order.gstAmount ?? 0)}</span>
                </div>
              )}
              <hr className="border-border border-dashed my-3" />
              <div className="flex justify-between items-center">
                <span className="font-black text-xl tracking-tight">Grand Total</span>
                <span className="font-black text-3xl text-blue-600 dark:text-blue-400">{formatINR(order.totalAmount)}</span>
              </div>
              <div className="flex justify-between items-center text-xs pt-2 text-muted-foreground">
                <span>Amount Paid: <strong className="text-foreground">{formatINR(activeInvoice?.summary.amountPaid ?? 0)}</strong></span>
                <span>Balance Due: <strong className={activeInvoice?.summary.balanceDue ? 'text-orange-600' : 'text-foreground'}>{formatINR(activeInvoice?.summary.balanceDue ?? 0)}</strong></span>
              </div>
            </div>
          </div>

          {/* Section 6: Invoice */}
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-black tracking-tight flex items-center gap-2">
                <FaFileInvoice className="text-blue-600" /> Invoice ({activeInvoice?.invoiceTitle || 'INVOICE'})
              </h3>
              {activeInvoice?.invoiceNumber && (
                <span className="font-mono text-xs font-bold px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                  {activeInvoice.invoiceNumber}
                </span>
              )}
            </div>

            {loadingInvoiceMeta ? (
              <div className="p-6 rounded-2xl bg-slate-50 dark:bg-zinc-800/50 border border-border text-center text-sm text-muted-foreground">
                Loading invoice details...
              </div>
            ) : activeInvoice?.invoiceNumber ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 bg-slate-50 dark:bg-zinc-800/50 rounded-2xl border border-border">
                <div>
                  <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1">
                    Assigned Invoice Number
                  </p>
                  <p className="font-mono font-black text-lg text-foreground">{activeInvoice.invoiceNumber}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Issued Date:{' '}
                    {activeInvoice.invoiceDate
                      ? new Date(activeInvoice.invoiceDate).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })
                      : 'Not Available'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePreviewInvoice}
                    className="inline-flex items-center gap-1.5 border border-border bg-background hover:bg-muted px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                  >
                    <FaEye size={13} /> View Invoice
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintInvoice}
                    className="inline-flex items-center gap-1.5 border border-border bg-background hover:bg-muted px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-colors cursor-pointer"
                  >
                    <FaPrint size={13} /> Print Invoice
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadInvoicePdf}
                    disabled={downloadingPdf}
                    className="inline-flex items-center gap-1.5 bg-blue-600 text-white hover:bg-blue-700 px-5 py-2.5 rounded-xl font-bold text-xs sm:text-sm shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {downloadingPdf ? <FaSpinner size={13} className="animate-spin" /> : <FaDownload size={13} />}
                    {downloadingPdf ? 'Generating...' : 'Download Invoice PDF'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 bg-slate-50 dark:bg-zinc-800/50 rounded-2xl border border-border border-dashed flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-foreground">No Invoice Assigned Yet</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Generate a sequential EMI Store invoice safely using this order&apos;s saved information.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateInvoice}
                  disabled={generatingInvoice}
                  className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-sm transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {generatingInvoice ? <FaSpinner size={13} className="animate-spin" /> : <FaFileInvoice size={13} />}
                  {generatingInvoice ? 'Generating...' : 'Generate Invoice'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* SIDEBAR (30-35%) */}
        <div className="lg:col-span-1 space-y-6">

          {/* Delivery Dispatch & Assignment Panel */}
          {order.orderStatus !== 'DELIVERED' && order.orderStatus !== 'CANCELLED' && order.deliveryType === 'HYPERLOCAL' && (
            <div className="bg-emerald-50 dark:bg-emerald-950/20 p-6 rounded-3xl border border-emerald-200 dark:border-emerald-900/50 shadow-sm space-y-4">
              <h4 className="text-base font-black text-emerald-800 dark:text-emerald-400 flex items-center gap-2">
                <FaMotorcycle /> {order.deliveryPartnerInfo ? 'Reassign Delivery Partner' : 'Assign Delivery Partner'}
              </h4>
              <p className="text-xs text-muted-foreground font-medium leading-relaxed">
                Assigning a partner routes the road polyline, seeds Redis, and broadcasts live assignment to customer over WebSocket. Auto-dispatch finds the nearest rider via live GPS heartbeat.
              </p>

              <button
                type="button"
                onClick={handleAutoDispatch}
                disabled={autoDispatching || assigning}
                className="w-full flex items-center justify-center gap-2 bg-[#FC8019] hover:bg-[#e67312] text-white font-bold py-3 rounded-xl transition-colors disabled:opacity-50 shadow-sm text-sm"
              >
                <FaBolt size={13} />
                {autoDispatching ? 'Finding Nearest Rider...' : 'Auto-Dispatch Nearest Rider'}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-emerald-200 dark:border-emerald-800/60" />
                <span className="mx-3 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                  Or Assign Partner Manually
                </span>
                <div className="flex-grow border-t border-emerald-200 dark:border-emerald-800/60" />
              </div>

              {(() => {
                const selectableList = activePartners.length > 0
                  ? activePartners.map((p) => ({
                      id: p.id,
                      name: p.name,
                      vehicleNo: p.vehicleNo,
                      available: p.isActive,
                      login: p.loginUsername || p.email,
                    }))
                  : deliveryAgents.map((a) => ({
                      id: a.id,
                      name: a.name,
                      vehicleNo: a.vehicleNo,
                      available: a.isAvailable,
                      login: a.phone ? `${a.phone}@rider.emistore.in` : undefined,
                    }))
                const selectedItem = selectableList.find((item) => item.id === selectedAgentId)

                return (
                  <div className="space-y-3">
                    <Select value={selectedAgentId} onValueChange={(val) => setSelectedAgentId(val || '')}>
                      <SelectTrigger className="w-full !bg-white dark:!bg-zinc-900 border-emerald-200 dark:border-emerald-800 rounded-xl px-4 h-12 text-sm font-bold shadow-sm focus:ring-emerald-500">
                        {selectedItem ? (
                          <span>{selectedItem.name} ({selectedItem.vehicleNo})</span>
                        ) : (
                          <span className="text-muted-foreground">Select Delivery Partner...</span>
                        )}
                      </SelectTrigger>
                      <SelectContent>
                        {selectableList.map((item) => (
                          <SelectItem key={item.id} value={item.id} className="font-medium">
                            {item.name} ({item.vehicleNo}){item.available ? '' : ' — Inactive'}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>

                    <button
                      type="button"
                      onClick={handleAssignAgent}
                      disabled={!selectedAgentId || assigning || autoDispatching}
                      className="w-full bg-emerald-600 text-white font-bold py-3 rounded-xl hover:bg-emerald-700 transition-colors disabled:opacity-50 shadow-sm text-sm"
                    >
                      {assigning ? 'Assigning...' : 'Assign Delivery Partner'}
                    </button>
                  </div>
                )
              })()}

              {order.deliveryPartnerInfo && (
                <div className="pt-2 border-t border-emerald-200 dark:border-emerald-800/60 space-y-2">
                  <button
                    type="button"
                    onClick={toggleContinuousSimulation}
                    className={`w-full flex items-center justify-center gap-2 font-bold py-2.5 rounded-xl transition-colors text-xs border shadow-2xs ${
                      isSimulatingLive
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800 animate-pulse'
                        : 'bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-800 dark:text-emerald-300 border-emerald-300/60 dark:border-emerald-800/60'
                    }`}
                  >
                    <FaLocationCrosshairs size={13} />
                    {isSimulatingLive ? 'Stop Continuous Movement' : 'Start Continuous Live Movement (Loop)'}
                  </button>

                  <button
                    type="button"
                    onClick={handleSimulateGps}
                    disabled={simulatingGps || isSimulatingLive}
                    className="w-full flex items-center justify-center gap-2 bg-background hover:bg-muted text-muted-foreground font-bold py-2 rounded-xl transition-colors disabled:opacity-50 text-[11px] border border-border"
                  >
                    <FaBolt size={11} />
                    {simulatingGps ? 'Broadcasting Ping...' : 'Send Single GPS Ping'}
                  </button>

                  <p className="text-[10px] text-muted-foreground text-center font-medium">
                    {isSimulatingLive
                      ? 'Broadcasting live coordinates every 2.5s continuously...'
                      : 'Test live marker gliding on customer map without needing a rider app'}
                  </p>
                </div>
              )}

              {dispatchMessage && (
                <div
                  className={`rounded-xl px-3.5 py-2.5 text-xs font-bold ${
                    dispatchMessage.type === 'success'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-destructive/10 text-destructive'
                  }`}
                >
                  {dispatchMessage.text}
                </div>
              )}
            </div>
          )}

          {/* Shiprocket Courier Dispatch & Tracking Panel (STANDARD Delivery) */}
          {order.deliveryType === 'STANDARD' && order.orderStatus !== 'PAYMENT_FAILED' && (
            <div className="bg-gradient-to-br from-blue-50/80 to-white dark:from-zinc-900 dark:to-zinc-900 p-5 sm:p-6 rounded-3xl border border-blue-200/80 dark:border-border shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-black tracking-tight text-foreground flex items-center gap-2 whitespace-nowrap">
                  <span className="grid size-7 place-items-center rounded-xl bg-blue-500/10 text-blue-600 dark:bg-zinc-800 dark:text-zinc-100 shrink-0">
                    <FaTruckFast size={13} />
                  </span>
                  <span>Shiprocket Courier</span>
                </h4>
                {order.trackingId ? (
                  <span className="whitespace-nowrap shrink-0 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                    Dispatched
                  </span>
                ) : (
                  <span className="whitespace-nowrap shrink-0 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    Ready to Dispatch
                  </span>
                )}
              </div>

              {/* State A: Order NOT yet dispatched with courier (No trackingId) */}
              {!order.trackingId ? (
                (order.orderStatus === 'PLACED' ||
                  order.orderStatus === 'CONFIRMED' ||
                  order.orderStatus === 'PACKED') ? (
                  <div className="space-y-3.5">
                    {order.paymentMethod !== 'COD' && order.paymentStatus !== 'SUCCESS' && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                        Payment status is {order.paymentStatus}. Confirm payment is SUCCESS before shipping.
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground font-medium leading-relaxed">
                      Dispatch package with Shiprocket. Check real-time serviceability and rates for pincode{' '}
                      <span className="font-mono font-bold text-foreground">{order.address?.pincode || 'N/A'}</span>.
                    </p>

                    {/* Dimensions & Weight Inputs (2x2 grid for sidebar readability) */}
                    <div className="bg-white dark:bg-zinc-950/60 rounded-2xl p-4 border border-blue-100 dark:border-zinc-800 space-y-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <FaRulerCombined size={11} className="text-blue-500 dark:text-zinc-400 shrink-0" />
                        <span>Package Dimensions &amp; Weight</span>
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        {[
                          { label: 'Length', unit: 'cm', value: lengthCm, setter: setLengthCm, min: '1', step: '1' },
                          { label: 'Breadth', unit: 'cm', value: breadthCm, setter: setBreadthCm, min: '1', step: '1' },
                          { label: 'Height', unit: 'cm', value: heightCm, setter: setHeightCm, min: '1', step: '1' },
                          { label: 'Weight', unit: 'kg', value: weightKg, setter: setWeightKg, min: '0.1', step: '0.1' },
                        ].map((field) => (
                          <div key={field.label}>
                            <label className="block text-[11px] font-bold text-muted-foreground whitespace-nowrap">
                              {field.label}
                            </label>
                            <div className="relative mt-1">
                              <input
                                type="number"
                                inputMode="decimal"
                                min={field.min}
                                step={field.step}
                                value={field.value}
                                onChange={(e) => field.setter(e.target.value)}
                                className="w-full pl-3 pr-9 py-2 rounded-xl border border-border bg-background text-sm font-mono font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              />
                              <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted-foreground">
                                {field.unit}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Check Rates Button */}
                    <button
                      type="button"
                      onClick={handleCheckCourierRates}
                      disabled={checkingRates || dispatchingCourier}
                      className="w-full flex items-center justify-center gap-2 bg-white hover:bg-blue-50/70 text-foreground border border-blue-200 dark:bg-zinc-800 dark:hover:bg-zinc-700/80 dark:border-zinc-700 font-bold py-2.5 rounded-xl transition-colors text-xs shadow-2xs disabled:opacity-50"
                    >
                      <FaRotate size={11} className={checkingRates ? 'animate-spin text-blue-500' : ''} />
                      {checkingRates ? 'Checking Courier Rates...' : 'Check Courier Rates'}
                    </button>

                    {/* Available Rates Picker */}
                    {ratesChecked && courierRates.length > 0 && (
                      <div className="bg-white dark:bg-zinc-950/60 rounded-2xl p-4 border border-blue-100 dark:border-zinc-800 space-y-2.5 max-h-60 overflow-y-auto">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                          Select Preferred Courier Partner
                        </p>
                        <div className="space-y-2">
                          {courierRates.map((c: any) => {
                            const cId = c.courierCompanyId ?? c.courier_company_id ?? c.id
                            const isSelected = String(selectedCourierId) === String(cId)
                            const rateAmount = c.rate ?? c.freight_charge ?? 0
                            const days = c.estimatedDeliveryDays ?? c.etd ?? '2-4 days'
                            const name = c.courierName ?? c.courier_name ?? 'Courier Partner'

                            return (
                              <label
                                key={cId}
                                onClick={() => setSelectedCourierId(cId)}
                                className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                                  isSelected
                                    ? 'bg-blue-500/10 border-blue-500/60 ring-1 ring-blue-500 dark:bg-zinc-800 dark:border-zinc-400 dark:ring-zinc-400'
                                    : 'bg-background hover:bg-muted border-border'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="radio"
                                    name="courierSelection"
                                    checked={isSelected}
                                    onChange={() => setSelectedCourierId(cId)}
                                    className="accent-blue-600 dark:accent-white size-3.5 shrink-0"
                                  />
                                  <div className="min-w-0">
                                    <p className="font-bold text-foreground truncate">{name}</p>
                                    <p className="text-[10px] text-muted-foreground font-mono">ETD: {days}</p>
                                  </div>
                                </div>
                                <span className="font-black text-foreground shrink-0 ml-2">
                                  {formatINR(Number(rateAmount))}
                                </span>
                              </label>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {/* Primary Ship with Shiprocket Button */}
                    <button
                      type="button"
                      onClick={handleDispatchCourier}
                      disabled={dispatchingCourier || checkingRates}
                      className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold py-3 rounded-xl transition-colors shadow-sm text-sm disabled:opacity-50"
                    >
                      <FaTruckFast size={14} />
                      {dispatchingCourier ? 'Dispatching with Shiprocket...' : 'Ship with Shiprocket'}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Shipment can be dispatched when status is Confirmed or Packed.
                  </p>
                )
              ) : (
                /* State B: Order DISPATCHED (trackingId / AWB exists) */
                <div className="space-y-4">
                  {/* Courier Partner & AWB Card */}
                  <div className="bg-white dark:bg-zinc-950/60 rounded-2xl p-4 border border-blue-100 dark:border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Courier Partner
                      </span>
                      <span className="text-xs font-bold text-foreground text-right">
                        {order.courierPartner || 'Shiprocket Standard'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/50">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">AWB Code</p>
                        <p className="font-mono font-bold text-sm text-foreground select-all truncate">{order.trackingId}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyAwb(order.trackingId!)}
                        className="p-1.5 rounded-lg border border-border bg-background hover:bg-muted text-muted-foreground text-xs font-bold flex items-center gap-1 transition-colors shrink-0"
                        title="Copy AWB code"
                      >
                        <FaCopy size={12} />
                        {copiedAwb && <span className="text-[10px] text-emerald-600 dark:text-emerald-400">Copied</span>}
                      </button>
                    </div>

                    {(order.shiprocketStatus || adminCourierTracking?.shiprocketStatus) && (
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/50">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          Shiprocket Status
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:bg-zinc-800 dark:text-zinc-200">
                          {order.shiprocketStatus || adminCourierTracking?.shiprocketStatus}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Action Buttons: Label & External Tracking */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={handleDownloadShippingLabel}
                      disabled={generatingLabel}
                      className="w-full flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold py-2.5 rounded-xl transition-colors shadow-xs text-xs disabled:opacity-50"
                    >
                      <FaDownload size={11} />
                      {generatingLabel
                        ? 'Fetching Label...'
                        : order.shippingLabelUrl
                          ? 'Download Shipping Label'
                          : 'Generate & Download Label'}
                    </button>

                    {order.courierTrackingUrl && (
                      <a
                        href={order.courierTrackingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full flex items-center justify-center gap-2 bg-background hover:bg-muted text-foreground border border-border font-bold py-2.5 rounded-xl transition-colors text-xs"
                      >
                        <span>Track on Courier Portal</span>
                        <FaArrowUpRightFromSquare size={11} />
                      </a>
                    )}
                  </div>

                  {/* Refresh Courier Tracking & Live Scans */}
                  <div className="pt-2 border-t border-blue-200/70 dark:border-zinc-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                        <FaTruckFast size={12} className="text-blue-500 dark:text-zinc-300" /> Live Scans
                      </span>
                      <button
                        type="button"
                        onClick={handleRefreshCourierTracking}
                        disabled={refreshingCourierTracking}
                        className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-zinc-200 hover:underline disabled:opacity-50"
                      >
                        <FaRotate size={11} className={refreshingCourierTracking ? 'animate-spin' : ''} />
                        {refreshingCourierTracking ? 'Syncing...' : 'Refresh Scans'}
                      </button>
                    </div>

                    {adminCourierTracking?.scans && adminCourierTracking.scans.length > 0 ? (
                      <div className="bg-white dark:bg-zinc-950/60 rounded-2xl p-3 border border-blue-100 dark:border-zinc-800 space-y-2.5 max-h-48 overflow-y-auto">
                        {adminCourierTracking.scans.map((scan, idx) => (
                          <div key={idx} className="text-xs border-b border-border/40 pb-2 last:border-0 last:pb-0">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold text-foreground line-clamp-1">
                                {scan.activity || scan.status || 'Scan update'}
                              </span>
                              {scan.date && (
                                <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                                  {new Date(scan.date).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                                </span>
                              )}
                            </div>
                            {scan.location && (
                              <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                                <FaMapPin size={9} className="text-blue-500 dark:text-zinc-400" /> {scan.location}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted-foreground text-center font-medium bg-white/70 dark:bg-zinc-950/40 py-2.5 px-3 rounded-xl border border-border/50">
                        Click &quot;Refresh Scans&quot; to sync live tracking activities from Shiprocket.
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Feedback Notifications */}
              {courierError && (
                <div className="rounded-xl px-3.5 py-2.5 text-xs font-bold bg-destructive/10 text-destructive border border-destructive/20">
                  {courierError}
                </div>
              )}
              {courierSuccess && (
                <div className="rounded-xl px-3.5 py-2.5 text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                  {courierSuccess}
                </div>
              )}
            </div>
          )}

          {/* Section 1: Customer Information */}
          <div id="customer-info-section" className="bg-white dark:bg-zinc-900 border border-border p-6 rounded-3xl shadow-sm">
            <h4 className="font-black text-base tracking-tight flex items-center gap-2 mb-5">
              <FaUser className="text-blue-600" /> Customer Information
            </h4>
            <div className="space-y-3.5 text-sm">
              <div className="bg-slate-50 dark:bg-zinc-800/80 p-3.5 rounded-2xl">
                <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-1">Customer Full Name</p>
                <p className="font-black text-base text-foreground break-words">
                  {activeInvoice?.customer.fullName || 'Not Available'}
                </p>
              </div>

              <div className="bg-slate-50 dark:bg-zinc-800/80 p-3.5 rounded-2xl flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-1">Mobile Number</p>
                  {activeInvoice?.customer.mobile ? (
                    <a
                      href={`tel:${activeInvoice.customer.mobile}`}
                      className="inline-flex items-center gap-1.5 font-mono font-bold text-blue-600 dark:text-blue-400 hover:underline break-all"
                    >
                      <FaPhone size={11} />
                      <span>{activeInvoice.customer.mobile}</span>
                    </a>
                  ) : (
                    <p className="font-semibold text-muted-foreground">Not Available</p>
                  )}
                </div>
                {activeInvoice?.customer.mobile && (
                  <button
                    type="button"
                    onClick={() => handleCopyValue('mobile', activeInvoice.customer.mobile)}
                    className="shrink-0 p-2 rounded-lg hover:bg-background text-muted-foreground hover:text-foreground transition-colors"
                    title="Copy mobile number"
                  >
                    {copiedContactField === 'mobile' ? <FaCircleCheck size={13} className="text-emerald-600" /> : <FaCopy size={12} />}
                  </button>
                )}
              </div>

              <div className="bg-slate-50 dark:bg-zinc-800/80 p-3.5 rounded-2xl flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider mb-1">Email Address</p>
                  {activeInvoice?.customer.email ? (
                    <a
                      href={`mailto:${activeInvoice.customer.email}`}
                      className="inline-flex items-center gap-1.5 font-semibold text-blue-600 dark:text-blue-400 hover:underline break-all"
                    >
                      <FaEnvelope size={11} className="shrink-0" />
                      <span>{activeInvoice.customer.email}</span>
                    </a>
                  ) : (
                    <p className="font-semibold text-muted-foreground">Not Available</p>
                  )}
                </div>
                {activeInvoice?.customer.email && (
                  <button
                    type="button"
                    onClick={() => handleCopyValue('email', activeInvoice.customer.email)}
                    className="shrink-0 p-2 rounded-lg hover:bg-background text-muted-foreground hover:text-foreground transition-colors"
                    title="Copy email address"
                  >
                    {copiedContactField === 'email' ? <FaCircleCheck size={13} className="text-emerald-600" /> : <FaCopy size={12} />}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1 text-xs">
                <div className="bg-slate-50 dark:bg-zinc-800/80 p-3 rounded-xl">
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">Order ID</p>
                  <p className="font-mono font-bold text-foreground mt-0.5 break-all">{order.orderNumber}</p>
                </div>
                <div className="bg-slate-50 dark:bg-zinc-800/80 p-3 rounded-xl">
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">Order Status</p>
                  <p className="font-bold text-foreground mt-0.5">{order.orderStatus.replace(/_/g, ' ')}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Payment Info */}
          <div className="bg-white dark:bg-zinc-900 border border-border p-6 rounded-3xl shadow-sm">
            <h4 className="font-black text-base tracking-tight flex items-center gap-2 mb-5"><FaWallet className="text-blue-600" /> Payment Information</h4>
            <div className="space-y-4">
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Method</p>
                <p className="font-bold text-sm bg-slate-50 dark:bg-zinc-800 px-3 py-2 rounded-lg">
                  {order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Online Payment (Pine Labs)'}
                </p>
              </div>
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Payment Status</p>
                {(() => {
                  const pBadge = getAdminPaymentStatusBadge(order.paymentStatus)
                  return (
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black tracking-wide ${pBadge.className}`}>
                      {order.paymentStatus === 'SUCCESS' || order.paymentStatus === 'REFUNDED' ? (
                        <FaCircleCheck />
                      ) : order.paymentStatus === 'FAILED' || order.paymentStatus === 'REFUND_FAILED' ? (
                        <FaTriangleExclamation />
                      ) : (
                        <FaClock />
                      )}
                      {pBadge.label}
                    </span>
                  )
                })()}
              </div>
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">
                  PG Transaction ID
                </p>
                {(() => {
                  const pgTxn = getPgTransactionId(order)
                  return (
                    <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-zinc-800 p-2.5 rounded-lg">
                      <p className="font-mono text-xs break-all font-semibold text-foreground">
                        {pgTxn || 'Not Available'}
                      </p>
                      {pgTxn && (
                        <button
                          type="button"
                          onClick={() => handleCopyValue('pgTransactionId', pgTxn)}
                          className="shrink-0 p-1.5 rounded-md hover:bg-background text-muted-foreground hover:text-foreground transition-colors"
                          title="Copy PG Transaction ID"
                        >
                          {copiedContactField === 'pgTransactionId' ? (
                            <FaCircleCheck size={12} className="text-emerald-600" />
                          ) : (
                            <FaCopy size={11} />
                          )}
                        </button>
                      )}
                    </div>
                  )
                })()}
              </div>

              {(order.refundId || ['REFUND_PENDING', 'REFUNDED', 'REFUND_FAILED'].includes(order.paymentStatus)) && (
                <div className="space-y-3 pt-2 border-t border-border/60">
                  <div>
                    <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">
                      Refund ID
                    </p>
                    <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-zinc-800 p-2.5 rounded-lg">
                      <p className="font-mono text-xs break-all font-semibold text-foreground">
                        {order.refundId || 'Not Assigned Yet'}
                      </p>
                      {order.refundId && (
                        <button
                          type="button"
                          onClick={() => handleCopyValue('refundId', order.refundId!)}
                          className="shrink-0 p-1.5 rounded-md hover:bg-background text-muted-foreground hover:text-foreground transition-colors"
                          title="Copy Refund ID"
                        >
                          {copiedContactField === 'refundId' ? (
                            <FaCircleCheck size={12} className="text-emerald-600" />
                          ) : (
                            <FaCopy size={11} />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {order.refundAmount != null && (
                    <div className="flex items-center justify-between text-xs bg-slate-50 dark:bg-zinc-800 px-3 py-2 rounded-lg">
                      <span className="font-bold text-muted-foreground uppercase">Refund Amount</span>
                      <span className="font-black text-foreground">{formatINR(order.refundAmount)}</span>
                    </div>
                  )}

                  {order.refundedAt && (
                    <div className="flex items-center justify-between text-xs bg-slate-50 dark:bg-zinc-800 px-3 py-2 rounded-lg">
                      <span className="font-bold text-muted-foreground uppercase">Refunded At</span>
                      <span className="font-semibold text-foreground">
                        {new Date(order.refundedAt).toLocaleString('en-IN')}
                      </span>
                    </div>
                  )}

                  {order.paymentStatus === 'REFUND_PENDING' && (
                    <button
                      type="button"
                      onClick={handleSyncRefund}
                      disabled={refundActionLoading !== null}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold py-2.5 text-xs transition-colors disabled:opacity-50"
                    >
                      <FaRotate size={11} className={refundActionLoading === 'sync' ? 'animate-spin' : ''} />
                      {refundActionLoading === 'sync' ? 'Syncing Refund Status...' : 'Sync Refund Status'}
                    </button>
                  )}

                  {order.paymentStatus === 'REFUND_FAILED' && (
                    <button
                      type="button"
                      onClick={handleRetryRefund}
                      disabled={refundActionLoading !== null}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold py-2.5 text-xs transition-colors disabled:opacity-50"
                    >
                      <FaRotate size={11} className={refundActionLoading === 'retry' ? 'animate-spin' : ''} />
                      {refundActionLoading === 'retry' ? 'Retrying Refund...' : 'Retry Refund'}
                    </button>
                  )}

                  {refundNotice && (
                    <div
                      className={`rounded-xl px-3 py-2 text-xs font-bold ${
                        refundNotice.type === 'success'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-destructive/10 text-destructive'
                      }`}
                    >
                      {refundNotice.text}
                    </div>
                  )}
                </div>
              )}

              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Payment Date</p>
                <p className="text-sm font-semibold bg-slate-50 dark:bg-zinc-800 px-3 py-2 rounded-lg">
                  {order.paidAt ? new Date(order.paidAt).toLocaleString('en-IN') : 'Not Available'}
                </p>
              </div>
            </div>
          </div>

          {/* Delivery Details */}
          <div className="bg-white dark:bg-zinc-900 border border-border p-6 rounded-3xl shadow-sm">
            <h4 className="font-black text-base tracking-tight flex items-center gap-2 mb-6">
              {order.deliveryType === 'STANDARD' ? <FaTruck className="text-blue-500" /> : <FaMotorcycle className="text-emerald-500" />}
              Delivery Details
            </h4>

            {order.deliveryType === 'STANDARD' ? (
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Courier Partner</p>
                  <p className="font-bold text-sm bg-slate-50 dark:bg-zinc-800 px-3 py-2 rounded-lg">{order.courierPartner || 'Not assigned yet'}</p>
                </div>
                {order.trackingId && (
                  <div>
                    <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">AWB / Tracking ID</p>
                    <div className="flex items-center gap-2">
                      <a
                        href={order.courierTrackingUrl || `https://www.google.com/search?q=track+${order.trackingId}+${order.courierPartner || ''}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 font-mono text-sm text-blue-600 dark:text-blue-400 hover:underline bg-blue-50 dark:bg-blue-900/20 px-3 py-2 rounded-lg font-bold"
                      >
                        <span>{order.trackingId}</span>
                        <FaArrowUpRightFromSquare size={11} />
                      </a>
                    </div>
                  </div>
                )}
                {order.shiprocketStatus && (
                  <div>
                    <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Shiprocket Status</p>
                    <span className="inline-block text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                      {order.shiprocketStatus}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div>
                <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-1.5">Assigned Partner</p>
                {order.deliveryPartnerInfo ? (
                  <div className="bg-slate-50 dark:bg-zinc-800 p-4 rounded-xl border border-border">
                    <p className="font-bold text-base">{order.deliveryPartnerInfo.name}</p>
                    <p className="text-sm text-muted-foreground mt-1 font-mono font-medium">{order.deliveryPartnerInfo.phone}</p>
                    <div className="mt-3 inline-block px-2.5 py-1 bg-white dark:bg-zinc-900 rounded-lg text-xs font-bold shadow-sm border border-border">
                      🚗 {order.deliveryPartnerInfo.vehicleNo}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm font-bold text-amber-600 bg-amber-50 dark:bg-amber-900/20 px-3 py-2 rounded-lg border border-amber-100 dark:border-amber-900/40">Pending Assignment</p>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Complete Delivery Address */}
          <div className="bg-white dark:bg-zinc-900 border border-border p-6 rounded-3xl shadow-sm">
            <h4 className="font-black text-base tracking-tight flex items-center gap-2 mb-5">
              <FaMapPin className="text-rose-500" /> Delivery Address
            </h4>
            <div className="bg-slate-50 dark:bg-zinc-800/80 p-4 rounded-2xl space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-black text-xs uppercase tracking-wider px-2.5 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-border">
                  {activeInvoice?.shippingAddress.label || order.address?.label || 'Address'}
                </span>
              </div>

              <div>
                <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Complete Delivery Address</p>
                <p className="font-semibold text-foreground mt-0.5 leading-relaxed break-words">
                  {activeInvoice ? (formatCompleteAddress(activeInvoice.shippingAddress) || 'Not Available') : (order.address?.addressLine || 'Not Available')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-border/60 text-xs">
                <div>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">House / Flat No.</p>
                  <p className="font-semibold text-foreground mt-0.5 break-words">
                    {activeInvoice?.shippingAddress.houseNumber || 'Not Available'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">Street / Area</p>
                  <p className="font-semibold text-foreground mt-0.5 break-words">
                    {activeInvoice?.shippingAddress.streetArea || 'Not Available'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">City</p>
                  <p className="font-semibold text-foreground mt-0.5">
                    {activeInvoice?.shippingAddress.city || order.address?.city || 'Not Available'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">State</p>
                  <p className="font-semibold text-foreground mt-0.5">
                    {activeInvoice?.shippingAddress.state || order.address?.state || 'Not Available'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">PIN Code</p>
                  <p className="font-mono font-bold text-foreground mt-0.5">
                    {activeInvoice?.shippingAddress.pincode || order.address?.pincode || 'Not Available'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase">Landmark</p>
                  <p className="font-semibold text-foreground mt-0.5 break-words">
                    {activeInvoice?.shippingAddress.landmark || 'Not Available'}
                  </p>
                </div>
              </div>

              {activeInvoice && !isSameBillingAsShipping(activeInvoice.shippingAddress, activeInvoice.billingAddress) && (
                <div className="pt-2.5 border-t border-border/60">
                  <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">Billing Address</p>
                  <p className="text-xs font-semibold text-foreground mt-0.5 break-words">
                    {formatCompleteAddress(activeInvoice.billingAddress)}
                  </p>
                </div>
              )}
            </div>
          </div>

        </div>
      </div>

      {/* Off-screen Printable Sheet for instant Print */}
      {activeInvoice && (
        <div className="hidden" aria-hidden="true">
          <InvoiceDocumentSheet invoice={activeInvoice} />
        </div>
      )}

      {/* Interactive A4 Preview Modal */}
      <InvoicePreviewModal
        open={showInvoicePreview}
        onClose={() => setShowInvoicePreview(false)}
        invoice={activeInvoice}
      />

      {/* Admin Cancel Confirmation Dialog */}
      <Dialog open={showCancelDialog} onOpenChange={setShowCancelDialog}>
        <DialogContent className="sm:max-w-md p-6 rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-foreground">
              Cancel Order #{order.orderNumber}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground font-medium">
              Review the financial and inventory impact before cancelling this order.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {order.paymentStatus === 'SUCCESS' ? (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs sm:text-sm space-y-1.5">
                <p className="font-black text-amber-800 dark:text-amber-300">
                  Paid Order — Automatic Pine Labs Refund
                </p>
                <p className="text-foreground font-medium leading-relaxed">
                  Cancelling this paid order will trigger an automatic refund of{' '}
                  <strong>{formatINR(order.totalAmount)}</strong> via Pine Labs and restock inventory.
                </p>
              </div>
            ) : (
              <div className="rounded-2xl border border-border bg-muted/40 p-4 text-xs sm:text-sm space-y-1">
                <p className="font-bold text-foreground">
                  Unpaid Order ({order.paymentStatus})
                </p>
                <p className="text-muted-foreground leading-relaxed">
                  Cancelling this order will close it immediately and release any reserved inventory.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Admin Remarks (Optional)
              </label>
              <input
                type="text"
                value={cancelRemarks}
                onChange={(e) => setCancelRemarks(e.target.value)}
                placeholder="Reason for cancelling order..."
                className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-medium outline-none focus:border-primary"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowCancelDialog(false)}
                disabled={updatingStatus}
                className="flex-1 rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-bold text-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                Keep Order
              </button>
              <button
                type="button"
                onClick={handleConfirmAdminCancel}
                disabled={updatingStatus}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-destructive hover:bg-destructive/90 px-4 py-2.5 text-sm font-bold text-white transition-colors disabled:opacity-50"
              >
                {updatingStatus ? (
                  <>
                    <FaSpinner size={12} className="animate-spin" /> Cancelling...
                  </>
                ) : order.paymentStatus === 'SUCCESS' ? (
                  'Cancel & Trigger Refund'
                ) : (
                  'Confirm Cancel'
                )}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
