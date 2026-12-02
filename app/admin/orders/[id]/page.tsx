'use client'

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import Cookies from 'js-cookie'
import { apiClient, formatINR } from '@/lib/apiClient'
import { useAdminSettings } from '@/lib/admin-settings-context'
import type {
  OrderResponseDTO,
  DeliveryPartnerDTO,
  DeliveryAgentResponseDTO,
  TrackingEventDTO,
  CourierRateOptionDTO,
  CourierServiceabilityResponseDTO,
  CourierTrackingResponseDTO,
  CourierDispatchRequestDTO,
  ShiprocketDispatchResponseDTO,
  CourierScanActivityDTO,
} from '@/lib/types'
import {
  buildSellerDetails,
  formatCompleteAddress,
  isSameBillingAsShipping,
  mapBackendInvoiceToResolved,
  resolveOrderInvoiceData,
  type ResolvedOrderInvoiceData,
} from '@/lib/invoiceCalculator'
import { downloadInvoicePdf } from '@/lib/invoicePdf'
import { InvoicePreviewModal, InvoiceDocumentSheet, printInvoiceSheet } from '@/components/orders/invoice-preview-modal'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { getAdminPaymentStatusBadge, getCustomerOrderStatusBadge, getPgTransactionId } from '@/lib/orderStatusDisplay'
import TrackingTimeline from '@/components/ui/order-history'
import { HyperlocalTracker } from '@/components/order/HyperlocalTracker'
import { ClipboardCheck, Package, Ship, Bike, Home, SlidersHorizontal, History } from 'lucide-react'
import { fetchRoadRoute, calculateBearing } from '@/lib/googleMapsConfig'
import {
  FaChevronLeft,
  FaClock,
  FaTruck,
  FaMotorcycle,
  FaWallet,
  FaMapPin,
  FaFileInvoice,
  FaCircleCheck,
  FaTriangleExclamation,
  FaBox,
  FaBolt,
  FaLocationCrosshairs,
  FaArrowUpRightFromSquare,
  FaRotate,
  FaRulerCombined,
  FaCopy,
  FaDownload,
  FaTruckFast,
  FaUser,
  FaPhone,
  FaEnvelope,
  FaPrint,
  FaEye,
  FaSpinner,
  FaStar,
  FaShieldHalved,
} from 'react-icons/fa6'

const formatCourierRate = (value: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(value)

const statusOrder = ['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']

export default function AdminOrderDetailsPage() {
  const { id } = useParams() as { id: string }
  const router = useRouter()
  const { hyperlocalEnabled } = useAdminSettings()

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

  // --- Shiprocket Courier State & Modals ---
  const [lengthCm, setLengthCm] = useState<number | string>(20)
  const [breadthCm, setBreadthCm] = useState<number | string>(12)
  const [heightCm, setHeightCm] = useState<number | string>(8)
  const [weightKg, setWeightKg] = useState<number | string>(0.5)
  const [checkingRates, setCheckingRates] = useState(false)
  const [courierRates, setCourierRates] = useState<CourierRateOptionDTO[]>([])
  const [serviceabilityMeta, setServiceabilityMeta] = useState<CourierServiceabilityResponseDTO | null>(null)
  const [selectedCourierId, setSelectedCourierId] = useState<number | string | null>(null)
  const [ratesChecked, setRatesChecked] = useState(false)
  const [pickupLocation, setPickupLocation] = useState('')
  const [assignAwb, setAssignAwb] = useState(true)
  const [schedulePickup, setSchedulePickup] = useState(true)
  const [generateLabel, setGenerateLabel] = useState(true)
  const [dispatchingCourier, setDispatchingCourier] = useState(false)
  const [generatingLabel, setGeneratingLabel] = useState(false)
  const [refreshingCourierTracking, setRefreshingCourierTracking] = useState(false)
  const [adminCourierTracking, setAdminCourierTracking] = useState<CourierTrackingResponseDTO | null>(null)
  const [courierError, setCourierError] = useState<string | null>(null)
  const [courierSuccess, setCourierSuccess] = useState<string | null>(null)
  const [copiedAwb, setCopiedAwb] = useState(false)

  // Workflow Modals
  const [showRatesModal, setShowRatesModal] = useState(false)
  const [showDispatchModal, setShowDispatchModal] = useState(false)
  const [showTrackingModal, setShowTrackingModal] = useState(false)
  const [showHyperlocalModal, setShowHyperlocalModal] = useState(false)
  const [showAllAuditHistory, setShowAllAuditHistory] = useState(false)

  // --- Resolved Customer Details & Automatic Invoice State ---
  const [resolvedInvoice, setResolvedInvoice] = useState<ResolvedOrderInvoiceData | null>(null)
  const [loadingInvoiceMeta, setLoadingInvoiceMeta] = useState(false)
  const [generatingInvoice, setGeneratingInvoice] = useState(false)
  const [invoiceNotice, setInvoiceNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)
  const [policyNumbers, setPolicyNumbers] = useState<Record<string, string>>({})
  const [savingProtectionItemId, setSavingProtectionItemId] = useState<string | null>(null)
  const [downloadingPdf, setDownloadingPdf] = useState(false)
  const [showInvoicePreview, setShowInvoicePreview] = useState(false)
  const [copiedContactField, setCopiedContactField] = useState<string | null>(null)
  const [showCancelDialog, setShowCancelDialog] = useState(false)
  const [cancelRemarks, setCancelRemarks] = useState('')
  const [refundActionLoading, setRefundActionLoading] = useState<'sync' | 'retry' | null>(null)
  const [refundRetryReason, setRefundRetryReason] = useState('')
  const [refundNotice, setRefundNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    fetchOrder()
    fetchOrderInvoiceMetadata()
  }, [id])

  useEffect(() => {
    if (hyperlocalEnabled) {
      fetchAgentsAndPartners()
    }
  }, [hyperlocalEnabled])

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
      try {
        const res = await apiClient.getAdminOrderInvoice(id)
        const dto = res.data?.data
        if (dto) {
          const mapped = mapBackendInvoiceToResolved(dto, order)
          setResolvedInvoice(mapped)
          if (mapped.invoiceNumber) {
            setOrder((prev) =>
              prev ? { ...prev, invoiceNumber: mapped.invoiceNumber || undefined, invoiceDate: mapped.invoiceDate } : prev
            )
          }
          return
        }
      } catch (err: any) {
        const status = err?.response?.status
        if (status && status !== 404 && status !== 405) {
          throw err
        }
      }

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
    setInvoiceNotice(null)
    try {
      try {
        const res = await apiClient.generateAdminOrderInvoice(order.id)
        const dto = res.data?.data
        if (dto) {
          const mapped = mapBackendInvoiceToResolved(dto, order)
          setResolvedInvoice(mapped)
          if (mapped.invoiceNumber) {
            setOrder((prev) =>
              prev ? { ...prev, invoiceNumber: mapped.invoiceNumber || undefined, invoiceDate: mapped.invoiceDate } : prev
            )
            setInvoiceNotice({
              type: 'success',
              text: `Invoice ${mapped.invoiceNumber} assigned.`,
            })
          }
          return mapped
        }
      } catch (err: any) {
        const status = err?.response?.status
        if (status && status !== 404 && status !== 405) {
          setInvoiceNotice({
            type: 'error',
            text: err?.response?.data?.message || 'Failed to generate invoice from backend.',
          })
          return null
        }
      }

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
      const errJson = await res.json().catch(() => null)
      setInvoiceNotice({
        type: 'error',
        text: errJson?.message || 'Unable to generate invoice. Please retry.',
      })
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
      const reason = refundRetryReason.trim() || undefined
      const res = await apiClient.retryAdminOrderRefund(order.id, reason)
      const updated = (res.data as any)?.data
      if (updated) setOrder(updated)
      else await fetchOrder()
      setRefundRetryReason('')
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
  const volumetricWeightKg = useMemo(() => {
    const l = Math.max(0, Number(lengthCm) || 0)
    const b = Math.max(0, Number(breadthCm) || 0)
    const h = Math.max(0, Number(heightCm) || 0)
    return (l * b * h) / 5000
  }, [lengthCm, breadthCm, heightCm])

  const handleCheckCourierRates = async (openModal = true) => {
    if (!order?.address?.pincode) {
      setCourierError('Delivery address pincode is required to check courier rates.')
      return
    }
    if (openModal) setShowRatesModal(true)
    setCheckingRates(true)
    setCourierError(null)
    setCourierSuccess(null)
    try {
      const effectiveWeight = Number(weightKg) > 0 ? Number(weightKg) : 0.5
      const res = await apiClient.getCourierServiceability(order.address.pincode, false, effectiveWeight)
      const payload = ((res as any)?.data?.data ?? (res as any)?.data ?? res) as
        | CourierServiceabilityResponseDTO
        | CourierRateOptionDTO[]
        | null

      const list: CourierRateOptionDTO[] = Array.isArray((payload as any)?.couriers)
        ? ((payload as any).couriers as CourierRateOptionDTO[])
        : Array.isArray(payload)
          ? payload
          : []

      const metaObj = !Array.isArray(payload) ? (payload as CourierServiceabilityResponseDTO | null) : null
      setServiceabilityMeta(metaObj)
      setCourierRates(list)
      setRatesChecked(true)

      const serviceable = metaObj ? metaObj.serviceable !== false : list.length > 0
      if (!serviceable || list.length === 0) {
        setSelectedCourierId(null)
        setCourierError(
          metaObj?.serviceable === false
            ? `Pincode ${order.address.pincode} is not serviceable for Shiprocket courier.`
            : `No courier service available for pincode ${order.address.pincode}.`
        )
        return
      }

      // Preserve an existing user-selected courierId if still present; otherwise leave null (Auto-select Recommended)
      setSelectedCourierId((prev) => {
        if (
          prev != null &&
          prev !== '' &&
          list.some((c: any) => String(c.courierCompanyId ?? c.courierId ?? c.id) === String(prev))
        ) {
          return prev
        }
        return null
      })
    } catch (err: any) {
      setCourierError(err.response?.data?.message || 'Failed to check courier rates.')
    } finally {
      setCheckingRates(false)
    }
  }

  const handleDispatchCourier = async () => {
    if (!order) return
    const resolvedLength = Number(lengthCm)
    const resolvedBreadth = Number(breadthCm)
    const resolvedHeight = Number(heightCm)
    const resolvedWeight = Number(weightKg)

    if (
      !Number.isFinite(resolvedLength) || resolvedLength < 1 ||
      !Number.isFinite(resolvedBreadth) || resolvedBreadth < 1 ||
      !Number.isFinite(resolvedHeight) || resolvedHeight < 1
    ) {
      setCourierError('Length, breadth, and height must each be at least 1 cm.')
      return
    }
    if (!Number.isFinite(resolvedWeight) || resolvedWeight < 0.1) {
      setCourierError('Package weight must be at least 0.1 kg.')
      return
    }

    setDispatchingCourier(true)
    setCourierError(null)
    setCourierSuccess(null)
    try {
      const normalizedCourierId =
        selectedCourierId != null && selectedCourierId !== ''
          ? (Number.isFinite(Number(selectedCourierId)) ? Number(selectedCourierId) : selectedCourierId)
          : null

      const payload: CourierDispatchRequestDTO = {
        courierId: normalizedCourierId,
        lengthCm: resolvedLength,
        breadthCm: resolvedBreadth,
        heightCm: resolvedHeight,
        weightKg: resolvedWeight,
        assignAwb,
        schedulePickup,
        generateLabel,
        ...(pickupLocation.trim() ? { pickupLocation: pickupLocation.trim() } : {}),
      }

      const res = await apiClient.dispatchCourierOrder(order.id, payload)
      const dispatchData = ((res as any)?.data?.data ?? (res as any)?.data ?? {}) as
        ShiprocketDispatchResponseDTO & Partial<OrderResponseDTO>

      const nextAwb = dispatchData.awbCode ?? dispatchData.trackingId ?? null
      const nextLabel = dispatchData.labelUrl ?? dispatchData.shippingLabelUrl ?? null
      const nextPartner = dispatchData.courierPartner ?? null
      const nextTrackUrl = dispatchData.courierTrackingUrl ?? null

      setOrder((prev) =>
        prev
          ? {
              ...prev,
              trackingId: nextAwb ?? prev.trackingId,
              awbCode: dispatchData.awbCode ?? nextAwb ?? prev.awbCode,
              courierPartner: nextPartner ?? prev.courierPartner,
              shippingLabelUrl: nextLabel ?? prev.shippingLabelUrl,
              labelUrl: dispatchData.labelUrl ?? nextLabel ?? prev.labelUrl,
              courierTrackingUrl: nextTrackUrl ?? prev.courierTrackingUrl,
              shiprocketOrderId: dispatchData.shiprocketOrderId ?? prev.shiprocketOrderId,
              shiprocketShipmentId: dispatchData.shiprocketShipmentId ?? prev.shiprocketShipmentId,
              shiprocketStatus: dispatchData.shiprocketStatus ?? dispatchData.status ?? prev.shiprocketStatus,
              orderStatus:
                (dispatchData.orderStatus as OrderResponseDTO['orderStatus']) ?? prev.orderStatus,
            }
          : prev
      )

      setCourierSuccess(
        nextAwb
          ? `Order dispatched via ${nextPartner || 'Shiprocket'} — AWB: ${nextAwb}`
          : 'Order successfully dispatched with Shiprocket!'
      )
      setShowDispatchModal(false)

      // Sync latest order details while preserving immediate dispatch fields
      try {
        const refreshed = await apiClient.getAdminOrderById(id)
        const serverOrder = refreshed.data?.data
        if (serverOrder) {
          setOrder({
            ...serverOrder,
            trackingId: serverOrder.trackingId ?? serverOrder.awbCode ?? nextAwb,
            awbCode: serverOrder.awbCode ?? serverOrder.trackingId ?? nextAwb,
            courierPartner: serverOrder.courierPartner ?? nextPartner,
            shippingLabelUrl: serverOrder.shippingLabelUrl ?? serverOrder.labelUrl ?? nextLabel,
            labelUrl: serverOrder.labelUrl ?? serverOrder.shippingLabelUrl ?? nextLabel,
            courierTrackingUrl: serverOrder.courierTrackingUrl ?? nextTrackUrl,
          })
        }
      } catch {
        // Already updated state directly from dispatch response
      }
    } catch (err: any) {
      setCourierError(err.response?.data?.message || 'Failed to dispatch via Shiprocket.')
    } finally {
      setDispatchingCourier(false)
    }
  }

  const handleRegenerateShippingLabel = async () => {
    if (!order) return
    setGeneratingLabel(true)
    setCourierError(null)
    try {
      const res = await apiClient.getCourierShippingLabel(order.id)
      const labelData = (res as any)?.data?.data ?? (res as any)?.data
      const labelUrl =
        labelData?.labelUrl ||
        labelData?.shippingLabelUrl ||
        labelData?.label_url ||
        (typeof labelData === 'string' ? labelData : null)

      if (labelUrl) {
        setOrder((prev) =>
          prev ? { ...prev, labelUrl, shippingLabelUrl: labelUrl } : prev
        )
        setCourierSuccess('Shipping label PDF generated and ready to download.')
        window.open(labelUrl, '_blank', 'noopener,noreferrer')
        await fetchOrder()
      } else {
        setCourierError('Shipping label is not ready yet. Please try again shortly.')
      }
    } catch (err: any) {
      setCourierError(err.response?.data?.message || 'Failed to generate shipping label.')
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
        trackingId: raw?.awbCode || raw?.trackingId || raw?.awb_code || order.awbCode || order.trackingId || undefined,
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

  const openTrackingModalAndRefresh = async () => {
    setShowTrackingModal(true)
    if (!adminCourierTracking) {
      await handleRefreshCourierTracking()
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
      alert('Only HYPERLOCAL orders can be assigned to delivery agents.')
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
      setShowHyperlocalModal(false)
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

    const baseStoreLat = 28.5135
    const baseStoreLng = 77.2913
    const destLat = order.address?.lat ?? 28.5856
    const destLng = order.address?.lng ?? 77.4096

    setDispatchMessage({
      type: 'success',
      text: 'Calculating road route for live rider simulation...',
    })

    const roadPoints = await fetchRoadRoute(
      { lat: baseStoreLat, lng: baseStoreLng },
      { lat: destLat, lng: destLng }
    )

    setIsSimulatingLive(true)
    setDispatchMessage({
      type: 'success',
      text: 'Continuous rider movement started along the road!',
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

  const selectedCourierObj = useMemo(() => {
    if (selectedCourierId == null || selectedCourierId === '' || courierRates.length === 0) return null
    return courierRates.find((c: any) => {
      const cId = c.courierCompanyId ?? c.courierId ?? c.id
      return String(cId) === String(selectedCourierId)
    }) as any
  }, [courierRates, selectedCourierId])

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
        <Link href="/admin/orders" className="text-primary hover:underline">
          Return to Orders
        </Link>
      </div>
    )
  }

  // Next Action
  let nextStep: string | null = null
  const currentStatusIdx = statusOrder.indexOf(order.orderStatus)
  if (currentStatusIdx >= 0 && currentStatusIdx < statusOrder.length - 1) {
    nextStep = statusOrder[currentStatusIdx + 1]
    if (order.deliveryType === 'HYPERLOCAL' && nextStep === 'SHIPPED') nextStep = 'OUT_FOR_DELIVERY'
    if (order.deliveryType !== 'HYPERLOCAL' && nextStep === 'OUT_FOR_DELIVERY') nextStep = 'SHIPPED'
  }

  const orderStatusBadge = getCustomerOrderStatusBadge(order)
  const paymentStatusBadge = getAdminPaymentStatusBadge(order.paymentStatus)
  const totalQty = (order.orderItems || []).reduce((sum, item) => sum + Number(item.qty || 1), 0)

  const displayName =
    order.customerName ||
    activeInvoice?.customer.fullName ||
    order.address?.recipientName ||
    'Not Available'
  const displayPhone =
    order.customerPhone ||
    activeInvoice?.customer.mobile ||
    order.address?.phone ||
    ''
  const displayEmail =
    order.customerEmail ||
    activeInvoice?.customer.email ||
    ''
  const pgTxn = getPgTransactionId(order)

  const activeAwbCode = order.awbCode || order.trackingId || null
  const activeLabelUrl = order.labelUrl || order.shippingLabelUrl || null

  const canDispatchShiprocket =
    order.deliveryType === 'STANDARD' &&
    !activeAwbCode &&
    (order.orderStatus === 'PLACED' || order.orderStatus === 'CONFIRMED' || order.orderStatus === 'PACKED')

  const selectablePartnersList =
    activePartners.length > 0
      ? activePartners.map((p) => ({
          id: p.id,
          name: p.name,
          vehicleNo: p.vehicleNo,
          available: p.isActive,
        }))
      : deliveryAgents.map((a) => ({
          id: a.id,
          name: a.name,
          vehicleNo: a.vehicleNo,
          available: a.isAvailable,
        }))
  const selectedPartnerObj = selectablePartnersList.find((item) => item.id === selectedAgentId)

  const statusHistoryList = order.statusHistory || []
  const visibleAuditHistory = showAllAuditHistory ? statusHistoryList : statusHistoryList.slice(0, 4)

  return (
    <div className="max-w-7xl mx-auto space-y-6 animate-in fade-in duration-300 pb-14">
      {/* WORKBENCH HEADER */}
      <div className="bg-white dark:bg-zinc-900 border border-border rounded-2xl p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          {/* Left: Back, Title & Badges */}
          <div className="space-y-2.5 min-w-0">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <Link
                href="/admin/orders"
                className="inline-flex items-center gap-1.5 font-bold text-muted-foreground hover:text-foreground transition-colors"
              >
                <FaChevronLeft size={11} /> Back to Orders
              </Link>
              <span className="text-border">•</span>
              <button
                type="button"
                onClick={() => handleCopyValue('orderUuid', order.id)}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                title="Copy internal Order UUID"
              >
                <span>ID: {order.id.slice(0, 8)}...</span>
                {copiedContactField === 'orderUuid' ? (
                  <FaCircleCheck size={10} className="text-emerald-600" />
                ) : (
                  <FaCopy size={10} />
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
                Order #{order.orderNumber}
              </h1>
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide ${orderStatusBadge.className}`}>
                {orderStatusBadge.label}
              </span>
              <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide ${paymentStatusBadge.className}`}>
                {paymentStatusBadge.label}
              </span>
              <span
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                  order.deliveryType === 'HYPERLOCAL'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : 'bg-blue-500/10 text-blue-700 dark:bg-zinc-800 dark:text-zinc-200'
                }`}
              >
                {order.deliveryType || 'STANDARD'}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-muted-foreground font-medium flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Placed {new Date(order.placedAt).toLocaleString('en-IN')}</span>
              <span className="text-border">•</span>
              <span>{totalQty} item{totalQty === 1 ? '' : 's'}</span>
              <span className="text-border">•</span>
              <span className="font-bold text-foreground">{formatINR(order.totalAmount)}</span>
            </p>
          </div>

          {/* Right: Clean Action Bar */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center rounded-xl border border-border bg-muted/30 p-1 gap-0.5">
              <a
                href="#customer-info-section"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-background px-2.5 py-1.5 rounded-lg transition-colors"
                title="Jump to customer card"
              >
                <FaUser size={11} />
                <span className="hidden sm:inline">Customer</span>
              </a>
              <button
                type="button"
                onClick={handlePreviewInvoice}
                disabled={generatingInvoice || loadingInvoiceMeta}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-background px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50"
              >
                <FaEye size={11} />
                <span>Invoice</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadInvoicePdf}
                disabled={downloadingPdf || generatingInvoice}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-background px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50"
              >
                {downloadingPdf ? <FaSpinner size={11} className="animate-spin" /> : <FaDownload size={11} />}
                <span>PDF</span>
              </button>
              <button
                type="button"
                onClick={handlePrintInvoice}
                disabled={generatingInvoice}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground hover:text-foreground hover:bg-background px-2.5 py-1.5 rounded-lg transition-colors disabled:opacity-50"
              >
                <FaPrint size={11} />
              </button>
            </div>

            {order.orderStatus !== 'CANCELLED' &&
              order.orderStatus !== 'DELIVERED' &&
              order.orderStatus !== 'PAYMENT_FAILED' && (
                <button
                  type="button"
                  onClick={() => setShowCancelDialog(true)}
                  disabled={updatingStatus}
                  className="text-xs font-bold border border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/15 px-3.5 py-2.5 rounded-xl transition-colors disabled:opacity-50"
                >
                  Cancel Order
                </button>
              )}

            {order.orderStatus !== 'CANCELLED' &&
              order.orderStatus !== 'PAYMENT_FAILED' &&
              nextStep && (
                nextStep === 'OUT_FOR_DELIVERY' &&
                order.deliveryType === 'HYPERLOCAL' &&
                !order.deliveryPartnerInfo &&
                hyperlocalEnabled ? (
                  <button
                    type="button"
                    onClick={() => setShowHyperlocalModal(true)}
                    className="text-xs font-bold text-amber-700 bg-amber-100 hover:bg-amber-200/80 dark:bg-amber-500/20 dark:text-amber-300 px-4 py-2.5 rounded-xl border border-amber-300/60 dark:border-amber-500/30 transition-colors"
                  >
                    Assign Rider to Dispatch
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleUpdateStatus(nextStep!)}
                    disabled={updatingStatus}
                    className="text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 px-4 py-2.5 rounded-xl transition-colors shadow-xs disabled:opacity-50"
                  >
                    {updatingStatus ? 'Updating...' : `Mark ${nextStep.replace(/_/g, ' ')}`}
                  </button>
                )
              )}
          </div>
        </div>
      </div>

      {/* COMPACT ORDER TIMELINE STRIP */}
      <div className="bg-white dark:bg-zinc-900 border border-border px-5 py-5 sm:px-7 rounded-2xl shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-bold text-xs uppercase tracking-wider text-muted-foreground">
            Fulfillment Progress
          </h2>
          {order.expectedDeliveryDate && (
            <span className="text-xs font-semibold text-muted-foreground">
              Est. Delivery: <strong className="text-foreground">{new Date(order.expectedDeliveryDate).toLocaleDateString('en-IN')}</strong>
            </span>
          )}
        </div>
        <div className="overflow-x-auto hide-scrollbar w-full pt-1">
          <div className="min-w-[520px]">
            <TrackingTimeline
              direction="horizontal"
              items={(order.deliveryType === 'HYPERLOCAL'
                ? ['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED']
                : ['PLACED', 'CONFIRMED', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY', 'DELIVERED']
              ).map((step, idx) => {
                const currentIdx = statusOrder.indexOf(order.orderStatus)
                const stepIdx = statusOrder.indexOf(step)
                const isCompleted = currentIdx >= stepIdx || order.orderStatus === 'DELIVERED'
                const isNext = currentIdx === stepIdx - 1

                let status: 'completed' | 'in-progress' | 'pending' = 'pending'
                if (isCompleted) status = 'completed'
                else if (isNext && order.orderStatus !== 'CANCELLED' && order.orderStatus !== 'PAYMENT_FAILED') status = 'in-progress'

                let stepIcon
                const iconClass = 'h-4 w-4'
                switch (step) {
                  case 'PLACED':
                    stepIcon = <ClipboardCheck className={iconClass} />
                    break
                  case 'CONFIRMED':
                    stepIcon = <FaCircleCheck className={iconClass} />
                    break
                  case 'PACKED':
                    stepIcon = <Package className={iconClass} />
                    break
                  case 'SHIPPED':
                    stepIcon = <Ship className={iconClass} />
                    break
                  case 'OUT_FOR_DELIVERY':
                    stepIcon = <Bike className={iconClass} />
                    break
                  case 'DELIVERED':
                    stepIcon = <Home className={iconClass} />
                    break
                }

                let actionNode = undefined
                if (order.orderStatus !== 'CANCELLED' && order.orderStatus !== 'DELIVERED' && order.orderStatus !== 'PAYMENT_FAILED') {
                  if (isNext && order.deliveryType !== 'HYPERLOCAL' && step !== 'OUT_FOR_DELIVERY') {
                    actionNode = (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(step)}
                        disabled={updatingStatus}
                        className="text-[10px] font-bold bg-blue-600 text-white dark:bg-white dark:text-zinc-950 px-2.5 py-1 rounded-full hover:opacity-90 transition-opacity whitespace-nowrap"
                      >
                        {updatingStatus ? '...' : `Mark ${step.split('_')[0]}`}
                      </button>
                    )
                  } else if (isNext && order.deliveryType === 'HYPERLOCAL' && step === 'OUT_FOR_DELIVERY' && hyperlocalEnabled) {
                    actionNode = order.deliveryPartnerInfo ? (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(step)}
                        disabled={updatingStatus}
                        className="text-[10px] font-bold bg-blue-600 text-white dark:bg-white dark:text-zinc-950 px-2.5 py-1 rounded-full whitespace-nowrap"
                      >
                        {updatingStatus ? '...' : 'Dispatch'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setShowHyperlocalModal(true)}
                        className="text-[10px] font-bold text-amber-700 bg-amber-100 dark:bg-amber-900/30 dark:text-amber-300 px-2.5 py-1 rounded-full whitespace-nowrap"
                      >
                        Assign Rider
                      </button>
                    )
                  } else if (isNext && step === 'DELIVERED') {
                    actionNode = (
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(step)}
                        disabled={updatingStatus}
                        className="text-[10px] font-bold bg-blue-600 text-white dark:bg-white dark:text-zinc-950 px-2.5 py-1 rounded-full whitespace-nowrap"
                      >
                        {updatingStatus ? '...' : 'Mark Delivered'}
                      </button>
                    )
                  }
                }

                return {
                  id: step,
                  title: step.replace(/_/g, ' '),
                  date: isCompleted
                    ? idx === 0
                      ? new Date(order.placedAt).toLocaleString('en-IN', { month: 'short', day: 'numeric' })
                      : 'Done'
                    : 'Pending',
                  status,
                  icon: stepIcon,
                  actionNode,
                }
              })}
            />
          </div>
        </div>
      </div>

      {/* LIVE MAP TRACKER ONLY FOR HYPERLOCAL WHEN FEATURE FLAG ENABLED */}
      {hyperlocalEnabled &&
        order.deliveryType === 'HYPERLOCAL' &&
        order.orderStatus !== 'CANCELLED' &&
        order.orderStatus !== 'PAYMENT_FAILED' && (
          <HyperlocalTracker order={order} mode="admin" onStatusChange={handleTrackingEvent} />
        )}

      {/* BALANCED 12-COL WORKBENCH GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* MAIN WORKBENCH (8 cols) */}
        <div className="lg:col-span-8 space-y-6">
          {/* 1. ORDERED PRODUCTS */}
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-2xl overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-border flex items-center justify-between gap-2">
              <h3 className="text-base font-black tracking-tight flex items-center gap-2">
                <FaBox className="text-blue-600 dark:text-zinc-300" />
                <span>Ordered Items ({activeInvoice?.items.length || order.orderItems?.length || 0})</span>
              </h3>
              <span className="text-xs font-semibold text-muted-foreground">
                Total Units: <strong className="text-foreground">{totalQty}</strong>
              </span>
            </div>

            <div className="divide-y divide-border/70">
              {(activeInvoice?.items || []).map((item) => {
                const rawItem = order.orderItems?.find(
                  (oi) => oi.id === item.id || oi.variantId === item.variantId
                )
                const displaySku = rawItem?.sku || item.sku || 'Not Available'
                const displayQty = rawItem?.qty ?? item.qty
                const displayUnitPrice = rawItem?.price ?? item.unitPrice
                const displaySubtotal = rawItem?.subtotal ?? item.lineTotal

                return (
                  <div
                    key={item.id || item.serialNo}
                    className="px-6 py-4 flex items-center gap-4 hover:bg-muted/20 transition-colors"
                  >
                    <div className="size-16 bg-muted rounded-xl flex items-center justify-center shrink-0 overflow-hidden border border-border/50">
                      {item.primaryImageUrl ? (
                        <img
                          src={item.primaryImageUrl}
                          alt={item.productName}
                          className="object-cover w-full h-full"
                        />
                      ) : (
                        <FaBox className="text-muted-foreground text-lg" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-bold text-sm sm:text-base text-foreground truncate">
                          {item.productName}
                        </h4>
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-muted text-muted-foreground border border-border/60">
                          SKU: {displaySku}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground mt-1">
                        <span>Variant: {item.variantName || 'Default'}</span>
                        <span className="text-border">•</span>
                        <span>
                          {displayQty} × {formatINR(displayUnitPrice)}
                        </span>
                        {item.discountAmount > 0 && (
                          <>
                            <span className="text-border">•</span>
                            <span className="text-emerald-600 font-semibold">
                              -{formatINR(item.discountAmount)} off
                            </span>
                          </>
                        )}
                        {item.taxRatePercent != null && (
                          <>
                            <span className="text-border">•</span>
                            <span className="text-blue-600 dark:text-blue-400 font-semibold">
                              GST {item.taxRatePercent}%
                            </span>
                          </>
                        )}
                      </div>

                      {rawItem?.protectionPlanName && Number(rawItem.protectionPlanPrice || 0) > 0 && (
                        <div className="mt-2.5 rounded-xl border border-teal-200/80 dark:border-zinc-700 bg-teal-50/60 dark:bg-zinc-800/70 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-foreground flex items-center gap-1.5">
                              <FaShieldHalved size={12} className="text-teal-600 dark:text-teal-400" />
                              {rawItem.protectionPlanProvider || 'Onsitego'} {rawItem.protectionPlanName}
                              {rawItem.protectionPlanTenure ? ` (${rawItem.protectionPlanTenure})` : ''}
                              <span className="text-teal-700 dark:text-teal-300 font-extrabold">
                                (+{formatINR(Number(rawItem.protectionPlanPrice))} × {displayQty})
                              </span>
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                rawItem.protectionActivationStatus === 'ACTIVATED'
                                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  : 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                              }`}
                            >
                              {rawItem.protectionActivationStatus || 'PENDING_ACTIVATION'}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              placeholder="Enter Onsitego Policy / Certificate #"
                              value={
                                policyNumbers[rawItem.id] ?? rawItem.protectionPolicyNumber ?? ''
                              }
                              onChange={(e) =>
                                setPolicyNumbers((prev) => ({
                                  ...prev,
                                  [rawItem.id]: e.target.value,
                                }))
                              }
                              className="flex-1 min-w-[200px] px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs font-mono"
                            />
                            <button
                              type="button"
                              disabled={savingProtectionItemId === rawItem.id}
                              onClick={async () => {
                                setSavingProtectionItemId(rawItem.id)
                                try {
                                  const policyNum = (
                                    policyNumbers[rawItem.id] ??
                                    rawItem.protectionPolicyNumber ??
                                    ''
                                  ).trim()
                                  const res = await apiClient.updateAdminOrderItemProtectionStatus(
                                    order.id,
                                    rawItem.id,
                                    {
                                      protectionActivationStatus: 'ACTIVATED',
                                      protectionPolicyNumber: policyNum || null,
                                    }
                                  )
                                  if (res.data?.data) {
                                    setOrder(res.data.data)
                                  } else {
                                    setOrder((prev) =>
                                      prev
                                        ? {
                                            ...prev,
                                            orderItems: prev.orderItems.map((oi) =>
                                              oi.id === rawItem.id
                                                ? {
                                                    ...oi,
                                                    protectionActivationStatus: 'ACTIVATED',
                                                    protectionPolicyNumber: policyNum || null,
                                                  }
                                                : oi
                                            ),
                                          }
                                        : prev
                                    )
                                  }
                                } catch (err: any) {
                                  alert(
                                    err?.response?.data?.message ||
                                      'Failed to update protection policy status.'
                                  )
                                } finally {
                                  setSavingProtectionItemId(null)
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50"
                            >
                              {savingProtectionItemId === rawItem.id
                                ? 'Saving...'
                                : rawItem.protectionActivationStatus === 'ACTIVATED'
                                  ? 'Update Policy #'
                                  : 'Mark Policy Activated'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-black text-base text-foreground">
                        {formatINR(displaySubtotal)}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* 2. FULFILLMENT & COURIER DISPATCH (Single authoritative shipping block) */}
          {order.orderStatus !== 'PAYMENT_FAILED' && (
            <div className="bg-white dark:bg-zinc-900 border border-border rounded-2xl overflow-hidden shadow-xs">
              <div className="px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-8 place-items-center rounded-xl bg-blue-500/10 text-blue-600 dark:bg-zinc-800 dark:text-zinc-100 shrink-0">
                    {order.deliveryType === 'HYPERLOCAL' ? (
                      <FaMotorcycle size={14} />
                    ) : (
                      <FaTruckFast size={14} />
                    )}
                  </span>
                  <div>
                    <h3 className="text-base font-black tracking-tight text-foreground">
                      {order.deliveryType === 'HYPERLOCAL'
                        ? 'Hyperlocal Rider Fulfillment'
                        : 'Shiprocket Courier Fulfillment'}
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {order.deliveryType === 'HYPERLOCAL'
                        ? 'Assign a store rider for express local delivery.'
                        : `Standard courier fulfillment to pincode ${order.address?.pincode || 'N/A'}.`}
                    </p>
                  </div>
                </div>

                {order.deliveryType === 'STANDARD' ? (
                  activeAwbCode ? (
                    <span className="text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      Dispatched
                    </span>
                  ) : (
                    <span className="text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400">
                      {order.orderStatus === 'CANCELLED' ? 'Cancelled' : 'Ready to Dispatch'}
                    </span>
                  )
                ) : (
                  <span
                    className={`text-[11px] font-black uppercase tracking-wider px-3 py-1 rounded-full ${
                      order.deliveryPartnerInfo
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {order.deliveryPartnerInfo ? 'Rider Assigned' : 'Unassigned'}
                  </span>
                )}
              </div>

              <div className="p-6 space-y-5">
                {order.deliveryType === 'STANDARD' ? (
                  activeAwbCode ? (
                    /* Dispatched Shiprocket State */
                    <div className="space-y-5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Courier Partner
                          </p>
                          <p className="text-sm font-black text-foreground mt-1">
                            {order.courierPartner || 'Shiprocket Standard'}
                          </p>
                        </div>

                        <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                              AWB Code
                            </p>
                            <button
                              type="button"
                              onClick={() => handleCopyAwb(activeAwbCode)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              <FaCopy size={10} />
                              {copiedAwb ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          <p className="font-mono text-sm font-black text-foreground mt-1 select-all truncate">
                            {activeAwbCode}
                          </p>
                        </div>

                        <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Shiprocket Status
                          </p>
                          <p className="text-sm font-black text-blue-600 dark:text-blue-400 mt-1">
                            {order.shiprocketStatus || adminCourierTracking?.shiprocketStatus || 'Dispatched'}
                          </p>
                        </div>
                      </div>

                      {(order.shiprocketOrderId || order.shiprocketShipmentId) && (
                        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground font-mono">
                          {order.shiprocketOrderId && (
                            <span>Shiprocket Order ID: {order.shiprocketOrderId}</span>
                          )}
                          {order.shiprocketShipmentId && (
                            <span>Shipment ID: {order.shiprocketShipmentId}</span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3">
                        {activeLabelUrl ? (
                          <a
                            href={activeLabelUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold px-4 py-2.5 rounded-xl text-xs transition-colors"
                          >
                            <FaDownload size={12} />
                            Download / Print Label PDF
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={handleRegenerateShippingLabel}
                            disabled={generatingLabel}
                            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold px-4 py-2.5 rounded-xl text-xs transition-colors disabled:opacity-50"
                          >
                            <FaDownload size={12} />
                            {generatingLabel ? 'Generating Label...' : 'Generate & Download Label PDF'}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={handleRegenerateShippingLabel}
                          disabled={generatingLabel}
                          className="inline-flex items-center gap-2 border border-border bg-background hover:bg-muted text-foreground font-bold px-4 py-2.5 rounded-xl text-xs transition-colors disabled:opacity-50"
                        >
                          <FaRotate size={11} className={generatingLabel ? 'animate-spin' : ''} />
                          {generatingLabel ? 'Regenerating...' : 'Regenerate Label'}
                        </button>

                        <button
                          type="button"
                          onClick={openTrackingModalAndRefresh}
                          className="inline-flex items-center gap-2 border border-border bg-background hover:bg-muted text-foreground font-bold px-4 py-2.5 rounded-xl text-xs transition-colors"
                        >
                          <FaTruckFast size={12} className="text-blue-600 dark:text-zinc-300" />
                          Live Courier Tracking
                        </button>

                        {order.courierTrackingUrl && (
                          <a
                            href={order.courierTrackingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-2 border border-border bg-background hover:bg-muted text-foreground font-bold px-4 py-2.5 rounded-xl text-xs transition-colors"
                          >
                            <span>Open Courier Portal</span>
                            <FaArrowUpRightFromSquare size={11} />
                          </a>
                        )}
                      </div>
                    </div>
                  ) : canDispatchShiprocket ? (
                    /* Pre-dispatch Shiprocket State (Clean summary + modal triggers) */
                    <div className="space-y-4">
                      {order.paymentMethod !== 'COD' && order.paymentStatus !== 'SUCCESS' && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2">
                          <FaTriangleExclamation className="shrink-0" />
                          <span>
                            Payment status is {order.paymentStatus}. Confirm payment is SUCCESS before shipping.
                          </span>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="rounded-xl border border-border bg-muted/20 px-3.5 py-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            Dimensions (L×B×H)
                          </p>
                          <p className="font-mono text-xs sm:text-sm font-black text-foreground mt-0.5">
                            {lengthCm}×{breadthCm}×{heightCm} cm
                          </p>
                        </div>
                        <div className="rounded-xl border border-border bg-muted/20 px-3.5 py-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            Weight (Vol. {volumetricWeightKg.toFixed(2)})
                          </p>
                          <p className="font-mono text-xs sm:text-sm font-black text-foreground mt-0.5">
                            {weightKg} kg
                          </p>
                        </div>
                        <div className="rounded-xl border border-border bg-muted/20 px-3.5 py-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            Courier Partner
                          </p>
                          <p className="text-xs sm:text-sm font-bold text-foreground mt-0.5 truncate">
                            {selectedCourierObj
                              ? selectedCourierObj.courierName
                              : 'Auto-select Recommended'}
                          </p>
                        </div>
                        <div className="rounded-xl border border-border bg-muted/20 px-3.5 py-2.5">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                            Pickup Hub
                          </p>
                          <p className="text-xs sm:text-sm font-bold text-foreground mt-0.5 truncate">
                            {pickupLocation.trim() || 'Default Warehouse'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => handleCheckCourierRates(true)}
                          disabled={checkingRates || dispatchingCourier}
                          className="inline-flex items-center gap-2 border border-border bg-background hover:bg-muted text-foreground font-bold px-4 py-2.5 rounded-xl text-xs transition-colors disabled:opacity-50"
                        >
                          <FaRotate size={11} className={checkingRates ? 'animate-spin text-blue-500' : ''} />
                          {checkingRates ? 'Checking Rates...' : 'Check Courier Rates'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setCourierError(null)
                            setShowDispatchModal(true)
                          }}
                          disabled={dispatchingCourier}
                          className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold px-5 py-2.5 rounded-xl text-xs shadow-xs transition-colors disabled:opacity-50"
                        >
                          <SlidersHorizontal size={13} />
                          <span>Dispatch / Ship via Shiprocket</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground font-medium">
                      Shipment cannot be dispatched in current status ({order.orderStatus.replace(/_/g, ' ')}).
                    </p>
                  )
                ) : !hyperlocalEnabled ? (
                  <div className="rounded-xl border border-border bg-muted/20 p-4 text-xs text-muted-foreground space-y-1">
                    <p className="font-bold text-foreground">Hyperlocal Delivery: Inactive</p>
                    <p>
                      Hyperlocal dispatch controls are hidden because <code>HYPERLOCAL_ENABLED=false</code> on the backend.
                    </p>
                    {order.deliveryPartnerInfo && (
                      <p className="font-mono pt-1 text-foreground">
                        Previous Rider: {order.deliveryPartnerInfo.name} ({order.deliveryPartnerInfo.vehicleNo})
                      </p>
                    )}
                  </div>
                ) : (
                  /* HYPERLOCAL Fulfillment Bar */
                  <div className="space-y-4">
                    {order.deliveryPartnerInfo ? (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-border bg-muted/20 p-4">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                            Assigned Delivery Partner
                          </p>
                          <p className="font-black text-base text-foreground mt-0.5">
                            {order.deliveryPartnerInfo.name}
                          </p>
                          <p className="text-xs font-mono text-muted-foreground mt-0.5">
                            {order.deliveryPartnerInfo.phone} • {order.deliveryPartnerInfo.vehicleNo}
                          </p>
                        </div>
                        {order.orderStatus !== 'DELIVERED' && order.orderStatus !== 'CANCELLED' && (
                          <button
                            type="button"
                            onClick={() => setShowHyperlocalModal(true)}
                            className="inline-flex items-center gap-2 border border-border bg-background hover:bg-muted text-foreground font-bold px-4 py-2.5 rounded-xl text-xs transition-colors"
                          >
                            <FaMotorcycle size={12} />
                            Reassign / GPS Tools
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={handleAutoDispatch}
                          disabled={autoDispatching || assigning}
                          className="inline-flex items-center gap-2 bg-[#FC8019] hover:bg-[#e67312] text-white font-bold px-4 py-2.5 rounded-xl text-xs transition-colors disabled:opacity-50"
                        >
                          <FaBolt size={12} />
                          {autoDispatching ? 'Finding Nearest Rider...' : 'Auto-Dispatch Nearest Rider'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowHyperlocalModal(true)}
                          className="inline-flex items-center gap-2 border border-border bg-background hover:bg-muted text-foreground font-bold px-4 py-2.5 rounded-xl text-xs transition-colors"
                        >
                          <FaMotorcycle size={12} />
                          Assign Partner Manually
                        </button>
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
            </div>
          )}

          {/* 3. FINANCIAL SUMMARY & GST INVOICE */}
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-2xl overflow-hidden shadow-xs">
            <div className="px-6 py-4 border-b border-border flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-black tracking-tight flex items-center gap-2">
                <FaFileInvoice className="text-blue-600 dark:text-zinc-300" />
                <span>Payment Summary &amp; Tax Invoice</span>
              </h3>
              {activeInvoice?.summary.pricesIncludeTax && (
                <span className="text-[11px] font-bold text-blue-700 dark:text-blue-300 bg-blue-500/10 px-2.5 py-0.5 rounded-full">
                  Tax-Inclusive Pricing
                </span>
              )}
            </div>

            <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              {/* Ledger */}
              <div className="md:col-span-7 space-y-2.5 text-sm">
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground font-medium">Subtotal</span>
                  <span className="font-semibold">{formatINR(activeInvoice?.summary.subtotal ?? 0)}</span>
                </div>
                {(activeInvoice?.summary.productDiscount ?? 0) > 0 && (
                  <div className="flex justify-between items-center text-emerald-600">
                    <span className="font-medium">Product Discounts</span>
                    <span className="font-bold">-{formatINR(activeInvoice?.summary.productDiscount ?? 0)}</span>
                  </div>
                )}
                {(activeInvoice?.summary.couponDiscount ?? 0) > 0 && (
                  <div className="flex justify-between items-center text-emerald-600">
                    <span className="font-bold">
                      {activeInvoice?.summary.discountLabel ||
                        (order.appliedCardName
                          ? `Card Discount (${order.appliedCardName})`
                          : activeInvoice?.summary.couponCode
                            ? `Coupon (${activeInvoice.summary.couponCode})`
                            : 'Discount')}
                    </span>
                    <span className="font-bold">-{formatINR(activeInvoice?.summary.couponDiscount ?? 0)}</span>
                  </div>
                )}
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground font-medium">Delivery Charges</span>
                  <span className="font-semibold">
                    {(activeInvoice?.summary.deliveryCharge ?? 0) > 0
                      ? formatINR(activeInvoice!.summary.deliveryCharge)
                      : 'FREE (₹0)'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground font-medium">Taxable Amount</span>
                  <span className="font-semibold">{formatINR(activeInvoice?.summary.taxableAmount ?? 0)}</span>
                </div>
                {activeInvoice?.summary.taxMode === 'INTRA_STATE' ? (
                  <>
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground font-medium">
                        CGST{activeInvoice.summary.effectiveTaxPercent ? ` (${Number((activeInvoice.summary.effectiveTaxPercent / 2).toFixed(2))}%)` : ''}
                      </span>
                      <span className="font-semibold">{formatINR(activeInvoice.summary.cgstAmount)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground font-medium">
                        SGST{activeInvoice.summary.effectiveTaxPercent ? ` (${Number((activeInvoice.summary.effectiveTaxPercent / 2).toFixed(2))}%)` : ''}
                      </span>
                      <span className="font-semibold">{formatINR(activeInvoice.summary.sgstAmount)}</span>
                    </div>
                  </>
                ) : activeInvoice?.summary.taxMode === 'INTER_STATE' ? (
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-medium">
                      IGST{activeInvoice.summary.effectiveTaxPercent ? ` (${activeInvoice.summary.effectiveTaxPercent}%)` : ''}
                    </span>
                    <span className="font-semibold">{formatINR(activeInvoice.summary.igstAmount)}</span>
                  </div>
                ) : (
                  <div className="flex justify-between items-center">
                    <span className="text-muted-foreground font-medium">Taxes (GST)</span>
                    <span className="font-semibold">{formatINR(activeInvoice?.summary.totalTax ?? order.gstAmount ?? 0)}</span>
                  </div>
                )}

                <hr className="border-border border-dashed my-2" />

                <div className="flex justify-between items-center pt-1">
                  <span className="font-black text-base text-foreground">Grand Total</span>
                  <span className="font-black text-2xl text-blue-600 dark:text-white">
                    {formatINR(order.totalAmount)}
                  </span>
                </div>

                <div className="flex justify-between items-center text-xs pt-1 text-muted-foreground">
                  <span>
                    Paid: <strong className="text-foreground">{formatINR(activeInvoice?.summary.amountPaid ?? 0)}</strong>
                  </span>
                  <span>
                    Balance Due:{' '}
                    <strong className={activeInvoice?.summary.balanceDue ? 'text-orange-600' : 'text-foreground'}>
                      {formatINR(activeInvoice?.summary.balanceDue ?? 0)}
                    </strong>
                  </span>
                </div>
              </div>

              {/* Invoice Actions Panel */}
              <div className="md:col-span-5 rounded-2xl border border-border bg-muted/25 p-4 space-y-3.5">
                {loadingInvoiceMeta ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">Loading invoice details...</p>
                ) : activeInvoice?.invoiceNumber ? (
                  <>
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Invoice Number
                      </p>
                      <p className="font-mono font-black text-base text-foreground mt-0.5">
                        {activeInvoice.invoiceNumber}
                      </p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Issued{' '}
                        {activeInvoice.invoiceDate
                          ? new Date(activeInvoice.invoiceDate).toLocaleDateString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              year: 'numeric',
                            })
                          : 'N/A'}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      <button
                        type="button"
                        onClick={handlePreviewInvoice}
                        className="w-full inline-flex items-center justify-center gap-1.5 border border-border bg-background hover:bg-muted px-3 py-2 rounded-xl font-bold text-xs transition-colors"
                      >
                        <FaEye size={12} /> View Invoice
                      </button>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={handleDownloadInvoicePdf}
                          disabled={downloadingPdf}
                          className="inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 px-3 py-2 rounded-xl font-bold text-xs transition-colors disabled:opacity-50"
                        >
                          {downloadingPdf ? <FaSpinner size={11} className="animate-spin" /> : <FaDownload size={11} />}
                          PDF
                        </button>
                        <button
                          type="button"
                          onClick={handlePrintInvoice}
                          className="inline-flex items-center justify-center gap-1.5 border border-border bg-background hover:bg-muted px-3 py-2 rounded-xl font-bold text-xs transition-colors"
                        >
                          <FaPrint size={11} /> Print
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="space-y-3 text-center py-2">
                    <p className="text-xs font-bold text-foreground">No Invoice Assigned</p>
                    <p className="text-[11px] text-muted-foreground">
                      Generate a sequential GST invoice for this order.
                    </p>
                    <button
                      type="button"
                      onClick={handleGenerateInvoice}
                      disabled={generatingInvoice}
                      className="w-full inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 px-4 py-2.5 rounded-xl font-bold text-xs transition-colors disabled:opacity-50"
                    >
                      {generatingInvoice ? <FaSpinner size={12} className="animate-spin" /> : <FaFileInvoice size={12} />}
                      {generatingInvoice ? 'Generating...' : 'Generate Invoice'}
                    </button>
                  </div>
                )}
                {invoiceNotice && (
                  <div
                    className={`rounded-xl px-3 py-2 text-[11px] font-semibold border ${
                      invoiceNotice.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/30 dark:border-emerald-900/50 dark:text-emerald-300'
                        : 'bg-red-50 border-red-200 text-red-700 dark:bg-red-950/30 dark:border-red-900/50 dark:text-red-300'
                    }`}
                  >
                    {invoiceNotice.text}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4. AUDIT & STATUS HISTORY */}
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-black tracking-tight flex items-center gap-2">
                <History size={16} className="text-blue-600 dark:text-zinc-300" />
                <span>Audit &amp; Status History</span>
              </h3>
              <span className="text-xs font-medium text-muted-foreground">
                Updated{' '}
                <strong className="text-foreground">
                  {order.updatedAt
                    ? new Date(order.updatedAt).toLocaleString('en-IN')
                    : new Date(order.placedAt).toLocaleString('en-IN')}
                </strong>
              </span>
            </div>

            {(order.cancelledAt || order.cancellationReason || order.refundReason) && (
              <div className="grid gap-3 sm:grid-cols-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 text-xs">
                {order.cancelledAt && (
                  <div>
                    <p className="font-bold text-muted-foreground uppercase text-[10px]">Cancelled At</p>
                    <p className="font-semibold text-foreground mt-0.5">
                      {new Date(order.cancelledAt).toLocaleString('en-IN')}
                    </p>
                  </div>
                )}
                {order.cancellationReason && (
                  <div>
                    <p className="font-bold text-muted-foreground uppercase text-[10px]">Cancellation Reason</p>
                    <p className="font-semibold text-foreground mt-0.5">{order.cancellationReason}</p>
                  </div>
                )}
                {order.refundReason && (
                  <div className="sm:col-span-2">
                    <p className="font-bold text-muted-foreground uppercase text-[10px]">Refund Reason</p>
                    <p className="font-semibold text-foreground mt-0.5">{order.refundReason}</p>
                  </div>
                )}
              </div>
            )}

            {visibleAuditHistory.length > 0 ? (
              <div className="space-y-2.5">
                {visibleAuditHistory.map((entry, idx) => (
                  <div
                    key={`${entry.status}-${entry.changedAt}-${idx}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/20 px-4 py-2.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded-md font-bold bg-blue-500/10 text-blue-700 dark:bg-zinc-800 dark:text-zinc-200">
                          {entry.status.replace(/_/g, ' ')}
                        </span>
                        {entry.updatedBy && (
                          <span className="text-muted-foreground font-mono text-[11px]">
                            by {entry.updatedBy}
                          </span>
                        )}
                      </div>
                      {entry.note && <p className="text-foreground font-medium">{entry.note}</p>}
                    </div>
                    <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                      {entry.changedAt ? new Date(entry.changedAt).toLocaleString('en-IN') : '—'}
                    </span>
                  </div>
                ))}
                {statusHistoryList.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllAuditHistory((prev) => !prev)}
                    className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline pt-1"
                  >
                    {showAllAuditHistory
                      ? 'Show fewer entries'
                      : `Show all ${statusHistoryList.length} audit entries`}
                  </button>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground font-medium rounded-xl border border-dashed border-border p-4 text-center">
                No status change audit entries recorded yet.
              </p>
            )}
          </div>
        </div>

        {/* CLEAN RIGHT SIDEBAR (4 cols — 3 Crisp Cards, No Bloat!) */}
        <div className="lg:col-span-4 space-y-5 lg:sticky lg:top-6">
          {/* 1. CUSTOMER CARD */}
          <div
            id="customer-info-section"
            className="bg-white dark:bg-zinc-900 border border-border rounded-2xl p-5 shadow-xs scroll-mt-6"
          >
            <h4 className="font-black text-sm tracking-tight flex items-center gap-2 mb-3.5 text-foreground">
              <FaUser size={13} className="text-blue-600 dark:text-zinc-300" />
              <span>Customer</span>
            </h4>

            <div className="divide-y divide-border/60 text-sm">
              <div className="pb-3 flex items-center gap-3">
                <div className="grid size-9 place-items-center rounded-full bg-blue-500/10 text-blue-600 dark:bg-zinc-800 dark:text-zinc-200 font-black text-sm shrink-0">
                  {(displayName !== 'Not Available' ? displayName[0] : 'C').toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-foreground truncate">{displayName}</p>
                  {order.userId && (
                    <button
                      type="button"
                      onClick={() => handleCopyValue('userId', order.userId!)}
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground hover:text-foreground transition-colors"
                      title="Copy User ID"
                    >
                      <span>UID: {order.userId.slice(0, 12)}...</span>
                      {copiedContactField === 'userId' ? (
                        <FaCircleCheck size={10} className="text-emerald-600" />
                      ) : (
                        <FaCopy size={9} />
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="py-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-muted-foreground">Phone</p>
                  {displayPhone ? (
                    <a
                      href={`tel:${displayPhone}`}
                      className="inline-flex items-center gap-1.5 font-mono text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline mt-0.5"
                    >
                      <FaPhone size={10} />
                      <span>{displayPhone}</span>
                    </a>
                  ) : (
                    <p className="text-xs font-medium text-muted-foreground mt-0.5">Not Available</p>
                  )}
                </div>
                {displayPhone && (
                  <button
                    type="button"
                    onClick={() => handleCopyValue('mobile', displayPhone)}
                    className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0"
                    title="Copy phone"
                  >
                    {copiedContactField === 'mobile' ? (
                      <FaCircleCheck size={12} className="text-emerald-600" />
                    ) : (
                      <FaCopy size={11} />
                    )}
                  </button>
                )}
              </div>

              <div className="pt-3 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-muted-foreground">Email</p>
                  {displayEmail ? (
                    <a
                      href={`mailto:${displayEmail}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline break-all mt-0.5"
                    >
                      <FaEnvelope size={10} className="shrink-0" />
                      <span>{displayEmail}</span>
                    </a>
                  ) : (
                    <p className="text-xs font-medium text-muted-foreground mt-0.5">Not Available</p>
                  )}
                </div>
                {displayEmail && (
                  <button
                    type="button"
                    onClick={() => handleCopyValue('email', displayEmail)}
                    className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0"
                    title="Copy email"
                  >
                    {copiedContactField === 'email' ? (
                      <FaCircleCheck size={12} className="text-emerald-600" />
                    ) : (
                      <FaCopy size={11} />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 2. DELIVERY ADDRESS CARD */}
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-2xl p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-black text-sm tracking-tight flex items-center gap-2 text-foreground">
                <FaMapPin size={13} className="text-rose-500" />
                <span>Shipping Address</span>
              </h4>
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md bg-muted text-foreground border border-border">
                {activeInvoice?.shippingAddress.label || order.address?.label || 'Address'}
              </span>
            </div>

            <div className="space-y-2 text-xs">
              {(order.address?.recipientName || order.address?.phone || displayName !== 'Not Available') && (
                <p className="font-bold text-sm text-foreground">
                  {order.address?.recipientName || displayName}
                  {(order.address?.phone || displayPhone) && (
                    <span className="font-mono font-semibold text-muted-foreground ml-2 text-xs">
                      {order.address?.phone || displayPhone}
                    </span>
                  )}
                </p>
              )}

              <p className="text-muted-foreground leading-relaxed font-medium break-words">
                {activeInvoice
                  ? formatCompleteAddress(activeInvoice.shippingAddress) || 'Not Available'
                  : order.address?.addressLine || 'Not Available'}
              </p>

              {(order.address?.landmark || activeInvoice?.shippingAddress.landmark) && (
                <p className="text-[11px] font-semibold text-foreground">
                  Landmark:{' '}
                  <span className="text-muted-foreground font-medium">
                    {order.address?.landmark || activeInvoice?.shippingAddress.landmark}
                  </span>
                </p>
              )}

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/60 text-[11px]">
                <div>
                  <span className="text-muted-foreground block">City / State</span>
                  <span className="font-bold text-foreground">
                    {[
                      activeInvoice?.shippingAddress.city || order.address?.city,
                      activeInvoice?.shippingAddress.state || order.address?.state,
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Not Available'}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">PIN Code</span>
                  <span className="font-mono font-bold text-foreground">
                    {activeInvoice?.shippingAddress.pincode || order.address?.pincode || 'Not Available'}
                  </span>
                </div>
              </div>

              {activeInvoice &&
                !isSameBillingAsShipping(activeInvoice.shippingAddress, activeInvoice.billingAddress) && (
                  <div className="pt-2.5 border-t border-border/60">
                    <p className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">
                      Billing Address
                    </p>
                    <p className="text-xs font-medium text-muted-foreground mt-0.5 break-words">
                      {formatCompleteAddress(activeInvoice.billingAddress)}
                    </p>
                  </div>
                )}
            </div>
          </div>

          {/* 3. PAYMENT & REFUND CARD */}
          <div className="bg-white dark:bg-zinc-900 border border-border rounded-2xl p-5 shadow-xs space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="font-black text-sm tracking-tight flex items-center gap-2 text-foreground">
                <FaWallet size={13} className="text-blue-600 dark:text-zinc-300" />
                <span>Payment &amp; Refunds</span>
              </h4>
              <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${paymentStatusBadge.className}`}>
                {paymentStatusBadge.label}
              </span>
            </div>

            <div className="divide-y divide-border/60 text-xs">
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-muted-foreground font-medium">Method</span>
                <div className="flex items-center gap-1.5 font-bold text-foreground">
                  <span>{order.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Pine Labs Online'}</span>
                  {order.paymentMode && (
                    <span className="text-[10px] font-black uppercase px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                      {order.paymentMode}
                    </span>
                  )}
                </div>
              </div>

              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-muted-foreground font-medium shrink-0">PG Txn ID</span>
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono font-semibold text-foreground truncate" title={pgTxn || undefined}>
                    {pgTxn || 'N/A'}
                  </span>
                  {pgTxn && (
                    <button
                      type="button"
                      onClick={() => handleCopyValue('pgTransactionId', pgTxn)}
                      className="text-muted-foreground hover:text-foreground shrink-0"
                      title="Copy PG Transaction ID"
                    >
                      {copiedContactField === 'pgTransactionId' ? (
                        <FaCircleCheck size={11} className="text-emerald-600" />
                      ) : (
                        <FaCopy size={10} />
                      )}
                    </button>
                  )}
                </div>
              </div>

              {order.txnId && (
                <div className="py-2.5 flex items-center justify-between gap-2">
                  <span className="text-muted-foreground font-medium shrink-0">Merchant Txn ID</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono font-semibold text-foreground truncate" title={order.txnId}>
                      {order.txnId}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyValue('txnId', order.txnId!)}
                      className="text-muted-foreground hover:text-foreground shrink-0"
                      title="Copy Merchant Txn ID"
                    >
                      {copiedContactField === 'txnId' ? (
                        <FaCircleCheck size={11} className="text-emerald-600" />
                      ) : (
                        <FaCopy size={10} />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-muted-foreground font-medium">Paid At</span>
                <span className="font-semibold text-foreground text-right">
                  {order.paidAt ? new Date(order.paidAt).toLocaleString('en-IN') : 'Not Paid Yet'}
                </span>
              </div>
            </div>

            {(order.refundId || ['REFUND_PENDING', 'REFUNDED', 'REFUND_FAILED'].includes(order.paymentStatus)) && (
              <div className="pt-3 border-t border-border/70 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground font-medium">Refund ID</span>
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-mono font-semibold text-foreground truncate" title={order.refundId || undefined}>
                      {order.refundId || 'Pending Assignment'}
                    </span>
                    {order.refundId && (
                      <button
                        type="button"
                        onClick={() => handleCopyValue('refundId', order.refundId!)}
                        className="text-muted-foreground hover:text-foreground shrink-0"
                        title="Copy Refund ID"
                      >
                        {copiedContactField === 'refundId' ? (
                          <FaCircleCheck size={11} className="text-emerald-600" />
                        ) : (
                          <FaCopy size={10} />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {order.refundAmount != null && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground font-medium">Refund Amount</span>
                    <span className="font-black text-foreground">{formatINR(order.refundAmount)}</span>
                  </div>
                )}

                {order.refundStatus && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground font-medium">Refund Status</span>
                    <span className="font-bold text-foreground">{order.refundStatus}</span>
                  </div>
                )}

                {order.refundedAt && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground font-medium">Refunded At</span>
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
                  <div className="space-y-2 pt-1">
                    <input
                      type="text"
                      value={refundRetryReason}
                      onChange={(e) => setRefundRetryReason(e.target.value)}
                      placeholder="Optional retry reason (e.g. Manual retry)"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-medium outline-none focus:ring-2 focus:ring-rose-500/30"
                    />
                    <button
                      type="button"
                      onClick={handleRetryRefund}
                      disabled={refundActionLoading !== null}
                      className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold py-2.5 text-xs transition-colors disabled:opacity-50"
                    >
                      <FaRotate size={11} className={refundActionLoading === 'retry' ? 'animate-spin' : ''} />
                      {refundActionLoading === 'retry' ? 'Retrying Refund...' : 'Retry Refund'}
                    </button>
                  </div>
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
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* MODAL 1: SHIPROCKET COURIER RATES PICKER                  */}
      {/* ========================================================= */}
      <Dialog open={showRatesModal} onOpenChange={setShowRatesModal}>
        <DialogContent className="sm:max-w-lg p-6 rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-foreground flex items-center gap-2">
              <FaTruckFast className="text-blue-600 dark:text-zinc-200" />
              Courier Serviceability &amp; Rates
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
              Available Shiprocket courier partners for pincode{' '}
              <strong className="font-mono text-foreground">{order.address?.pincode || 'N/A'}</strong>{' '}
              (Weight: <strong className="font-mono text-foreground">{Number(weightKg) > 0 ? Number(weightKg) : 0.5} kg</strong>, Prepaid).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-1">
            {checkingRates ? (
              <div className="py-10 flex flex-col items-center justify-center gap-3 text-muted-foreground text-xs font-semibold">
                <FaSpinner size={22} className="animate-spin text-blue-600 dark:text-white" />
                <span>Fetching live rates from Shiprocket...</span>
              </div>
            ) : courierRates.length > 0 && serviceabilityMeta?.serviceable !== false ? (
              <>
                {serviceabilityMeta && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-muted/25 px-3.5 py-2.5 text-xs">
                    <span className="font-mono font-semibold text-muted-foreground">
                      {serviceabilityMeta.pickupPincode || 'Origin'} ➔{' '}
                      <strong className="text-foreground">{serviceabilityMeta.deliveryPincode || order.address?.pincode}</strong>
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      {serviceabilityMeta.lowestRate != null && (
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          Lowest: {formatCourierRate(Number(serviceabilityMeta.lowestRate))}
                        </span>
                      )}
                      {serviceabilityMeta.recommendedCourierName && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/10 text-blue-700 dark:bg-zinc-800 dark:text-zinc-200">
                          Top Pick: {serviceabilityMeta.recommendedCourierName}
                        </span>
                      )}
                    </div>
                  </div>
                )}

                <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                  <label
                    onClick={() => setSelectedCourierId(null)}
                    className={`flex items-center justify-between p-3.5 rounded-2xl border text-xs cursor-pointer transition-all ${
                      selectedCourierId == null || selectedCourierId === ''
                        ? 'bg-blue-500/10 border-blue-500/60 ring-1 ring-blue-500 dark:bg-zinc-800 dark:border-zinc-400 dark:ring-zinc-400'
                        : 'bg-background hover:bg-muted/50 border-border'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="radio"
                        name="modalCourierSelection"
                        checked={selectedCourierId == null || selectedCourierId === ''}
                        onChange={() => setSelectedCourierId(null)}
                        className="accent-blue-600 dark:accent-white size-4 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-foreground">
                          Auto-select Recommended Courier
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Shiprocket automatically assigns the optimal recommended partner ({serviceabilityMeta?.recommendedCourierName || 'Default'}).
                        </p>
                      </div>
                    </div>
                  </label>

                  {courierRates.map((c: any) => {
                    const cId = c.courierCompanyId ?? c.courierId ?? c.id
                    const isSelected = selectedCourierId != null && selectedCourierId !== '' && String(selectedCourierId) === String(cId)
                    const isRecommended =
                      serviceabilityMeta?.recommendedCourierId != null &&
                      String(serviceabilityMeta.recommendedCourierId) === String(cId)
                    const rateAmount = Number(c.rate ?? 0)
                    const daysNum = c.estimatedDeliveryDays
                    const etdStr = c.etd
                    const name = c.courierName ?? 'Courier Partner'
                    const ratingVal = c.rating != null ? Number(c.rating) : null

                    return (
                      <label
                        key={cId}
                        onClick={() => setSelectedCourierId(cId)}
                        className={`flex items-center justify-between p-3.5 rounded-2xl border text-xs cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-blue-500/10 border-blue-500/60 ring-1 ring-blue-500 dark:bg-zinc-800 dark:border-zinc-400 dark:ring-zinc-400'
                            : isRecommended
                              ? 'border-blue-300/70 dark:border-zinc-600 bg-blue-50/40 dark:bg-zinc-900/80 hover:bg-muted/50'
                              : 'bg-background hover:bg-muted/50 border-border'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <input
                            type="radio"
                            name="modalCourierSelection"
                            checked={isSelected}
                            onChange={() => setSelectedCourierId(cId)}
                            className="accent-blue-600 dark:accent-white size-4 shrink-0"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="font-bold text-sm text-foreground truncate">{name}</p>
                              {isRecommended && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                                  Recommended
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground font-medium">
                              <span>
                                {daysNum != null
                                  ? `${daysNum} day${Number(daysNum) === 1 ? '' : 's'}`
                                  : 'Est. delivery'}
                                {etdStr ? ` (${etdStr})` : ''}
                              </span>
                              {ratingVal != null && !Number.isNaN(ratingVal) && (
                                <>
                                  <span className="text-border">•</span>
                                  <span className="inline-flex items-center gap-1 font-bold text-amber-600 dark:text-amber-400">
                                    <FaStar size={10} />
                                    {ratingVal.toFixed(2)}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="font-black text-base text-foreground shrink-0 ml-3">
                          {formatCourierRate(rateAmount)}
                        </span>
                      </label>
                    )
                  })}
                </div>
              </>
            ) : (
              <div className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground font-medium">
                {courierError || 'No courier rates returned for this pincode.'}
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => handleCheckCourierRates(true)}
                disabled={checkingRates}
                className="inline-flex items-center gap-1.5 border border-border bg-background hover:bg-muted px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors disabled:opacity-50"
              >
                <FaRotate size={11} className={checkingRates ? 'animate-spin' : ''} />
                Refresh Rates
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRatesModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-border text-xs font-bold hover:bg-muted transition-colors"
                >
                  Close
                </button>
                {canDispatchShiprocket && courierRates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowRatesModal(false)
                      setShowDispatchModal(true)
                    }}
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-bold transition-colors"
                  >
                    Proceed to Ship
                  </button>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 2: SHIPROCKET DISPATCH WORKFLOW MODAL               */}
      {/* ========================================================= */}
      <Dialog open={showDispatchModal} onOpenChange={setShowDispatchModal}>
        <DialogContent className="sm:max-w-xl max-h-[92vh] overflow-y-auto p-6 rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-foreground flex items-center gap-2">
              <FaRulerCombined className="text-blue-600 dark:text-zinc-200" />
              Dispatch / Ship via Shiprocket
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
              Edit package weight &amp; dimensions, optionally check live rates for pincode{' '}
              <strong className="font-mono text-foreground">{order.address?.pincode || 'N/A'}</strong>, and dispatch.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-1">
            {courierError && (
              <div className="rounded-xl px-3.5 py-2.5 text-xs font-bold bg-destructive/10 text-destructive border border-destructive/20">
                {courierError}
              </div>
            )}

            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Package Weight &amp; Dimensions
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Package Weight', unit: 'kg', value: weightKg, setter: setWeightKg, min: '0.1', step: '0.1' },
                  { label: 'Length', unit: 'cm', value: lengthCm, setter: setLengthCm, min: '1', step: '0.5' },
                  { label: 'Breadth', unit: 'cm', value: breadthCm, setter: setBreadthCm, min: '1', step: '0.5' },
                  { label: 'Height', unit: 'cm', value: heightCm, setter: setHeightCm, min: '1', step: '0.5' },
                ].map((field) => (
                  <div key={field.label}>
                    <label className="block text-[11px] font-semibold text-muted-foreground mb-1">
                      {field.label}
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        inputMode="decimal"
                        min={field.min}
                        step={field.step}
                        value={field.value}
                        onChange={(e) => field.setter(e.target.value)}
                        className="w-full pl-3 pr-8 py-2 rounded-xl border border-border bg-background text-sm font-mono font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-bold text-muted-foreground">
                        {field.unit}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-blue-200/70 dark:border-zinc-700 bg-blue-50/70 dark:bg-zinc-900 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-700 dark:text-zinc-300 font-medium">
                  Volumetric Weight = ({Number(lengthCm) || 0} × {Number(breadthCm) || 0} × {Number(heightCm) || 0}) / 5000 ={' '}
                  <strong className="font-mono text-blue-700 dark:text-white">
                    {volumetricWeightKg.toFixed(2)} kg
                  </strong>
                </span>
                <span className="font-mono font-bold text-blue-700 dark:text-zinc-200">
                  Chargeable Slab: {Math.max(Number(weightKg) || 0, volumetricWeightKg).toFixed(2)} kg
                </span>
              </div>
            </div>

            {/* Courier Selection (Optional) with Inline Live Rate Check */}
            <div className="rounded-2xl border border-border bg-muted/20 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Courier Selection (Optional)
                  </p>
                  <p className="text-xs font-bold text-foreground mt-0.5">
                    {selectedCourierObj
                      ? `${selectedCourierObj.courierName} (${formatCourierRate(Number(selectedCourierObj.rate ?? 0))})`
                      : 'Auto-select Recommended Courier'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCheckCourierRates(false)}
                  disabled={checkingRates || dispatchingCourier}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-blue-50 dark:hover:bg-zinc-800 px-3 py-1.5 text-xs font-bold text-blue-600 dark:text-zinc-100 transition-colors disabled:opacity-50"
                >
                  <FaRotate size={10} className={checkingRates ? 'animate-spin' : ''} />
                  {checkingRates ? 'Checking...' : ratesChecked ? 'Refresh Live Rates' : 'Check Live Rates'}
                </button>
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                <label
                  onClick={() => setSelectedCourierId(null)}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                    selectedCourierId == null || selectedCourierId === ''
                      ? 'bg-blue-500/10 border-blue-500/60 dark:bg-zinc-800 dark:border-zinc-400'
                      : 'bg-background border-border hover:bg-muted/40'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="radio"
                      name="dispatchCourierSelection"
                      checked={selectedCourierId == null || selectedCourierId === ''}
                      onChange={() => setSelectedCourierId(null)}
                      className="accent-blue-600 dark:accent-white size-3.5 shrink-0"
                    />
                    <span className="font-bold text-foreground truncate">
                      Auto-select Recommended Courier
                    </span>
                  </div>
                  <span className="text-[10px] font-mono font-semibold text-muted-foreground shrink-0">
                    courierId: null
                  </span>
                </label>

                {courierRates.map((c: any) => {
                  const cId = c.courierCompanyId ?? c.courierId ?? c.id
                  const isSelected =
                    selectedCourierId != null &&
                    selectedCourierId !== '' &&
                    String(selectedCourierId) === String(cId)
                  const isRecommended =
                    serviceabilityMeta?.recommendedCourierId != null &&
                    String(serviceabilityMeta.recommendedCourierId) === String(cId)
                  const rateAmount = Number(c.rate ?? 0)
                  const ratingVal = c.rating != null ? Number(c.rating) : null

                  return (
                    <label
                      key={cId}
                      onClick={() => setSelectedCourierId(cId)}
                      className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-500/10 border-blue-500/60 dark:bg-zinc-800 dark:border-zinc-400'
                          : 'bg-background border-border hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="radio"
                          name="dispatchCourierSelection"
                          checked={isSelected}
                          onChange={() => setSelectedCourierId(cId)}
                          className="accent-blue-600 dark:accent-white size-3.5 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-foreground truncate">{c.courierName}</span>
                            {isRecommended && (
                              <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                                Recommended
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-muted-foreground">
                            {c.estimatedDeliveryDays != null ? `${c.estimatedDeliveryDays}d` : 'Est.'}
                            {c.etd ? ` (${c.etd})` : ''}
                            {ratingVal != null && !Number.isNaN(ratingVal) ? ` • ★ ${ratingVal.toFixed(1)}` : ''}
                          </p>
                        </div>
                      </div>
                      <span className="font-black text-foreground shrink-0">
                        {formatCourierRate(rateAmount)}
                      </span>
                    </label>
                  )
                })}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-1.5">
                Pickup Location (Optional)
              </label>
              <input
                type="text"
                value={pickupLocation}
                onChange={(e) => setPickupLocation(e.target.value)}
                placeholder="Leave blank to use default Shiprocket warehouse"
                className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-xs sm:text-sm font-medium text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/40"
              />
            </div>

            <div className="space-y-2 rounded-2xl border border-border bg-muted/15 p-3.5 text-xs font-semibold text-foreground">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={assignAwb}
                  onChange={(e) => setAssignAwb(e.target.checked)}
                  className="accent-blue-600 dark:accent-white size-4 rounded"
                />
                <span>Assign AWB automatically</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={schedulePickup}
                  onChange={(e) => setSchedulePickup(e.target.checked)}
                  className="accent-blue-600 dark:accent-white size-4 rounded"
                />
                <span>Schedule Shiprocket pickup</span>
              </label>
              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={generateLabel}
                  onChange={(e) => setGenerateLabel(e.target.checked)}
                  className="accent-blue-600 dark:accent-white size-4 rounded"
                />
                <span>Generate shipping label PDF</span>
              </label>
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowDispatchModal(false)}
                disabled={dispatchingCourier}
                className="flex-1 rounded-xl border border-border bg-background hover:bg-muted px-4 py-2.5 text-xs sm:text-sm font-bold text-foreground transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDispatchCourier}
                disabled={dispatchingCourier}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 px-4 py-2.5 text-xs sm:text-sm font-bold transition-colors disabled:opacity-50"
              >
                {dispatchingCourier ? <FaSpinner size={13} className="animate-spin" /> : <FaTruckFast size={13} />}
                {dispatchingCourier ? 'Dispatching...' : 'Confirm & Ship Order'}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 3: LIVE COURIER SCAN TIMELINE MODAL                 */}
      {/* ========================================================= */}
      <Dialog open={showTrackingModal} onOpenChange={setShowTrackingModal}>
        <DialogContent className="sm:max-w-lg p-6 rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-foreground flex items-center gap-2">
              <FaTruckFast className="text-blue-600 dark:text-zinc-200" />
              Live Courier Tracking
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
              AWB <strong className="font-mono text-foreground">{activeAwbCode}</strong> via{' '}
              <strong className="text-foreground">{order.courierPartner || 'Shiprocket'}</strong>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-muted/20 px-4 py-3 text-xs">
              <div>
                <span className="text-muted-foreground">Current Status:</span>{' '}
                <strong className="text-foreground">
                  {adminCourierTracking?.shiprocketStatus || order.shiprocketStatus || 'In Progress'}
                </strong>
              </div>
              <button
                type="button"
                onClick={handleRefreshCourierTracking}
                disabled={refreshingCourierTracking}
                className="inline-flex items-center gap-1.5 font-bold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
              >
                <FaRotate size={11} className={refreshingCourierTracking ? 'animate-spin' : ''} />
                {refreshingCourierTracking ? 'Syncing...' : 'Refresh Scans'}
              </button>
            </div>

            {refreshingCourierTracking && !adminCourierTracking?.scans?.length ? (
              <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
                <FaSpinner size={20} className="animate-spin text-blue-600 dark:text-white" />
                <span>Syncing live scans from Shiprocket...</span>
              </div>
            ) : adminCourierTracking?.scans && adminCourierTracking.scans.length > 0 ? (
              <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
                {adminCourierTracking.scans.map((scan, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-border/70 bg-muted/15 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-bold text-foreground leading-snug">
                        {scan.activity || scan.status || 'Scan update'}
                      </span>
                      {scan.date && (
                        <span className="font-mono text-[10px] text-muted-foreground shrink-0">
                          {new Date(scan.date).toLocaleString('en-IN', {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                    {scan.location && (
                      <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                        <FaMapPin size={9} className="text-blue-500" />
                        <span>{scan.location}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground font-medium">
                No scan events returned yet by Shiprocket. Check again shortly.
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              {order.courierTrackingUrl && (
                <a
                  href={order.courierTrackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 border border-border bg-background hover:bg-muted px-4 py-2.5 rounded-xl text-xs font-bold transition-colors"
                >
                  <span>Open Courier Portal</span>
                  <FaArrowUpRightFromSquare size={11} />
                </a>
              )}
              <button
                type="button"
                onClick={() => setShowTrackingModal(false)}
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:text-zinc-950 text-xs font-bold transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL 4: HYPERLOCAL RIDER ASSIGNMENT & GPS SIMULATION     */}
      {/* ========================================================= */}
      <Dialog open={showHyperlocalModal} onOpenChange={setShowHyperlocalModal}>
        <DialogContent className="sm:max-w-md p-6 rounded-3xl">
          <DialogHeader>
            <DialogTitle className="text-xl font-black text-foreground flex items-center gap-2">
              <FaMotorcycle className="text-emerald-600" />
              Hyperlocal Rider Dispatch
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm text-muted-foreground">
              Assign a delivery partner manually or broadcast test GPS coordinates.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <Select value={selectedAgentId} onValueChange={(val) => setSelectedAgentId(val || '')}>
              <SelectTrigger className="w-full rounded-xl px-4 h-11 text-sm font-bold">
                {selectedPartnerObj ? (
                  <span>
                    {selectedPartnerObj.name} ({selectedPartnerObj.vehicleNo})
                  </span>
                ) : (
                  <span className="text-muted-foreground">Select Delivery Partner...</span>
                )}
              </SelectTrigger>
              <SelectContent>
                {selectablePartnersList.map((item) => (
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
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl text-sm transition-colors disabled:opacity-50"
            >
              {assigning ? 'Assigning...' : 'Assign Delivery Partner'}
            </button>

            {order.deliveryPartnerInfo && (
              <div className="pt-3 border-t border-border space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Live Map Testing Tools
                </p>
                <button
                  type="button"
                  onClick={toggleContinuousSimulation}
                  className={`w-full flex items-center justify-center gap-2 font-bold py-2.5 rounded-xl transition-colors text-xs border ${
                    isSimulatingLive
                      ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800 animate-pulse'
                      : 'bg-emerald-600/10 hover:bg-emerald-600/20 text-emerald-800 dark:text-emerald-300 border-emerald-300/60 dark:border-emerald-800/60'
                  }`}
                >
                  <FaLocationCrosshairs size={13} />
                  {isSimulatingLive ? 'Stop Continuous Movement' : 'Start Continuous Live Movement'}
                </button>

                <button
                  type="button"
                  onClick={handleSimulateGps}
                  disabled={simulatingGps || isSimulatingLive}
                  className="w-full flex items-center justify-center gap-2 bg-background hover:bg-muted text-muted-foreground font-bold py-2 rounded-xl transition-colors disabled:opacity-50 text-xs border border-border"
                >
                  <FaBolt size={11} />
                  {simulatingGps ? 'Broadcasting Ping...' : 'Send Single GPS Ping'}
                </button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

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
                  Cancelling this paid order will automatically restock inventory, cancel Shiprocket (if synced), and trigger a Pine Labs refund of{' '}
                  <strong>{formatINR(order.totalAmount)}</strong>.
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
