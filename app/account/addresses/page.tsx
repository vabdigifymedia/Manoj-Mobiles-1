'use client'

import { useEffect, useState } from 'react'
import Cookies from 'js-cookie'
import { apiClient } from '@/lib/apiClient'
import type { AddressResponseDTO } from '@/lib/types'
import { buildCombinedAddressLine, type StoredAddressProfile } from '@/lib/invoiceCalculator'
import { FaMapLocationDot, FaPlus, FaPen, FaTrashCan, FaUser, FaPhone, FaLocationDot } from 'react-icons/fa6'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useStore } from '@/components/store-provider'
import { AddressLocationPicker } from '@/components/address/AddressLocationPicker'

function normalizeTenDigits(val?: string | null): string {
  const digits = (val || '').replace(/\D/g, '')
  if (digits.length > 10 && digits.startsWith('91')) return digits.slice(-10)
  return digits.slice(0, 10)
}

export default function AddressesPage() {
  const { showToast } = useStore()
  const [addresses, setAddresses] = useState<AddressResponseDTO[]>([])
  const [addressProfiles, setAddressProfiles] = useState<Record<string, StoredAddressProfile>>({})
  const [profileDefaults, setProfileDefaults] = useState<{ name: string; phone: string }>({ name: '', phone: '' })
  const [loading, setLoading] = useState(true)

  // Add/Edit Address Form State
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  const [label, setLabel] = useState('Home')
  const [recipientName, setRecipientName] = useState('')
  const [phone, setPhone] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [houseNumber, setHouseNumber] = useState('')
  const [streetArea, setStreetArea] = useState('')
  const [landmark, setLandmark] = useState('')
  const [pincode, setPincode] = useState('')
  const [city, setCity] = useState('')
  const [state, setState] = useState('')
  const [isDefault, setIsDefault] = useState(false)
  const [checkingPincode, setCheckingPincode] = useState(false)
  const [pincodeError, setPincodeError] = useState('')
  const [lat, setLat] = useState<number | undefined>(undefined)
  const [lng, setLng] = useState<number | undefined>(undefined)

  useEffect(() => {
    fetchAddresses()
    apiClient
      .getUserProfile()
      .then((res) => {
        const p = res.data?.data
        if (p) {
          setProfileDefaults({
            name: p.name || '',
            phone: normalizeTenDigits(p.phone),
          })
        }
      })
      .catch(() => {})
  }, [])

  const fetchAddresses = () => {
    apiClient
      .getUserAddresses(0, 50)
      .then(async (res) => {
        const list = res.data?.data?.content || []
        setAddresses(list)
        const ids = list.map((a) => a.id).filter(Boolean)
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
      .catch(() => setAddresses([]))
      .finally(() => setLoading(false))
  }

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
            setPincodeError('No delivery to this Pincode')
          }
        })
        .catch(() => setPincodeError('Invalid Pincode'))
        .finally(() => setCheckingPincode(false))
    }
  }, [pincode])

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanPhone = normalizeTenDigits(phone)
    if (phone.trim() && cleanPhone.length !== 10) {
      setPhoneError('Please enter a valid 10-digit contact phone number.')
      return
    }
    setPhoneError('')

    const combinedAddressLine = buildCombinedAddressLine({ houseNumber, streetArea, landmark })
    if (!combinedAddressLine || !city || !state || !pincode) return
    setSaving(true)

    const effectiveLat = lat != null ? Number(lat) : 28.5355
    const effectiveLng = lng != null ? Number(lng) : 77.3910
    const token = Cookies.get('accessToken')

    try {
      let saved: AddressResponseDTO
      const payload = {
        label: label.trim() || 'Home',
        recipientName: recipientName.trim() || undefined,
        phone: cleanPhone || undefined,
        landmark: landmark.trim() || undefined,
        addressLine: combinedAddressLine,
        city: city.trim(),
        state: state.trim(),
        pincode: pincode.trim(),
        lat: effectiveLat,
        lng: effectiveLng,
        latitude: effectiveLat,
        longitude: effectiveLng,
        isDefault: editingId ? isDefault : addresses.length === 0 || isDefault,
      }

      if (editingId) {
        const res = await apiClient.updateAddress(editingId, payload)
        saved = res.data.data
        showToast({ message: 'Address updated successfully', type: 'success' })
      } else {
        const res = await apiClient.createAddress(payload)
        saved = res.data.data
        showToast({ message: 'Address added successfully', type: 'success' })
      }

      if (saved?.id) {
        await fetch('/api/orders/address-meta', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            addressId: saved.id,
            label: payload.label,
            fullName: recipientName.trim(),
            mobile: cleanPhone,
            houseNumber: houseNumber.trim(),
            streetArea: streetArea.trim(),
            landmark: landmark.trim(),
            addressLine: combinedAddressLine,
            city: city.trim(),
            state: state.trim(),
            pincode: pincode.trim(),
            lat: effectiveLat,
            lng: effectiveLng,
          }),
        }).catch(() => {})
      }

      setShowForm(false)
      fetchAddresses()
    } catch (err: any) {
      showToast({ message: err.response?.data?.message || 'Failed to save address', type: 'error' })
    } finally {
      setSaving(false)
    }
  }

  const openEdit = (addr: AddressResponseDTO) => {
    const profile = addressProfiles[addr.id]
    setEditingId(addr.id)
    setLabel(addr.label)
    setRecipientName(addr.recipientName || profile?.fullName || profileDefaults.name || '')
    setPhone(normalizeTenDigits(addr.phone || profile?.mobile || profileDefaults.phone))
    setPhoneError('')
    setIsDefault(Boolean(addr.isDefault))
    if (profile?.houseNumber || profile?.streetArea) {
      setHouseNumber(profile.houseNumber || '')
      setStreetArea(profile.streetArea || '')
      setLandmark(addr.landmark || profile.landmark || '')
    } else {
      const cleanLine = (addr.addressLine || '').replace(/,\s*Landmark:\s*([^,]+)$/i, '')
      const landmarkMatch = (addr.addressLine || '').match(/(?:Landmark\s*:\s*|Near\s+)([^,]+)$/i)
      const parts = cleanLine.split(',').map((s) => s.trim()).filter(Boolean)
      setHouseNumber(parts[0] || cleanLine)
      setStreetArea(parts.slice(1).join(', ') || '')
      setLandmark(addr.landmark || landmarkMatch?.[1]?.trim() || '')
    }
    setCity(addr.city)
    setState(addr.state)
    setPincode(addr.pincode)
    setLat(addr.lat ?? addr.latitude ?? 28.5355)
    setLng(addr.lng ?? addr.longitude ?? 77.3910)
    setShowForm(true)
  }

  const handleAddNew = () => {
    setEditingId(null)
    setLabel('Home')
    setRecipientName(profileDefaults.name)
    setPhone(profileDefaults.phone)
    setPhoneError('')
    setHouseNumber('')
    setStreetArea('')
    setLandmark('')
    setCity('')
    setState('')
    setPincode('')
    setIsDefault(addresses.length === 0)
    setLat(28.5355)
    setLng(77.3910)
    setShowForm(true)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this address?')) return
    try {
      await apiClient.deleteAddress(id)
      setAddresses((prev) => prev.filter((a) => a.id !== id))
      showToast({ message: 'Address deleted', type: 'info' })
    } catch (err: any) {
      showToast({ message: err.response?.data?.message || 'Delete failed', type: 'error' })
    }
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
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-black tracking-tight">Saved Addresses</h2>
          <p className="text-muted-foreground mt-1">Manage your recipient &amp; delivery locations</p>
        </div>
        <button
          onClick={handleAddNew}
          className="hidden md:flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-full font-bold hover:bg-primary/90 transition-colors"
        >
          <FaPlus size={14} /> Add New
        </button>
      </div>

      <button
        onClick={handleAddNew}
        className="w-full md:hidden flex items-center justify-center gap-2 bg-primary text-primary-foreground px-4 py-3 rounded-full font-bold hover:bg-primary/90 transition-colors"
      >
        <FaPlus size={14} /> Add New Address
      </button>

      {addresses.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center bg-white dark:bg-zinc-900 rounded-3xl border border-border">
          <div className="size-20 rounded-full bg-blue-50 dark:bg-zinc-800 flex items-center justify-center text-blue-500 dark:text-zinc-300 mb-4">
            <FaMapLocationDot size={32} />
          </div>
          <h3 className="text-xl font-bold">No saved addresses</h3>
          <p className="text-muted-foreground mt-2 max-w-sm">Add a delivery address to checkout faster.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {addresses.map((addr) => {
            const profile = addressProfiles[addr.id]
            const recipient = addr.recipientName || profile?.fullName
            const contactPhone = addr.phone || profile?.mobile
            const landmarkText = addr.landmark || profile?.landmark

            return (
              <div
                key={addr.id}
                className={`rounded-3xl border p-6 transition-all shadow-sm flex flex-col justify-between gap-5 ${
                  addr.isDefault
                    ? 'border-primary bg-primary/5 dark:bg-primary/10'
                    : 'border-border bg-white dark:bg-zinc-900'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-black tracking-wide bg-slate-100 dark:bg-zinc-800 px-3 py-1.5 rounded-lg text-xs uppercase">
                      {addr.label}
                    </span>
                    {addr.isDefault && (
                      <span className="text-[10px] font-black text-primary tracking-wider uppercase bg-primary/10 px-2 py-1 rounded-md">
                        Default
                      </span>
                    )}
                  </div>

                  {(recipient || contactPhone) && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold text-foreground">
                      {recipient && (
                        <span className="inline-flex items-center gap-1.5">
                          <FaUser size={11} className="text-blue-600 dark:text-zinc-300" />
                          {recipient}
                        </span>
                      )}
                      {contactPhone && (
                        <span className="inline-flex items-center gap-1.5 font-mono text-muted-foreground">
                          <FaPhone size={10} />
                          {contactPhone}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="text-sm font-medium leading-relaxed text-slate-700 dark:text-slate-300 space-y-1">
                    <p>{addr.addressLine}</p>
                    {landmarkText && (
                      <p className="text-xs text-muted-foreground inline-flex items-center gap-1">
                        <FaLocationDot size={10} /> Landmark: {landmarkText}
                      </p>
                    )}
                    <p>
                      {addr.city}, {addr.state} - <span className="font-bold font-mono">{addr.pincode}</span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    onClick={() => openEdit(addr)}
                    className="flex items-center gap-2 text-xs font-bold px-4 py-2 rounded-xl bg-slate-100 dark:bg-zinc-800 hover:bg-slate-200 dark:hover:bg-zinc-700 transition-colors"
                  >
                    <FaPen size={12} /> Edit
                  </button>
                  <button
                    onClick={() => handleDelete(addr.id)}
                    className="flex items-center gap-2 text-xs font-bold text-rose-600 dark:text-rose-400 px-4 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 transition-colors"
                  >
                    <FaTrashCan size={12} /> Delete
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Address Form Modal */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="md:max-w-4xl max-h-[90vh] overflow-y-auto p-6 lg:p-8 rounded-3xl">
          <DialogHeader className="mb-2">
            <DialogTitle className="text-xl lg:text-2xl font-black">
              {editingId ? 'Edit Address' : 'Add New Address'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-2 gap-8">
            {/* Left Column: Details */}
            <div className="space-y-3.5 flex flex-col h-full">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                    Address Label *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Home, Office"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-primary outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                    Recipient Name
                  </label>
                  <input
                    type="text"
                    placeholder="Full name of recipient"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-primary outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider block mb-1">
                  Contact Phone (10 digits)
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  placeholder="10-digit mobile number"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))
                    setPhoneError('')
                  }}
                  className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm font-mono font-semibold focus:ring-2 focus:ring-primary outline-none"
                />
                {phoneError && <p className="text-xs text-rose-500 font-bold mt-1">{phoneError}</p>}
              </div>

              <input
                type="text"
                placeholder="House / Flat No. *"
                value={houseNumber}
                onChange={(e) => setHouseNumber(e.target.value)}
                className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-primary outline-none"
                required
              />
              <input
                type="text"
                placeholder="Street / Area *"
                value={streetArea}
                onChange={(e) => setStreetArea(e.target.value)}
                className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-primary outline-none"
                required
              />
              <input
                type="text"
                placeholder="Landmark (Optional)"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-primary outline-none"
              />

              <div className="relative">
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Pincode (e.g. 110001) *"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, ''))}
                  className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-primary outline-none"
                  required
                />
                {checkingPincode && (
                  <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[10px] text-primary font-bold uppercase tracking-wider">
                    Checking...
                  </span>
                )}
              </div>
              {pincodeError && <p className="text-xs text-rose-500 font-bold px-1 -mt-2">{pincodeError}</p>}

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="City *"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-primary outline-none"
                  required
                />
                <input
                  type="text"
                  placeholder="State *"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="w-full rounded-2xl border border-border bg-background px-4 py-2.5 text-sm font-semibold focus:ring-2 focus:ring-primary outline-none"
                  required
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-bold text-foreground cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="size-4 rounded accent-primary"
                />
                Set as default delivery address
              </label>

              <div className="pt-3 mt-auto">
                <button
                  type="submit"
                  disabled={saving}
                  className="w-full bg-primary text-primary-foreground font-bold py-3.5 rounded-full hover:bg-primary/90 transition-colors shadow-md shadow-primary/20"
                >
                  {saving ? 'Saving...' : 'Save Address'}
                </button>
              </div>
            </div>

            {/* Right Column: Map Picker */}
            <div className="border-t md:border-t-0 md:border-l border-border pt-6 md:pt-0 md:pl-8 flex flex-col h-full">
              <h3 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
                <FaMapLocationDot className="text-primary" /> Pin Exact Location
              </h3>
              <AddressLocationPicker
                lat={lat}
                lng={lng}
                onChange={(newLat, newLng) => {
                  setLat(newLat)
                  setLng(newLng)
                }}
              />
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
