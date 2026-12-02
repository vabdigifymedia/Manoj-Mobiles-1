'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  FaCircleCheck,
  FaCircleExclamation,
  FaMagnifyingGlass,
  FaPen,
  FaPlus,
  FaShieldHalved,
  FaSpinner,
  FaTrashCan,
  FaWandMagicSparkles,
  FaXmark,
} from 'react-icons/fa6'
import { apiClient } from '@/lib/apiClient'
import { STANDARD_ONSITEGO_PRESETS } from '@/lib/protectionPlans'
import type {
  CreateProtectionPlanRequestDTO,
  ProtectionPlanResponseDTO,
  ProtectionPlanType,
  ProtectionPricingType,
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

const PLAN_TYPE_LABELS: Record<ProtectionPlanType, string> = {
  SCREEN_PROTECTION: 'Screen Protection',
  SPILLS_AND_DROPS: 'Spills & Drops',
  EXTENDED_WARRANTY: 'Extended Warranty',
  TOTAL_PROTECTION: 'Total Protection',
}

interface PlanFormState {
  name: string
  providerName: string
  providerLogoUrl: string
  planType: ProtectionPlanType
  tenureLabel: string
  tenureMonths: string
  coverageSummary: string
  coPayInfo: string
  defaultPricingType: ProtectionPricingType
  defaultPriceValue: string
  displayOrder: string
  isActive: boolean
}

const EMPTY_FORM: PlanFormState = {
  name: '',
  providerName: 'Onsitego',
  providerLogoUrl: '',
  planType: 'SCREEN_PROTECTION',
  tenureLabel: '1 Year',
  tenureMonths: '12',
  coverageSummary: '',
  coPayInfo: 'Nil',
  defaultPricingType: 'PERCENT',
  defaultPriceValue: '8',
  displayOrder: '0',
  isActive: true,
}

export default function AdminProtectionPlansPage() {
  const [plans, setPlans] = useState<ProtectionPlanResponseDTO[]>([])
  const [pageLoading, setPageLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

  const [showModal, setShowModal] = useState(false)
  const [editId, setEditId] = useState<string | null>(null)
  const [form, setForm] = useState<PlanFormState>(EMPTY_FORM)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [modalError, setModalError] = useState('')

  const loadPlans = async () => {
    try {
      setPageLoading(true)
      const res = await apiClient.getAdminProtectionPlans()
      const list = Array.isArray(res.data?.data) ? res.data.data : []
      setPlans([...list].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)))
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to load protection plans catalog.',
      })
    } finally {
      setPageLoading(false)
    }
  }

  useEffect(() => {
    loadPlans()
  }, [])

  const filteredPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return plans
    return plans.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.providerName.toLowerCase().includes(q) ||
        p.tenureLabel.toLowerCase().includes(q) ||
        (p.coverageSummary || '').toLowerCase().includes(q)
    )
  }, [plans, searchQuery])

  const openCreateModal = () => {
    setEditId(null)
    setForm({
      ...EMPTY_FORM,
      displayOrder: String(plans.length),
    })
    setLogoFile(null)
    setModalError('')
    setShowModal(true)
  }

  const openEditModal = (plan: ProtectionPlanResponseDTO) => {
    setEditId(plan.id)
    setForm({
      name: plan.name || '',
      providerName: plan.providerName || 'Onsitego',
      providerLogoUrl: plan.providerLogoUrl || '',
      planType: plan.planType || 'SCREEN_PROTECTION',
      tenureLabel: plan.tenureLabel || '1 Year',
      tenureMonths: String(plan.tenureMonths ?? 12),
      coverageSummary: plan.coverageSummary || '',
      coPayInfo: plan.coPayInfo || '',
      defaultPricingType: plan.defaultPricingType || 'PERCENT',
      defaultPriceValue: String(plan.defaultPriceValue ?? 0),
      displayOrder: String(plan.displayOrder ?? 0),
      isActive: plan.isActive !== false,
    })
    setLogoFile(null)
    setModalError('')
    setShowModal(true)
  }

  const handleSeedStandardPresets = async () => {
    setSeeding(true)
    setNotice(null)
    try {
      const existingNames = new Set(plans.map((p) => p.name.trim().toLowerCase()))
      const missing = STANDARD_ONSITEGO_PRESETS.filter(
        (preset) => !existingNames.has(preset.name.trim().toLowerCase())
      )
      if (missing.length === 0) {
        setNotice({
          type: 'success',
          text: 'All 5 standard Onsitego percentage presets are already present.',
        })
        return
      }
      for (const preset of missing) {
        await apiClient.createAdminProtectionPlan(preset)
      }
      await loadPlans()
      setNotice({
        type: 'success',
        text: `Added ${missing.length} Onsitego protection plan template(s).`,
      })
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || 'Failed to seed standard Onsitego presets.',
      })
    } finally {
      setSeeding(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setModalError('')

    const name = form.name.trim()
    const providerName = form.providerName.trim() || 'Onsitego'
    const defaultVal = Number(form.defaultPriceValue)

    if (!name) {
      setModalError('Plan name is required.')
      return
    }
    if (!Number.isFinite(defaultVal) || defaultVal <= 0) {
      setModalError('Enter a valid default rate (% or ₹) greater than 0.')
      return
    }

    setSaving(true)
    try {
      let resolvedLogoUrl = form.providerLogoUrl.trim()
      if (logoFile) {
        const uploadRes = await apiClient.uploadImage(logoFile, 'protection-plans')
        resolvedLogoUrl = uploadRes.data?.data || resolvedLogoUrl
      }

      const payload: CreateProtectionPlanRequestDTO = {
        name,
        providerName,
        providerLogoUrl: resolvedLogoUrl || null,
        planType: form.planType,
        tenureLabel: form.tenureLabel.trim() || '1 Year',
        tenureMonths: Math.max(1, Number(form.tenureMonths) || 12),
        coverageSummary: form.coverageSummary.trim() || null,
        coPayInfo: form.coPayInfo.trim() || null,
        defaultPricingType: form.defaultPricingType,
        defaultPriceValue: defaultVal,
        displayOrder: Number.isFinite(Number(form.displayOrder)) ? Number(form.displayOrder) : 0,
        isActive: form.isActive,
      }

      if (editId) {
        await apiClient.updateAdminProtectionPlan(editId, payload)
        setNotice({ type: 'success', text: `Updated "${name}" successfully.` })
      } else {
        await apiClient.createAdminProtectionPlan(payload)
        setNotice({ type: 'success', text: `Created protection plan "${name}".` })
      }

      setShowModal(false)
      await loadPlans()
    } catch (err: any) {
      setModalError(err?.response?.data?.message || 'Unable to save protection plan.')
    } finally {
      setSaving(false)
    }
  }

  const handleToggleStatus = async (plan: ProtectionPlanResponseDTO) => {
    setTogglingId(plan.id)
    setNotice(null)
    try {
      await apiClient.toggleAdminProtectionPlanStatus(plan.id)
      setPlans((prev) =>
        prev.map((item) => (item.id === plan.id ? { ...item, isActive: !item.isActive } : item))
      )
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || `Failed to toggle "${plan.name}".`,
      })
    } finally {
      setTogglingId(null)
    }
  }

  const handleDelete = async (plan: ProtectionPlanResponseDTO) => {
    if (!confirm(`Delete "${plan.name}"? Products using this plan will no longer offer it.`)) {
      return
    }
    setDeletingId(plan.id)
    setNotice(null)
    try {
      await apiClient.deleteAdminProtectionPlan(plan.id)
      setPlans((prev) => prev.filter((item) => item.id !== plan.id))
      setNotice({ type: 'success', text: `Deleted "${plan.name}".` })
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.response?.data?.message || `Failed to delete "${plan.name}".`,
      })
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-blue-600/10 text-blue-600 dark:bg-white/10 dark:text-white">
              <FaShieldHalved size={18} />
            </span>
            <span>Device Protection &amp; Extended Warranty</span>
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Create Onsitego protection plans (% of selling price or Flat ₹) and attach/override them per product or variant inside Product Wizard.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleSeedStandardPresets}
            disabled={seeding}
            className="inline-flex items-center gap-2 border border-border bg-card hover:bg-muted font-bold text-xs px-3.5 py-2.5 rounded-xl transition-colors disabled:opacity-50"
          >
            {seeding ? <FaSpinner size={12} className="animate-spin" /> : <FaWandMagicSparkles size={12} />}
            Add Standard 5 Onsitego % Plans
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-bold text-xs px-4 py-2.5 rounded-xl transition-colors"
          >
            <FaPlus size={12} />
            Add Plan
          </button>
        </div>
      </div>

      {/* Notice */}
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

      {/* Search & Stats */}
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
            placeholder="Search plans by name, provider, tenure, or coverage..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/25 dark:focus:ring-white/25"
          />
        </div>
        <div className="flex items-center gap-3 text-xs font-semibold text-muted-foreground">
          <span>
            Total: <strong className="text-foreground">{plans.length}</strong>
          </span>
          <span>•</span>
          <span>
            Active: <strong className="text-emerald-600 dark:text-emerald-400">{plans.filter((p) => p.isActive).length}</strong>
          </span>
        </div>
      </div>

      {/* Plans Grid */}
      {pageLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-56 rounded-2xl border border-border bg-card animate-pulse" />
          ))}
        </div>
      ) : filteredPlans.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-card p-12 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
            <FaShieldHalved size={20} />
          </div>
          <h3 className="text-base font-bold text-foreground">
            {searchQuery ? 'No matching protection plans found' : 'No protection plans created yet'}
          </h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Click &ldquo;Add Standard 5 Onsitego % Plans&rdquo; to auto-populate Screen 8%, 1Y 12.5%, 2Y 17%, 3Y Screen 13.99% and 3Y Total 21.99%, or create a custom plan.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredPlans.map((plan) => (
            <div
              key={plan.id}
              className={`rounded-2xl border bg-card p-4 shadow-xs flex flex-col justify-between gap-4 transition-all ${
                plan.isActive ? 'border-border' : 'border-border/60 opacity-75'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 h-10 rounded-xl border border-border bg-white flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
                      {plan.providerLogoUrl ? (
                        <img
                          src={plan.providerLogoUrl}
                          alt={plan.providerName}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <FaShieldHalved className="text-teal-600" size={16} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-sm font-black text-foreground truncate">{plan.name}</h3>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="inline-flex items-center rounded-md bg-teal-50 text-teal-700 dark:bg-zinc-800 dark:text-zinc-200 px-2 py-0.5 text-[10px] font-bold">
                          {plan.providerName}
                        </span>
                        <span className="inline-flex items-center rounded-md bg-blue-50 text-blue-700 dark:bg-zinc-800 dark:text-zinc-300 px-2 py-0.5 text-[10px] font-bold">
                          {plan.tenureLabel}
                        </span>
                        <span className="inline-flex items-center rounded-md bg-muted text-muted-foreground px-2 py-0.5 text-[10px] font-bold">
                          {PLAN_TYPE_LABELS[plan.planType] || plan.planType}
                        </span>
                      </div>
                    </div>
                  </div>

                  <Switch
                    checked={plan.isActive}
                    disabled={togglingId === plan.id}
                    onCheckedChange={() => handleToggleStatus(plan)}
                  />
                </div>

                <div className="flex items-center justify-between rounded-xl bg-muted/40 border border-border/70 px-3 py-2 text-xs">
                  <span className="font-semibold text-muted-foreground">Default Rate:</span>
                  <span className="font-black text-foreground">
                    {plan.defaultPricingType === 'PERCENT'
                      ? `${Number(plan.defaultPriceValue)}% of Price`
                      : `₹${Number(plan.defaultPriceValue).toLocaleString('en-IN')} Flat`}
                  </span>
                </div>

                {plan.coverageSummary && (
                  <p className="text-xs text-muted-foreground line-clamp-2">{plan.coverageSummary}</p>
                )}

                {plan.coPayInfo && (
                  <p className="text-[11px] text-muted-foreground">
                    Co-Pay: <strong className="text-foreground">{plan.coPayInfo}</strong>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-border/70">
                <span
                  className={`text-[11px] font-bold ${
                    plan.isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'
                  }`}
                >
                  {plan.isActive ? 'Available for Products' : 'Inactive'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditModal(plan)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background hover:bg-muted text-xs font-bold"
                  >
                    <FaPen size={10} /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(plan)}
                    disabled={deletingId === plan.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:text-red-400 dark:hover:bg-red-950/30 text-xs font-bold disabled:opacity-50"
                  >
                    {deletingId === plan.id ? <FaSpinner size={11} className="animate-spin" /> : <FaTrashCan size={11} />}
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
            <DialogTitle>{editId ? 'Edit Protection Plan' : 'Add Protection Plan'}</DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4">
            {modalError && (
              <div className="rounded-xl border border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs font-semibold text-red-700 dark:text-red-300">
                {modalError}
              </div>
            )}

            <ImageUpload
              label="Provider Logo (Optional — e.g. Onsitego Logo)"
              value={form.providerLogoUrl || null}
              enableCrop={false}
              onChange={(file, previewUrl) => {
                setLogoFile(file)
                if (!file && previewUrl === null) {
                  setForm((prev) => ({ ...prev, providerLogoUrl: '' }))
                } else if (previewUrl) {
                  setForm((prev) => ({ ...prev, providerLogoUrl: previewUrl }))
                }
              }}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Plan Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Screen Protection"
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Provider Name *</label>
                <input
                  type="text"
                  required
                  value={form.providerName}
                  onChange={(e) => setForm((prev) => ({ ...prev, providerName: e.target.value }))}
                  placeholder="Onsitego"
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Plan Type *</label>
                <select
                  value={form.planType}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, planType: e.target.value as ProtectionPlanType }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-xs font-semibold"
                >
                  <option value="SCREEN_PROTECTION">Screen Protection</option>
                  <option value="SPILLS_AND_DROPS">Spills &amp; Drops</option>
                  <option value="EXTENDED_WARRANTY">Extended Warranty</option>
                  <option value="TOTAL_PROTECTION">Total Protection</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Tenure Label *</label>
                <input
                  type="text"
                  required
                  value={form.tenureLabel}
                  onChange={(e) => setForm((prev) => ({ ...prev, tenureLabel: e.target.value }))}
                  placeholder="1 Year"
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Months *</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={form.tenureMonths}
                  onChange={(e) => setForm((prev) => ({ ...prev, tenureMonths: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Default Pricing</label>
                <select
                  value={form.defaultPricingType}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      defaultPricingType: e.target.value as ProtectionPricingType,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-xs font-semibold"
                >
                  <option value="PERCENT">Percent (%)</option>
                  <option value="FLAT">Flat ₹</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1">
                  {form.defaultPricingType === 'PERCENT' ? 'Default Rate (%)' : 'Default Price (₹)'}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min={0.01}
                  required
                  value={form.defaultPriceValue}
                  onChange={(e) => setForm((prev) => ({ ...prev, defaultPriceValue: e.target.value }))}
                  placeholder="8"
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1">Display Order</label>
                <input
                  type="number"
                  min={0}
                  value={form.displayOrder}
                  onChange={(e) => setForm((prev) => ({ ...prev, displayOrder: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-foreground mb-1">Coverage Highlights</label>
              <input
                type="text"
                value={form.coverageSummary}
                onChange={(e) => setForm((prev) => ({ ...prev, coverageSummary: e.target.value }))}
                placeholder="1 Screen Replacement · Genuine OEM Parts"
                className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-foreground mb-1">Co-Pay Info (Optional)</label>
              <input
                type="text"
                value={form.coPayInfo}
                onChange={(e) => setForm((prev) => ({ ...prev, coPayInfo: e.target.value }))}
                placeholder="Nil / ₹999 deductible"
                className="w-full px-3 py-2 rounded-xl border border-border bg-background text-sm"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border bg-muted/25 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-bold text-foreground">Active Plan</p>
                <p className="text-[11px] text-muted-foreground">Selectable inside Product Wizard</p>
              </div>
              <Switch
                checked={form.isActive}
                onCheckedChange={(checked) => setForm((prev) => ({ ...prev, isActive: checked }))}
              />
            </div>

            <DialogFooter>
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
                {editId ? 'Update Plan' : 'Create Plan'}
              </button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
