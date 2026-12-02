'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Cookies from 'js-cookie'
import { motion, AnimatePresence } from 'framer-motion'
import {
  FaCircleCheck,
  FaCreditCard,
  FaPlus,
  FaHouse,
  FaBuilding,
  FaShieldHalved,
  FaLock,
  FaPen,
  FaTrashCan,
  FaLocationCrosshairs,
  FaMapLocationDot,
  FaUser,
  FaTruckFast,
  FaBolt,
} from 'react-icons/fa6'
import { useStore } from '@/components/store-provider'
import { useAuth } from '@/lib/auth-context'
import { apiClient, formatINR } from '@/lib/apiClient'
import type {
  AddressResponseDTO,
  CartBankOfferOptionDTO,
  DeliveryOptionsResponseDTO,
  DeliveryType,
} from '@/lib/types'
import { buildCombinedAddressLine, type StoredAddressProfile } from '@/lib/invoiceCalculator'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'

export default function CheckoutPage() {
  const router = useRouter()
  const { cart, showToast, storeSettings, hyperlocalEnabled } = useStore()
  const { isAuthenticated, user, loading: authLoading } = useAuth()

  const [addresses, setAddresses] = useState<AddressResponseDTO[]>([])
  const [addressProfiles, setAddressProfiles] = useState<Record<string, StoredAddressProfile>>({})
  const [selectedAddressId, setSelectedAddressId] = useState<string>('')
  const [showAddressModal, setShowAddressModal] = useState(false)
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null)
  const [paymentMethod, setPaymentMethod] = useState<'ONLINE'>('ONLINE')

  // Checkout flow state (1: Customer & Address, 2: Payment)
  const [currentStep, setCurrentStep] = useState<1 | 2>(1)

  // Customer contact fields (captured & saved with order)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [customerEmail, setCustomerEmail] = useState('')

  // Billing address (same as delivery by default, optional separate billing address)
  const [billingSameAsShipping, setBillingSameAsShipping] = useState(true)
  const [billingAddressLine, setBillingAddressLine] = useState('')
  const [billingCity, setBillingCity] = useState('')
  const [billingState, setBillingState] = useState('')
  const [billingPincode, setBillingPincode] = useState('')

  // New/edit structured address form state
  const [label, setLabel] = useState('Home')
  const [addrRecipientName, setAddrRecipientName] = useState('')
  const [addrPhone, setAddrPhone] = useState('')
  const [addrPhoneError, setAddrPhoneError] = useState('')
  const [houseNumber, setHouseNumber] = useState('')
  const [streetArea, setStreetArea] = useState('')
  const [landmark, setLandmark] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [pincode, setPincode] = useState('')
  const [lat, setLat] = useState<number | undefined>(undefined)
  const [lng, setLng] = useState<number | undefined>(undefined)
  const [locatingGps, setLocatingGps] = useState(false)
  const [pincodeError, setPincodeError] = useState('')
  const [checkingPincode, setCheckingPincode] = useState(false)
  const [placingOrder, setPlacingOrder] = useState(false)
  const [creatingAddress, setCreatingAddress] = useState(false)
  const [deliveryType, setDeliveryType] = useState<DeliveryType>('STANDARD')
  const [deliveryOptions, setDeliveryOptions] = useState<DeliveryOptionsResponseDTO | null>(null)
  const [deliveryCharge, setDeliveryCharge] = useState<number>(0)
  const [deliveryDaysLabel, setDeliveryDaysLabel] = useState<string>('3–5 Business Days')
  const [cardOffers, setCardOffers] = useState<CartBankOfferOptionDTO[]>([])
  const [loadingCardOffers, setLoadingCardOffers] = useState(false)
  const [selectedBankCardId, setSelectedBankCardId] = useState<string>('')
  const [cardBin, setCardBin] = useState<string>('')

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      const timer = setTimeout(() => {
        router.push('/auth?redirect=/checkout')
      }, 0)
      return () => clearTimeout(timer)
    }
  }, [authLoading, isAuthenticated, router])

  useEffect(() => {
    if (pincode.length === 6) {
      setCheckingPincode(true)
      setPincodeError('')
      apiClient
        .checkPincode(pincode)
        .then((res) => {
          const data = res.data.data
          if (data.cityName && data.state) {
            setCity(data.cityName)
            setState(data.state)
          } else {
            setPincodeError('Pincode details not found, please enter manually.')
          }
        })
        .catch(() => {
          setPincodeError('Could not verify pincode.')
        })
        .finally(() => setCheckingPincode(false))
    } else {
      setPincodeError('')
    }
  }, [pincode])

  useEffect(() => {
    if (isAuthenticated) {
      apiClient
        .getUserProfile()
        .then((res) => {
          const profile = res.data?.data
          if (profile) {
            setCustomerName(prev => prev || profile.name || user?.name || '')
            setCustomerPhone(prev => prev || profile.phone || '')
            setCustomerEmail(prev => prev || profile.email || '')
          }
        })
        .catch(() => {
          if (user?.name) setCustomerName(prev => prev || user.name)
        })

      apiClient
        .getUserAddresses()
        .then(async (res) => {
          const list = res.data.data.content || []
          setAddresses(list)
          const def = list.find((a) => a.isDefault) || list[0]
          if (def) setSelectedAddressId(def.id)
          else setShowAddressModal(true)

          const ids = list.map(a => a.id).filter(Boolean)
          if (ids.length > 0) {
            const token = Cookies.get('accessToken')
            const metaRes = await fetch(
              `/api/orders/address-meta?addressIds=${encodeURIComponent(ids.join(','))}`,
              { headers: token ? { Authorization: `Bearer ${token}` } : {} }
            ).catch(() => null)
            if (metaRes?.ok) {
              const json = await metaRes.json()
              if (json?.data) setAddressProfiles(json.data)
            }
          }
        })
        .catch(() => {})
    }
  }, [isAuthenticated, user?.name])

  const subtotal =
    cart?.cartTotal ||
    cart?.items.reduce((acc, item) => acc + (item.subtotal || item.currentPrice * item.qty), 0) ||
    0

  // Compute delivery fee & selectable delivery options from settings + /delivery-options
  useEffect(() => {
    const threshold = Number(storeSettings?.freeDeliveryThreshold ?? 0)
    const fallbackStdCharge = Number(storeSettings?.standardDeliveryCharge ?? 0)
    const computedStdFallback = threshold > 0 && subtotal >= threshold ? 0 : fallbackStdCharge
    const stdDays = Number(storeSettings?.standardEstimatedDays ?? 5)
    setDeliveryDaysLabel(stdDays > 2 ? `${Math.max(1, stdDays - 2)}–${stdDays} Business Days` : '3–5 Business Days')

    if (!hyperlocalEnabled) {
      setDeliveryType('STANDARD')
      setDeliveryCharge(computedStdFallback)
    }

    if (!isAuthenticated || !selectedAddressId) {
      setDeliveryOptions(null)
      setDeliveryCharge(computedStdFallback)
      return
    }

    let cancelled = false
    apiClient
      .getUserDeliveryOptions(selectedAddressId, subtotal > 0 ? subtotal : undefined)
      .then((res) => {
        if (cancelled) return
        const data = res.data?.data
        setDeliveryOptions(data || null)

        const hyperOpt = data?.options?.find((o) => o.type === 'HYPERLOCAL')
        const stdOpt = data?.options?.find((o) => o.type === 'STANDARD')

        if (hyperlocalEnabled && data?.recommendedType === 'HYPERLOCAL' && hyperOpt?.available) {
          setDeliveryType('HYPERLOCAL')
          setDeliveryCharge(hyperOpt.deliveryCharge)
        } else if (hyperlocalEnabled && deliveryType === 'HYPERLOCAL' && hyperOpt?.available) {
          setDeliveryCharge(hyperOpt.deliveryCharge)
        } else {
          setDeliveryType('STANDARD')
          setDeliveryCharge(
            stdOpt && typeof stdOpt.deliveryCharge === 'number' ? stdOpt.deliveryCharge : computedStdFallback
          )
        }

        if (stdOpt?.estimatedDays && stdOpt.estimatedDays > 0) {
          const maxD = Math.max(3, stdOpt.estimatedDays)
          setDeliveryDaysLabel(`${Math.max(1, maxD - 2)}–${maxD} Business Days`)
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDeliveryOptions(null)
          setDeliveryCharge(computedStdFallback)
        }
      })

    return () => {
      cancelled = true
    }
  }, [isAuthenticated, selectedAddressId, subtotal, storeSettings, hyperlocalEnabled])

  const selectedCardOffer = cardOffers.find((o) => o.bankCard.id === selectedBankCardId) || null
  const cardDiscountAmount =
    selectedCardOffer && selectedCardOffer.discountAmount > 0
      ? Number(selectedCardOffer.discountAmount)
      : 0
  const grandTotal = Math.max(0, subtotal + deliveryCharge - cardDiscountAmount)

  useEffect(() => {
    const cartItems = cart?.items || []
    if (!cartItems.length) {
      setCardOffers([])
      setSelectedBankCardId('')
      setCardBin('')
      return
    }

    let cancelled = false
    setLoadingCardOffers(true)
    const offerInputs = cartItems.map((item) => {
      // Calculate Card Discounts strictly on device price (excluding protection plan add-ons)
      const deviceLineTotal = item.currentPrice * item.qty
      const maybeProductId = (item as { productId?: string }).productId
      return {
        variantId: item.variantId,
        ...(maybeProductId ? { productId: maybeProductId } : {}),
        qty: item.qty,
        lineTotal: deviceLineTotal,
        subtotal: deviceLineTotal,
      }
    })

    apiClient
      .getCartBankOffers(offerInputs)
      .then((res) => {
        if (cancelled) return
        const raw = Array.isArray(res.data?.data) ? res.data.data : []
        const sorted = [...raw]
          .filter((o) => o && o.bankCard && Number(o.discountAmount) > 0)
          .sort((a, b) => Number(b.discountAmount) - Number(a.discountAmount))
        setCardOffers(sorted)
        setSelectedBankCardId((prev) =>
          prev && sorted.some((o) => o.bankCard.id === prev) ? prev : ''
        )
      })
      .catch(() => {
        if (!cancelled) setCardOffers([])
      })
      .finally(() => {
        if (!cancelled) setLoadingCardOffers(false)
      })

    return () => {
      cancelled = true
    }
  }, [cart?.items])

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast({ message: 'Geolocation is not supported by your browser', type: 'error' })
      return
    }
    setLocatingGps(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude)
        setLng(pos.coords.longitude)
        setLocatingGps(false)
        showToast({ message: 'GPS coordinates pinned for accurate delivery', type: 'success' })
      },
      () => {
        setLocatingGps(false)
        showToast({ message: 'Could not read GPS location. Please allow location access.', type: 'error' })
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanAddrPhone = addrPhone.replace(/\D/g, '')
    if (addrPhone.trim() && cleanAddrPhone.length !== 10) {
      setAddrPhoneError('Please enter a valid 10-digit contact phone number.')
      return
    }
    setAddrPhoneError('')

    const combinedAddressLine = buildCombinedAddressLine({ houseNumber, streetArea, landmark })
    if (!combinedAddressLine || !city || !state || !pincode) {
      showToast({ message: 'Please enter House/Flat No., Street/Area, City, State and PIN Code', type: 'error' })
      return
    }
    setCreatingAddress(true)
    try {
      const effectiveLat = lat != null ? Number(lat) : 28.5355
      const effectiveLng = lng != null ? Number(lng) : 77.3910
      const token = Cookies.get('accessToken')

      const dtoPayload = {
        label,
        recipientName: addrRecipientName.trim() || customerName.trim() || undefined,
        phone: cleanAddrPhone || customerPhone.replace(/\D/g, '').slice(-10) || undefined,
        landmark: landmark.trim() || undefined,
        addressLine: combinedAddressLine,
        city,
        state,
        pincode,
        lat: effectiveLat,
        lng: effectiveLng,
        latitude: effectiveLat,
        longitude: effectiveLng,
      }

      let savedAddr: AddressResponseDTO
      if (editingAddressId) {
        const res = await apiClient.updateAddress(editingAddressId, {
          ...dtoPayload,
          isDefault: addresses.find((a) => a.id === editingAddressId)?.isDefault || false,
        })
        savedAddr = res.data.data
        setAddresses((prev) => prev.map((a) => (a.id === editingAddressId ? savedAddr : a)))
        showToast({ message: 'Address updated', type: 'success' })
      } else {
        const res = await apiClient.createAddress({
          ...dtoPayload,
          isDefault: addresses.length === 0,
        })
        savedAddr = res.data.data
        setAddresses((prev) => [...prev, savedAddr])
        setSelectedAddressId(savedAddr.id)
        showToast({ message: 'Address saved', type: 'success' })
      }

      if (savedAddr?.id) {
        const metaPayload = {
          addressId: savedAddr.id,
          label,
          fullName: dtoPayload.recipientName || customerName.trim(),
          mobile: dtoPayload.phone || customerPhone.trim(),
          email: customerEmail.trim(),
          houseNumber: houseNumber.trim(),
          streetArea: streetArea.trim(),
          landmark: landmark.trim(),
          addressLine: combinedAddressLine,
          city: city.trim(),
          state: state.trim(),
          pincode: pincode.trim(),
          lat: effectiveLat,
          lng: effectiveLng,
        }
        setAddressProfiles(prev => ({
          ...prev,
          [savedAddr.id]: { ...metaPayload, updatedAt: new Date().toISOString() },
        }))
        await fetch('/api/orders/address-meta', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(metaPayload),
        }).catch(() => {})
      }

      setShowAddressModal(false)
      setEditingAddressId(null)
      setLabel('Home')
      setAddrRecipientName('')
      setAddrPhone('')
      setAddrPhoneError('')
      setHouseNumber('')
      setStreetArea('')
      setLandmark('')
      setCity('')
      setState('')
      setPincode('')
      setLat(undefined)
      setLng(undefined)
    } catch (err: any) {
      showToast({ message: err.response?.data?.message || 'Failed to save address', type: 'error' })
    } finally {
      setCreatingAddress(false)
    }
  }

  const openNewAddress = () => {
    setEditingAddressId(null)
    setLabel('Home')
    setAddrRecipientName(customerName.trim())
    const cleanDefaultPhone = customerPhone.replace(/\D/g, '')
    setAddrPhone(cleanDefaultPhone.length > 10 ? cleanDefaultPhone.slice(-10) : cleanDefaultPhone)
    setAddrPhoneError('')
    setHouseNumber('')
    setStreetArea('')
    setLandmark('')
    setCity('')
    setState('')
    setPincode('')
    setLat(undefined)
    setLng(undefined)
    setShowAddressModal(true)
  }

  const openEditAddress = (addr: AddressResponseDTO, e: React.MouseEvent) => {
    e.stopPropagation()
    const profile = addressProfiles[addr.id]
    setEditingAddressId(addr.id)
    setLabel(addr.label)
    setAddrRecipientName(addr.recipientName || profile?.fullName || '')
    const rawPhone = (addr.phone || profile?.mobile || '').replace(/\D/g, '')
    setAddrPhone(rawPhone.length > 10 ? rawPhone.slice(-10) : rawPhone)
    setAddrPhoneError('')
    if (profile?.houseNumber || profile?.streetArea) {
      setHouseNumber(profile.houseNumber || '')
      setStreetArea(profile.streetArea || '')
      setLandmark(addr.landmark || profile.landmark || '')
    } else {
      const cleanLine = (addr.addressLine || '').replace(/,\s*Landmark:\s*([^,]+)$/i, '')
      const landmarkMatch = (addr.addressLine || '').match(/(?:Landmark\s*:\s*|Near\s+)([^,]+)$/i)
      const parts = cleanLine.split(',').map(s => s.trim()).filter(Boolean)
      setHouseNumber(parts[0] || cleanLine)
      setStreetArea(parts.slice(1).join(', ') || '')
      setLandmark(addr.landmark || landmarkMatch?.[1]?.trim() || '')
    }
    setCity(addr.city)
    setState(addr.state)
    setPincode(addr.pincode)
    setLat(addr.lat)
    setLng(addr.lng)
    setShowAddressModal(true)
  }

  const handleDeleteAddress = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm('Are you sure you want to delete this address?')) return
    try {
      await apiClient.deleteAddress(id)
      setAddresses((prev) => prev.filter((a) => a.id !== id))
      if (selectedAddressId === id) setSelectedAddressId('')
      showToast({ message: 'Address deleted', type: 'success' })
    } catch (err: any) {
      showToast({ message: err.response?.data?.message || 'Failed to delete address', type: 'error' })
    }
  }

  const validateCustomerAndAddressStep = (): boolean => {
    const cleanPhone = customerPhone.replace(/\D/g, '')
    if (!customerName.trim()) {
      showToast({ message: 'Please enter customer full name', type: 'error' })
      setCurrentStep(1)
      return false
    }
    if (cleanPhone.length < 10) {
      showToast({ message: 'Please enter a valid 10-digit mobile number', type: 'error' })
      setCurrentStep(1)
      return false
    }
    if (!customerEmail.trim() || !customerEmail.includes('@')) {
      showToast({ message: 'Please enter a valid email address', type: 'error' })
      setCurrentStep(1)
      return false
    }
    if (!selectedAddressId) {
      showToast({ message: 'Please select or add a delivery address', type: 'error' })
      setCurrentStep(1)
      return false
    }
    if (!billingSameAsShipping) {
      if (!billingAddressLine.trim() || !billingCity.trim() || !billingState.trim() || billingPincode.trim().length < 6) {
        showToast({ message: 'Please complete the billing address details', type: 'error' })
        setCurrentStep(1)
        return false
      }
    }
    return true
  }

  const handlePlaceOrder = async () => {
    if (placingOrder) return
    if (!validateCustomerAndAddressStep()) return

    if (selectedCardOffer?.requiresBinCheck) {
      const cleanBin = cardBin.replace(/\D/g, '')
      if (cleanBin.length !== 6) {
        showToast({
          message: 'Please enter the first 6 digits of your eligible bank card.',
          type: 'error',
        })
        setCurrentStep(2)
        return
      }
    }

    const chosenAddress = addresses.find(a => a.id === selectedAddressId)
    const chosenProfile = chosenAddress ? addressProfiles[chosenAddress.id] : undefined

    setPlacingOrder(true)
    let redirectingToGateway = false
    try {
      const res = await apiClient.placeOrder({
        addressId: selectedAddressId,
        paymentMethod: 'ONLINE',
        ...(hyperlocalEnabled ? { deliveryType } : {}),
        ...(selectedBankCardId ? { bankCardId: selectedBankCardId } : {}),
        ...(selectedCardOffer?.requiresBinCheck && cardBin.replace(/\D/g, '').length === 6
          ? { cardBin: cardBin.replace(/\D/g, '') }
          : {}),
        returnUrl: `${window.location.origin}/payment/callback`,
      })
      const order = res.data.data

      if (order?.id) {
        sessionStorage.setItem('pendingPaymentOrderId', order.id)
        sessionStorage.removeItem('lastOrderId')

        const itemMeta: Record<string, { variantId: string; sku?: string }> = {}
        for (const cItem of cart?.items || []) {
          if (cItem.variantId) {
            itemMeta[cItem.variantId] = {
              variantId: cItem.variantId,
              sku: cItem.sku || undefined,
            }
          }
        }

        const orderRecordPayload = {
          orderId: order.id,
          orderNumber: order.orderNumber,
          addressId: selectedAddressId,
          customer: {
            fullName: customerName.trim(),
            mobile: customerPhone.trim(),
            email: customerEmail.trim(),
          },
          shippingAddress: {
            label: chosenAddress?.label || chosenProfile?.label || 'Delivery Address',
            houseNumber: chosenProfile?.houseNumber || '',
            streetArea: chosenProfile?.streetArea || '',
            landmark: chosenProfile?.landmark || '',
            addressLine: chosenProfile?.addressLine || chosenAddress?.addressLine || '',
            city: chosenAddress?.city || '',
            state: chosenAddress?.state || '',
            pincode: chosenAddress?.pincode || '',
            lat: chosenAddress?.lat,
            lng: chosenAddress?.lng,
          },
          billingAddress: billingSameAsShipping
            ? {
                sameAsShipping: true,
                addressLine: chosenProfile?.addressLine || chosenAddress?.addressLine || '',
                city: chosenAddress?.city || '',
                state: chosenAddress?.state || '',
                pincode: chosenAddress?.pincode || '',
              }
            : {
                sameAsShipping: false,
                fullName: customerName.trim(),
                mobile: customerPhone.trim(),
                email: customerEmail.trim(),
                addressLine: billingAddressLine.trim(),
                city: billingCity.trim(),
                state: billingState.trim(),
                pincode: billingPincode.trim(),
              },
          itemMeta,
        }

        try {
          sessionStorage.setItem(`pendingOrderMeta_${order.id}`, JSON.stringify(orderRecordPayload))
        } catch {}

        const token = Cookies.get('accessToken')
        await fetch('/api/orders/record', {
          method: 'POST',
          keepalive: true,
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify(orderRecordPayload),
        }).catch(() => {})
      }

      if (order?.paymentUrl) {
        redirectingToGateway = true
        showToast({ message: 'Redirecting to Pine Labs secure payment...', type: 'info' })
        window.location.href = order.paymentUrl
        return
      }
      if (order?.id) {
        router.push(`/orders/${order.id}/payment-status`)
        return
      }
      showToast({ message: 'Payment link could not be generated. Please check your orders.', type: 'error' })
      router.push('/account/orders')
    } catch (err: any) {
      showToast({ message: err.response?.data?.message || 'Failed to place order', type: 'error' })
    } finally {
      if (!redirectingToGateway) {
        setPlacingOrder(false)
      }
    }
  }

  if (authLoading) {
    return (
      <div className="flex min-h-[60vh] justify-center items-center">
        <div className="size-10 animate-spin rounded-full border-4 border-primary border-t-transparent shadow-md" />
      </div>
    )
  }

  const selectedAddress = addresses.find((a) => a.id === selectedAddressId)

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 lg:px-8 font-sans">
      <div className="mb-8 flex items-center justify-between">
        <h1 className="text-3xl font-black tracking-tight text-foreground">Secure Checkout</h1>
        <div className="hidden sm:flex items-center gap-2 text-muted-foreground text-sm font-semibold bg-muted/50 px-3 py-1.5 rounded-full border border-border">
          <FaLock size={12} /> 256-bit Encryption
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.5fr_1fr]">
        {/* LEFT COLUMN: Accordion Steps */}
        <div className="flex flex-col gap-6">
          {/* STEP 1: SHIPPING ADDRESS */}
          <div
            className={`rounded-3xl border transition-all duration-300 ${
              currentStep === 1
                ? 'border-primary/30 bg-card shadow-sm ring-1 ring-primary/10'
                : 'border-border bg-card/50 hover:bg-card hover:border-primary/20'
            }`}
          >
            <div
              className="flex items-center justify-between p-6 cursor-pointer"
              onClick={() => setCurrentStep(1)}
            >
              <div className="flex items-center gap-4">
                <div
                  className={`grid size-8 place-items-center rounded-full font-black text-sm transition-colors ${
                    currentStep === 1 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                  }`}
                >
                  1
                </div>
                <div>
                  <h2
                    className={`text-lg font-bold ${
                      currentStep === 1 ? 'text-foreground' : 'text-muted-foreground'
                    }`}
                  >
                    Shipping Address
                  </h2>
                  {currentStep !== 1 && selectedAddress && (
                    <p className="text-sm text-muted-foreground font-medium mt-0.5 truncate max-w-[220px] sm:max-w-xs">
                      {selectedAddress.addressLine}, {selectedAddress.city} - {selectedAddress.pincode}
                    </p>
                  )}
                </div>
              </div>
              {currentStep !== 1 && (
                <button
                  type="button"
                  className="text-primary text-sm font-bold px-3 py-1 hover:bg-primary/10 rounded-lg transition-colors"
                >
                  Edit
                </button>
              )}
            </div>

            <AnimatePresence>
              {currentStep === 1 && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="px-6 pb-6 pt-2 space-y-6">
                    {/* Customer Contact Details */}
                    <div className="rounded-2xl border border-border bg-muted/20 p-4 sm:p-5 space-y-4">
                      <div className="flex items-center gap-2 text-sm font-black text-foreground">
                        <FaUser size={13} className="text-primary" />
                        <span>Customer Contact Details</span>
                      </div>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                            Full Name <span className="text-destructive">*</span>
                          </label>
                          <input
                            type="text"
                            value={customerName}
                            onChange={(e) => setCustomerName(e.target.value)}
                            placeholder="Customer full name"
                            required
                            className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                            Mobile Number <span className="text-destructive">*</span>
                          </label>
                          <input
                            type="tel"
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value.replace(/[^0-9+\-\s]/g, ''))}
                            placeholder="+91 98765 43210"
                            required
                            className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                            Email Address <span className="text-destructive">*</span>
                          </label>
                          <input
                            type="email"
                            value={customerEmail}
                            onChange={(e) => setCustomerEmail(e.target.value)}
                            placeholder="you@example.com"
                            required
                            className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                          />
                        </div>
                      </div>
                    </div>

                    {addresses.length === 0 ? (
                      <div className="text-center py-8 rounded-2xl border-2 border-dashed border-border bg-muted/30">
                        <p className="text-muted-foreground mb-4">No saved addresses found.</p>
                        <button
                          type="button"
                          onClick={() => setShowAddressModal(true)}
                          className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 transition-transform hover:scale-105 active:scale-95"
                        >
                          <FaPlus /> Add New Address
                        </button>
                      </div>
                    ) : (
                      <div className="grid gap-4 sm:grid-cols-2">
                        {addresses.map((addr) => {
                          const isSelected = selectedAddressId === addr.id
                          return (
                            <div
                              key={addr.id}
                              onClick={() => setSelectedAddressId(addr.id)}
                              className={`group cursor-pointer rounded-2xl border-2 p-5 transition-all ${
                                isSelected
                                  ? 'border-primary bg-primary/5 shadow-sm'
                                  : 'border-border bg-background hover:border-primary/30 hover:bg-muted/30'
                              }`}
                            >
                              <div className="flex items-center justify-between mb-3">
                                <div className="flex items-center gap-2">
                                  {addr.label.toLowerCase().includes('office') ? (
                                    <FaBuilding className={isSelected ? 'text-primary' : 'text-muted-foreground'} />
                                  ) : (
                                    <FaHouse className={isSelected ? 'text-primary' : 'text-muted-foreground'} />
                                  )}
                                  <span
                                    className={`text-sm font-black uppercase tracking-wider ${
                                      isSelected ? 'text-primary' : 'text-foreground'
                                    }`}
                                  >
                                    {addr.label}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  {addr.isDefault && (
                                    <span className="text-[10px] font-bold bg-muted px-2 py-1 rounded-md text-muted-foreground">
                                      DEFAULT
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={(e) => openEditAddress(addr, e)}
                                    className="p-1.5 text-muted-foreground hover:text-primary hover:bg-primary/10 rounded-md transition-colors"
                                  >
                                    <FaPen size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => handleDeleteAddress(addr.id, e)}
                                    className="p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-md transition-colors"
                                  >
                                    <FaTrashCan size={12} />
                                  </button>
                                </div>
                              </div>
                              {(addr.recipientName || addr.phone || addressProfiles[addr.id]?.fullName || addressProfiles[addr.id]?.mobile) && (
                                <p className="text-xs font-bold text-foreground/90 mb-1">
                                  {addr.recipientName || addressProfiles[addr.id]?.fullName}
                                  {(addr.phone || addressProfiles[addr.id]?.mobile) && (
                                    <span className="font-mono text-muted-foreground font-semibold ml-2">
                                      {addr.phone || addressProfiles[addr.id]?.mobile}
                                    </span>
                                  )}
                                </p>
                              )}
                              <p className="text-sm font-bold text-foreground leading-snug">{addr.addressLine}</p>
                              {(addr.landmark || addressProfiles[addr.id]?.landmark) && (
                                <p className="text-[11px] text-muted-foreground mt-1">
                                  Landmark: {addr.landmark || addressProfiles[addr.id]?.landmark}
                                </p>
                              )}
                              <p className="text-xs text-muted-foreground mt-1.5 font-medium">
                                {addr.city}, {addr.state} - {addr.pincode}
                              </p>
                              {addr.lat != null && addr.lng != null && (
                                <p className="mt-2 inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                  <FaMapLocationDot size={10} /> GPS pinned
                                </p>
                              )}
                            </div>
                          )
                        })}

                        {/* Add New Button Card */}
                        <div
                          onClick={openNewAddress}
                          className="cursor-pointer rounded-2xl border-2 border-dashed border-border bg-muted/20 flex flex-col items-center justify-center p-5 min-h-[120px] transition-all hover:bg-muted/40 hover:border-primary/50 text-muted-foreground hover:text-primary group"
                        >
                          <div className="size-10 rounded-full bg-background border border-border flex items-center justify-center mb-2 group-hover:scale-110 transition-transform">
                            <FaPlus />
                          </div>
                          <span className="text-sm font-bold">Add New Address</span>
                        </div>
                      </div>
                    )}

                    {/* Billing Address Option */}
                    <div className="rounded-2xl border border-border bg-muted/15 p-4 space-y-3">
                      <label className="flex items-center gap-2.5 text-sm font-bold text-foreground cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={billingSameAsShipping}
                          onChange={(e) => setBillingSameAsShipping(e.target.checked)}
                          className="size-4 rounded accent-primary cursor-pointer"
                        />
                        <span>Billing address is the same as delivery address</span>
                      </label>

                      {!billingSameAsShipping && (
                        <div className="grid gap-3 pt-2 sm:grid-cols-2 border-t border-border/60">
                          <div className="sm:col-span-2 space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                              Billing Street / Address
                            </label>
                            <input
                              type="text"
                              value={billingAddressLine}
                              onChange={(e) => setBillingAddressLine(e.target.value)}
                              placeholder="House/Office No, Building, Street, Area"
                              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-primary"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                              Billing City
                            </label>
                            <input
                              type="text"
                              value={billingCity}
                              onChange={(e) => setBillingCity(e.target.value)}
                              placeholder="City"
                              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-primary"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                              Billing State
                            </label>
                            <input
                              type="text"
                              value={billingState}
                              onChange={(e) => setBillingState(e.target.value)}
                              placeholder="State"
                              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-primary"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                              Billing PIN Code
                            </label>
                            <input
                              type="text"
                              maxLength={6}
                              value={billingPincode}
                              onChange={(e) => setBillingPincode(e.target.value.replace(/\D/g, ''))}
                              placeholder="6-digit PIN"
                              className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-primary"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {addresses.length > 0 && (
                      <div className="mt-6 flex justify-end border-t border-border pt-6">
                        <button
                          type="button"
                          onClick={() => {
                            if (validateCustomerAndAddressStep()) {
                              setCurrentStep(2)
                            }
                          }}
                          className="rounded-xl bg-primary px-8 py-3.5 text-sm font-bold text-primary-foreground hover:bg-primary/90 shadow transition-transform active:scale-95 flex items-center gap-2"
                        >
                          Continue to Payment
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* STEP 2: PAYMENT METHOD */}
          <div
            className={`rounded-3xl border transition-all duration-300 ${
              currentStep === 2
                ? 'border-primary/30 bg-card shadow-sm ring-1 ring-primary/10'
                : 'border-border bg-card/50'
            }`}
          >
            <div
              className={`flex items-center gap-4 p-6 ${
                !selectedAddressId ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
              }`}
              onClick={() => {
                if (selectedAddressId) setCurrentStep(2)
              }}
            >
              <div
                className={`grid size-8 place-items-center rounded-full font-black text-sm transition-colors ${
                  currentStep === 2 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                }`}
              >
                2
              </div>
              <h2
                className={`text-lg font-bold ${
                  currentStep === 2 ? 'text-foreground' : 'text-muted-foreground'
                }`}
              >
                Payment Method
              </h2>
            </div>

            <AnimatePresence>
              {currentStep === 2 && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="px-6 pb-6 pt-2">
                    {/* Feature-flag gated Delivery Selector vs Standard Banner */}
                    {hyperlocalEnabled && deliveryOptions?.options?.length ? (
                      <div className="mb-5 space-y-2.5">
                        <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          Select Delivery Speed
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2">
                          {deliveryOptions.options.map((opt) => {
                            const selected = deliveryType === opt.type
                            const isHyperlocal = opt.type === 'HYPERLOCAL'
                            return (
                              <label
                                key={opt.type}
                                className={`flex flex-col justify-between gap-2 rounded-2xl border-2 p-4 transition-all ${
                                  !opt.available
                                    ? 'opacity-50 cursor-not-allowed border-border bg-muted/20'
                                    : selected
                                      ? 'border-primary bg-primary/5 cursor-pointer shadow-xs'
                                      : 'border-border bg-background hover:border-primary/40 cursor-pointer'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name="deliveryType"
                                  value={opt.type}
                                  disabled={!opt.available}
                                  checked={selected}
                                  onChange={() => {
                                    setDeliveryType(opt.type)
                                    setDeliveryCharge(opt.deliveryCharge)
                                  }}
                                  className="sr-only"
                                />
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground">
                                    {isHyperlocal ? (
                                      <FaBolt size={13} className="text-orange-500" />
                                    ) : (
                                      <FaTruckFast size={13} className="text-blue-600" />
                                    )}
                                    {opt.label}
                                  </span>
                                  <span className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                                    {opt.available
                                      ? opt.deliveryCharge === 0
                                        ? 'Free'
                                        : formatINR(opt.deliveryCharge)
                                      : 'Unavailable'}
                                  </span>
                                </div>
                                <p className="text-xs text-muted-foreground font-medium">
                                  {opt.available ? opt.description : opt.unavailableReason || 'Not serviceable'}
                                </p>
                              </label>
                            )
                          })}
                        </div>
                      </div>
                    ) : (
                      <div className="mb-5 rounded-2xl border border-blue-200/80 dark:border-zinc-700 bg-blue-50/70 dark:bg-zinc-800/70 p-4 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-600/10 text-blue-600 dark:bg-zinc-900 dark:text-zinc-100">
                            <FaTruckFast size={18} />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-foreground">
                              Standard Courier Delivery ({deliveryDaysLabel}) —{' '}
                              <span className={deliveryCharge === 0 ? 'text-emerald-600 dark:text-emerald-400' : ''}>
                                {deliveryCharge === 0 ? 'Free' : formatINR(deliveryCharge)}
                              </span>
                            </p>
                            <p className="text-xs text-muted-foreground font-medium mt-0.5">
                              Insured pan-India shipping via verified courier partners
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid gap-4">
                      {[
                        {
                          id: 'ONLINE' as const,
                          label: 'Online Payment (UPI, Cards, Wallets, NetBanking)',
                          desc: 'Instant verification & automatic refund protection powered by Pine Labs',
                          icon: FaCreditCard,
                        },
                      ].map((method) => {
                        const isSelected = paymentMethod === method.id
                        return (
                          <label
                            key={method.id}
                            className={`group relative flex flex-col gap-1 rounded-2xl border-2 p-5 transition-all cursor-pointer ${
                              isSelected
                                ? 'border-primary bg-primary/5 shadow-sm'
                                : 'border-border bg-background hover:border-primary/30 hover:bg-muted/30'
                            }`}
                          >
                            <input
                              type="radio"
                              name="payment"
                              value={method.id}
                              checked={isSelected}
                              onChange={() => setPaymentMethod(method.id)}
                              className="sr-only"
                            />
                            <div className="flex items-center justify-between mb-2">
                              <method.icon
                                size={24}
                                className={`${
                                  isSelected ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'
                                } transition-colors`}
                              />
                              <div
                                className={`size-5 rounded-full border-2 flex items-center justify-center transition-colors ${
                                  isSelected ? 'border-primary' : 'border-muted-foreground/30'
                                }`}
                              >
                                {isSelected && <div className="size-2.5 rounded-full bg-primary" />}
                              </div>
                            </div>
                            <span className={`text-base font-bold ${isSelected ? 'text-primary' : 'text-foreground'}`}>
                              {method.label}
                            </span>
                            <span className="text-xs text-muted-foreground font-medium">{method.desc}</span>
                          </label>
                        )
                      })}
                    </div>

                    {/* Bank & Card Instant Discounts */}
                    {(loadingCardOffers || cardOffers.length > 0) && (
                      <div className="mt-6 rounded-2xl border border-border bg-muted/20 p-4 sm:p-5 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-extrabold text-foreground flex items-center gap-2">
                            <FaCreditCard size={14} className="text-emerald-600" />
                            <span>Bank &amp; Card Instant Discounts</span>
                          </h3>
                          {cardDiscountAmount > 0 && (
                            <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                              Saving {formatINR(cardDiscountAmount)}
                            </span>
                          )}
                        </div>

                        {loadingCardOffers ? (
                          <div className="h-14 rounded-xl bg-muted animate-pulse" />
                        ) : (
                          <div className="space-y-2.5">
                            <label
                              className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 cursor-pointer transition-all ${
                                !selectedBankCardId
                                  ? 'border-primary bg-primary/5'
                                  : 'border-border bg-background hover:bg-muted/30'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <input
                                  type="radio"
                                  name="bankCardOffer"
                                  checked={!selectedBankCardId}
                                  onChange={() => {
                                    setSelectedBankCardId('')
                                    setCardBin('')
                                  }}
                                  className="accent-primary"
                                />
                                <div>
                                  <p className="text-xs sm:text-sm font-bold text-foreground">
                                    No Card Offer — All Payment Methods Allowed
                                  </p>
                                  <p className="text-[11px] text-muted-foreground">
                                    Pay via UPI, Credit/Debit Card, NetBanking, or Wallets
                                  </p>
                                </div>
                              </div>
                            </label>

                            {cardOffers.map((offer) => {
                              const checked = selectedBankCardId === offer.bankCard.id
                              return (
                                <label
                                  key={offer.bankCard.id}
                                  className={`flex flex-col gap-2.5 rounded-xl border p-3.5 cursor-pointer transition-all ${
                                    checked
                                      ? 'border-emerald-600 bg-emerald-50/60 dark:border-emerald-500 dark:bg-emerald-950/25'
                                      : 'border-border bg-background hover:bg-muted/30'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-3">
                                    <div className="flex items-center gap-3 min-w-0">
                                      <input
                                        type="radio"
                                        name="bankCardOffer"
                                        checked={checked}
                                        onChange={() => {
                                          setSelectedBankCardId(offer.bankCard.id)
                                          setCardBin('')
                                        }}
                                        className="accent-emerald-600"
                                      />
                                      <div className="w-11 h-8 rounded-lg border border-border bg-white flex items-center justify-center p-1 shrink-0 overflow-hidden">
                                        {offer.bankCard.imageUrl ? (
                                          <img
                                            src={offer.bankCard.imageUrl}
                                            alt={offer.bankCard.name}
                                            className="w-full h-full object-contain"
                                          />
                                        ) : (
                                          <FaCreditCard size={13} className="text-muted-foreground" />
                                        )}
                                      </div>
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5">
                                          <p className="text-xs sm:text-sm font-bold text-foreground truncate">
                                            {offer.bankCard.name}
                                          </p>
                                          <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[9px] font-bold uppercase text-muted-foreground">
                                            {offer.bankCard.cardType}
                                          </span>
                                        </div>
                                        {offer.bankCard.tagline && (
                                          <p className="text-[11px] text-muted-foreground truncate">
                                            {offer.bankCard.tagline}
                                          </p>
                                        )}
                                      </div>
                                    </div>

                                    <span className="shrink-0 text-xs sm:text-sm font-black text-emerald-600 dark:text-emerald-400">
                                      -{formatINR(Number(offer.discountAmount))}
                                    </span>
                                  </div>

                                  {checked && (
                                    <div className="pl-7 space-y-2">
                                      {offer.requiresBinCheck && (
                                        <div>
                                          <label className="block text-[11px] font-bold text-foreground mb-1">
                                            Enter First 6 Digits of Card (BIN Check)
                                          </label>
                                          <input
                                            type="text"
                                            inputMode="numeric"
                                            maxLength={6}
                                            value={cardBin}
                                            onChange={(e) =>
                                              setCardBin(e.target.value.replace(/\D/g, '').slice(0, 6))
                                            }
                                            placeholder="e.g. 411111"
                                            className="w-44 px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                          />
                                        </div>
                                      )}
                                      <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-lg px-2.5 py-1.5">
                                        Cards-Only Checkout: UPI and Wallets will be disabled on Pine Labs when this Card Discount is active.
                                      </p>
                                    </div>
                                  )}
                                </label>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="mt-6 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-4 flex items-center gap-3 text-emerald-700 dark:text-emerald-400">
                      <FaShieldHalved size={24} />
                      <div>
                        <p className="text-sm font-bold">100% Secure Payment</p>
                        <p className="text-xs font-medium opacity-80">
                          Your payment information is safely processed.
                        </p>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* RIGHT COLUMN: Order Summary */}
        <div>
          <div className="sticky top-24 rounded-3xl border border-border bg-card/60 backdrop-blur-xl p-6 shadow-xs ring-1 ring-white/10">
            <h2 className="text-xl font-black mb-6">Order Summary</h2>

            <div className="flex flex-col gap-4 border-b border-border/50 pb-6 max-h-[350px] overflow-y-auto pr-2 scrollbar-thin">
              {cart?.items.map((item) => {
                const primaryImage = item.primaryImage || '/placeholder.png'
                return (
                  <div key={item.id} className="flex gap-4 group">
                    <div className="relative size-16 shrink-0 overflow-hidden rounded-2xl border border-border/50 bg-background">
                      <img
                        src={primaryImage}
                        alt={item.productName}
                        className="h-full w-full object-contain p-1.5 transition-transform group-hover:scale-110"
                      />
                    </div>
                    <div className="flex-1 flex flex-col justify-center">
                      <p className="text-sm font-bold leading-tight line-clamp-2">{item.productName}</p>
                      <div className="flex justify-between items-center mt-1">
                        <p className="text-xs text-muted-foreground font-medium">
                          {item.variantName} x {item.qty}
                        </p>
                        <p className="text-sm font-black">
                          {formatINR(item.subtotal || (item.currentPrice + Number(item.protectionPlanPrice || 0)) * item.qty)}
                        </p>
                      </div>
                      {item.protectionPlanName && Number(item.protectionPlanPrice || 0) > 0 && (
                        <p className="mt-1 text-[11px] font-semibold text-teal-600 dark:text-teal-400 flex items-center gap-1">
                          <FaShieldHalved size={10} />
                          <span>
                            {item.protectionPlanProvider || 'Onsitego'} {item.protectionPlanName}
                            {item.protectionPlanTenure ? ` (${item.protectionPlanTenure})` : ''} (+
                            {formatINR(Number(item.protectionPlanPrice) * item.qty)})
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="mt-6 flex flex-col gap-3 text-sm">
              <div className="flex justify-between text-muted-foreground font-semibold">
                <span>Subtotal</span>
                <span>{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between items-center text-muted-foreground font-semibold">
                <span>
                  {hyperlocalEnabled && deliveryType === 'HYPERLOCAL'
                    ? 'Express Hyperlocal Delivery'
                    : `Standard Courier Delivery (${deliveryDaysLabel})`}
                </span>
                {deliveryCharge === 0 ? (
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-md">
                    Free
                  </span>
                ) : (
                  <span className="font-bold text-foreground">{formatINR(deliveryCharge)}</span>
                )}
              </div>
              {cardDiscountAmount > 0 && selectedCardOffer && (
                <div className="flex justify-between items-center text-emerald-600 dark:text-emerald-400 font-bold">
                  <span className="truncate pr-2">Card Discount ({selectedCardOffer.bankCard.name})</span>
                  <span className="shrink-0">-{formatINR(cardDiscountAmount)}</span>
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-border/50 pt-6 text-xl font-black">
              <span>Total</span>
              <span className="text-primary">{formatINR(grandTotal)}</span>
            </div>

            <button
              type="button"
              onClick={handlePlaceOrder}
              disabled={placingOrder || currentStep !== 2 || !selectedAddressId}
              className="mt-8 flex w-full items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-4 font-black text-lg text-primary-foreground shadow-lg shadow-primary/20 hover:bg-primary/90 disabled:opacity-50 disabled:shadow-none transition-all hover:-translate-y-0.5 active:translate-y-0"
            >
              {placingOrder ? (
                <>
                  <span className="size-5 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                  Redirecting to Pine Labs...
                </>
              ) : (
                <>
                  Pay {formatINR(grandTotal)} Online <FaCircleCheck size={20} />
                </>
              )}
            </button>

            <p className="text-center text-xs text-muted-foreground font-medium mt-4">
              By placing your order, you agree to our Terms of Service and Privacy Policy.
            </p>
          </div>
        </div>
      </div>

      {/* Add/Edit Address Modal */}
      <Dialog open={showAddressModal} onOpenChange={setShowAddressModal}>
        <DialogContent className="sm:max-w-md p-6 rounded-3xl">
          <DialogHeader className="mb-4">
            <DialogTitle className="text-2xl font-black">
              {editingAddressId ? 'Edit Address' : 'Add New Address'}
            </DialogTitle>
            <DialogDescription className="text-sm font-semibold">
              Enter your shipping details below.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveAddress} className="space-y-4">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Address Label
              </label>
              <div className="flex gap-2">
                {['Home', 'Office', 'Other'].map((lbl) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => setLabel(lbl)}
                    className={`px-4 py-2 text-sm font-bold rounded-xl border transition-all ${
                      label === lbl
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border bg-background hover:bg-muted text-foreground'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:col-span-2">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  Recipient Name
                </label>
                <input
                  type="text"
                  value={addrRecipientName}
                  onChange={(e) => setAddrRecipientName(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary font-semibold transition-all"
                  placeholder="Recipient full name"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  Contact Phone (10 digits)
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={addrPhone}
                  onChange={(e) => {
                    setAddrPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                    setAddrPhoneError('')
                  }}
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm font-mono outline-none focus:border-primary focus:ring-1 focus:ring-primary font-semibold transition-all"
                  placeholder="9876543210"
                />
                {addrPhoneError && <p className="text-[11px] text-rose-500 font-bold">{addrPhoneError}</p>}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  House / Flat No. <span className="text-destructive">*</span>
                </label>
                <input
                  type="text"
                  value={houseNumber}
                  onChange={(e) => setHouseNumber(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary font-semibold transition-all"
                  placeholder="e.g. Flat 402, Plot 14"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                  Landmark (Optional)
                </label>
                <input
                  type="text"
                  value={landmark}
                  onChange={(e) => setLandmark(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary font-semibold transition-all"
                  placeholder="Near Metro / Park"
                />
              </div>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">
                Street / Area <span className="text-destructive">*</span>
              </label>
              <input
                type="text"
                value={streetArea}
                onChange={(e) => setStreetArea(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary font-semibold transition-all"
                placeholder="Building, Road Name, Sector / Colony"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary font-semibold transition-all"
                  placeholder="Noida"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">State</label>
                <input
                  type="text"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary font-semibold transition-all"
                  placeholder="Uttar Pradesh"
                  required
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Pincode</label>
              <div className="relative">
                <input
                  type="text"
                  maxLength={6}
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                  required
                  className="w-full mt-1.5 px-4 py-3 bg-background border-2 border-border rounded-xl text-sm font-semibold outline-none focus:border-primary transition-colors"
                  placeholder="e.g. 201301"
                />
                {checkingPincode && (
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-bold">
                    Checking...
                  </span>
                )}
              </div>
              {pincodeError && <p className="text-xs text-amber-500 font-bold mt-1.5">{pincodeError}</p>}
            </div>

            {/* Optional GPS Pin for Delivery Accuracy */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 p-3">
              <div className="text-xs">
                <p className="font-bold text-foreground">GPS Location (Optional)</p>
                <p className="text-muted-foreground">
                  {lat != null && lng != null
                    ? `${lat.toFixed(4)}, ${lng.toFixed(4)}`
                    : 'Helps pinpoint your delivery location'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleUseCurrentLocation}
                disabled={locatingGps}
                className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 text-primary px-3 py-2 text-xs font-bold hover:bg-primary/20 transition-colors shrink-0 disabled:opacity-50"
              >
                <FaLocationCrosshairs size={12} />
                {locatingGps ? 'Locating...' : lat != null ? 'Update GPS' : 'Use GPS'}
              </button>
            </div>

            <div className="sm:col-span-2 mt-4">
              <button
                type="submit"
                disabled={creatingAddress}
                className="w-full mt-2 bg-primary text-primary-foreground font-black py-3.5 rounded-xl shadow-lg hover:bg-primary/90 hover:shadow-xl hover:-translate-y-0.5 active:translate-y-0 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {creatingAddress ? 'Saving...' : editingAddressId ? 'Save Changes' : 'Save Address'}
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  )
}
