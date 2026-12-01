'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  FaCreditCard,
  FaMagnifyingGlass,
  FaPen,
  FaPlus,
  FaTrashCan,
  FaXmark,
  FaSpinner,
  FaCircleCheck,
  FaCircleExclamation,
} from 'react-icons/fa6'
import { apiClient } from '@/lib/apiClient'
import type {
  BankCardResponseDTO,
  BankCardType,
  CreateBankCardRequestDTO,
} from '@/lib/types'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { ImageUpload } from '@/components/admin/image-upload'

const COMMON_BANK_CODES = ['HDFC', 'ICICI', 'SBI', 'AXIS', 'KOTAK', 'AMEX', 'IDFC', 'ANY']

interface CardFormState {
  name: string
  bankCode: string
  cardType: BankCardType
  imageUrl: string
  tagline: string
  allowedBinPrefixes: string
  displayOrder: string
  isActive: boolean
}

const EMPTY_FORM: CardFormState = {
  name: '',
  bankCode: 'HDFC',
  cardType: 'CREDIT',
  imageUrl: '',
  tagline: '',
  allowedBinPrefixes: '',
  displayOrder: '0',
  isActive: true,
}

export default function AdminBankCardsPage() {
  const [cards, setCards] = useState<BankCardResponseDTO[]>([])
  const [pageLoading, setPageLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState<CardFormState>(EMPTY_FORM)
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [modalError, setModalError] = useState('')

  const loadCards = async () => {
    try {
      setPageLoading(true)
      const res = await apiClient.getAdminBankCards()
      const list = Array.isArray(res.data?.data) ? res.data.data : []
      setCards([...list].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)))
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to load bank cards catalog.',
      })
    } finally {
      setPageLoading(false)
    }
  }

  useEffect(() => {
    loadCards()
  }, [])

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return cards
    return cards.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.bankCode.toLowerCase().includes(q) ||
        (c.tagline || '').toLowerCase().includes(q)
    )
  }, [cards, searchQuery])

  const openCreateModal = () => {
    setEditId(null)
    setForm({
      ...EMPTY_FORM,
      displayOrder: String(cards.length),
    })
    setImageFile(null)
    setModalError('')
    setShowModal(true)
  }

  const openEditModal = (card: BankCardResponseDTO) => {
    setEditId(card.id)
    setForm({
      name: card.name || '',
      bankCode: card.bankCode || '',
      cardType: card.cardType || 'CREDIT',
      imageUrl: card.imageUrl || '',
      tagline: card.tagline || '',
      allowedBinPrefixes: card.allowedBinPrefixes || '',
      displayOrder: String(card.displayOrder ?? 0),
      isActive: card.isActive !== false,
    })
    setImageFile(null)
    setModalError('')
    setShowModal(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setModalError('')

    const name = form.name.trim()
    const bankCode = form.bankCode.trim().toUpperCase()
    if (!name) {
      setModalError('Card name is required.')
      return
    }
    if (!bankCode) {
      setModalError('Bank code is required (e.g. HDFC, ICICI, ANY).')
      return
    }
    if (!imageFile && !form.imageUrl.trim()) {
      setModalError('Please upload a card image or paste an image URL.')
      return
    }

    setSaving(true)
    try {
      let resolvedImageUrl = form.imageUrl.trim()
      if (imageFile) {
        const uploadRes = await apiClient.uploadImage(imageFile, 'bank-cards')
        resolvedImageUrl = uploadRes.data?.data || resolvedImageUrl
      }

      const payload: CreateBankCardRequestDTO = {
        name,
        bankCode,
        cardType: form.cardType,
        imageUrl: resolvedImageUrl,
        tagline: form.tagline.trim() || null,
        allowedBinPrefixes: form.allowedBinPrefixes.trim() || null,
        displayOrder: Number.isFinite(Number(form.displayOrder)) ? Number(form.displayOrder) : 0,
        isActive: form.isActive,
      }

      if (editId) {
        await apiClient.updateAdminBankCard(editId, payload)
        setNotice({ type: 'success', text: `Updated "${name}" successfully.` })
      } else {
        await apiClient.createAdminBankCard(payload)
        setNotice({ type: 'success', text: `Added "${name}" to bank cards catalog.` })
      }

      setShowModal(false)
      await loadCards()
    } catch (err: any) {
      setModalError(err?.response?.data?.message || 'Unable to save bank card. Please check inputs.')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (card: BankCardResponseDTO) => {
    setTogglingId(card.id)
    setNotice(null)
    try {
      await apiClient.toggleAdminBankCardStatus(card.id)
      setCards((prev) =>
        prev.map((item) => (item.id === card.id ? { ...item, isActive: !item.isActive } : item))
      )
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || `Failed to update status for "${card.name}".`,
      })
    } finally {
      setTogglingId(null)
    }
  }

  const handleDelete = async (card: BankCardResponseDTO) => {
    if (!confirm(`Delete "${card.name}"? Product card discounts using this card may also be removed.`)) {
      return
    }
    setDeletingId(card.id)
    setNotice(null)
    try {
      await apiClient.deleteAdminBankCard(card.id)
      setCards((prev) => prev.filter((item) => item.id !== card.id))
      setNotice({ type: 'success', text: `Deleted "${card.name}".` })
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || `Failed to delete "${card.name}".`,
      })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-blue-600/10 text-blue-600 dark:bg-white/10 dark:text-white">
              <FaCreditCard size={18} />
            </span>
            <span>Bank Cards Catalog</span>
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Add cards with logos and taglines here. Attach them per product inside Product Wizard and show them dynamically across the storefront.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold text-xs px-4 py-2.5 rounded-xl transition-colors shrink-0"
        >
          <FaPlus size={12} />
          Add Bank Card
        </button>
      </div>

      {/* Status Notice */}
      {notice && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold ${
            notice.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? <FaCircleCheck size={14} /> : <FaCircleExclamation size={14} />}
            <span>{notice.text}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">
            <FaXmark size={13} />
          </button>
        </div>
      )}

      {/* Search & Summary Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border rounded-2xl p-4">
        <div className="relative flex-1 max-w-md">
          <FaMagnifyingGlass
            size={13}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by card name, bank code, or tagline..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:focus:ring-white/25"
          />
        </div>
        <div className="flex items-center gap-3 text-xs font-semibold text-muted-foreground">
          <span>
            Total: <strong className="text-foreground">{cards.length}</strong>
          </span>
          <span>•</span>
          <span>
            Active: <strong className="text-emerald-600 dark:text-emerald-400">{cards.filter((c) => c.isActive).length}</strong>
          </span>
        </div>
      </div>

      {/* Cards Grid */}
      {pageLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-52 rounded-2xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : filteredCards.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
            <FaCreditCard size={20} />
          </div>
          <h3 className="text-base font-bold text-foreground">
            {searchQuery ? 'No matching bank cards found' : 'No bank cards added yet'}
          </h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Create your first Bank Card with logo image and bank code so you can configure product-specific card discounts and homepage bank banners dynamically.
          </p>
          {!searchQuery && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold text-xs px-4 py-2 rounded-xl"
            >
              <FaPlus size={11} /> Add First Card
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredCards.map((card) => (
            <div
              key={card.id}
              className={`rounded-2xl border bg-card p-4 shadow-xs flex flex-col justify-between gap-4 transition-all ${
                card.isActive ? 'border-border' : 'border-border/60 opacity-75'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-16 h-11 rounded-xl border border-border bg-white dark:bg-zinc-950 flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
                      {card.imageUrl ? (
                        <img
                          src={card.imageUrl}
                          alt={card.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <FaCreditCard className="text-muted-foreground" size={18} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-black text-foreground truncate">{card.name}</h3>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="inline-flex items-center rounded-md bg-blue-50 text-blue-700 dark:bg-zinc-800 dark:text-zinc-200 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                          {card.bankCode}
                        </span>
                        <span className="inline-flex items-center rounded-md bg-muted text-muted-foreground px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                          {card.cardType}
                        </span>
                        <span className="text-[10px] text-muted-foreground font-medium">
                          #{card.displayOrder ?? 0}
                        </span>
                      </div>
                    </div>
                  </div>
                  <Switch
                    checked={card.isActive}
                    disabled={togglingId === card.id}
                    onCheckedChange={() => handleToggleStatus(card)}
                  />
                </div>

                {card.tagline && (
                  <p className="text-xs text-muted-foreground bg-muted/40 border border-border/60 rounded-xl px-3 py-2 line-clamp-2">
                    {card.tagline}
                  </p>
                )}

                {card.allowedBinPrefixes && (
                  <p className="text-[11px] font-mono text-muted-foreground truncate">
                    BINs: <span className="text-foreground font-semibold">{card.allowedBinPrefixes}</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-border/70">
                <span
                  className={`text-[11px] font-bold ${
                    card.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
                  }`}
                >
                  {card.isActive ? 'Active on Storefront' : 'Hidden / Inactive'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(card)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold transition-colors"
                  >
                    <FaPen size={10} /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(card)}
                    disabled={deletingId === card.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30 text-xs font-bold transition-colors disabled:opacity-50"
                  >
                    {deletingId === card.id ? <FaSpinner size={11} className="animate-spin" /> : <FaTrashCan size={11} />}
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Dialog open={showModal} onOpenChange={setShowModal}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? 'Edit Bank Card' : 'Add New Bank Card'}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            {modalError && (
              <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300">
                {modalError}
              </div>
            )}

            <div className="space-y-2">
              <ImageUpload
                label="Bank / Card Logo Image"
                value={form.imageUrl || null}
                enableCrop={false}
                onChange={(file, previewUrl) => {
                  setImageFile(file)
                  if (!file && previewUrl === null) {
                    setForm((prev) => ({ ...prev, imageUrl: '' }))
                  } else if (previewUrl && !file) {
                    setForm((prev) => ({ ...prev, imageUrl: previewUrl }))
                  } else if (previewUrl) {
                    setForm((prev) => ({ ...prev, imageUrl: previewUrl }))
                  }
                }}
              />
              <div>
                <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                  Or Image URL directly
                </label>
                <input
                  type="url"
                  value={imageFile ? '' : form.imageUrl}
                  onChange={(e) => {
                    setImageFile(null)
                    setForm((prev) => ({ ...prev, imageUrl: e.target.value }))
                  }}
                  placeholder="https://res.cloudinary.com/..."
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">
                  Card Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="HDFC Bank Credit Card"
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1">
                  Card Type *
                </label>
                <select
                  value={form.cardType}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, cardType: e.target.value as BankCardType }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                >
                  <option value="CREDIT">Credit Card</option>
                  <option value="DEBIT">Debit Card</option>
                  <option value="BOTH">Both (Credit &amp; Debit)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-foreground mb-1">
                Bank Code *
              </label>
              <input
                type="text"
                required
                value={form.bankCode}
                onChange={(e) => setForm((prev) => ({ ...prev, bankCode: e.target.value.toUpperCase() }))}
                placeholder="HDFC"
                className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-blue-500/25"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {COMMON_BANK_CODES.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, bankCode: code }))}
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
                      form.bankCode === code
                        ? 'border-blue-600 bg-blue-600 text-white dark:border-white dark:bg-white dark:text-zinc-950'
                        : 'border-border bg-muted/50 text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {code}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-foreground mb-1">
                Storefront Promo Tagline (Optional)
              </label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm((prev) => ({ ...prev, tagline: e.target.value }))}
                placeholder="Instant Discount on Select Smartphones & Electronics"
                className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">
                  Allowed 6-Digit BINs (Optional)
                </label>
                <input
                  type="text"
                  value={form.allowedBinPrefixes}
                  onChange={(e) => setForm((prev) => ({ ...prev, allowedBinPrefixes: e.target.value }))}
                  placeholder="411111, 524123"
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
                <p className="text-[10px] text-muted-foreground mt-1">
                  Leave empty to skip BIN entry at checkout.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1">
                  Display Order
                </label>
                <input
                  type="number"
                  min={0}
                  value={form.displayOrder}
                  onChange={(e) => setForm((prev) => ({ ...prev, displayOrder: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border bg-muted/25 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-bold text-foreground">Active Card</p>
                <p className="text-[11px] text-muted-foreground">Show in Product Wizard, Storefront &amp; Checkout</p>
              </div>
              <Switch
                checked={form.isActive}
                onCheckedChange={(checked) => setForm((prev) => ({ ...prev, isActive: checked }))}
              />
            </div>

            <DialogFooter className="pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 rounded-xl border border-border text-xs font-bold hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-bold disabled:opacity-50"
              >
                {saving && <FaSpinner size={12} className="animate-spin" />}
                {editId ? 'Update Card' : 'Create Card'}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
