'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import {
  FaChevronDown,
  FaChevronUp,
  FaCircleCheck,
  FaCircleInfo,
  FaCreditCard,
  FaPen,
  FaPlus,
  FaShieldHalved,
  FaSpinner,
  FaTrashCan,
  FaWandMagicSparkles,
} from 'react-icons/fa6'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Switch } from '@/components/ui/switch'
import { computeCardDiscountSavings } from '@/lib/cardDiscounts'
import { computeProtectionPlanPrice } from '@/lib/protectionPlans'
import type {
  BankCardResponseDTO,
  CardDiscountType,
  ProductCardDiscountInputDTO,
  ProductProtectionPlanInputDTO,
  ProtectionPlanResponseDTO,
  ProtectionPricingType,
} from '@/lib/types'
import { toast } from 'sonner'

export interface OfferVariantInfo {
  id: string
  variantName: string
  color?: string
  sellingPrice: number
}

interface ProductOffersStepProps {
  isEditing: boolean
  savingOffersOnly: boolean
  publishing: boolean
  bankCards: BankCardResponseDTO[]
  cardDiscounts: ProductCardDiscountInputDTO[]
  onChangeCardDiscounts: (next: ProductCardDiscountInputDTO[]) => void
  protectionPlansCatalog: ProtectionPlanResponseDTO[]
  productProtectionPlans: ProductProtectionPlanInputDTO[]
  onChangeProductProtectionPlans: (next: ProductProtectionPlanInputDTO[]) => void
  variants: OfferVariantInfo[]
  onBack: () => void
  onSaveOffersOnly?: () => void
  onPublish: () => void
}

interface GroupedProtectionRule {
  groupKey: string
  protectionPlanId: string
  pricingType: ProtectionPricingType
  priceValue: number
  coPayNote: string | null
  launchOfferBadge: string | null
  isActive: boolean
  appliesToAll: boolean
  variantIds: string[]
  rawIndices: number[]
}

function getVariantGroupLabel(variantName: string, color?: string): string {
  const cleanName = (variantName || '').trim()
  const cleanColor = (color || '').trim()
  if (!cleanName) return 'Standard'
  if (cleanColor && cleanName.toLowerCase().includes(`(${cleanColor.toLowerCase()})`)) {
    const stripped = cleanName
      .replace(new RegExp(`\\s*\\(${cleanColor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\)`, 'gi'), '')
      .trim()
    if (stripped) return stripped
  }
  return cleanName.replace(/\s*\([^)]*\)\s*$/, '').trim() || cleanName
}

function formatINR(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`
}

export function ProductOffersStep({
  isEditing,
  savingOffersOnly,
  publishing,
  bankCards,
  cardDiscounts,
  onChangeCardDiscounts,
  protectionPlansCatalog,
  productProtectionPlans,
  onChangeProductProtectionPlans,
  variants,
  onBack,
  onSaveOffersOnly,
  onPublish,
}: ProductOffersStepProps) {
  // ---- Card Discount Modal State ----
  const [cardModalOpen, setCardModalOpen] = useState(false)
  const [editingCardIndex, setEditingCardIndex] = useState<number | null>(null)
  const [cardForm, setCardForm] = useState<{
    bankCardId: string
    discountType: CardDiscountType
    discountValue: string
    maxDiscountAmount: string
    minOrderAmount: string
    isActive: boolean
  }>({
    bankCardId: '',
    discountType: 'FLAT',
    discountValue: '1000',
    maxDiscountAmount: '',
    minOrderAmount: '',
    isActive: true,
  })
  const [cardShowAdvanced, setCardShowAdvanced] = useState(false)

  // ---- Protection Plan Modal State ----
  const [planModalOpen, setPlanModalOpen] = useState(false)
  const [editingPlanIndices, setEditingPlanIndices] = useState<number[] | null>(null)
  const [planForm, setPlanForm] = useState<{
    protectionPlanId: string
    useTemplateDefault: boolean
    pricingType: ProtectionPricingType
    priceValue: string
    scopeMode: 'ALL' | 'SELECTED'
    selectedVariantIds: string[]
    coPayNote: string
    launchOfferBadge: string
    isActive: boolean
  }>({
    protectionPlanId: '',
    useTemplateDefault: true,
    pricingType: 'PERCENT',
    priceValue: '8',
    scopeMode: 'ALL',
    selectedVariantIds: [],
    coPayNote: '',
    launchOfferBadge: '',
    isActive: true,
  })
  const [planShowAdvanced, setPlanShowAdvanced] = useState(false)
  const [showIndividualColors, setShowIndividualColors] = useState(false)

  // Price bounds across variants
  const variantPrices = useMemo(
    () => variants.map((v) => Number(v.sellingPrice) || 0).filter((p) => p > 0),
    [variants]
  )
  const minPrice = variantPrices.length > 0 ? Math.min(...variantPrices) : 0
  const maxPrice = variantPrices.length > 0 ? Math.max(...variantPrices) : 0

  // Storage groups (e.g. 256GB, 512GB, 1TB, 2TB -> list of matching variants)
  const storageGroups = useMemo(() => {
    const map = new Map<string, OfferVariantInfo[]>()
    for (const v of variants) {
      const label = getVariantGroupLabel(v.variantName, v.color)
      const list = map.get(label) || []
      list.push(v)
      map.set(label, list)
    }
    return Array.from(map.entries()).map(([label, items]) => ({ label, items }))
  }, [variants])

  // Group identical protection rules across variants so multi-color variants appear as 1 crisp card
  const groupedProtectionRules = useMemo<GroupedProtectionRule[]>(() => {
    const groups = new Map<string, GroupedProtectionRule>()

    productProtectionPlans.forEach((rule, index) => {
      const key = [
        rule.protectionPlanId,
        rule.pricingType,
        Number(rule.priceValue),
        (rule.coPayNote || '').trim(),
        (rule.launchOfferBadge || '').trim(),
        rule.isActive !== false ? '1' : '0',
        rule.variantId ? 'VAR' : 'ALL',
      ].join('::')

      const existing = groups.get(key)
      if (existing) {
        if (rule.variantId && !existing.variantIds.includes(rule.variantId)) {
          existing.variantIds.push(rule.variantId)
        }
        existing.rawIndices.push(index)
      } else {
        groups.set(key, {
          groupKey: key,
          protectionPlanId: rule.protectionPlanId,
          pricingType: rule.pricingType,
          priceValue: Number(rule.priceValue),
          coPayNote: rule.coPayNote?.trim() || null,
          launchOfferBadge: rule.launchOfferBadge?.trim() || null,
          isActive: rule.isActive !== false,
          appliesToAll: !rule.variantId,
          variantIds: rule.variantId ? [rule.variantId] : [],
          rawIndices: [index],
        })
      }
    })

    return Array.from(groups.values())
  }, [productProtectionPlans])

  const formatVariantScopeSummary = (group: GroupedProtectionRule): string[] => {
    if (group.appliesToAll || group.variantIds.length === 0) {
      return ['All Variants']
    }

    const selectedSet = new Set(group.variantIds)
    const pills: string[] = []
    const coveredByStorage = new Set<string>()

    for (const sg of storageGroups) {
      if (sg.items.length > 0 && sg.items.every((item) => selectedSet.has(item.id))) {
        pills.push(sg.label)
        sg.items.forEach((item) => coveredByStorage.add(item.id))
      }
    }

    for (const id of group.variantIds) {
      if (!coveredByStorage.has(id)) {
        const v = variants.find((item) => item.id === id)
        if (v) {
          pills.push(`${v.variantName}${v.color ? ` · ${v.color}` : ''}`)
        }
      }
    }

    return pills.length > 0 ? pills : [`${group.variantIds.length} variant(s)`]
  }

  // ---- Card Discount Modal Handlers ----
  const usedCardIds = useMemo(
    () => new Set(cardDiscounts.map((c) => c.bankCardId)),
    [cardDiscounts]
  )
  const availableNewCards = useMemo(
    () => bankCards.filter((c) => !usedCardIds.has(c.id)),
    [bankCards, usedCardIds]
  )

  const openAddCardModal = () => {
    const preferred =
      availableNewCards.find((c) => c.isActive) || availableNewCards[0]
    if (!preferred) {
      toast.info('All bank cards from catalog are already added to this product.')
      return
    }
    setEditingCardIndex(null)
    setCardForm({
      bankCardId: preferred.id,
      discountType: 'FLAT',
      discountValue: '2000',
      maxDiscountAmount: '',
      minOrderAmount: '',
      isActive: true,
    })
    setCardShowAdvanced(false)
    setCardModalOpen(true)
  }

  const openEditCardModal = (idx: number) => {
    const rule = cardDiscounts[idx]
    if (!rule) return
    setEditingCardIndex(idx)
    setCardForm({
      bankCardId: rule.bankCardId,
      discountType: rule.discountType || 'FLAT',
      discountValue: String(rule.discountValue ?? 0),
      maxDiscountAmount: rule.maxDiscountAmount != null ? String(rule.maxDiscountAmount) : '',
      minOrderAmount: rule.minOrderAmount != null ? String(rule.minOrderAmount) : '',
      isActive: rule.isActive !== false,
    })
    setCardShowAdvanced(Boolean(rule.maxDiscountAmount || rule.minOrderAmount))
    setCardModalOpen(true)
  }

  const handleSaveCardModal = () => {
    const val = Number(cardForm.discountValue)
    if (!cardForm.bankCardId) {
      toast.error('Please select a bank card.')
      return
    }
    if (!Number.isFinite(val) || val <= 0) {
      toast.error('Enter a valid discount amount or percentage greater than 0.')
      return
    }
    if (cardForm.discountType === 'PERCENT' && val > 100) {
      toast.error('Percentage discount cannot exceed 100%.')
      return
    }

    const nextRule: ProductCardDiscountInputDTO = {
      bankCardId: cardForm.bankCardId,
      discountType: cardForm.discountType,
      discountValue: val,
      maxDiscountAmount:
        cardForm.discountType === 'PERCENT' && Number(cardForm.maxDiscountAmount) > 0
          ? Number(cardForm.maxDiscountAmount)
          : null,
      minOrderAmount: Number(cardForm.minOrderAmount) > 0 ? Number(cardForm.minOrderAmount) : null,
      isActive: cardForm.isActive,
    }

    if (editingCardIndex !== null) {
      onChangeCardDiscounts(
        cardDiscounts.map((item, i) => (i === editingCardIndex ? nextRule : item))
      )
      toast.success('Card discount updated for this product.')
    } else {
      onChangeCardDiscounts([...cardDiscounts, nextRule])
      toast.success('Card discount added to this product.')
    }
    setCardModalOpen(false)
  }

  // ---- Protection Plan Modal Handlers ----
  const openAddProtectionModal = () => {
    const activeFirst =
      protectionPlansCatalog.find((p) => p.isActive) || protectionPlansCatalog[0]
    if (!activeFirst) return
    setEditingPlanIndices(null)
    setPlanForm({
      protectionPlanId: activeFirst.id,
      useTemplateDefault: true,
      pricingType: activeFirst.defaultPricingType || 'PERCENT',
      priceValue: String(activeFirst.defaultPriceValue ?? 8),
      scopeMode: 'ALL',
      selectedVariantIds: [],
      coPayNote: activeFirst.coPayInfo || '',
      launchOfferBadge: '',
      isActive: true,
    })
    setPlanShowAdvanced(false)
    setShowIndividualColors(false)
    setPlanModalOpen(true)
  }

  const openEditProtectionModal = (group: GroupedProtectionRule) => {
    const master = protectionPlansCatalog.find((p) => p.id === group.protectionPlanId)
    const matchesMasterDefault =
      master &&
      master.defaultPricingType === group.pricingType &&
      Math.abs(Number(master.defaultPriceValue) - Number(group.priceValue)) < 0.001

    setEditingPlanIndices(group.rawIndices)
    setPlanForm({
      protectionPlanId: group.protectionPlanId,
      useTemplateDefault: Boolean(matchesMasterDefault),
      pricingType: group.pricingType,
      priceValue: String(group.priceValue),
      scopeMode: group.appliesToAll ? 'ALL' : 'SELECTED',
      selectedVariantIds: [...group.variantIds],
      coPayNote: group.coPayNote || '',
      launchOfferBadge: group.launchOfferBadge || '',
      isActive: group.isActive,
    })
    setPlanShowAdvanced(Boolean(group.coPayNote || group.launchOfferBadge))
    setShowIndividualColors(false)
    setPlanModalOpen(true)
  }

  const handleSelectMasterPlanInModal = (nextPlanId: string) => {
    const chosen = protectionPlansCatalog.find((p) => p.id === nextPlanId)
    setPlanForm((prev) => ({
      ...prev,
      protectionPlanId: nextPlanId,
      pricingType:
        prev.useTemplateDefault && chosen
          ? chosen.defaultPricingType
          : prev.pricingType,
      priceValue:
        prev.useTemplateDefault && chosen
          ? String(chosen.defaultPriceValue)
          : prev.priceValue,
      coPayNote: prev.coPayNote || chosen?.coPayInfo || '',
    }))
  }

  const handleToggleStorageGroup = (items: OfferVariantInfo[]) => {
    const ids = items.map((i) => i.id)
    setPlanForm((prev) => {
      const current = new Set(prev.selectedVariantIds)
      const allSelected = ids.every((id) => current.has(id))
      if (allSelected) {
        ids.forEach((id) => current.delete(id))
      } else {
        ids.forEach((id) => current.add(id))
      }
      return { ...prev, selectedVariantIds: Array.from(current) }
    })
  }

  const handleSaveProtectionModal = () => {
    const master = protectionPlansCatalog.find((p) => p.id === planForm.protectionPlanId)
    const resolvedPricingType: ProtectionPricingType =
      planForm.useTemplateDefault && master
        ? master.defaultPricingType
        : planForm.pricingType
    const resolvedPriceValue =
      planForm.useTemplateDefault && master
        ? Number(master.defaultPriceValue)
        : Number(planForm.priceValue)

    if (!planForm.protectionPlanId) {
      toast.error('Please select a protection plan.')
      return
    }
    if (!Number.isFinite(resolvedPriceValue) || resolvedPriceValue <= 0) {
      toast.error('Please enter a valid rate (%) or price (₹) greater than 0.')
      return
    }
    if (planForm.scopeMode === 'SELECTED' && planForm.selectedVariantIds.length === 0) {
      toast.error('Select at least one storage tier / variant, or switch to All Variants.')
      return
    }

    const basePayload = {
      protectionPlanId: planForm.protectionPlanId,
      pricingType: resolvedPricingType,
      priceValue: resolvedPriceValue,
      coPayNote: planForm.coPayNote.trim() || null,
      launchOfferBadge: planForm.launchOfferBadge.trim() || null,
      isActive: planForm.isActive,
    }

    const newRows: ProductProtectionPlanInputDTO[] =
      planForm.scopeMode === 'ALL'
        ? [{ ...basePayload, variantId: null }]
        : planForm.selectedVariantIds.map((vid) => ({ ...basePayload, variantId: vid }))

    // Remove previous rows if editing this group, plus prevent duplicate (planId + variantId) collisions
    const editIdxSet = new Set(editingPlanIndices || [])
    const targetKeys = new Set(newRows.map((r) => `${r.protectionPlanId}::${r.variantId || ''}`))

    const remaining = productProtectionPlans.filter((existing, idx) => {
      if (editIdxSet.has(idx)) return false
      const existingKey = `${existing.protectionPlanId}::${existing.variantId || ''}`
      return !targetKeys.has(existingKey)
    })

    onChangeProductProtectionPlans([...remaining, ...newRows])
    toast.success(
      editingPlanIndices
        ? 'Protection plan customized for this product.'
        : 'Protection plan added to this product.'
    )
    setPlanModalOpen(false)
  }

  const handleApplyStandardBundle = () => {
    const activePct = protectionPlansCatalog.filter(
      (p) => p.isActive && p.defaultPricingType === 'PERCENT'
    )
    if (activePct.length === 0) {
      toast.error('No active Percentage-based plans found in /admin/protection-plans.')
      return
    }
    const existingKeys = new Set(
      productProtectionPlans.map((r) => `${r.protectionPlanId}::${r.variantId || ''}`)
    )
    const additions = activePct
      .filter((p) => !existingKeys.has(`${p.id}::`))
      .map<ProductProtectionPlanInputDTO>((p) => ({
        protectionPlanId: p.id,
        variantId: null,
        pricingType: p.defaultPricingType,
        priceValue: Number(p.defaultPriceValue),
        coPayNote: p.coPayInfo || null,
        launchOfferBadge: null,
        isActive: true,
      }))

    if (additions.length === 0) {
      toast.info('Standard Onsitego % plans are already attached to this product.')
      return
    }
    onChangeProductProtectionPlans([...productProtectionPlans, ...additions])
    toast.success(`Added ${additions.length} Onsitego % plan(s) to this product.`)
  }

  // Modal live previews
  const modalCardPreviewSavings = useMemo(() => {
    if (minPrice <= 0) return 0
    return computeCardDiscountSavings(minPrice, {
      discountType: cardForm.discountType,
      discountValue: Number(cardForm.discountValue) || 0,
      maxDiscountAmount: Number(cardForm.maxDiscountAmount) || null,
      minOrderAmount: Number(cardForm.minOrderAmount) || null,
      isActive: true,
    })
  }, [cardForm, minPrice])

  const modalPlanPreviewText = useMemo(() => {
    const master = protectionPlansCatalog.find((p) => p.id === planForm.protectionPlanId)
    const pType: ProtectionPricingType =
      planForm.useTemplateDefault && master ? master.defaultPricingType : planForm.pricingType
    const pVal =
      planForm.useTemplateDefault && master
        ? Number(master.defaultPriceValue)
        : Number(planForm.priceValue) || 0

    const targetVariants =
      planForm.scopeMode === 'SELECTED' && planForm.selectedVariantIds.length > 0
        ? variants.filter((v) => planForm.selectedVariantIds.includes(v.id))
        : variants

    const prices = targetVariants.map((v) => Number(v.sellingPrice) || 0).filter((p) => p > 0)
    if (pType === 'FLAT') {
      return `Customer pays ${formatINR(pVal)} flat add-on`
    }
    if (prices.length === 0) return `${pVal}% of variant price`
    const low = computeProtectionPlanPrice(Math.min(...prices), {
      pricingType: pType,
      priceValue: pVal,
      isActive: true,
    })
    const high = computeProtectionPlanPrice(Math.max(...prices), {
      pricingType: pType,
      priceValue: pVal,
      isActive: true,
    })
    return low === high
      ? `Customer pays +${formatINR(low)}`
      : `Customer pays +${formatINR(low)} to +${formatINR(high)}`
  }, [planForm, protectionPlansCatalog, variants])

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
      {/* Scope Assurance Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-blue-200/80 bg-blue-50/70 dark:border-zinc-800 dark:bg-zinc-900/70 px-4 py-3.5">
        <div className="flex items-start gap-3">
          <FaCircleInfo size={16} className="text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-xs sm:text-sm font-bold text-foreground">
              Product-Specific Offers &amp; Protection Plans
            </p>
            <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5">
              Everything you add or customize here applies <strong>only to this product</strong>. Your global templates in Bank Cards and Protection Plans remain untouched.
            </p>
          </div>
        </div>
        {minPrice > 0 && (
          <div className="shrink-0 text-xs font-bold text-foreground bg-background border border-border rounded-xl px-3 py-1.5 whitespace-nowrap">
            Variant Range: {minPrice === maxPrice ? formatINR(minPrice) : `${formatINR(minPrice)} – ${formatINR(maxPrice)}`}
          </div>
        )}
      </div>

      {/* SECTION 1: BANK & CARD INSTANT DISCOUNTS */}
      <section className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <FaCreditCard size={15} className="text-blue-600 dark:text-white shrink-0" />
              <h3 className="text-sm sm:text-base font-black text-foreground">
                Bank &amp; Card Instant Discounts
              </h3>
              {cardDiscounts.length > 0 && (
                <span className="whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-700 dark:bg-zinc-800 dark:text-zinc-200">
                  {cardDiscounts.filter((c) => c.isActive !== false).length} active
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Choose eligible bank cards and exact discount for this product. Applying a card discount locks Pine Labs checkout to Cards only.
            </p>
          </div>

          {bankCards.length > 0 ? (
            <button
              type="button"
              onClick={openAddCardModal}
              disabled={availableNewCards.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-bold shrink-0 whitespace-nowrap disabled:opacity-50"
            >
              <FaPlus size={11} /> Add Card Discount
            </button>
          ) : (
            <Link
              href="/admin/cards"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold shrink-0 whitespace-nowrap"
            >
              <FaPlus size={11} /> Create Bank Cards First
            </Link>
          )}
        </div>

        {cardDiscounts.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-6 text-center space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">
              No bank card discounts attached to this product yet.
            </p>
            {availableNewCards.length > 0 && (
              <button
                type="button"
                onClick={openAddCardModal}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
              >
                <FaPlus size={10} /> Add your first card discount
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {cardDiscounts.map((rule, idx) => {
              const card = bankCards.find((c) => c.id === rule.bankCardId)
              const savings =
                minPrice > 0
                  ? computeCardDiscountSavings(minPrice, {
                      discountType: rule.discountType,
                      discountValue: rule.discountValue,
                      maxDiscountAmount: rule.maxDiscountAmount,
                      minOrderAmount: rule.minOrderAmount,
                      isActive: true,
                    })
                  : 0

              return (
                <div
                  key={`${rule.bankCardId}-${idx}`}
                  className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    rule.isActive !== false
                      ? 'border-border bg-background'
                      : 'border-border/60 bg-muted/30 opacity-75'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-8 rounded-lg border border-border bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                      {card?.imageUrl ? (
                        <img
                          src={card.imageUrl}
                          alt={card.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <FaCreditCard size={13} className="text-muted-foreground" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-bold text-foreground truncate">
                          {card?.name || 'Bank Card'}
                        </p>
                        {card?.cardType && (
                          <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                            {card.cardType}
                          </span>
                        )}
                        <span className="rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap">
                          {rule.discountType === 'FLAT'
                            ? `${formatINR(rule.discountValue)} Off`
                            : `${rule.discountValue}% Off${
                                rule.maxDiscountAmount ? ` · Upto ${formatINR(rule.maxDiscountAmount)}` : ''
                              }`}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground mt-1">
                        {rule.minOrderAmount ? (
                          <span>Min price: {formatINR(rule.minOrderAmount)}</span>
                        ) : (
                          <span>Applies to all variants</span>
                        )}
                        {minPrice > 0 && savings > 0 && (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            Effective from {formatINR(Math.max(0, minPrice - savings))}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/60">
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <Switch
                        checked={rule.isActive !== false}
                        onCheckedChange={(checked) =>
                          onChangeCardDiscounts(
                            cardDiscounts.map((item, i) =>
                              i === idx ? { ...item, isActive: checked } : item
                            )
                          )
                        }
                      />
                      <span className="text-muted-foreground">Active</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => openEditCardModal(idx)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold whitespace-nowrap"
                    >
                      <FaPen size={10} /> Customize
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onChangeCardDiscounts(cardDiscounts.filter((_, i) => i !== idx))
                      }
                      className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title="Remove card discount"
                    >
                      <FaTrashCan size={13} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* SECTION 2: ONSITEGO DEVICE PROTECTION & EXTENDED WARRANTY */}
      <section className="rounded-2xl border border-border bg-card p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <FaShieldHalved size={15} className="text-teal-600 dark:text-teal-400 shrink-0" />
              <h3 className="text-sm sm:text-base font-black text-foreground">
                Device Protection &amp; Extended Warranty (Onsitego)
              </h3>
              {groupedProtectionRules.length > 0 && (
                <span className="whitespace-nowrap px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-100 text-teal-800 dark:bg-zinc-800 dark:text-zinc-200">
                  {groupedProtectionRules.filter((g) => g.isActive).length} active
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Add reusable percentage plans or customize flat prices per storage tier (e.g. 256GB vs 1TB) for this product.
            </p>
          </div>

          {protectionPlansCatalog.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleApplyStandardBundle}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold whitespace-nowrap"
              >
                <FaWandMagicSparkles size={11} /> Apply Standard % Bundle
              </button>
              <button
                type="button"
                onClick={openAddProtectionModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-bold whitespace-nowrap"
              >
                <FaPlus size={11} /> Add Protection Plan
              </button>
            </div>
          ) : (
            <Link
              href="/admin/protection-plans"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold shrink-0 whitespace-nowrap"
            >
              <FaPlus size={11} /> Create Protection Plans First
            </Link>
          )}
        </div>

        {groupedProtectionRules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-6 text-center space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">
              No device protection or extended warranty plans attached to this product yet.
            </p>
            {protectionPlansCatalog.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={openAddProtectionModal}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
                >
                  <FaPlus size={10} /> Add custom or percentage plan
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {groupedProtectionRules.map((group) => {
              const master = protectionPlansCatalog.find((p) => p.id === group.protectionPlanId)
              const scopePills = formatVariantScopeSummary(group)
              const targetPrices = group.appliesToAll
                ? variantPrices
                : variants
                    .filter((v) => group.variantIds.includes(v.id))
                    .map((v) => Number(v.sellingPrice) || 0)
                    .filter((p) => p > 0)
              const samplePrice = targetPrices.length > 0 ? Math.min(...targetPrices) : minPrice
              const sampleAddOn = computeProtectionPlanPrice(samplePrice, {
                pricingType: group.pricingType,
                priceValue: group.priceValue,
                isActive: true,
              })
              const isCustomRate =
                !master ||
                master.defaultPricingType !== group.pricingType ||
                Math.abs(Number(master.defaultPriceValue) - Number(group.priceValue)) > 0.001

              return (
                <div
                  key={group.groupKey}
                  className={`rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    group.isActive
                      ? 'border-border bg-background'
                      : 'border-border/60 bg-muted/30 opacity-75'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <div className="w-12 h-8 rounded-lg border border-border bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden mt-0.5 sm:mt-0">
                      {master?.providerLogoUrl ? (
                        <img
                          src={master.providerLogoUrl}
                          alt={master.providerName}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <FaShieldHalved size={13} className="text-teal-600" />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-sm font-bold text-foreground">
                          {master?.name || 'Protection Plan'}
                        </p>
                        {master?.tenureLabel && (
                          <span className="rounded-md bg-muted px-2 py-0.5 text-[10px] font-bold text-muted-foreground whitespace-nowrap">
                            {master.tenureLabel}
                          </span>
                        )}
                        <span className="rounded-md bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap">
                          {group.pricingType === 'FLAT'
                            ? `${formatINR(group.priceValue)} Flat`
                            : `${group.priceValue}%${sampleAddOn > 0 ? ` (from ${formatINR(sampleAddOn)})` : ''}`}
                        </span>
                        {isCustomRate && (
                          <span className="rounded-md border border-blue-200 bg-blue-50 text-blue-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 px-2 py-0.5 text-[10px] font-bold whitespace-nowrap">
                            Customized
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="text-muted-foreground font-medium">Applies to:</span>
                        {scopePills.map((pill) => (
                          <span
                            key={pill}
                            className="rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-bold text-foreground whitespace-nowrap"
                          >
                            {pill}
                          </span>
                        ))}
                        {group.launchOfferBadge && (
                          <span className="rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300 px-2 py-0.5 text-[10px] font-bold">
                            {group.launchOfferBadge}
                          </span>
                        )}
                        {group.coPayNote && (
                          <span className="text-muted-foreground">Co-pay: {group.coPayNote}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-border/60">
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <Switch
                        checked={group.isActive}
                        onCheckedChange={(checked) => {
                          const idxSet = new Set(group.rawIndices)
                          onChangeProductProtectionPlans(
                            productProtectionPlans.map((item, i) =>
                              idxSet.has(i) ? { ...item, isActive: checked } : item
                            )
                          )
                        }}
                      />
                      <span className="text-muted-foreground">Active</span>
                    </label>

                    <button
                      type="button"
                      onClick={() => openEditProtectionModal(group)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold whitespace-nowrap"
                    >
                      <FaPen size={10} /> Customize
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const idxSet = new Set(group.rawIndices)
                        onChangeProductProtectionPlans(
                          productProtectionPlans.filter((_, i) => !idxSet.has(i))
                        )
                      }}
                      className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title="Remove protection plan"
                    >
                      <FaTrashCan size={13} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </section>

      {/* NAVIGATION & QUICK SAVE FOOTER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-border">
        <button
          type="button"
          onClick={onBack}
          className="border border-border font-bold px-5 py-2.5 rounded-xl text-sm hover:bg-muted transition-colors"
        >
          Back: Images
        </button>

        <div className="flex flex-wrap items-center justify-end gap-3">
          {isEditing && onSaveOffersOnly && (
            <button
              type="button"
              disabled={savingOffersOnly || publishing}
              onClick={onSaveOffersOnly}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold px-6 py-2.5 text-sm transition-colors disabled:opacity-50"
            >
              {savingOffersOnly ? (
                <>
                  <FaSpinner size={14} className="animate-spin" /> Saving Offers...
                </>
              ) : (
                <>
                  <FaCircleCheck size={14} /> Save Offers &amp; Plans
                </>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={publishing || savingOffersOnly}
            onClick={onPublish}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 font-bold px-6 py-2.5 text-sm transition-colors disabled:opacity-50"
          >
            {publishing && <FaSpinner size={14} className="animate-spin" />}
            {isEditing ? (publishing ? 'Updating Product...' : 'Update Full Product') : publishing ? 'Publishing...' : 'Publish Product'}
          </button>
        </div>
      </div>

      {/* MODAL 1: ADD / CUSTOMIZE BANK CARD DISCOUNT */}
      <Dialog open={cardModalOpen} onOpenChange={setCardModalOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingCardIndex !== null ? 'Customize Card Discount' : 'Add Bank Card Discount'}
            </DialogTitle>
            <DialogDescription>
              This discount rule applies strictly to this product and will lock Pine Labs checkout to Cards when selected.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-foreground mb-1.5">Bank Card</label>
              {editingCardIndex !== null ? (
                (() => {
                  const chosen = bankCards.find((c) => c.id === cardForm.bankCardId)
                  return (
                    <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 px-3 py-2.5">
                      {chosen?.imageUrl && (
                        <img
                          src={chosen.imageUrl}
                          alt={chosen.name}
                          className="w-10 h-7 object-contain rounded bg-white p-0.5 border border-border"
                        />
                      )}
                      <div>
                        <p className="text-sm font-bold text-foreground">{chosen?.name}</p>
                        <p className="text-[11px] text-muted-foreground">{chosen?.cardType}</p>
                      </div>
                    </div>
                  )
                })()
              ) : (
                <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto pr-1">
                  {availableNewCards.map((c) => {
                    const selected = cardForm.bankCardId === c.id
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setCardForm((prev) => ({ ...prev, bankCardId: c.id }))}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                          selected
                            ? 'border-blue-600 bg-blue-50/70 dark:border-white dark:bg-zinc-800'
                            : 'border-border hover:bg-muted/40'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-10 h-7 rounded border border-border bg-white p-0.5 flex items-center justify-center shrink-0">
                            {c.imageUrl ? (
                              <img src={c.imageUrl} alt={c.name} className="w-full h-full object-contain" />
                            ) : (
                              <FaCreditCard size={12} className="text-muted-foreground" />
                            )}
                          </div>
                          <span className="text-xs sm:text-sm font-bold truncate">{c.name}</span>
                        </div>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                          {c.cardType}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Discount Type</label>
                <select
                  value={cardForm.discountType}
                  onChange={(e) =>
                    setCardForm((prev) => ({
                      ...prev,
                      discountType: e.target.value as CardDiscountType,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm font-semibold"
                >
                  <option value="FLAT">Flat ₹ Off</option>
                  <option value="PERCENT">Percent % Off</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">
                  {cardForm.discountType === 'FLAT' ? 'Discount Amount (₹)' : 'Discount Rate (%)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={cardForm.discountType === 'PERCENT' ? 100 : undefined}
                  value={cardForm.discountValue}
                  onChange={(e) =>
                    setCardForm((prev) => ({ ...prev, discountValue: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm font-semibold"
                />
              </div>
            </div>

            <div className="rounded-xl border border-border/80 bg-muted/20 p-3">
              <button
                type="button"
                onClick={() => setCardShowAdvanced((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-bold text-foreground"
              >
                <span>Optional Conditions (Max Cap / Min Price)</span>
                {cardShowAdvanced ? <FaChevronUp size={11} /> : <FaChevronDown size={11} />}
              </button>
              {cardShowAdvanced && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 mt-2 border-t border-border/60">
                  {cardForm.discountType === 'PERCENT' && (
                    <div>
                      <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                        Max Discount Cap (₹)
                      </label>
                      <input
                        type="number"
                        min={0}
                        placeholder="No cap"
                        value={cardForm.maxDiscountAmount}
                        onChange={(e) =>
                          setCardForm((prev) => ({ ...prev, maxDiscountAmount: e.target.value }))
                        }
                        className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                      Min Variant Price (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Any variant price"
                      value={cardForm.minOrderAmount}
                      onChange={(e) =>
                        setCardForm((prev) => ({ ...prev, minOrderAmount: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {minPrice > 0 && (
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 px-3.5 py-2.5 text-xs flex items-center justify-between">
                <span className="font-semibold text-muted-foreground">
                  Preview on {formatINR(minPrice)} variant:
                </span>
                {modalCardPreviewSavings > 0 ? (
                  <span className="font-black text-emerald-700 dark:text-emerald-300">
                    Pays {formatINR(Math.max(0, minPrice - modalCardPreviewSavings))} (Save {formatINR(modalCardPreviewSavings)})
                  </span>
                ) : (
                  <span className="font-bold text-amber-700 dark:text-amber-300">
                    Does not qualify at current min price
                  </span>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="pt-2">
            <button
              type="button"
              onClick={() => setCardModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-border text-xs font-bold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveCardModal}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-bold"
            >
              {editingCardIndex !== null ? 'Save Changes' : 'Add to Product'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: ADD / CUSTOMIZE PROTECTION PLAN */}
      <Dialog open={planModalOpen} onOpenChange={setPlanModalOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingPlanIndices !== null
                ? 'Customize Protection Plan'
                : 'Add Device Protection Plan'}
            </DialogTitle>
            <DialogDescription>
              Custom pricing and variant selection apply only to this product — your global template stays unchanged.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* Step 1: Select Master Plan */}
            <div>
              <label className="block text-xs font-bold text-foreground mb-1.5">
                Protection Plan Template
              </label>
              {editingPlanIndices !== null ? (
                (() => {
                  const chosen = protectionPlansCatalog.find(
                    (p) => p.id === planForm.protectionPlanId
                  )
                  return (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-3 py-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {chosen?.providerLogoUrl && (
                          <img
                            src={chosen.providerLogoUrl}
                            alt={chosen.providerName}
                            className="w-10 h-7 object-contain rounded bg-white p-0.5 border border-border"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-foreground truncate">
                            {chosen?.name || 'Protection Plan'}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {chosen?.providerName} · {chosen?.tenureLabel}
                          </p>
                        </div>
                      </div>
                      {chosen && (
                        <span className="text-[11px] font-bold text-muted-foreground shrink-0">
                          Default:{' '}
                          {chosen.defaultPricingType === 'PERCENT'
                            ? `${chosen.defaultPriceValue}%`
                            : formatINR(chosen.defaultPriceValue)}
                        </span>
                      )}
                    </div>
                  )
                })()
              ) : (
                <div className="grid grid-cols-1 gap-2 max-h-44 overflow-y-auto pr-1">
                  {protectionPlansCatalog.map((p) => {
                    const selected = planForm.protectionPlanId === p.id
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectMasterPlanInModal(p.id)}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                          selected
                            ? 'border-teal-600 bg-teal-50/70 dark:border-teal-400 dark:bg-zinc-800'
                            : 'border-border hover:bg-muted/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-foreground truncate">
                            {p.name}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {p.providerName} · {p.tenureLabel}
                          </p>
                        </div>
                        <span className="text-xs font-extrabold text-teal-700 dark:text-teal-300 shrink-0">
                          {p.defaultPricingType === 'PERCENT'
                            ? `${p.defaultPriceValue}%`
                            : formatINR(p.defaultPriceValue)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Step 2: Price for THIS product */}
            <div className="space-y-2.5">
              <label className="block text-xs font-bold text-foreground">
                Pricing for This Product Only
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const chosen = protectionPlansCatalog.find(
                      (p) => p.id === planForm.protectionPlanId
                    )
                    setPlanForm((prev) => ({
                      ...prev,
                      useTemplateDefault: true,
                      pricingType: chosen?.defaultPricingType || prev.pricingType,
                      priceValue: chosen ? String(chosen.defaultPriceValue) : prev.priceValue,
                    }))
                  }}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                    planForm.useTemplateDefault
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-white dark:bg-white dark:text-zinc-950'
                      : 'border-border hover:bg-muted'
                  }`}
                >
                  Use Template Default
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setPlanForm((prev) => ({ ...prev, useTemplateDefault: false }))
                  }
                  className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                    !planForm.useTemplateDefault
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-white dark:bg-white dark:text-zinc-950'
                      : 'border-border hover:bg-muted'
                  }`}
                >
                  Custom Price Here
                </button>
              </div>

              {!planForm.useTemplateDefault && (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                      Pricing Mode
                    </label>
                    <select
                      value={planForm.pricingType}
                      onChange={(e) =>
                        setPlanForm((prev) => ({
                          ...prev,
                          pricingType: e.target.value as ProtectionPricingType,
                        }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm font-semibold"
                    >
                      <option value="PERCENT">Percent (%)</option>
                      <option value="FLAT">Flat ₹</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                      {planForm.pricingType === 'PERCENT' ? 'Custom Rate (%)' : 'Custom Price (₹)'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0.01}
                      value={planForm.priceValue}
                      onChange={(e) =>
                        setPlanForm((prev) => ({ ...prev, priceValue: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm font-semibold"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Step 3: Variant Scope (Grouped by Storage / Configuration!) */}
            <div className="space-y-2.5">
              <label className="block text-xs font-bold text-foreground">Applies To</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPlanForm((prev) => ({ ...prev, scopeMode: 'ALL', selectedVariantIds: [] }))
                  }
                  className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                    planForm.scopeMode === 'ALL'
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-white dark:bg-white dark:text-zinc-950'
                      : 'border-border hover:bg-muted'
                  }`}
                >
                  All Variants ({variants.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPlanForm((prev) => ({ ...prev, scopeMode: 'SELECTED' }))}
                  className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors ${
                    planForm.scopeMode === 'SELECTED'
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-white dark:bg-white dark:text-zinc-950'
                      : 'border-border hover:bg-muted'
                  }`}
                >
                  Select Storage / Variants
                </button>
              </div>

              {planForm.scopeMode === 'SELECTED' && (
                <div className="rounded-xl border border-border bg-muted/20 p-3 space-y-2.5">
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    Click a storage tier to toggle all its colors together:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {storageGroups.map((sg) => {
                      const selectedSet = new Set(planForm.selectedVariantIds)
                      const allIn =
                        sg.items.length > 0 && sg.items.every((item) => selectedSet.has(item.id))
                      const someIn =
                        !allIn && sg.items.some((item) => selectedSet.has(item.id))
                      return (
                        <button
                          key={sg.label}
                          type="button"
                          onClick={() => handleToggleStorageGroup(sg.items)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors ${
                            allIn
                              ? 'border-teal-600 bg-teal-600 text-white'
                              : someIn
                                ? 'border-teal-500 bg-teal-50 text-teal-800 dark:bg-zinc-800 dark:text-teal-300'
                                : 'border-border bg-background hover:bg-muted text-foreground'
                          }`}
                        >
                          {sg.label}{' '}
                          <span className="opacity-75 font-normal">({sg.items.length})</span>
                        </button>
                      )
                    })}
                  </div>

                  {variants.length > storageGroups.length && (
                    <div>
                      <button
                        type="button"
                        onClick={() => setShowIndividualColors((v) => !v)}
                        className="text-[11px] font-bold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        {showIndividualColors
                          ? 'Hide individual color variants'
                          : 'Pick individual color variants instead'}
                      </button>
                      {showIndividualColors && (
                        <div className="mt-2 grid grid-cols-1 gap-1.5 max-h-36 overflow-y-auto">
                          {variants.map((v) => {
                            const checked = planForm.selectedVariantIds.includes(v.id)
                            return (
                              <label
                                key={v.id}
                                className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-background border border-border cursor-pointer"
                              >
                                <span className="flex items-center gap-2 font-medium truncate">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      const on = e.target.checked
                                      setPlanForm((prev) => ({
                                        ...prev,
                                        selectedVariantIds: on
                                          ? [...prev.selectedVariantIds, v.id]
                                          : prev.selectedVariantIds.filter((id) => id !== v.id),
                                      }))
                                    }}
                                  />
                                  <span className="truncate">
                                    {v.variantName}
                                    {v.color ? ` · ${v.color}` : ''}
                                  </span>
                                </span>
                                <span className="text-[11px] font-bold text-muted-foreground shrink-0">
                                  {formatINR(v.sellingPrice)}
                                </span>
                              </label>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Step 4: Collapsible Optional Extras */}
            <div className="rounded-xl border border-border/80 bg-muted/20 p-3">
              <button
                type="button"
                onClick={() => setPlanShowAdvanced((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-bold text-foreground"
              >
                <span>Optional Extras (Co-Pay Note / Launch Offer Badge)</span>
                {planShowAdvanced ? <FaChevronUp size={11} /> : <FaChevronDown size={11} />}
              </button>
              {planShowAdvanced && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 mt-2 border-t border-border/60">
                  <div>
                    <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                      Co-Pay Override Note
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Nil / ₹8,499"
                      value={planForm.coPayNote}
                      onChange={(e) =>
                        setPlanForm((prev) => ({ ...prev, coPayNote: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                      Launch Offer Badge
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Free EW Worth ₹9,999"
                      value={planForm.launchOfferBadge}
                      onChange={(e) =>
                        setPlanForm((prev) => ({ ...prev, launchOfferBadge: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900/50 px-3.5 py-2.5 text-xs flex items-center justify-between">
              <span className="font-semibold text-muted-foreground">Live Add-On Price:</span>
              <span className="font-black text-teal-700 dark:text-teal-300">
                {modalPlanPreviewText}
              </span>
            </div>
          </div>

          <DialogFooter className="pt-2">
            <button
              type="button"
              onClick={() => setPlanModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-border text-xs font-bold hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveProtectionModal}
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-bold"
            >
              {editingPlanIndices !== null ? 'Save Changes' : 'Add to Product'}
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
