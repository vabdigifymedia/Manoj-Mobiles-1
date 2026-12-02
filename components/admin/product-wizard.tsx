'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { FaCircleInfo, FaHardDrive, FaImage, FaShieldHalved, FaMobileScreen, FaStar, FaBatteryFull, FaBolt, FaCamera, FaBox, FaCheck, FaWifi, FaCircleQuestion, FaGear, FaChevronLeft, FaMemory, FaMicrochip, FaBluetooth, FaTrashCan, FaChevronRight, FaTruckFast, FaPlus, FaPen, FaCircleCheck, FaListCheck, FaGlobe, FaDownload, FaSpinner, FaPaste, FaCloud, FaFileLines, FaTriangleExclamation, FaCreditCard } from 'react-icons/fa6'
import { apiClient } from '@/lib/apiClient'
import { fetchCatalogClient, type CatalogProduct } from '@/lib/productCatalog'
import { parsePastedSpecsText, ALLOWED_GROUPS, ExtractedSpecItem } from '@/lib/specParser'
import { saveProductDraft, getProductDraft, clearDraftForProduct, deleteProductDraft, getAllProductDrafts, ProductDraft, formatRelativeTime } from '@/lib/draftService'

import { BankCardResponseDTO, CardDiscountType, CategoryResponseDTO, BrandResponseDTO, IconName, ProductCardDiscountInputDTO, ProductFeatureImage, ProductProtectionPlanInputDTO, ProductRequestDTO, ProtectionPlanResponseDTO, ProtectionPricingType } from '@/lib/types'
import { computeProtectionPlanPrice } from '@/lib/protectionPlans'
import { VariantTemplate, VariantTemplateField, getDefaultTemplateForCategory, generateVariantNameFromAttributes, CategoryProductConfig, PREDEFINED_VARIANT_TEMPLATES } from '@/lib/variantTemplates'
import { FaBoxesStacked, FaTag as FaTagIcon } from 'react-icons/fa6'

interface LocalHighlight {
  id: string;
  iconName: string;
  text: string;
  displayOrder: number;
}

interface LocalVariant {
  id: string;
  variantName: string;
  sku: string;
  color: string;
  mrp: number;
  sellingPrice: number;
  gstPercent: number;
  stockQty: number;
  codAvailable: boolean;
  images: string[];
  attributes?: Record<string, any>;
}
import { RichTextEditor } from './rich-text-editor'
import Link from 'next/link'
import { toast } from 'sonner'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { ImageUpload } from './image-upload'
import { Pencil } from 'lucide-react'

const availableIcons = { Settings: FaGear, Camera: FaCamera, Cpu: FaMicrochip, Zap: FaBolt, Battery: FaBatteryFull, Bluetooth: FaBluetooth, MemoryStick: FaMemory, Microchip: FaMicrochip, Star: FaStar, Wifi: FaWifi, CheckCircle: FaCircleCheck, Truck: FaTruckFast, Smartphone: FaMobileScreen, HardDrive: FaHardDrive, ShieldCheck: FaShieldHalved }

import { parseRamRomFromText } from '@/lib/utils'
import { isValidImageFile, normalizeImageFile, extractFilesFromEvent } from '@/lib/imageValidation'

function getColorDotStyle(color: string): React.CSSProperties {
  const name = color.toLowerCase().trim()

  if (name.includes('black')) return { backgroundColor: '#171717' }
  if (name.includes('white')) return { backgroundColor: '#ffffff' }
  if (name.includes('blue')) return { backgroundColor: '#2563eb' }
  if (name.includes('green')) return { backgroundColor: '#10b981' }
  if (name.includes('red')) return { backgroundColor: '#ef4444' }
  if (name.includes('pink')) return { backgroundColor: '#ec4899' }
  if (name.includes('purple') || name.includes('violet')) {
    return { backgroundColor: '#8b5cf6' }
  }
  if (name.includes('yellow')) return { backgroundColor: '#eab308' }
  if (name.includes('orange')) return { backgroundColor: '#f97316' }
  if (name.includes('gold')) return { backgroundColor: '#d4af37' }
  if (name.includes('silver')) return { backgroundColor: '#c0c0c0' }
  if (
    name.includes('gray') ||
    name.includes('grey') ||
    name.includes('titanium')
  ) {
    return { backgroundColor: '#737373' }
  }
  if (name.includes('brown')) return { backgroundColor: '#92400e' }
  if (name.includes('cream')) return { backgroundColor: '#f5e6c8' }

  return { backgroundColor: '#94a3b8' }
}


export function ProductWizard({ productId }: { productId?: string }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const paramDraftId = searchParams?.get('draftId')
  const paramCategoryId = searchParams?.get('categoryId')
  const paramBrandId = searchParams?.get('brandId')

  const [activeDraftId, setActiveDraftId] = useState<string>(() => 
    paramDraftId || `draft_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
  )
  const [isOnline, setIsOnline] = useState<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true)
  const [draftSaveStatus, setDraftSaveStatus] = useState<'saved' | 'saving' | 'offline' | 'error'>('saved')
  const [isDraftRestored, setIsDraftRestored] = useState<boolean>(false)

  const [currentStep, setCurrentStep] = useState(1)
  const [highestStepReached, setHighestStepReached] = useState(1)
  const [loading, setLoading] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const [productLoadError, setProductLoadError] = useState<string | null>(null)
  const [isTrending, setIsTrending] = useState(false)
  const [draftAvailable, setDraftAvailable] = useState(false)

  // Validation & Database SKU tracking
  const [existingDbSkus, setExistingDbSkus] = useState<Map<string, { productId: string; variantId: string }>>(new Map())
  const [formErrors, setFormErrors] = useState<Record<string, string>>({})

  // Step 1: Base FaCircleInfo
  const [baseInfo, setBaseInfo] = useState({
    name: '',
    brandId: paramBrandId || '',
    categoryId: paramCategoryId || '',
    description: '',
    warrantyMonths: 12, returnPolicyDays: 7, isReturnable: true,
    slug: '', metaTitle: '', metaDescription: '', metaKeywords: ''
  })

  // Step 2: Highlights
  const [highlights, setHighlights] = useState<LocalHighlight[]>([])
  const [deletedHighlightIds, setDeletedHighlightIds] = useState<string[]>([])
  const [showHighlightForm, setShowHighlightForm] = useState(false)
  const [highlightForm, setHighlightForm] = useState({ iconName: 'Star', text: '' })
  const [editingHighlightId, setEditingHighlightId] = useState<string | null>(null)

  // Step 3: Variants
  const [variants, setVariants] = useState<LocalVariant[]>([])
  const [showVariantForm, setShowVariantForm] = useState(false)
  const [editingVariantId, setEditingVariantId] = useState<string | null>(null)
  const [variantForm, setVariantForm] = useState({
    variantName: '', sku: '', color: '', mrp: '', sellingPrice: '',
    gstPercent: 0, stockQty: 0, codAvailable: false,
    attributes: {} as Record<string, any>
  })

  // Dynamic Variant Templates & Category Configuration
  const [variantTemplates, setVariantTemplates] = useState<VariantTemplate[]>(PREDEFINED_VARIANT_TEMPLATES)
  const [categoryConfigs, setCategoryConfigs] = useState<Record<string, CategoryProductConfig>>({})
  const [activeVariantTemplate, setActiveVariantTemplate] = useState<VariantTemplate | null>(null)
  const [draggedImage, setDraggedImage] = useState<{color: string, index: number} | null>(null)
  const [dragActiveColor, setDragActiveColor] = useState<string | null>(null)
  type UploadProgressItem = {
  id: string
  fileName: string
  progress: number
  target: string
}

  const [uploadProgress, setUploadProgress] = useState<UploadProgressItem[]>([])
  const [dragEnabledImage, setDragEnabledImage] = useState<{color: string, index: number} | null>(null)
  const [imageSelectorColor, setImageSelectorColor] = useState<string | null>(null)
  const [pickedColors, setPickedColors] = useState<Record<string, string>>({})

  // Feature Images (Independent product-level list)
  const [featureImages, setFeatureImages] = useState<ProductFeatureImage[]>([])
  const featureFileInputRef = useRef<HTMLInputElement>(null)

  // Step 4: Global Specs
  const [globalSpecs, setGlobalSpecs] = useState<{specGroup: string, specKey: string, specValue: string}[]>([])
  const [importMode, setImportMode] = useState<'paste' | 'url' | 'screenshots'>('paste')
  const [importUrl, setImportUrl] = useState('')
  const [importLoading, setImportLoading] = useState(false)
  const [screenshotFiles, setScreenshotFiles] = useState<{ file: File; previewUrl: string }[]>([])
  const [screenshotImportLoading, setScreenshotImportLoading] = useState(false)

  // Paste Specification Importer State
  const [pastedText, setPastedText] = useState('')
  const [parsedPreviewSpecs, setParsedPreviewSpecs] = useState<ExtractedSpecItem[] | null>(null)
  const [unclassifiedPreview, setUnclassifiedPreview] = useState<{ line: string; group: string }[]>([])
  const [validationStatus, setValidationStatus] = useState<{ totalCount: number; validCount: number; flaggedCount: number; message: string } | null>(null)
  const [showPastePreview, setShowPastePreview] = useState(false)

  const handleParsePastedSpecs = () => {
    if (!pastedText.trim()) {
      toast.error('Please paste specification text first.')
      return
    }

    const { specs, unclassified, validationStatus } = parsePastedSpecsText(pastedText)

    if (specs.length === 0 && unclassified.length === 0) {
      toast.error('Could not find valid specifications in the pasted text. Please check the text and try again.')
      return
    }

    setParsedPreviewSpecs(specs)
    setUnclassifiedPreview(unclassified)
    setValidationStatus(validationStatus)
    setShowPastePreview(true)
    toast.success(validationStatus.message)
  }

  const handleUpdatePreviewSpec = (index: number, field: 'specKey' | 'specValue' | 'specGroup', val: string) => {
    if (!parsedPreviewSpecs) return
    const copy = [...parsedPreviewSpecs]
    copy[index] = { ...copy[index], [field]: val }
    setParsedPreviewSpecs(copy)
  }

  const handleDeletePreviewSpec = (index: number) => {
    if (!parsedPreviewSpecs) return
    setParsedPreviewSpecs(parsedPreviewSpecs.filter((_, i) => i !== index))
  }

  const handleAddPreviewSpecToGroup = (groupName: string) => {
    setParsedPreviewSpecs(prev => [
      ...(prev || []),
      { specGroup: groupName, specKey: '', specValue: '' }
    ])
  }

  const handleAssignUnclassifiedToGroup = (unclassifiedIndex: number, targetGroup: string, asType: 'key' | 'value') => {
    const item = unclassifiedPreview[unclassifiedIndex]
    if (!item) return

    setUnclassifiedPreview(prev => prev.filter((_, i) => i !== unclassifiedIndex))
    setParsedPreviewSpecs(prev => [
      ...(prev || []),
      {
        specGroup: targetGroup,
        specKey: asType === 'key' ? item.line : 'Specification',
        specValue: asType === 'value' ? item.line : ''
      }
    ])
  }

  const handleApplyPastedSpecs = () => {
    if (!parsedPreviewSpecs || parsedPreviewSpecs.length === 0) {
      toast.error('No valid specifications to apply.')
      return
    }

    const validSpecs = parsedPreviewSpecs.filter(s => s.specKey.trim() && s.specValue.trim())

    if (validSpecs.length === 0) {
      toast.error('All specification rows are empty. Please enter spec names and values.')
      return
    }

    setGlobalSpecs(prev => {
      const updated = [...prev]
      const existingKeyMap = new Map<string, number>()

      prev.forEach((s, idx) => {
        const uKey = `${(s.specGroup || 'General').toLowerCase()}___${s.specKey.toLowerCase().trim()}`
        existingKeyMap.set(uKey, idx)
      })

      validSpecs.forEach(pSpec => {
        const uKey = `${(pSpec.specGroup || 'General').toLowerCase()}___${pSpec.specKey.toLowerCase().trim()}`

        if (existingKeyMap.has(uKey)) {
          const idx = existingKeyMap.get(uKey)!
          updated[idx] = {
            ...updated[idx],
            specValue: pSpec.specValue.trim()
          }
        } else {
          updated.push({
            specGroup: pSpec.specGroup || 'General',
            specKey: pSpec.specKey.trim(),
            specValue: pSpec.specValue.trim()
          })
          existingKeyMap.set(uKey, updated.length - 1)
        }
      })

      return updated
    })

    setShowPastePreview(false)
    setPastedText('')
    setParsedPreviewSpecs(null)
    setUnclassifiedPreview([])
    toast.success(`Successfully applied ${validSpecs.length} specification(s) to product!`)
    setTimeout(() => handleAutoGenerateRamRomHighlight(), 300)
  }

  const handleAddScreenshots = (files: FileList | File[]) => {
    const rawFiles = extractFilesFromEvent(files)
    const fileArray = rawFiles.filter(isValidImageFile).map(normalizeImageFile)
    if (fileArray.length === 0) {
      toast.error('Please select valid JPG, JPEG, PNG, or WEBP image files.')
      return
    }

    const newItems = fileArray.map(file => ({
      file,
      previewUrl: URL.createObjectURL(file)
    }))

    setScreenshotFiles(prev => [...prev, ...newItems])
    toast.success(`Added ${fileArray.length} screenshot(s)`)
  }

  const handleRemoveScreenshot = (index: number) => {
    setScreenshotFiles(prev => {
      const target = prev[index]
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((_, i) => i !== index)
    })
  }

  const handleImportSpecsFromScreenshots = async () => {
    if (screenshotFiles.length === 0) {
      toast.error('Please upload at least one screenshot image first.')
      return
    }

    setScreenshotImportLoading(true)
    try {
      const base64Promises = screenshotFiles.map(({ file }) => {
        return new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(reader.result as string)
          reader.onerror = reject
          reader.readAsDataURL(file)
        })
      })

      const base64Images = await Promise.all(base64Promises)
      const res = await apiClient.importSpecsFromImage({ images: base64Images })

      if (res.success && res.data && res.data.length > 0) {
        setGlobalSpecs(prev => {
          const existingKeys = new Set(prev.map(s => `${(s.specGroup || 'General').toLowerCase()}_${s.specKey.toLowerCase()}`))
          const updated = [...prev]

          res.data!.forEach(imp => {
            const keyId = `${(imp.specGroup || 'General').toLowerCase()}_${imp.specKey.toLowerCase()}`
            if (!existingKeys.has(keyId)) {
              existingKeys.add(keyId)
              updated.push({
                specGroup: imp.specGroup || 'General',
                specKey: imp.specKey,
                specValue: imp.specValue
              })
            }
          })

          return updated
        })

        toast.success(`Successfully extracted & filled ${res.count || res.data.length} specifications from screenshot(s)!`)
        setTimeout(() => handleAutoGenerateRamRomHighlight(), 300)
      } else {
        toast.error(res.message || 'Could not extract specifications from uploaded screenshots.')
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to process screenshot images.')
    } finally {
      setScreenshotImportLoading(false)
    }
  }

  // Dropdown data
  const [categories, setCategories] = useState<CategoryResponseDTO[]>([])
  const [brands, setBrands] = useState<BrandResponseDTO[]>([])
  const [bankCards, setBankCards] = useState<BankCardResponseDTO[]>([])
  const [cardDiscounts, setCardDiscounts] = useState<ProductCardDiscountInputDTO[]>([])
  const [protectionPlansCatalog, setProtectionPlansCatalog] = useState<ProtectionPlanResponseDTO[]>([])
  const [productProtectionPlans, setProductProtectionPlans] = useState<ProductProtectionPlanInputDTO[]>([])

  // Determine if the current product brand is Apple
  const selectedBrand = brands.find(b => b.id === baseInfo.brandId)
  const isAppleBrand = Boolean(
    selectedBrand?.name?.toLowerCase().trim() === 'apple' ||
    selectedBrand?.slug?.toLowerCase().trim() === 'apple' ||
    baseInfo.brandId?.toLowerCase() === 'apple' ||
    baseInfo.name?.toLowerCase().startsWith('apple') ||
    baseInfo.name?.toLowerCase().startsWith('iphone')
  )

  // Comprehensive centralized Draft Restorer
  const restoreDraftToProductForm = (draft: ProductDraft): boolean => {
    if (!draft) return false
    try {
      // 1. Restore Base Info (with fallback mapping)
      const bInfo = draft.baseInfo || (draft as any)
      setBaseInfo({
        name: bInfo.name || draft.productName || '',
        brandId: bInfo.brandId || draft.brandId || '',
        categoryId: bInfo.categoryId || draft.categoryId || '',
        description: bInfo.description || (draft as any).description || '',
        warrantyMonths: bInfo.warrantyMonths ?? (draft as any).warrantyMonths ?? 12,
        returnPolicyDays: bInfo.returnPolicyDays ?? (draft as any).returnPolicyDays ?? 7,
        isReturnable: bInfo.isReturnable ?? (draft as any).isReturnable ?? true,
        slug: bInfo.slug || (draft as any).slug || '',
        metaTitle: bInfo.metaTitle || (draft as any).metaTitle || '',
        metaDescription: bInfo.metaDescription || (draft as any).metaDescription || '',
        metaKeywords: bInfo.metaKeywords || (draft as any).metaKeywords || ''
      })

      // 2. Restore Highlights
      const rawHighlights = draft.highlights || (draft as any).productHighlights || []
      setHighlights(rawHighlights.map((h: any, idx: number) => ({
        id: h.id || `h_restored_${idx}_${Date.now()}`,
        iconName: (h.iconName || 'Star') as IconName,
        text: h.text || '',
        displayOrder: h.displayOrder || idx + 1
      })))

      // 3. Restore Variants (Complete field & image array restoration)
      const rawVariants = draft.variants || (draft as any).productVariants || []
      setVariants(rawVariants.map((v: any, idx: number) => ({
        id: v.id || `v_restored_${idx}_${Date.now()}`,
        variantName: v.variantName || '',
        sku: v.sku || '',
        color: v.color || '',
        mrp: Number(v.mrp) || 0,
        sellingPrice: Number(v.sellingPrice) || 0,
        gstPercent: Number(v.gstPercent) || 0,
        stockQty: Number(v.stockQty) || 0,
        codAvailable: v.codAvailable ?? true,
        images: Array.isArray(v.images) ? v.images : Array.isArray(v.imageUrls) ? v.imageUrls : []
      })))

      // 4. Restore Specifications
      const rawSpecs = draft.globalSpecs || (draft as any).specifications || (draft as any).productSpecs || []
      setGlobalSpecs(rawSpecs.map((s: any) => ({
        specGroup: s.specGroup || 'General',
        specKey: s.specKey || '',
        specValue: s.specValue || ''
      })))

      // 5. Restore Feature Images
      const rawFeatureImages = draft.featureImages || (draft as any).productFeatureImages || []
      setFeatureImages(rawFeatureImages.map((f: any, idx: number) => ({
        id: f.id || `pfi_restored_${idx}_${Date.now()}`,
        url: f.url || '',
        caption: f.caption || ''
      })))

      // 6. Restore Navigation state and lock activeDraftId
      if (draft.currentStep) setCurrentStep(draft.currentStep)
      if (draft.highestStepReached) setHighestStepReached(draft.highestStepReached)
      if (draft.draftId) setActiveDraftId(draft.draftId)

      setIsDraftRestored(true)
      return true
    } catch (e) {
      console.error('Failed to restore draft', e)
      toast.error('Unable to restore this draft. Your saved draft has not been deleted.')
      return false
    }
  }

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [catsRes, brandsRes, catalogProducts, vtRes, ccRes, cardsRes, protRes] = await Promise.all([
          apiClient.getCategories(),
          apiClient.getBrands(0, 100),
          fetchCatalogClient().catch(() => [] as CatalogProduct[]),
          apiClient.getVariantTemplates().catch(() => ({ data: [] })),
          apiClient.getCategoryConfigs().catch(() => ({ data: {} })),
          apiClient.getAdminBankCards().catch(() => ({ data: { data: [] as BankCardResponseDTO[] } })),
          apiClient.getAdminProtectionPlans().catch(() => ({ data: { data: [] as ProtectionPlanResponseDTO[] } }))
        ])
        setCategories(catsRes.data.data)
        setBrands(brandsRes.data.data.content)
        if (vtRes.data?.length) setVariantTemplates(vtRes.data)
        setCategoryConfigs(ccRes.data || {})
        setBankCards(Array.isArray(cardsRes?.data?.data) ? cardsRes.data.data : [])
        setProtectionPlansCatalog(Array.isArray(protRes?.data?.data) ? protRes.data.data : [])

        // Build existing DB SKU map
        const skuMap = new Map<string, { productId: string; variantId: string }>()
        if (catalogProducts.length > 0) {
          await Promise.all(catalogProducts.map(async (pItem) => {
            try {
              const fullProd = await apiClient.getProductById(pItem.id)
              const pData = fullProd.data?.data
              if (pData?.variants) {
                pData.variants.forEach(v => {
                  if (v.sku) {
                    skuMap.set(v.sku.trim().toUpperCase(), { productId: pData.id, variantId: v.id })
                  }
                })
              }
            } catch (e) {
              // Ignore individual product fetch failure
            }
          }))
        }
        setExistingDbSkus(skuMap)

        if (productId) {
          try {
            const [prodRes, attrRes] = await Promise.all([
              apiClient.getProductById(productId),
              apiClient.getProductVariantAttributes(productId).catch(() => ({ data: {} }))
            ])
            const p = prodRes?.data?.data
            if (!p || !p.id) {
              setProductLoadError(`Product with ID "${productId}" was not found or has been deleted.`)
              setInitialLoading(false)
              return
            }

            // Check trending status
            fetch(`/api/trending?productId=${encodeURIComponent(productId)}`)
              .then(r => r.json())
              .then(d => {
                if (d.success && typeof d.isTrending === 'boolean') {
                  setIsTrending(d.isTrending)
                }
              })
              .catch(() => {})

            const savedAttrsMap: Record<string, Record<string, any>> = (attrRes.data as any) || {}

          setBaseInfo({
            name: p.name,
            brandId: p.brandId,
            categoryId: p.categoryId,
            description: p.description || '',
            warrantyMonths: p.warrantyMonths || 12,
            returnPolicyDays: p.returnPolicyDays || 7,
            isReturnable: p.isReturnable ?? true,
            slug: p.slug || '',
            metaTitle: p.metaTitle || '',
            metaDescription: p.metaDescription || '',
            metaKeywords: p.metaKeywords || ''
          })
          setHighlights(p.highlights.map(h => ({
            id: h.id,
            iconName: h.iconName as IconName,
            text: h.text,
            displayOrder: h.displayOrder
          })))
          setVariants(p.variants.map(v => {
            const attrs: Record<string, any> = {
              ...(savedAttrsMap[v.id] || savedAttrsMap[v.sku] || {})
            }

            if (v.specifications && Array.isArray(v.specifications)) {
              v.specifications.forEach(spec => {
                if (spec.specGroup === 'Variant Attributes' && spec.specKey && spec.specValue) {
                  attrs[spec.specKey] = spec.specValue
                }
              })
            }

            // Fallback for Mobiles/Tablets: parse RAM and Storage from variantName if missing
            const isAppleProd = Boolean(
              p.brandName?.toLowerCase().trim() === 'apple' ||
              p.name?.toLowerCase().includes('iphone') ||
              p.name?.toLowerCase().startsWith('apple')
            )

            if (isAppleProd) {
              delete attrs['RAM']
              delete attrs['ram']
              if (!attrs['Storage']) {
                const parsed = parseRamRomFromText(v.variantName)
                if (parsed.rom) {
                  attrs['Storage'] = parsed.rom.replace(/\s*ROM/i, '').trim()
                }
              }
            } else if (!attrs['RAM'] || !attrs['Storage']) {
              const parsed = parseRamRomFromText(v.variantName)
              if (parsed.ram && !attrs['RAM']) {
                attrs['RAM'] = parsed.ram.replace(/\s*RAM/i, '').trim()
              }
              if (parsed.rom && !attrs['Storage']) {
                attrs['Storage'] = parsed.rom.replace(/\s*ROM/i, '').trim()
              }
            }

            return {
              id: v.id,
              variantName: v.variantName,
              sku: v.sku,
              color: v.color || '',
              mrp: v.mrp,
              sellingPrice: v.sellingPrice,
              gstPercent: v.gstPercent || 0,
              stockQty: v.stockQty,
              codAvailable: v.codAvailable,
              images: v.imageUrls || [],
              attributes: attrs
            }
          }))

          const firstVariantSpecs = p.variants[0]?.specifications || []
          setGlobalSpecs(firstVariantSpecs.filter(s => s.specGroup !== 'Feature Images').map(s => ({
            specGroup: s.specGroup,
            specKey: s.specKey,
            specValue: s.specValue
          })))

          // Load product feature images for edit mode (from DTO fields, database specifications, or cached endpoint)
          const specFeatureImages: ProductFeatureImage[] = firstVariantSpecs
            .filter(s => s.specGroup === 'Feature Images' && Boolean(s.specValue?.trim()))
            .map((s, idx) => ({
              id: `pfi_${p.id || 'edit'}_${idx}`,
              url: s.specValue.trim(),
              caption: ''
            }))

          let loadedFeatureImages: ProductFeatureImage[] = []
          if (p.featureImages && Array.isArray(p.featureImages) && p.featureImages.length > 0) {
            loadedFeatureImages = p.featureImages
          } else if (p.featureImageUrl) {
            loadedFeatureImages = [{ id: `pfi_${p.id}_0`, url: p.featureImageUrl, caption: '' }]
          } else if (specFeatureImages.length > 0) {
            loadedFeatureImages = specFeatureImages
          } else {
            try {
              const featRes = await apiClient.getProductFeatureImages(productId)
              if (featRes.data?.data && Array.isArray(featRes.data.data) && featRes.data.data.length > 0) {
                loadedFeatureImages = featRes.data.data
              }
            } catch (e) {
              console.error('Failed to load feature images for product', e)
            }
          }
          if (loadedFeatureImages.length > 0) {
            setFeatureImages(loadedFeatureImages)
          }

          if (Array.isArray(p.cardDiscounts) && p.cardDiscounts.length > 0) {
            setCardDiscounts(
              p.cardDiscounts.map((cd) => ({
                bankCardId: cd.bankCardId,
                discountType: cd.discountType || 'FLAT',
                discountValue: Number(cd.discountValue) || 0,
                maxDiscountAmount: cd.maxDiscountAmount != null ? Number(cd.maxDiscountAmount) : null,
                minOrderAmount: cd.minOrderAmount != null ? Number(cd.minOrderAmount) : null,
                isActive: cd.isActive !== false,
              }))
            )
          }

          if (Array.isArray(p.protectionPlans) && p.protectionPlans.length > 0) {
            setProductProtectionPlans(
              p.protectionPlans.map((pp) => ({
                protectionPlanId: pp.protectionPlanId,
                variantId: pp.variantId || null,
                pricingType: pp.pricingType || 'PERCENT',
                priceValue: Number(pp.priceValue) || 0,
                coPayNote: pp.coPayNote || null,
                launchOfferBadge: pp.launchOfferBadge || null,
                isActive: pp.isActive !== false,
              }))
            )
          }
        } catch (err: any) {
          console.error('Failed to load product details', err)
          const status = err?.response?.status
          setProductLoadError(
            status === 404
              ? `Product with ID "${productId}" does not exist or has been deleted.`
              : `Failed to load product details (ID: "${productId}"). Please check your network or try again.`
          )
          setInitialLoading(false)
          return
        }
      }

        // Automatic Draft Restoration
        const targetDraftId = paramDraftId
        let draftToRestore: ProductDraft | null = null

        if (targetDraftId) {
          draftToRestore = getProductDraft(targetDraftId)
        } else {
          const allDrafts = getAllProductDrafts()
          draftToRestore = allDrafts.find(d => 
            productId ? d.productId === productId : !d.productId
          ) || null
        }

        if (draftToRestore) {
          const restoredOk = restoreDraftToProductForm(draftToRestore)
          if (restoredOk) {
            toast.success(`Draft restored automatically! Resuming "${draftToRestore.baseInfo?.name || draftToRestore.productName || 'Product'}"`, {
              duration: 3000
            })
          }
        }
      } catch (err) {
        console.error('Failed to load initial data', err)
      } finally {
        setInitialLoading(false)
      }
    }
    fetchData()
  }, [productId, paramDraftId])

  // Online / Offline status listener
  useEffect(() => {
    const handleOnline = () => { setIsOnline(true); setDraftSaveStatus('saved') }
    const handleOffline = () => { setIsOnline(false); setDraftSaveStatus('offline') }
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  // Auto-Save Draft Effect (debounced 600ms + offline awareness)
  useEffect(() => {
    if (initialLoading) return
    if (!isOnline) {
      setDraftSaveStatus('offline')
    } else {
      setDraftSaveStatus('saving')
    }

    const timer = setTimeout(() => {
      try {
        const brandName = brands.find(b => b.id === baseInfo.brandId)?.name || ''
        saveProductDraft({
          draftId: activeDraftId,
          productId: productId || null,
          productName: baseInfo.name,
          brandName,
          brandId: baseInfo.brandId,
          categoryId: baseInfo.categoryId,
          variantCount: variants.length,
          currentStep,
          highestStepReached,
          baseInfo,
          highlights,
          variants,
          globalSpecs,
          featureImages
        })
        setDraftSaveStatus(isOnline ? 'saved' : 'offline')
      } catch (e) {
        console.warn('Auto save draft failed', e)
        setDraftSaveStatus('error')
      }
    }, 600)

    return () => clearTimeout(timer)
  }, [baseInfo, highlights, variants, globalSpecs, featureImages, currentStep, highestStepReached, initialLoading, isOnline, activeDraftId, productId, brands])

  // Synchronize activeVariantTemplate whenever category or templates change
  useEffect(() => {
    if (!baseInfo.categoryId) {
      setActiveVariantTemplate(null)
      return
    }

    const conf = categoryConfigs[baseInfo.categoryId]
    const cat = categories.find(c => c.id === baseInfo.categoryId)
    let matchedTemplate: VariantTemplate | undefined

    if (conf?.variantTemplateId) {
      matchedTemplate = variantTemplates.find(t => t.id === conf.variantTemplateId)
    }

    if (!matchedTemplate) {
      matchedTemplate = getDefaultTemplateForCategory(cat?.name, cat?.slug)
    }

    setActiveVariantTemplate(matchedTemplate || null)
  }, [baseInfo.categoryId, categoryConfigs, variantTemplates, categories])

  // Auto-generate RAM/ROM Highlight from globalSpecs or variants
  const handleAutoGenerateRamRomHighlight = () => {
    let ramVal = ''
    let romVal = ''

    // 1. Search in globalSpecs
    globalSpecs.forEach(s => {
      const k = (s.specKey || '').toLowerCase()
      const v = (s.specValue || '').trim()
      if (!v) return
      if ((k.includes('ram') || k === 'memory') && !ramVal) {
        ramVal = v.toUpperCase().includes('RAM') ? v : `${v} RAM`
      }
      if ((k.includes('rom') || k.includes('storage') || k.includes('internal')) && !romVal) {
        romVal = v.toUpperCase().includes('ROM') || v.toUpperCase().includes('STORAGE') ? v : `${v} ROM`
      }
    })

    // 2. Search in variant names (e.g. "4GB + 128GB" or "128GB")
    if (!ramVal || !romVal) {
      for (const v of variants) {
        const parsed = parseRamRomFromText(v.variantName || '')
        if (parsed.ram && !ramVal) ramVal = parsed.ram
        if (parsed.rom && !romVal) romVal = parsed.rom
        if (ramVal && romVal) break
      }
    }

    if (isAppleBrand) {
      ramVal = ''
    }

    if (ramVal || romVal) {
      let highlightText = ''
      if (ramVal && romVal) {
        highlightText = `${ramVal} | ${romVal}`
      } else if (romVal) {
        highlightText = romVal
      } else if (ramVal) {
        highlightText = ramVal
      }

      setHighlights(prev => {
        const existingIdx = prev.findIndex(h => 
          h.iconName === 'MemoryStick' || 
          h.text.toUpperCase().includes('RAM') || 
          h.text.toUpperCase().includes('ROM')
        )
        if (existingIdx >= 0) {
          if (prev[existingIdx].text !== highlightText) {
            const updated = [...prev]
            updated[existingIdx] = { ...updated[existingIdx], text: highlightText, iconName: 'MemoryStick' }
            return updated
          }
          return prev
        }
        return [
          { id: `h_auto_${Date.now()}`, iconName: 'MemoryStick', text: highlightText, displayOrder: 1 },
          ...prev
        ]
      })
      return true
    }
    return false
  }

  useEffect(() => {
    if (!initialLoading) {
      handleAutoGenerateRamRomHighlight()
    }
  }, [globalSpecs, variants, initialLoading])

  const generateAutoSku = (variantName?: string, color?: string) => {
    const brandObj = brands.find(b => b.id === baseInfo.brandId)
    const brandStr = brandObj?.name || 'MNJ'
    
    const bCode = brandStr.replace(/[^a-zA-Z0-9]/g, '').substring(0, 3).toUpperCase() || 'MNJ'

    const words = (baseInfo.name || 'MODEL').trim().split(/\s+/)
    let pCode = ''
    if (words.length === 1) {
      pCode = words[0].replace(/[^a-zA-Z0-9]/g, '').substring(0, 5).toUpperCase()
    } else {
      pCode = words.map(w => w.replace(/[^a-zA-Z0-9]/g, '')).filter(Boolean).map(w => w[0]).join('').substring(0, 5).toUpperCase()
    }
    if (!pCode) pCode = 'MOB'

    const vName = variantName ?? variantForm.variantName ?? ''
    const parsed = parseRamRomFromText(vName)
    let vCode = ''
    if (parsed.ram && parsed.rom) {
      const ramNum = parsed.ram.replace(/[^0-9]/g, '')
      const romNum = parsed.rom.replace(/[^0-9]/g, '')
      vCode = `${ramNum}-${romNum}`
    } else if (parsed.rom) {
      const romNum = parsed.rom.replace(/[^0-9]/g, '')
      vCode = romNum
    } else if (parsed.ram) {
      const ramNum = parsed.ram.replace(/[^0-9]/g, '')
      vCode = ramNum
    } else {
      vCode = vName.replace(/[^a-zA-Z0-9]/g, '').substring(0, 6).toUpperCase() || 'STD'
    }

    const colorStr = (color ?? variantForm.color ?? '').trim()
    let cCode = 'DEF'
    if (colorStr) {
      const cWords = colorStr.split(/\s+/)
      if (cWords.length > 1) {
        cCode = cWords.map(w => w[0]).join('').substring(0, 3).toUpperCase()
      } else {
        cCode = colorStr.replace(/[^a-zA-Z0-9]/g, '').substring(0, 3).toUpperCase()
      }
    }

    return `${bCode}-${pCode}-${vCode}-${cCode}`.toUpperCase()
  }

  // --- SKU Duplication Check & Auto Unique SKU Generator ---
  const isSkuTaken = (skuToTest: string, currentEditingVariantId?: string | null) => {
    if (!skuToTest || !skuToTest.trim()) return false
    const uppercaseSku = skuToTest.trim().toUpperCase()

    // 1. Check in local form state (excluding current variant being edited)
    const takenInLocalForm = variants.some(v => 
      v.sku?.trim().toUpperCase() === uppercaseSku && 
      v.id !== currentEditingVariantId
    )
    if (takenInLocalForm) return true

    // 2. Check in DB SKU map
    const dbInfo = existingDbSkus.get(uppercaseSku)
    if (dbInfo) {
      if (dbInfo.productId !== productId || dbInfo.variantId !== currentEditingVariantId) {
        return true
      }
    }

    return false
  }

  const generateUniqueSku = (variantName?: string, color?: string, currentEditingVariantId?: string | null) => {
    const baseSku = generateAutoSku(variantName, color)
    let candidate = baseSku
    let counter = 1

    while (isSkuTaken(candidate, currentEditingVariantId)) {
      candidate = `${baseSku}-${counter}`
      counter++
    }

    return candidate
  }

  // --- Real-time Validation Engine ---
  const clearFieldError = (fieldKey: string) => {
    setFormErrors(prev => {
      if (!prev[fieldKey]) return prev
      const copy = { ...prev }
      delete copy[fieldKey]
      return copy
    })
  }

  const validateField = (fieldKey: string, value: any, extra?: any) => {
    setFormErrors(prev => {
      const copy = { ...prev }
      
      if (fieldKey === 'baseInfo_name') {
        if (!value || !String(value).trim()) copy['baseInfo_name'] = 'Product Name is required.'
        else delete copy['baseInfo_name']
      }
      if (fieldKey === 'baseInfo_brandId') {
        if (!value) copy['baseInfo_brandId'] = 'Brand selection is required.'
        else delete copy['baseInfo_brandId']
      }
      if (fieldKey === 'baseInfo_categoryId') {
        if (!value) copy['baseInfo_categoryId'] = 'Category selection is required.'
        else delete copy['baseInfo_categoryId']
      }

      if (fieldKey === 'variant_variantName') {
        if (!value || !String(value).trim()) copy['variant_variantName'] = 'Variant Name is required.'
        else delete copy['variant_variantName']
      }
      if (fieldKey === 'variant_color') {
        if (!value || !String(value).trim()) copy['variant_color'] = 'Color is required.'
        else delete copy['variant_color']
      }
      if (fieldKey === 'variant_sku') {
        const skuVal = String(value || '').trim().toUpperCase()
        if (!skuVal) {
          copy['variant_sku'] = 'SKU is required.'
        } else if (isSkuTaken(skuVal, editingVariantId)) {
          copy['variant_sku'] = `SKU '${skuVal}' already exists in database or another variant.`
        } else {
          delete copy['variant_sku']
        }
      }
      if (fieldKey === 'variant_mrp') {
        const num = Number(value)
        if (!value || isNaN(num) || num <= 0) copy['variant_mrp'] = 'MRP must be greater than 0.'
        else delete copy['variant_mrp']
      }
      if (fieldKey === 'variant_sellingPrice') {
        const priceNum = Number(value)
        const mrpNum = Number(extra?.mrp ?? variantForm.mrp)
        if (!value || isNaN(priceNum) || priceNum <= 0) {
          copy['variant_sellingPrice'] = 'Selling price must be greater than 0.'
        } else if (mrpNum > 0 && priceNum > mrpNum) {
          copy['variant_sellingPrice'] = 'Selling price cannot exceed MRP.'
        } else {
          delete copy['variant_sellingPrice']
        }
      }
      if (fieldKey === 'variant_stockQty') {
        const stockNum = Number(value)
        if (value === '' || value === undefined || isNaN(stockNum) || stockNum < 0) {
          copy['variant_stockQty'] = 'Stock quantity cannot be negative.'
        } else {
          delete copy['variant_stockQty']
        }
      }

      if (fieldKey.startsWith('variant_attr_')) {
        const fieldName = fieldKey.replace('variant_attr_', '')
        if (isAppleBrand && (fieldName.toLowerCase() === 'ram' || fieldName.toLowerCase().includes('ram'))) {
          delete copy[fieldKey]
        } else {
          const fieldDef = activeVariantTemplate?.fields?.find(f => f.name === fieldName)
          if (fieldDef?.required && (!value || String(value).trim() === '')) {
            copy[fieldKey] = `${fieldDef.label || fieldName} is required.`
          } else {
            delete copy[fieldKey]
          }
        }
      }

      return copy
    })
  }

  const validateStep1 = () => {
    const errs: Record<string, string> = {}
    if (!baseInfo.name || !baseInfo.name.trim()) errs['baseInfo_name'] = 'Product Name is required.'
    if (!baseInfo.brandId) errs['baseInfo_brandId'] = 'Brand selection is required.'
    if (!baseInfo.categoryId) errs['baseInfo_categoryId'] = 'Category selection is required.'
    
    setFormErrors(prev => ({ ...prev, ...errs }))
    return Object.keys(errs).length === 0
  }

  const validateVariantForm = () => {
    const errs: Record<string, string> = {}
    if (!variantForm.variantName || !variantForm.variantName.trim()) errs['variant_variantName'] = 'Variant Name is required.'
    if (!variantForm.color || !variantForm.color.trim()) errs['variant_color'] = 'Color is required.'
    
    // Validate Category-Specific Template Fields
    if (activeVariantTemplate && activeVariantTemplate.fields) {
      for (const f of activeVariantTemplate.fields) {
        if (isAppleBrand && (f.name.toLowerCase() === 'ram' || f.id.toLowerCase().includes('ram'))) {
          continue // RAM is not required for Apple products
        }
        if (f.required) {
          const val = variantForm.attributes?.[f.name]
          if (val === undefined || val === null || String(val).trim() === '') {
            errs[`variant_attr_${f.name}`] = `${f.label || f.name} is required.`
          }
        }
      }
    }

    const skuVal = (variantForm.sku || '').trim().toUpperCase()
    if (!skuVal) {
      errs['variant_sku'] = 'SKU is required.'
    } else if (isSkuTaken(skuVal, editingVariantId)) {
      errs['variant_sku'] = `SKU '${skuVal}' already exists in database or another variant.`
    }

    const mrpNum = Number(variantForm.mrp)
    if (!variantForm.mrp || isNaN(mrpNum) || mrpNum <= 0) errs['variant_mrp'] = 'MRP must be greater than 0.'

    const priceNum = Number(variantForm.sellingPrice)
    if (!variantForm.sellingPrice || isNaN(priceNum) || priceNum <= 0) {
      errs['variant_sellingPrice'] = 'Selling price must be greater than 0.'
    } else if (mrpNum > 0 && priceNum > mrpNum) {
      errs['variant_sellingPrice'] = 'Selling price cannot exceed MRP.'
    }

    const stockNum = Number(variantForm.stockQty)
    if (variantForm.stockQty === undefined || variantForm.stockQty === null || isNaN(stockNum) || stockNum < 0) {
      errs['variant_stockQty'] = 'Stock quantity cannot be negative.'
    }

    setFormErrors(prev => ({ ...prev, ...errs }))
    return Object.keys(errs).length === 0
  }

  const validateAllForPublish = () => {
    const errs: Record<string, string> = {}
    if (!baseInfo.name || !baseInfo.name.trim()) errs['baseInfo_name'] = 'Product Name is required.'
    if (!baseInfo.brandId) errs['baseInfo_brandId'] = 'Brand selection is required.'
    if (!baseInfo.categoryId) errs['baseInfo_categoryId'] = 'Category selection is required.'

    if (variants.length === 0) {
      errs['variants'] = 'At least 1 product variant is required before publishing.'
    }

    variants.forEach((v, index) => {
      if (!v.variantName || !v.variantName.trim()) {
        errs[`variant_name_${v.id}`] = `Variant #${index + 1}: Name is required.`
      }
      if (!v.color || !v.color.trim()) {
        errs[`variant_color_${v.id}`] = `Variant #${index + 1}: Color is required.`
      }
      if (!v.sku || !v.sku.trim()) {
        errs[`variant_sku_${v.id}`] = `Variant #${index + 1}: SKU is required.`
      } else if (isSkuTaken(v.sku, v.id)) {
        errs[`variant_sku_${v.id}`] = `Variant #${index + 1}: SKU '${v.sku}' is already taken.`
      }
      if (!v.mrp || Number(v.mrp) <= 0) {
        errs[`variant_mrp_${v.id}`] = `Variant #${index + 1}: MRP must be greater than 0.`
      }
      if (!v.sellingPrice || Number(v.sellingPrice) <= 0) {
        errs[`variant_price_${v.id}`] = `Variant #${index + 1}: Selling Price must be greater than 0.`
      } else if (Number(v.sellingPrice) > Number(v.mrp)) {
        errs[`variant_price_${v.id}`] = `Variant #${index + 1}: Selling Price cannot exceed MRP.`
      }
      if (v.stockQty === undefined || v.stockQty === null || Number(v.stockQty) < 0) {
        errs[`variant_stock_${v.id}`] = `Variant #${index + 1}: Stock quantity cannot be negative.`
      }
    })

    setFormErrors(errs)

    if (errs['baseInfo_name'] || errs['baseInfo_brandId'] || errs['baseInfo_categoryId']) {
      setCurrentStep(1)
      toast.error('Please fix validation errors in Step 1 (Basic Information).')
      return false
    }

    if (errs['variants'] || Object.keys(errs).some(k => k.startsWith('variant_'))) {
      setCurrentStep(3)
      toast.error('Please fix validation errors in Step 3 (Variants).')
      return false
    }

    return Object.keys(errs).length === 0
  }

  const handleRestoreDraftData = (draftObj: ProductDraft) => {
    if (draftObj.baseInfo) {
      setBaseInfo({
        name: draftObj.baseInfo.name || '',
        brandId: draftObj.baseInfo.brandId || '',
        categoryId: draftObj.baseInfo.categoryId || '',
        description: draftObj.baseInfo.description || '',
        warrantyMonths: draftObj.baseInfo.warrantyMonths ?? 12,
        returnPolicyDays: draftObj.baseInfo.returnPolicyDays ?? 7,
        isReturnable: draftObj.baseInfo.isReturnable ?? true,
        slug: draftObj.baseInfo.slug || '',
        metaTitle: draftObj.baseInfo.metaTitle || '',
        metaDescription: draftObj.baseInfo.metaDescription || '',
        metaKeywords: draftObj.baseInfo.metaKeywords || ''
      })
    }
    if (draftObj.highlights) setHighlights(draftObj.highlights as any)
    if (draftObj.variants) {
      setVariants(draftObj.variants.map((v: any) => ({
        ...v,
        mrp: Number(v.mrp) || 0,
        sellingPrice: Number(v.sellingPrice) || 0,
        images: v.images || []
      })))
    }
    if (draftObj.globalSpecs) setGlobalSpecs(draftObj.globalSpecs)
    if (draftObj.currentStep) setCurrentStep(draftObj.currentStep)
    if (draftObj.highestStepReached) setHighestStepReached(draftObj.highestStepReached)
    if (draftObj.draftId) setActiveDraftId(draftObj.draftId)
    setDraftAvailable(false)
    setIsDraftRestored(true)
    toast.success('Product draft restored successfully!')
  }

  const handleStepClick = (step: number) => {
    if (step <= highestStepReached) setCurrentStep(step)
  }

  const handleAddHighlight = (e: React.FormEvent) => {
    e.preventDefault()
    if (editingHighlightId) {
      setHighlights(highlights.map(h => h.id === editingHighlightId ? { ...h, iconName: highlightForm.iconName, text: highlightForm.text } : h))
      setEditingHighlightId(null)
    } else {
      setHighlights([...highlights, { 
        id: `h${Date.now()}`, 
        iconName: highlightForm.iconName, 
        text: highlightForm.text,
        displayOrder: highlights.length + 1
      }])
    }
    setHighlightForm({ iconName: 'Star', text: '' })
    setShowHighlightForm(false)
  }

  const handleDeleteHighlight = (id: string) => {
    if (!id.startsWith('h')) {
      setDeletedHighlightIds([...deletedHighlightIds, id])
    }
    setHighlights(highlights.filter(h => h.id !== id))
  }

  const handleDynamicFieldChange = (fieldName: string, value: any) => {
    const updatedAttrs = {
      ...variantForm.attributes,
      [fieldName]: value
    }
    if (isAppleBrand) {
      delete updatedAttrs['RAM']
      delete updatedAttrs['ram']
    }

    // Auto-generate suggested variantName
    let updatedVariantName = variantForm.variantName
    if (activeVariantTemplate) {
      const generatedName = generateVariantNameFromAttributes(activeVariantTemplate, updatedAttrs)
      const prevGenerated = generateVariantNameFromAttributes(activeVariantTemplate, variantForm.attributes)
      if (!variantForm.variantName || variantForm.variantName === prevGenerated) {
        updatedVariantName = generatedName
      }
    }

    const autoSku = generateUniqueSku(updatedVariantName, variantForm.color, editingVariantId)

    setVariantForm(prev => ({
      ...prev,
      attributes: updatedAttrs,
      variantName: updatedVariantName,
      sku: (!prev.sku || prev.sku === generateAutoSku(prev.variantName, prev.color)) ? autoSku : prev.sku
    }))

    validateField(`variant_attr_${fieldName}`, value)
    if (!variantForm.sku || variantForm.sku === generateAutoSku(variantForm.variantName, variantForm.color)) {
      validateField('variant_sku', autoSku)
    }
  }

  const handleAddVariant = (e: React.FormEvent) => {
    e.preventDefault()
    if (!validateVariantForm()) {
      toast.error('Please fix highlighted errors in the variant form.')
      return
    }

    const finalAttrs = { ...(variantForm.attributes || {}) }
    if (isAppleBrand) {
      delete finalAttrs['RAM']
      delete finalAttrs['ram']
    }

    const finalSku = (variantForm.sku.trim() || generateUniqueSku(variantForm.variantName, variantForm.color, editingVariantId)).toUpperCase()
    if (editingVariantId) {
      setVariants(variants.map(v => v.id === editingVariantId ? {
        ...v,
        variantName: variantForm.variantName,
        sku: finalSku,
        color: variantForm.color,
        mrp: Number(variantForm.mrp),
        sellingPrice: Number(variantForm.sellingPrice),
        gstPercent: Number(variantForm.gstPercent),
        stockQty: Number(variantForm.stockQty),
        codAvailable: variantForm.codAvailable,
        attributes: finalAttrs
      } : v))
      setEditingVariantId(null)
    } else {
      setVariants([...variants, {
        id: `v${Date.now()}`,
        variantName: variantForm.variantName,
        sku: finalSku,
        color: variantForm.color,
        mrp: Number(variantForm.mrp),
        sellingPrice: Number(variantForm.sellingPrice),
        gstPercent: Number(variantForm.gstPercent),
        stockQty: Number(variantForm.stockQty),
        codAvailable: variantForm.codAvailable,
        images: [],
        attributes: finalAttrs
      }])
    }
    setShowVariantForm(false)
    setVariantForm({ variantName: '', sku: '', color: '', mrp: '', sellingPrice: '', gstPercent: 0, stockQty: 0, codAvailable: false, attributes: {} })
    clearFieldError('variants')
  }

  const handleEditVariantClick = (v: LocalVariant) => {
    const existingAttrs = { ...(v.attributes || {}) }
    if (isAppleBrand) {
      delete existingAttrs['RAM']
      delete existingAttrs['ram']
    } else if (activeVariantTemplate) {
      if (activeVariantTemplate.id === 'mobiles' || activeVariantTemplate.id === 'tablets') {
        if (!existingAttrs['RAM'] || !existingAttrs['Storage']) {
          const parsed = parseRamRomFromText(v.variantName)
          if (parsed.ram && !existingAttrs['RAM']) {
            existingAttrs['RAM'] = parsed.ram.replace(/\s*RAM/i, '').trim()
          }
          if (parsed.rom && !existingAttrs['Storage']) {
            existingAttrs['Storage'] = parsed.rom.replace(/\s*ROM/i, '').trim()
          }
        }
      }
    }

    setVariantForm({
      variantName: v.variantName,
      sku: v.sku || generateUniqueSku(v.variantName, v.color, v.id),
      color: v.color,
      mrp: v.mrp.toString(),
      sellingPrice: v.sellingPrice.toString(),
      gstPercent: v.gstPercent,
      stockQty: v.stockQty,
      codAvailable: v.codAvailable,
      attributes: existingAttrs
    })
    setEditingVariantId(v.id)
    setShowVariantForm(true)
    setFormErrors(prev => {
      const copy = { ...prev }
      delete copy['variant_variantName']
      delete copy['variant_color']
      delete copy['variant_sku']
      delete copy['variant_mrp']
      delete copy['variant_sellingPrice']
      delete copy['variant_stockQty']
      Object.keys(copy).forEach(k => {
        if (k.startsWith('variant_attr_')) delete copy[k]
      })
      return copy
    })
  }

  const handleDeleteVariant = (id: string) => {
    setVariants(variants.filter(v => v.id !== id))
  }

  const handleOpenAddVariant = () => {
    let initialVName = ''
    let initialMrp = ''
    let initialPrice = ''
    let initialGst = 0
    let initialStock = 0
    let initialCod = false

    if (variants.length > 0) {
      const lastVariant = variants[variants.length - 1]
      initialVName = lastVariant.variantName
      initialMrp = lastVariant.mrp.toString()
      initialPrice = lastVariant.sellingPrice.toString()
      initialGst = lastVariant.gstPercent
      initialStock = lastVariant.stockQty
      initialCod = false
    }

    const initialAttrs: Record<string, any> = {}
    if (activeVariantTemplate) {
      for (const field of activeVariantTemplate.fields) {
        if (isAppleBrand && (field.name.toLowerCase() === 'ram' || field.id.toLowerCase().includes('ram'))) {
          continue
        }
        if (variants.length > 0 && variants[variants.length - 1].attributes?.[field.name]) {
          initialAttrs[field.name] = variants[variants.length - 1].attributes![field.name]
        } else if (field.defaultValue) {
          initialAttrs[field.name] = field.defaultValue
        }
      }
    }
    if (isAppleBrand) {
      delete initialAttrs['RAM']
      delete initialAttrs['ram']
    }

    const autoSku = generateUniqueSku(initialVName, '', null)

    setVariantForm({
      variantName: initialVName,
      sku: autoSku,
      color: '',
      mrp: initialMrp,
      sellingPrice: initialPrice,
      gstPercent: initialGst,
      stockQty: initialStock,
      codAvailable: initialCod,
      attributes: initialAttrs
    })
    setEditingVariantId(null)
    setShowVariantForm(true)
    setFormErrors(prev => {
      const copy = { ...prev }
      delete copy['variant_variantName']
      delete copy['variant_color']
      delete copy['variant_sku']
      delete copy['variant_mrp']
      delete copy['variant_sellingPrice']
      delete copy['variant_stockQty']
      Object.keys(copy).forEach(k => {
        if (k.startsWith('variant_attr_')) delete copy[k]
      })
      return copy
    })
  }

  // Simplified: Global Spec updates
  const handleUpdateSpec = (specIndex: number, field: 'specGroup'|'specKey'|'specValue', value: string) => {
    const specs = [...globalSpecs]
    specs[specIndex] = { ...specs[specIndex], [field]: value }
    setGlobalSpecs(specs)
  }

  const handleAddSpecToGroup = (groupName: string) => {
    setGlobalSpecs([...globalSpecs, { specGroup: groupName, specKey: '', specValue: '' }])
  }

  const handleUpdateGroupName = (oldGroup: string, newGroup: string) => {
    setGlobalSpecs(globalSpecs.map(s => s.specGroup === oldGroup ? { ...s, specGroup: newGroup } : s))
  }

  const handleDeleteSpec = (specIndex: number) => {
    setGlobalSpecs(globalSpecs.filter((_, i) => i !== specIndex))
  }

  const handleDeleteSpecGroup = (group: string) => {
    setGlobalSpecs(globalSpecs.filter(s => s.specGroup !== group))
  }

  const [loadingTemplate, setLoadingTemplate] = useState(false)
  const handleLoadCategoryTemplate = async () => {
    if (!baseInfo.categoryId) return toast.error('Please select a category first (Step 1)')
    setLoadingTemplate(true)
    try {
      let template: any = null
      const catConfig = categoryConfigs[baseInfo.categoryId]
      
      // If a specific spec template is configured in category configs
      if (catConfig?.specTemplateId && catConfig.specTemplateId !== 'none') {
        try {
          const allRes = await apiClient.getSpecTemplates()
          if (allRes.data?.data) {
            template = allRes.data.data.find((t: any) => t.id === catConfig.specTemplateId)
          }
        } catch {
          // fallback to category endpoint
        }
      }

      if (!template) {
        const res = await apiClient.getSpecTemplateByCategoryId(baseInfo.categoryId)
        if (res.data?.data) {
          template = res.data.data
        }
      }

      if (template && template.groups && template.groups.length > 0) {
        const newSpecs = [...globalSpecs]
        let addedCount = 0
        template.groups.forEach((g: any) => {
          g.specKeys?.forEach((k: string) => {
            // Only add if this exact group+key combination doesn't exist
            if (!newSpecs.some(s => s.specGroup.trim().toLowerCase() === g.groupName.trim().toLowerCase() && s.specKey.trim().toLowerCase() === k.trim().toLowerCase())) {
              newSpecs.push({ specGroup: g.groupName, specKey: k, specValue: '' })
              addedCount++
            }
          })
        })
        
        setGlobalSpecs(newSpecs)
        toast.success(`Loaded ${addedCount} specifications from ${template.templateName || 'category template'}`)
      } else {
        toast.error('No specification template configured or found for this category')
      }
    } catch (e) {
      toast.error('Failed to load category spec template')
    } finally {
      setLoadingTemplate(false)
    }
  }

  const handleImportSpecsFromUrl = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanUrl = importUrl.trim()
    if (!cleanUrl) {
      toast.error('Please paste a product URL first.')
      return
    }

    setImportLoading(true)
    try {
      const res = await apiClient.importSpecsFromUrl(cleanUrl)
      if (res.success && res.data && res.data.length > 0) {
        setGlobalSpecs(prev => {
          const existingKeys = new Set(prev.map(s => `${(s.specGroup || 'General').toLowerCase()}_${s.specKey.toLowerCase()}`))
          const updated = [...prev]

          res.data!.forEach(imp => {
            const keyId = `${(imp.specGroup || 'General').toLowerCase()}_${imp.specKey.toLowerCase()}`
            if (!existingKeys.has(keyId)) {
              existingKeys.add(keyId)
              updated.push({
                specGroup: imp.specGroup || 'General',
                specKey: imp.specKey,
                specValue: imp.specValue
              })
            }
          })

          return updated
        })

        toast.success(`Successfully extracted & filled ${res.count || res.data.length} specifications!`)
        setTimeout(() => handleAutoGenerateRamRomHighlight(), 300)
      } else {
        toast.error(res.message || 'No specifications found at this URL.')
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to fetch specifications from the URL.')
    } finally {
      setImportLoading(false)
    }
  }

  const handlePickImageColor = async (color: string, imageUrl: string) => {
  try {
    if (!('EyeDropper' in window)) {
      toast.error('Your browser does not support colour picking. Please use Chrome or Edge.')
      return
    }

    const EyeDropperClass = (window as any).EyeDropper
    const eyeDropper = new EyeDropperClass()

    const result = await eyeDropper.open()

    if (result?.sRGBHex) {
      const hex = result.sRGBHex

      setPickedColors(prev => ({
        ...prev,
        [color]: hex,
      }))

      toast.success(`Colour selected: ${hex}`)
    }
  } catch (error) {
    // User cancelled the colour picker
  }
}

const uploadFilesParallel = async (
  files: File[],
  target: string,
  onComplete: (urls: string[]) => void
) => {
  if (!files.length) return []

  const uploadItems = files.map(file => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    fileName: file.name,
    progress: 5,
    target,
  }))

  setUploadProgress(prev => [...prev, ...uploadItems])

  try {
    const results = await Promise.all(
      files.map((file, index) =>
        apiClient.uploadImage(
          file,
          'products',
          (progress) => {
            setUploadProgress(prev =>
              prev.map(item =>
                item.id === uploadItems[index].id
                  ? { ...item, progress: Math.max(5, Math.min(100, progress)) }
                  : item
              )
            )
          }
        )
      )
    )

    const urls = results.map(res => (res?.data?.data !== undefined ? res.data.data : (res as any)?.data)).filter(Boolean) as string[]

    if (urls.length === 0) {
      throw new Error('Upload server did not return valid image URLs')
    }

    onComplete(urls)

    setTimeout(() => {
      setUploadProgress(prev =>
        prev.filter(
          item => !uploadItems.some(upload => upload.id === item.id)
        )
      )
    }, 600)

    return urls
  } catch (error) {
    setUploadProgress(prev =>
      prev.filter(
        item => !uploadItems.some(upload => upload.id === item.id)
      )
    )

    throw error
  }
}

  const handleProcessAndUploadImages = async (
    eventOrFiles: React.DragEvent | React.ChangeEvent<HTMLInputElement> | FileList | File[],
    target: string,
    onSuccess: (urls: string[]) => void
  ) => {
    const rawFiles = extractFilesFromEvent(eventOrFiles)
    if (rawFiles.length === 0) {
      toast.error('Please enter valid image files. Supported formats: JPG, JPEG, PNG, WEBP, and GIF.')
      return
    }

    const validFiles: File[] = []
    let invalidCount = 0

    for (const file of rawFiles) {
      if (isValidImageFile(file)) {
        validFiles.push(normalizeImageFile(file))
      } else {
        invalidCount++
      }
    }

    if (validFiles.length === 0) {
      toast.error('Please enter valid image files. Supported formats: JPG, JPEG, PNG, WEBP, and GIF.')
      return
    }

    if (invalidCount > 0) {
      toast.warning(`Skipped ${invalidCount} non-image file(s). Uploading ${validFiles.length} valid image(s).`)
    }

    try {
      await uploadFilesParallel(validFiles, target, onSuccess)
    } catch (err: any) {
      console.error('Image upload failed:', err)
      toast.error(err?.response?.data?.message || err?.message || 'Failed to upload image(s)')
    }
  }



  const handleMoveImage = (color: string, fromIndex: number, toIndex: number) => {
    setVariants(variants.map(varItem => {
      if ((varItem.color || 'Default Color') === color) {
        const newImages = [...(varItem.images || [])];
        const [movedItem] = newImages.splice(fromIndex, 1);
        newImages.splice(toIndex, 0, movedItem);
        return { ...varItem, images: newImages };
      }
      return varItem;
    }));
  }

  // Publish Product with Atomic Rollback & Draft Cleanup Protection
  const handlePublish = async () => {
    if (!validateAllForPublish()) return
    
    setLoading(true)
    let createdProductId: string | null = null

    try {
      // 1. Create or Update Product
      let finalProductId = productId
      const featureUrls = featureImages.map(f => f.url).filter(Boolean)
      const primaryFeatureUrl = featureUrls[0] || ''

      const sanitizedCardDiscounts: ProductCardDiscountInputDTO[] = cardDiscounts
        .filter((cd) => cd.bankCardId && Number(cd.discountValue) > 0)
        .map((cd) => ({
          bankCardId: cd.bankCardId,
          discountType: cd.discountType,
          discountValue: Number(cd.discountValue),
          maxDiscountAmount:
            cd.discountType === 'PERCENT' && cd.maxDiscountAmount && Number(cd.maxDiscountAmount) > 0
              ? Number(cd.maxDiscountAmount)
              : null,
          minOrderAmount:
            cd.minOrderAmount && Number(cd.minOrderAmount) > 0 ? Number(cd.minOrderAmount) : null,
          isActive: cd.isActive !== false,
        }))

      const sanitizedProtectionPlansBase: ProductProtectionPlanInputDTO[] = productProtectionPlans
        .filter((pp) => pp.protectionPlanId && Number(pp.priceValue) > 0)
        .map((pp) => ({
          protectionPlanId: pp.protectionPlanId,
          variantId: pp.variantId || null,
          pricingType: pp.pricingType,
          priceValue: Number(pp.priceValue),
          coPayNote: pp.coPayNote?.trim() || null,
          launchOfferBadge: pp.launchOfferBadge?.trim() || null,
          isActive: pp.isActive !== false,
        }))

      const productPayload: ProductRequestDTO = {
        ...baseInfo,
        featureImageUrl: primaryFeatureUrl,
        featureImageUrls: featureUrls,
        featureImages: featureImages && featureImages.length > 0 ? featureImages : [],
        cardDiscounts: sanitizedCardDiscounts,
        protectionPlans: sanitizedProtectionPlansBase.filter(
          (pp) => !pp.variantId || !pp.variantId.startsWith('v')
        ),
      }

      console.log('[Product Save] featureImages:', productPayload.featureImages)
      console.log('[Product Save] featureImageUrl:', productPayload.featureImageUrl)

      if (finalProductId) {
        await apiClient.updateProduct(finalProductId, productPayload)
      } else {
        const prodRes = await apiClient.createProduct(productPayload)
        finalProductId = prodRes.data.data.id
        createdProductId = finalProductId // Saved to delete if subsequent steps fail
      }

      // 2. Highlights
      for (const id of deletedHighlightIds) {
        await apiClient.deleteHighlight(id).catch(() => {})
      }

      for (const h of highlights) {
        if (h.id.startsWith('h')) {
          await apiClient.addHighlight(finalProductId, {
            iconName: h.iconName as IconName,
            text: h.text,
            displayOrder: h.displayOrder
          })
        } else {
          await apiClient.updateHighlight(h.id, {
            iconName: h.iconName as IconName,
            text: h.text,
            displayOrder: h.displayOrder
          })
        }
      }

      // 3. Variants
      const variantIdMap = new Map<string, string>()
      for (const v of variants) {
        const activeSku = v.sku?.trim() || generateAutoSku(v.variantName, v.color)
        let finalVariantId = v.id
        const isNewVariant = v.id.startsWith('v') // local id
        
        if (isNewVariant) {
          const varRes = await apiClient.createVariant({
            productId: finalProductId,
            variantName: v.variantName,
            sku: activeSku,
            color: v.color,
            mrp: v.mrp,
            sellingPrice: v.sellingPrice,
            gstPercent: v.gstPercent,
            stockQty: v.stockQty,
            codAvailable: false
          })
          finalVariantId = varRes.data.data.id
        } else {
          await apiClient.updateVariant(finalVariantId, {
            productId: finalProductId,
            variantName: v.variantName,
            sku: activeSku,
            color: v.color,
            mrp: v.mrp,
            sellingPrice: v.sellingPrice,
            gstPercent: v.gstPercent,
            stockQty: v.stockQty,
            codAvailable: false
          })
        }
        variantIdMap.set(v.id, finalVariantId)

        // 4. Specs (Applied globally to all variants + Feature Images + Variant Attributes persisted to backend database)
        const validSpecs = globalSpecs.filter(s => s.specKey?.trim() && s.specValue?.trim() && s.specGroup !== 'Feature Images' && s.specGroup !== 'Variant Attributes');
        const featureImageSpecs = featureImages.map((f, idx) => ({
          specGroup: 'Feature Images',
          specKey: `Feature Image ${idx + 1}`,
          specValue: f.url
        }));
        const variantAttrSpecs = Object.entries(v.attributes || {}).map(([key, val]) => ({
          specGroup: 'Variant Attributes',
          specKey: key,
          specValue: String(val)
        }));
        const allSpecsToPersist = [...validSpecs, ...featureImageSpecs, ...variantAttrSpecs];

        await apiClient.addVariantSpecifications(finalVariantId, allSpecsToPersist.map(s => ({
          specGroup: s.specGroup || 'General',
          specKey: s.specKey.trim(),
          specValue: s.specValue.trim()
        })));

        // 5. Images
        if (v.images && v.images.length > 0) {
          await apiClient.addVariantImages(finalVariantId, v.images)
        }
      }

      // 6. Feature Images, Variant Attributes & Card Discounts Persistence
      if (finalProductId) {
        await apiClient.saveProductFeatureImages(finalProductId, featureImages).catch((err) => {
          console.error('Failed to save feature images', err)
        })

        if (sanitizedCardDiscounts.length > 0 || Boolean(productId)) {
          await apiClient.saveProductCardDiscounts(finalProductId, sanitizedCardDiscounts).catch(() => {})
        }

        const resolvedProtectionPlans = sanitizedProtectionPlansBase.map((pp) => ({
          ...pp,
          variantId: pp.variantId ? variantIdMap.get(pp.variantId) || pp.variantId : null,
        }))
        if (resolvedProtectionPlans.length > 0 || Boolean(productId)) {
          await apiClient.saveProductProtectionPlans(finalProductId, resolvedProtectionPlans).catch(() => {})
        }

        const variantAttributesMap: Record<string, Record<string, any>> = {}
        variants.forEach(v => {
          if (v.attributes && Object.keys(v.attributes).length > 0) {
            if (v.id) variantAttributesMap[v.id] = v.attributes
            if (v.sku) variantAttributesMap[v.sku] = v.attributes
          }
        })
        if (Object.keys(variantAttributesMap).length > 0) {
          await apiClient.saveProductVariantAttributes(finalProductId, variantAttributesMap).catch(console.error)
        }
      }

      // Persist trending phone status
      if (finalProductId) {
        await fetch('/api/trending', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            productId: finalProductId,
            isTrending,
          }),
        }).catch(err => console.error('Failed to save trending status', err))
      }

      // On successful publish, remove draft so admin doesn't get duplicate draft prompts
      clearDraftForProduct(productId, activeDraftId)
      toast.success(productId ? 'Product updated successfully!' : 'Product published successfully!')
      router.push('/admin/products')
    } catch (err: unknown) {
      // ROLLBACK CLEANUP: If a NEW product was created in DB but variant/spec steps failed, delete created product record!
      if (createdProductId && !productId) {
        try {
          await apiClient.deleteProduct(createdProductId)
        } catch {
          // ignore rollback failure
        }
      }

      const axiosErr = err as { response?: { data?: { message?: string } } }
      let errorMessage = axiosErr?.response?.data?.message || 'Failed to publish product'
      
      if (errorMessage.includes('Unexpected row count') || errorMessage.includes('OptimisticLock') || errorMessage.includes('StaleStateException')) {
        errorMessage = 'Database sync issue occurred. Your progress is safely saved as a draft — please try clicking Publish again.'
      } else if (errorMessage.includes('Data truncation') || errorMessage.includes('value too long') || errorMessage.includes('SQL')) {
        errorMessage = 'One of the specification fields is too long. Please shorten text and try again.'
      } else if (errorMessage.includes('ConstraintViolation') || errorMessage.includes('Duplicate entry')) {
        errorMessage = 'SKU or product validation error detected. Please verify your variant SKUs.'
      }
      
      toast.error(errorMessage)
    } finally {
      setLoading(false)
    }
  }

  if (productLoadError) {
    return (
      <div className="mx-auto max-w-4xl py-12 px-4">
        <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center max-w-lg mx-auto">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-destructive/10 text-destructive mb-4">
            <FaTriangleExclamation size={26} />
          </div>
          <h2 className="text-xl font-black text-foreground">Product Not Found</h2>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            {productLoadError}
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link
              href="/admin/products"
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground hover:opacity-90 transition-opacity"
            >
              <FaChevronLeft size={12} /> Back to Products List
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (initialLoading) {
    return (
      <div className="flex h-[400px] items-center justify-center">
        <div className="flex flex-col items-center gap-4 text-muted-foreground">
          <span className="animate-spin rounded-full h-8 w-8 border-4 border-primary border-t-transparent" />
          <p className="font-semibold text-sm">
            {paramDraftId ? 'Restoring saved product draft...' : productId ? 'Loading Product Details...' : 'Preparing Wizard...'}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-4xl pb-16">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 font-bold text-xl">
          <Link href="/admin/products" className="text-muted-foreground hover:text-foreground">
            <FaChevronLeft />
          </Link>
          <FaCircleQuestion className="text-primary" /> {productId ? 'Edit Product' : 'Create New Product'}

          {isDraftRestored && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
              <FaFileLines size={12} className="text-amber-500" />
              Editing Saved Draft
            </span>
          )}
        </div>

        {/* Real-time Draft & Connection Status Badge */}
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border border-border bg-card shadow-xs">
          {!isOnline ? (
            <span className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-bold">
              <FaWifi size={13} className="animate-pulse text-amber-500" />
              Offline — Saved locally
            </span>
          ) : draftSaveStatus === 'saving' ? (
            <span className="flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
              <FaSpinner size={12} className="animate-spin text-blue-500" />
              Saving draft...
            </span>
          ) : draftSaveStatus === 'saved' ? (
            <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
              <FaCheck size={12} className="text-emerald-500" />
              Draft saved ✓
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-rose-500 font-bold">
              <FaTriangleExclamation size={12} />
              Save error — retrying...
            </span>
          )}
        </div>
      </div>

      <div className="flex justify-between border-b border-border mb-8 overflow-x-auto pb-4">
        {[
          { step: 1, label: 'Base FaCircleInfo', icon: FaCircleInfo },
          { step: 2, label: 'Highlights', icon: FaStar },
          { step: 3, label: 'Variants', icon: FaBox },
          { step: 4, label: 'Specs', icon: FaGear },
          { step: 5, label: 'Images', icon: FaImage }
        ].map(({ step, label, icon: Icon }) => (
          <button
            key={step}
            onClick={() => handleStepClick(step)}
            disabled={step > highestStepReached}
            className={`flex flex-col items-center gap-2 min-w-[80px] ${
              currentStep === step ? 'text-primary' : step <= highestStepReached ? 'text-foreground' : 'text-muted-foreground opacity-50'
            }`}
          >
            <div className={`grid size-10 place-items-center rounded-full transition-colors ${
              currentStep === step ? 'bg-primary text-primary-foreground' : step < highestStepReached ? 'bg-primary/20 text-primary' : 'bg-muted'
            }`}>
              {step < highestStepReached && currentStep !== step ? <FaCheck size={18} /> : <Icon size={18} />}
            </div>
            <span className="text-xs font-semibold whitespace-nowrap">{label}</span>
          </button>
        ))}
      </div>

      <div className="bg-card border border-border rounded-2xl p-6 shadow-sm">
        {/* Step 1: Base FaCircleInfo */}
        {currentStep === 1 && (
          <form className="space-y-6" onSubmit={(e) => { 
            e.preventDefault(); 
            if (validateStep1()) {
              setCurrentStep(2); 
              setHighestStepReached(Math.max(highestStepReached, 2)) 
            } else {
              toast.error('Please fix the highlighted required fields.')
            }
          }}>
            <h3 className="text-lg font-bold border-b border-border pb-2">Basic Information</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="text-sm font-semibold mb-1 block">Product Name <span className="text-red-500">*</span></label>
                <input 
                  required 
                  value={baseInfo.name} 
                  onChange={e => {
                    const val = e.target.value
                    setBaseInfo({...baseInfo, name: val})
                    validateField('baseInfo_name', val)
                  }} 
                  placeholder="e.g. Tecno Spark 50"
                  className={`w-full rounded-xl border ${
                    formErrors['baseInfo_name'] 
                      ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20 text-foreground focus:border-red-600 focus:ring-1 focus:ring-red-500' 
                      : 'border-border bg-background focus:border-primary'
                  } px-4 py-2 text-sm outline-none transition-colors`} 
                />
                {formErrors['baseInfo_name'] && (
                  <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                    <span>⚠️</span> {formErrors['baseInfo_name']}
                  </p>
                )}
              </div>
              <div>
                <label className="text-sm font-semibold mb-1 block">Brand <span className="text-red-500">*</span></label>
                <Select 
                  value={baseInfo.brandId || null} 
                  onValueChange={val => {
                    const selected = val || ''
                    setBaseInfo({...baseInfo, brandId: selected})
                    validateField('baseInfo_brandId', selected)
                    const chosenBrand = brands.find(b => b.id === selected)
                    const isNowApple = Boolean(
                      chosenBrand?.name?.toLowerCase().trim() === 'apple' ||
                      chosenBrand?.slug?.toLowerCase().trim() === 'apple' ||
                      selected.toLowerCase() === 'apple'
                    )
                    if (isNowApple) {
                      setFormErrors(prev => {
                        const copy = { ...prev }
                        delete copy['variant_attr_RAM']
                        delete copy['variant_attr_ram']
                        return copy
                      })
                      setVariantForm(prev => {
                        const copyAttrs = { ...(prev.attributes || {}) }
                        delete copyAttrs['RAM']
                        delete copyAttrs['ram']
                        return { ...prev, attributes: copyAttrs }
                      })
                    }
                  }}
                >
                  <SelectTrigger className={`w-full h-10 rounded-xl border ${
                    formErrors['baseInfo_brandId'] 
                      ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20 text-foreground focus:ring-1 focus:ring-red-500' 
                      : 'border-border bg-background focus:ring-1 focus:ring-primary'
                  } px-4 py-2 text-sm outline-none transition-colors`}>
                    <SelectValue placeholder="Select Brand...">
                      {brands.find(b => b.id === baseInfo.brandId)?.name}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {brands.map(b => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {formErrors['baseInfo_brandId'] && (
                  <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                    <span>⚠️</span> {formErrors['baseInfo_brandId']}
                  </p>
                )}
              </div>
              <div>
                <label className="text-sm font-semibold mb-1 block">Category <span className="text-red-500">*</span></label>
                <Select 
                  value={baseInfo.categoryId || null} 
                  onValueChange={val => {
                    const selected = val || ''
                    setBaseInfo({...baseInfo, categoryId: selected})
                    validateField('baseInfo_categoryId', selected)
                  }}
                >
                  <SelectTrigger className={`w-full h-10 rounded-xl border ${
                    formErrors['baseInfo_categoryId'] 
                      ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20 text-foreground focus:ring-1 focus:ring-red-500' 
                      : 'border-border bg-background focus:ring-1 focus:ring-primary'
                  } px-4 py-2 text-sm outline-none transition-colors`}>
                    <SelectValue placeholder="Select Category...">
                      {categories.find(c => c.id === baseInfo.categoryId)?.name}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map(c => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                {formErrors['baseInfo_categoryId'] && (
                  <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                    <span>⚠️</span> {formErrors['baseInfo_categoryId']}
                  </p>
                )}
              </div>
            </div>
            
            <div className="md:col-span-2">
              <label className="text-sm font-semibold mb-1 block">Rich Description</label>
              <RichTextEditor value={baseInfo.description} onChange={(v) => setBaseInfo({...baseInfo, description: v})} />
            </div>

            <div className="flex justify-end pt-4">
              <button type="submit" className="bg-primary text-primary-foreground font-bold px-6 py-2 rounded-xl">Next: Highlights</button>
            </div>
          </form>
        )}

        {/* Step 2: Highlights */}
        {currentStep === 2 && (
          <div className="space-y-6">
            <h3 className="text-lg font-bold border-b border-border pb-2 flex justify-between items-center">
              Product Highlights
              <div className="flex items-center gap-2">
                <button 
                  type="button" 
                  onClick={() => {
                    const success = handleAutoGenerateRamRomHighlight()
                    if (!success) toast.error('Add RAM & ROM in Specs or Variants first to auto-generate!')
                    else toast.success('RAM | ROM Highlight updated!')
                  }} 
                  className="text-xs bg-blue-500/10 text-blue-600 dark:text-blue-400 px-3 py-1.5 rounded-lg flex items-center gap-1.5 font-bold hover:bg-blue-500/20 transition-colors cursor-pointer"
                >
                  <FaMemory size={14} /> Auto RAM|ROM
                </button>
                <button onClick={() => { setEditingHighlightId(null); setHighlightForm({ iconName: 'Star', text: '' }); setShowHighlightForm(true); }} className="text-xs bg-primary/10 text-primary px-3 py-1.5 rounded-lg flex items-center gap-1 font-semibold hover:bg-primary/20 transition-colors cursor-pointer"><FaPlus size={14}/> Add</button>
              </div>
            </h3>

            {showHighlightForm && (
              <form onSubmit={handleAddHighlight} className="bg-muted/50 p-4 rounded-xl border border-border flex gap-4 items-end">
                <div className="flex-1">
                  <label className="text-xs font-semibold mb-1 block">Icon</label>
                  <Select value={highlightForm.iconName || null} onValueChange={val => setHighlightForm({...highlightForm, iconName: val || ''})}>
                    <SelectTrigger className="w-full h-[38px] rounded-lg border bg-background px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-primary">
                      <SelectValue placeholder="Select Icon...">
                        {highlightForm.iconName}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {Object.keys(availableIcons).map(k => (
                        <SelectItem key={k} value={k}>
                          <div className="flex items-center gap-2">
                            {(() => {
                              const IconComponent = availableIcons[k as keyof typeof availableIcons];
                              return <IconComponent size={14} />;
                            })()}
                            {k}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex-[2]">
                  <label className="text-xs font-semibold mb-1 block">Text</label>
                  <input required value={highlightForm.text} onChange={e => setHighlightForm({...highlightForm, text: e.target.value})} placeholder="e.g. 8GB RAM | 128GB ROM" className="w-full rounded-lg border bg-background px-3 py-2 text-sm" />
                </div>
                <button type="submit" className="bg-primary text-primary-foreground font-bold px-4 py-2 rounded-lg text-sm">{editingHighlightId ? 'Update' : 'Save'}</button>
                <button type="button" onClick={() => { setShowHighlightForm(false); setEditingHighlightId(null); setHighlightForm({ iconName: 'Star', text: '' }); }} className="bg-muted text-foreground font-bold px-4 py-2 rounded-lg text-sm border border-border">Cancel</button>
              </form>
            )}

            <div className="space-y-2">
              {highlights.map(h => {
                const Icon = availableIcons[h.iconName as keyof typeof availableIcons] || FaCircleQuestion
                return (
                  <div key={h.id} className="flex items-center justify-between p-3 border border-border rounded-xl">
                    <div className="flex items-center gap-3 font-semibold"><Icon className="text-primary" size={20} /> {h.text}</div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => { setEditingHighlightId(h.id); setHighlightForm({ iconName: h.iconName, text: h.text }); setShowHighlightForm(true); }} className="text-blue-500 hover:bg-blue-50 p-2 rounded-lg" title="Edit"><FaPen size={16} /></button>
                      <button onClick={() => handleDeleteHighlight(h.id)} className="text-rose-500 hover:bg-rose-50 p-2 rounded-lg" title="Delete"><FaTrashCan size={16} /></button>
                    </div>
                  </div>
                )
              })}
            </div>

            <div className="flex justify-between pt-4">
              <button onClick={() => setCurrentStep(1)} className="border border-border font-bold px-6 py-2 rounded-xl">Back</button>
              <button onClick={() => { setCurrentStep(3); setHighestStepReached(Math.max(highestStepReached, 3)) }} className="bg-primary text-primary-foreground font-bold px-6 py-2 rounded-xl">Next: Variants</button>
            </div>
          </div>
        )}

        {/* Step 3: Variants */}
        {currentStep === 3 && (
          <div className="space-y-6">
            <h3 className="text-lg font-bold border-b border-border pb-2 flex justify-between items-center">
              Product Variants
              <button onClick={handleOpenAddVariant} className="text-sm bg-primary/10 text-primary px-3 py-1 rounded-lg flex items-center gap-1 font-semibold cursor-pointer"><FaPlus size={16}/> Add Variant</button>
            </h3>

            {formErrors['variants'] && (
              <div className="p-3.5 bg-red-500/10 border-2 border-red-500/40 rounded-xl text-red-500 text-sm font-semibold flex items-center gap-2 animate-in fade-in">
                <span>⚠️</span> {formErrors['variants']}
              </div>
            )}

            {showVariantForm && (
              <form onSubmit={handleAddVariant} className="bg-muted/50 p-5 rounded-2xl border border-border space-y-5">
                {/* Category-Specific Variant Attributes (Dynamic from Category Template) */}
                {activeVariantTemplate && activeVariantTemplate.fields && activeVariantTemplate.fields.length > 0 && (
                  <div className="p-4 rounded-xl bg-card border border-border space-y-3">
                    <div className="flex items-center justify-between border-b border-border pb-2">
                      <div className="flex items-center gap-2">
                        <FaBoxesStacked className="text-primary" size={14} />
                        <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                          {activeVariantTemplate.name} Variant Attributes
                        </h4>
                      </div>
                      <span className="text-[11px] text-muted-foreground font-medium">
                        Category: {categories.find(c => c.id === baseInfo.categoryId)?.name || 'Default'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                      {activeVariantTemplate.fields
                        .filter(field => !(isAppleBrand && (field.name.toLowerCase() === 'ram' || field.id.toLowerCase().includes('ram'))))
                        .map((field) => {
                        const fieldKey = `variant_attr_${field.name}`
                        const errorMsg = formErrors[fieldKey]
                        const currentValue = variantForm.attributes?.[field.name] ?? ''

                        if (field.type === 'select') {
                          return (
                            <div key={field.id || field.name}>
                              <label className="text-xs font-semibold mb-1 block">
                                {field.label || field.name} {field.required && <span className="text-red-500">*</span>}
                              </label>
                              <Select
                                value={currentValue ? String(currentValue) : null}
                                onValueChange={(val) => handleDynamicFieldChange(field.name, val || '')}
                              >
                                <SelectTrigger
                                  className={`w-full rounded-lg border ${
                                    errorMsg
                                      ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20'
                                      : 'border-border bg-background focus:border-primary'
                                  } px-3 py-2 text-sm h-10`}
                                >
                                  <SelectValue placeholder={field.placeholder || `Select ${field.label || field.name}`} />
                                </SelectTrigger>
                                <SelectContent>
                                  {(field.options || []).map((opt) => (
                                    <SelectItem key={opt} value={opt}>
                                      {opt}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              {errorMsg && (
                                <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                                  <span>⚠️</span> {errorMsg}
                                </p>
                              )}
                            </div>
                          )
                        }

                        if (field.type === 'boolean') {
                          return (
                            <div key={field.id || field.name}>
                              <label className="text-xs font-semibold mb-1 block">
                                {field.label || field.name} {field.required && <span className="text-red-500">*</span>}
                              </label>
                              <Select
                                value={currentValue ? String(currentValue) : 'No'}
                                onValueChange={(val) => handleDynamicFieldChange(field.name, val || 'No')}
                              >
                                <SelectTrigger className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm h-10">
                                  <SelectValue placeholder={`Select ${field.label || field.name}`} />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Yes">Yes</SelectItem>
                                  <SelectItem value="No">No</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          )
                        }

                        return (
                          <div key={field.id || field.name}>
                            <label className="text-xs font-semibold mb-1 block">
                              {field.label || field.name} {field.required && <span className="text-red-500">*</span>}
                            </label>
                            <input
                              type={field.type === 'number' ? 'number' : 'text'}
                              value={currentValue}
                              onChange={(e) => handleDynamicFieldChange(field.name, e.target.value)}
                              placeholder={field.placeholder || `Enter ${field.label || field.name}`}
                              className={`w-full rounded-lg border ${
                                errorMsg
                                  ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20'
                                  : 'border-border bg-background focus:border-primary'
                              } px-3 py-2 text-sm h-10 outline-none transition-colors`}
                            />
                            {errorMsg && (
                              <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                                <span>⚠️</span> {errorMsg}
                              </p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* Common Product Variant Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-semibold mb-1 block">Color <span className="text-red-500">*</span></label>
                    <input 
                      required 
                      value={variantForm.color} 
                      onChange={e => {
                        const val = e.target.value
                        const autoSku = generateUniqueSku(variantForm.variantName, val, editingVariantId)
                        setVariantForm(prev => ({
                          ...prev,
                          color: val,
                          sku: (!prev.sku || prev.sku === generateAutoSku(prev.variantName, prev.color)) ? autoSku : prev.sku
                        }))
                        validateField('variant_color', val)
                        if (!variantForm.sku || variantForm.sku === generateAutoSku(variantForm.variantName, variantForm.color)) {
                          validateField('variant_sku', autoSku)
                        }
                      }} 
                      placeholder="e.g. Phantom Black"
                      className={`w-full rounded-lg border ${
                        formErrors['variant_color'] 
                          ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20 text-red-900 dark:text-red-200 focus:border-red-600 focus:ring-1 focus:ring-red-500' 
                          : 'border-border bg-background focus:border-primary'
                      } px-3 py-2 text-sm transition-colors`} 
                    />
                    {formErrors['variant_color'] && (
                      <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                        <span>⚠️</span> {formErrors['variant_color']}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-semibold mb-1 block">Variant Name <span className="text-red-500">*</span></label>
                    <input 
                      required 
                      value={variantForm.variantName} 
                      onChange={e => {
                        const val = e.target.value
                        const autoSku = generateUniqueSku(val, variantForm.color, editingVariantId)
                        setVariantForm(prev => ({
                          ...prev,
                          variantName: val,
                          sku: (!prev.sku || prev.sku === generateAutoSku(prev.variantName, prev.color)) ? autoSku : prev.sku
                        }))
                        validateField('variant_variantName', val)
                        if (!variantForm.sku || variantForm.sku === generateAutoSku(variantForm.variantName, variantForm.color)) {
                          validateField('variant_sku', autoSku)
                        }
                      }} 
                      placeholder="e.g. 8GB / 128GB / Black"
                      className={`w-full rounded-lg border ${
                        formErrors['variant_variantName'] 
                          ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20 text-red-900 dark:text-red-200 focus:border-red-600 focus:ring-1 focus:ring-red-500' 
                          : 'border-border bg-background focus:border-primary'
                      } px-3 py-2 text-sm transition-colors`} 
                    />
                    {formErrors['variant_variantName'] && (
                      <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                        <span>⚠️</span> {formErrors['variant_variantName']}
                      </p>
                    )}
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-semibold block">SKU <span className="text-red-500">*</span></label>
                      <button
                        type="button"
                        onClick={() => {
                          const uniqueSku = generateUniqueSku(variantForm.variantName, variantForm.color, editingVariantId)
                          setVariantForm(prev => ({ ...prev, sku: uniqueSku }))
                          validateField('variant_sku', uniqueSku)
                        }}
                        className="text-[11px] font-extrabold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer flex items-center gap-1"
                      >
                        ⚡ Auto Generate Unique SKU
                      </button>
                    </div>
                    <input 
                      required 
                      value={variantForm.sku} 
                      onChange={e => {
                        const val = e.target.value.toUpperCase()
                        setVariantForm({...variantForm, sku: val})
                        validateField('variant_sku', val)
                      }} 
                      placeholder="e.g. TEC-SPARK50-4-128-BLK"
                      className={`w-full rounded-lg border ${
                        formErrors['variant_sku'] 
                          ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20 text-red-900 dark:text-red-200 focus:border-red-600 focus:ring-1 focus:ring-red-500' 
                          : 'border-border bg-background focus:border-primary'
                      } px-3 py-2 text-sm font-mono uppercase transition-colors`} 
                    />
                    {formErrors['variant_sku'] && (
                      <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                        <span>⚠️</span> {formErrors['variant_sku']}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-semibold mb-1 block">Stock Quantity <span className="text-red-500">*</span></label>
                    <input 
                      required 
                      type="number" 
                      value={variantForm.stockQty} 
                      onChange={e => {
                        const val = e.target.value
                        const numVal = parseInt(val) || 0
                        setVariantForm({...variantForm, stockQty: numVal})
                        validateField('variant_stockQty', numVal)
                      }} 
                      className={`w-full rounded-lg border ${
                        formErrors['variant_stockQty'] 
                          ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20 text-red-900 dark:text-red-200 focus:border-red-600 focus:ring-1 focus:ring-red-500' 
                          : 'border-border bg-background focus:border-primary'
                      } px-3 py-2 text-sm transition-colors`} 
                    />
                    {formErrors['variant_stockQty'] && (
                      <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                        <span>⚠️</span> {formErrors['variant_stockQty']}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-semibold mb-1 block">MRP <span className="text-red-500">*</span></label>
                    <input 
                      required 
                      type="number" 
                      value={variantForm.mrp} 
                      onChange={e => {
                        const val = e.target.value
                        setVariantForm({...variantForm, mrp: val})
                        validateField('variant_mrp', val)
                        if (variantForm.sellingPrice) {
                          validateField('variant_sellingPrice', variantForm.sellingPrice, { mrp: val })
                        }
                      }} 
                      className={`w-full rounded-lg border ${
                        formErrors['variant_mrp'] 
                          ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20 text-red-900 dark:text-red-200 focus:border-red-600 focus:ring-1 focus:ring-red-500' 
                          : 'border-border bg-background focus:border-primary'
                      } px-3 py-2 text-sm transition-colors`} 
                    />
                    {formErrors['variant_mrp'] && (
                      <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                        <span>⚠️</span> {formErrors['variant_mrp']}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="text-xs font-semibold mb-1 block">Selling Price <span className="text-red-500">*</span></label>
                    <input 
                      required 
                      type="number" 
                      value={variantForm.sellingPrice} 
                      onChange={e => {
                        const val = e.target.value
                        setVariantForm({...variantForm, sellingPrice: val})
                        validateField('variant_sellingPrice', val, { mrp: variantForm.mrp })
                      }} 
                      className={`w-full rounded-lg border ${
                        formErrors['variant_sellingPrice'] 
                          ? 'border-2 border-red-500 bg-red-50/50 dark:bg-red-950/20 text-red-900 dark:text-red-200 focus:border-red-600 focus:ring-1 focus:ring-red-500' 
                          : 'border-border bg-background focus:border-primary'
                      } px-3 py-2 text-sm transition-colors`} 
                    />
                    {formErrors['variant_sellingPrice'] && (
                      <p className="text-xs font-semibold text-red-500 mt-1 flex items-center gap-1">
                        <span>⚠️</span> {formErrors['variant_sellingPrice']}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border bg-muted/40 px-3.5 py-2 text-xs">
                  <span className="font-semibold text-muted-foreground">Payment Eligibility</span>
                  <span className="font-bold text-rose-600 dark:text-rose-400">Disabled — COD turned off globally</span>
                </div>
                <div className="flex gap-2 justify-end pt-2">
                  <button type="button" onClick={() => { 
                    setShowVariantForm(false); 
                    setEditingVariantId(null); 
                    setVariantForm({ variantName: '', sku: '', color: '', mrp: '', sellingPrice: '', gstPercent: 0, stockQty: 0, codAvailable: false, attributes: {} }); 
                    setFormErrors(prev => { 
                      const copy = {...prev}; 
                      delete copy['variant_variantName']; 
                      delete copy['variant_color']; 
                      delete copy['variant_sku']; 
                      delete copy['variant_mrp']; 
                      delete copy['variant_sellingPrice']; 
                      delete copy['variant_stockQty']; 
                      Object.keys(copy).forEach(k => {
                        if (k.startsWith('variant_attr_')) delete copy[k]
                      });
                      return copy; 
                    }) 
                  }} className="bg-muted text-foreground font-bold px-4 py-2 rounded-lg text-sm border border-border">Cancel</button>
                  <button type="submit" className="bg-primary text-primary-foreground font-bold px-4 py-2 rounded-lg text-sm cursor-pointer">{editingVariantId ? 'Update Variant' : 'Save Variant'}</button>
                </div>
              </form>
            )}

            {(() => {
              const grouped = variants.reduce((acc, v) => {
                const cleanName = v.variantName.replace(/\s*\([^)]*\)\s*$/, '').trim() || v.variantName.trim()
                if (!acc[cleanName]) acc[cleanName] = []
                acc[cleanName].push(v)
                return acc
              }, {} as Record<string, typeof variants>)

              const groupKeys = Object.keys(grouped)

              if (groupKeys.length === 0) {
                return <p className="text-sm text-muted-foreground text-center py-6">No variants added yet. Click "+ Add Variant" above to create one.</p>
              }

              return (
                <div className="space-y-6">
                  {groupKeys.map(vName => {
                    const colorRows = grouped[vName]
                    return (
                      <div key={vName} className="border border-border rounded-xl p-4 bg-card shadow-xs space-y-3">
                        <div className="flex items-center justify-between border-b border-border pb-2">
                          <h4 className="font-bold text-base text-foreground flex items-center gap-2">
                            <span>{vName}</span>
                            <span className="text-xs font-normal text-muted-foreground">({colorRows.length} colour option{colorRows.length > 1 ? 's' : ''})</span>
                          </h4>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-sm whitespace-nowrap">
                            <thead className="border-b border-border text-muted-foreground font-semibold text-xs uppercase tracking-wider">
                              <tr>
                                <th className="py-2 pr-4">Colour & Attributes</th>
                                <th className="py-2 pr-4">SKU</th>
                                <th className="py-2 pr-4">Selling Price</th>
                                <th className="py-2 pr-4">MRP</th>
                                <th className="py-2 pr-4">Stock</th>
                                <th className="py-2 text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {colorRows.map(v => (
                                <tr key={v.id}>
                                  <td className="py-2.5 pr-4 font-semibold text-foreground">
                                    <div className="flex flex-col gap-1">
                                      <span>{v.color || 'Default'}</span>
                                      {v.attributes && Object.keys(v.attributes).length > 0 && (
                                        <div className="flex flex-wrap gap-1">
                                          {Object.entries(v.attributes).map(([aKey, aVal]) => (
                                            <span key={aKey} className="text-[10px] font-semibold bg-muted text-muted-foreground px-1.5 py-0.5 rounded border border-border">
                                              {aVal}
                                            </span>
                                          ))}
                                        </div>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2.5 pr-4 text-xs font-mono text-muted-foreground">{v.sku || '-'}</td>
                                  <td className="py-2.5 pr-4 font-bold text-foreground">₹{v.sellingPrice}</td>
                                  <td className="py-2.5 pr-4 text-xs text-muted-foreground line-through">₹{v.mrp}</td>
                                  <td className="py-2.5 pr-4">{v.stockQty}</td>
                                  <td className="py-2.5 text-right">
                                    <button onClick={() => handleEditVariantClick(v)} className="text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950 p-2 rounded-lg mr-1 cursor-pointer" title="Edit Variant"><FaPen size={14} /></button>
                                    <button onClick={() => handleDeleteVariant(v.id)} className="text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950 p-2 rounded-lg cursor-pointer" title="Delete Variant"><FaTrashCan size={14} /></button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )
            })()}

            {/* Bank & Card Instant Discounts */}
            <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-black text-foreground flex items-center gap-2">
                    <FaCreditCard size={14} className="text-blue-600 dark:text-white" />
                    <span>Bank &amp; Card Instant Discounts</span>
                    {cardDiscounts.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700 dark:bg-zinc-800 dark:text-zinc-200">
                        {cardDiscounts.length} configured
                      </span>
                    )}
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Choose which Bank Cards offer an instant discount on this product (Flat ₹ or Percent %). Applying a card discount locks Pine Labs checkout to Cards only.
                  </p>
                </div>

                {bankCards.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      const usedIds = new Set(cardDiscounts.map((c) => c.bankCardId))
                      const nextCard = bankCards.find((c) => c.isActive && !usedIds.has(c.id)) || bankCards.find((c) => !usedIds.has(c.id))
                      if (!nextCard) {
                        toast.error('All available bank cards are already added to this product.')
                        return
                      }
                      setCardDiscounts((prev) => [
                        ...prev,
                        {
                          bankCardId: nextCard.id,
                          discountType: 'FLAT',
                          discountValue: 1000,
                          maxDiscountAmount: null,
                          minOrderAmount: null,
                          isActive: true,
                        },
                      ])
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-bold shrink-0"
                  >
                    <FaPlus size={11} /> Add Card Discount
                  </button>
                ) : (
                  <Link
                    href="/admin/cards"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold shrink-0"
                  >
                    <FaPlus size={11} /> Create Bank Cards First
                  </Link>
                )}
              </div>

              {cardDiscounts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-background/60 px-4 py-4 text-xs text-muted-foreground text-center">
                  No card-specific discount rules attached to this product yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {cardDiscounts.map((rule, idx) => {
                    const matchedCard = bankCards.find((c) => c.id === rule.bankCardId)
                    const otherUsedIds = new Set(
                      cardDiscounts.filter((_, i) => i !== idx).map((c) => c.bankCardId)
                    )
                    const minVariantPrice =
                      variants.length > 0
                        ? Math.min(...variants.map((v) => Number(v.sellingPrice) || 0).filter((p) => p > 0))
                        : 0
                    let sampleSavings = 0
                    if (minVariantPrice > 0 && Number(rule.discountValue) > 0) {
                      const meetsMin = !rule.minOrderAmount || minVariantPrice >= Number(rule.minOrderAmount)
                      if (meetsMin) {
                        if (rule.discountType === 'FLAT') {
                          sampleSavings = Math.min(minVariantPrice, Number(rule.discountValue))
                        } else {
                          const rawPct = Math.round((minVariantPrice * Number(rule.discountValue)) / 100)
                          sampleSavings =
                            rule.maxDiscountAmount && Number(rule.maxDiscountAmount) > 0
                              ? Math.min(rawPct, Number(rule.maxDiscountAmount))
                              : rawPct
                          sampleSavings = Math.min(minVariantPrice, sampleSavings)
                        }
                      }
                    }

                    return (
                      <div
                        key={`${rule.bankCardId}-${idx}`}
                        className="rounded-xl border border-border bg-background p-3.5 space-y-3"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                          <div className="md:col-span-4">
                            <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                              Bank Card
                            </label>
                            <div className="flex items-center gap-2">
                              {matchedCard?.imageUrl && (
                                <img
                                  src={matchedCard.imageUrl}
                                  alt={matchedCard.name}
                                  className="w-10 h-7 object-contain rounded-md border border-border bg-white p-0.5 shrink-0"
                                />
                              )}
                              <select
                                value={rule.bankCardId}
                                onChange={(e) => {
                                  const nextId = e.target.value
                                  setCardDiscounts((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, bankCardId: nextId } : item))
                                  )
                                }}
                                className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs font-semibold"
                              >
                                {bankCards
                                  .filter((c) => !otherUsedIds.has(c.id))
                                  .map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name} ({c.cardType})
                                    </option>
                                  ))}
                              </select>
                            </div>
                          </div>

                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                              Type
                            </label>
                            <select
                              value={rule.discountType}
                              onChange={(e) => {
                                const dtype = e.target.value as CardDiscountType
                                setCardDiscounts((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          discountType: dtype,
                                          maxDiscountAmount: dtype === 'FLAT' ? null : item.maxDiscountAmount,
                                        }
                                      : item
                                  )
                                )
                              }}
                              className="w-full px-2.5 py-2 rounded-lg border border-border bg-background text-xs font-semibold"
                            >
                              <option value="FLAT">Flat ₹</option>
                              <option value="PERCENT">Percent %</option>
                            </select>
                          </div>

                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                              {rule.discountType === 'FLAT' ? 'Discount (₹)' : 'Discount (%)'}
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={rule.discountType === 'PERCENT' ? 100 : undefined}
                              value={rule.discountValue}
                              onChange={(e) => {
                                const val = Number(e.target.value)
                                setCardDiscounts((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, discountValue: val } : item))
                                )
                              }}
                              className="w-full px-2.5 py-2 rounded-lg border border-border bg-background text-xs font-semibold"
                            />
                          </div>

                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                              {rule.discountType === 'PERCENT' ? 'Max Cap (₹)' : 'Min Price (₹)'}
                            </label>
                            {rule.discountType === 'PERCENT' ? (
                              <input
                                type="number"
                                min={0}
                                placeholder="No cap"
                                value={rule.maxDiscountAmount ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value ? Number(e.target.value) : null
                                  setCardDiscounts((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, maxDiscountAmount: val } : item
                                    )
                                  )
                                }}
                                className="w-full px-2.5 py-2 rounded-lg border border-border bg-background text-xs"
                              />
                            ) : (
                              <input
                                type="number"
                                min={0}
                                placeholder="Any"
                                value={rule.minOrderAmount ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value ? Number(e.target.value) : null
                                  setCardDiscounts((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, minOrderAmount: val } : item
                                    )
                                  )
                                }}
                                className="w-full px-2.5 py-2 rounded-lg border border-border bg-background text-xs"
                              />
                            )}
                          </div>

                          <div className="md:col-span-2 flex items-center justify-between md:justify-end gap-2">
                            <label className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={rule.isActive !== false}
                                onChange={(e) => {
                                  const checked = e.target.checked
                                  setCardDiscounts((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, isActive: checked } : item))
                                  )
                                }}
                              />
                              <span>Active</span>
                            </label>
                            <button
                              type="button"
                              onClick={() =>
                                setCardDiscounts((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Remove card discount"
                            >
                              <FaTrashCan size={13} />
                            </button>
                          </div>
                        </div>

                        {rule.discountType === 'PERCENT' && (
                          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                            <div className="md:col-span-3">
                              <label className="block text-[10px] font-bold text-muted-foreground mb-1">
                                Min Variant Price (₹, optional)
                              </label>
                              <input
                                type="number"
                                min={0}
                                placeholder="Any"
                                value={rule.minOrderAmount ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value ? Number(e.target.value) : null
                                  setCardDiscounts((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, minOrderAmount: val } : item
                                    )
                                  )
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs"
                              />
                            </div>
                          </div>
                        )}

                        {minVariantPrice > 0 && Number.isFinite(minVariantPrice) && (
                          <div className="text-[11px] font-semibold flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60 text-muted-foreground">
                            <span>
                              Lowest Variant Price: <strong className="text-foreground">₹{minVariantPrice.toLocaleString('en-IN')}</strong>
                            </span>
                            {sampleSavings > 0 ? (
                              <span className="text-emerald-600 dark:text-emerald-400">
                                Effective Price: <strong>₹{Math.max(0, minVariantPrice - sampleSavings).toLocaleString('en-IN')}</strong> (Save ₹{sampleSavings.toLocaleString('en-IN')})
                              </span>
                            ) : (
                              <span className="text-amber-600 dark:text-amber-400">
                                Does not qualify at current min price / value
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* Device Protection & Extended Warranty Plans (Onsitego) */}
            <div className="rounded-2xl border border-border bg-muted/20 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-black text-foreground flex items-center gap-2">
                    <FaShieldHalved size={14} className="text-teal-600 dark:text-teal-400" />
                    <span>Device Protection &amp; Extended Warranty Plans (Onsitego)</span>
                    {productProtectionPlans.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-800 dark:bg-zinc-800 dark:text-zinc-200">
                        {productProtectionPlans.length} attached
                      </span>
                    )}
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Attach Percentage (%) rates or Fixed ₹ plans per product or override specifically per storage/variant (e.g. 256GB vs 1TB).
                  </p>
                </div>

                {protectionPlansCatalog.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const activePct = protectionPlansCatalog.filter(
                          (p) => p.isActive && p.defaultPricingType === 'PERCENT'
                        )
                        if (activePct.length === 0) {
                          toast.error('No active Percentage-based plans found in catalog.')
                          return
                        }
                        setProductProtectionPlans((prev) => {
                          const existingKeys = new Set(
                            prev.map((r) => `${r.protectionPlanId}::${r.variantId || ''}`)
                          )
                          const additions = activePct
                            .filter((p) => !existingKeys.has(`${p.id}::`))
                            .map((p) => ({
                              protectionPlanId: p.id,
                              variantId: null,
                              pricingType: p.defaultPricingType,
                              priceValue: Number(p.defaultPriceValue),
                              coPayNote: p.coPayInfo || null,
                              launchOfferBadge: null,
                              isActive: true,
                            }))
                          if (additions.length === 0) {
                            toast.info('Standard % plans are already attached to this product.')
                          }
                          return [...prev, ...additions]
                        })
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold"
                    >
                      Apply Active % Plans
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const firstPlan =
                          protectionPlansCatalog.find((p) => p.isActive) || protectionPlansCatalog[0]
                        if (!firstPlan) return
                        setProductProtectionPlans((prev) => [
                          ...prev,
                          {
                            protectionPlanId: firstPlan.id,
                            variantId: null,
                            pricingType: firstPlan.defaultPricingType || 'PERCENT',
                            priceValue: Number(firstPlan.defaultPriceValue) || 8,
                            coPayNote: firstPlan.coPayInfo || null,
                            launchOfferBadge: null,
                            isActive: true,
                          },
                        ])
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 text-xs font-bold"
                    >
                      <FaPlus size={11} /> Add Protection Plan
                    </button>
                  </div>
                ) : (
                  <Link
                    href="/admin/protection-plans"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold shrink-0"
                  >
                    <FaPlus size={11} /> Create Protection Plans First
                  </Link>
                )}
              </div>

              {productProtectionPlans.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-background/60 px-4 py-4 text-xs text-muted-foreground text-center">
                  No device protection or extended warranty plans attached to this product yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {productProtectionPlans.map((rule, idx) => {
                    const matchedPlan = protectionPlansCatalog.find(
                      (p) => p.id === rule.protectionPlanId
                    )
                    const scopedVariant = rule.variantId
                      ? variants.find((v) => v.id === rule.variantId)
                      : null
                    const samplePrice = scopedVariant
                      ? Number(scopedVariant.sellingPrice) || 0
                      : variants.length > 0
                        ? Math.min(
                            ...variants.map((v) => Number(v.sellingPrice) || 0).filter((p) => p > 0)
                          )
                        : 0
                    const computedAddOn =
                      samplePrice > 0 || rule.pricingType === 'FLAT'
                        ? computeProtectionPlanPrice(samplePrice, rule)
                        : 0

                    return (
                      <div
                        key={`${rule.protectionPlanId}-${rule.variantId || 'all'}-${idx}`}
                        className="rounded-xl border border-border bg-background p-3.5 space-y-3"
                      >
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                          <div className="md:col-span-4">
                            <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                              Protection Plan
                            </label>
                            <select
                              value={rule.protectionPlanId}
                              onChange={(e) => {
                                const nextPlanId = e.target.value
                                const chosen = protectionPlansCatalog.find((p) => p.id === nextPlanId)
                                setProductProtectionPlans((prev) =>
                                  prev.map((item, i) =>
                                    i === idx
                                      ? {
                                          ...item,
                                          protectionPlanId: nextPlanId,
                                          pricingType: chosen?.defaultPricingType || item.pricingType,
                                          priceValue: chosen
                                            ? Number(chosen.defaultPriceValue)
                                            : item.priceValue,
                                          coPayNote: chosen?.coPayInfo ?? item.coPayNote,
                                        }
                                      : item
                                  )
                                )
                              }}
                              className="w-full px-3 py-2 rounded-lg border border-border bg-background text-xs font-semibold"
                            >
                              {protectionPlansCatalog.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name} ({p.tenureLabel})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="md:col-span-3">
                            <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                              Applies To Variant
                            </label>
                            <select
                              value={rule.variantId || ''}
                              onChange={(e) => {
                                const val = e.target.value || null
                                setProductProtectionPlans((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, variantId: val } : item))
                                )
                              }}
                              className="w-full px-2.5 py-2 rounded-lg border border-border bg-background text-xs font-semibold"
                            >
                              <option value="">All Variants (Product-wide)</option>
                              {variants.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.variantName}
                                  {v.color ? ` · ${v.color}` : ''} (₹{v.sellingPrice})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                              Pricing Mode
                            </label>
                            <select
                              value={rule.pricingType}
                              onChange={(e) => {
                                const nextType = e.target.value as ProtectionPricingType
                                setProductProtectionPlans((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, pricingType: nextType } : item
                                  )
                                )
                              }}
                              className="w-full px-2.5 py-2 rounded-lg border border-border bg-background text-xs font-semibold"
                            >
                              <option value="PERCENT">Percent (%)</option>
                              <option value="FLAT">Flat ₹</option>
                            </select>
                          </div>

                          <div className="md:col-span-2">
                            <label className="block text-[11px] font-bold text-muted-foreground mb-1">
                              {rule.pricingType === 'PERCENT' ? 'Rate (%)' : 'Flat Price (₹)'}
                            </label>
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={rule.priceValue}
                              onChange={(e) => {
                                const val = Number(e.target.value)
                                setProductProtectionPlans((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, priceValue: val } : item))
                                )
                              }}
                              className="w-full px-2.5 py-2 rounded-lg border border-border bg-background text-xs font-semibold"
                            />
                          </div>

                          <div className="md:col-span-1 flex items-center justify-end gap-1.5">
                            <input
                              type="checkbox"
                              checked={rule.isActive !== false}
                              title="Active"
                              onChange={(e) => {
                                const checked = e.target.checked
                                setProductProtectionPlans((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, isActive: checked } : item))
                                )
                              }}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setProductProtectionPlans((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              title="Remove protection plan"
                            >
                              <FaTrashCan size={13} />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[10px] font-bold text-muted-foreground mb-1">
                              Co-Pay Override Note (Optional)
                            </label>
                            <input
                              type="text"
                              value={rule.coPayNote || ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setProductProtectionPlans((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, coPayNote: val } : item))
                                )
                              }}
                              placeholder={matchedPlan?.coPayInfo || 'e.g. Nil / Co-pay ₹8,499'}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-muted-foreground mb-1">
                              Launch Offer Badge (Optional)
                            </label>
                            <input
                              type="text"
                              value={rule.launchOfferBadge || ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setProductProtectionPlans((prev) =>
                                  prev.map((item, i) =>
                                    i === idx ? { ...item, launchOfferBadge: val } : item
                                  )
                                )
                              }}
                              placeholder="e.g. Free EW Worth ₹9,999"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-border bg-background text-xs"
                            />
                          </div>
                        </div>

                        {(computedAddOn > 0 || samplePrice > 0) && (
                          <div className="text-[11px] font-semibold flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60 text-muted-foreground">
                            <span>
                              {scopedVariant
                                ? `For ${scopedVariant.variantName} (₹${samplePrice.toLocaleString('en-IN')})`
                                : `Preview at ₹${samplePrice.toLocaleString('en-IN')}`}
                            </span>
                            <span className="text-teal-700 dark:text-teal-400">
                              Customer Add-On Price: <strong>+₹{computedAddOn.toLocaleString('en-IN')}</strong>
                            </span>
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            <div className="flex justify-between pt-4">
              <button onClick={() => setCurrentStep(2)} className="border border-border font-bold px-6 py-2 rounded-xl">Back</button>
              <button onClick={() => { 
                if (variants.length === 0) return toast.error('Add at least 1 variant')
                setCurrentStep(4); setHighestStepReached(Math.max(highestStepReached, 4)) 
              }} className="bg-primary text-primary-foreground font-bold px-6 py-2 rounded-xl">Next: Specs</button>
            </div>
          </div>
        )}

        {/* Step 4: Specs */}
        {currentStep === 4 && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h3 className="text-lg font-bold">Specifications</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Define technical specifications and product features.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadCategoryTemplate}
                disabled={loadingTemplate || !baseInfo.categoryId}
                className="px-3.5 py-2 rounded-xl text-xs font-bold border border-border bg-background hover:bg-muted text-foreground flex items-center gap-2 transition-all shadow-xs disabled:opacity-50 cursor-pointer self-start sm:self-auto"
                title="Load predefined specification blueprint for this category"
              >
                {loadingTemplate ? <FaSpinner className="animate-spin text-primary" size={13} /> : <FaListCheck size={13} className="text-primary" />}
                <span>Load Category Spec Blueprint</span>
              </button>
            </div>
            
            {/* Import Specifications Card */}
            <div className="bg-gradient-to-r from-blue-500/10 via-primary/5 to-blue-500/10 border border-blue-500/30 rounded-2xl p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-blue-500/20 pb-3">
                <div>
                  <h4 className="font-bold text-base text-foreground flex items-center gap-2">
                    <FaGear className="text-blue-600 dark:text-blue-400" size={18} />
                    Import Specifications
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Paste raw text copied from Flipkart/Amazon, paste a URL, or upload screenshots to auto-fill technical specs.
                  </p>
                </div>

                {/* Options Switcher */}
                <div className="flex flex-wrap items-center gap-1 bg-background/80 dark:bg-muted p-1 rounded-xl border border-border shadow-xs shrink-0">
                  <button
                    type="button"
                    onClick={() => setImportMode('paste')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                      importMode === 'paste'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                    }`}
                  >
                    <FaPaste size={13} />
                    <span>Paste / Import Specifications</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('url')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                      importMode === 'url'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                    }`}
                  >
                    <FaGlobe size={13} />
                    <span>Import from Product URL</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportMode('screenshots')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                      importMode === 'screenshots'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
                    }`}
                  >
                    <FaImage size={13} />
                    <span>Import from Screenshots</span>
                  </button>
                </div>
              </div>

              {/* Paste Specifications Mode */}
              {importMode === 'paste' && (
                <div className="space-y-4">
                  <div>
                    <h5 className="font-bold text-sm text-foreground">Paste Complete Specifications</h5>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Copy the complete Specifications section from Flipkart or Amazon and paste it directly below.
                    </p>
                  </div>

                  <div className="relative">
                    <textarea
                      value={pastedText}
                      onChange={(e) => setPastedText(e.target.value)}
                      placeholder="Paste complete specifications here...&#10;&#10;Example:&#10;Battery & Power Features&#10;Battery Capacity&#10;3149 mAh&#10;Battery Type&#10;Lithium Ion&#10;Dual Battery&#10;No&#10;&#10;Dimensions&#10;Width&#10;74.7 mm (7.47 cm)&#10;Depth&#10;5.64 mm (0.56 cm)"
                      rows={8}
                      className="w-full rounded-xl border border-border bg-background p-4 text-xs font-mono outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-inner resize-y leading-relaxed"
                    />
                    {pastedText && (
                      <button
                        type="button"
                        onClick={() => { setPastedText(''); setShowPastePreview(false); setParsedPreviewSpecs(null); }}
                        className="absolute right-3 top-3 text-muted-foreground hover:text-foreground text-xs font-bold bg-background/80 px-2 py-1 rounded-md border border-border shadow-xs"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                    <p className="text-[11px] text-muted-foreground">
                      * Disallowed groups (e.g. Connectivity, Warranty, In The Box) will be automatically skipped.
                    </p>
                    <button
                      type="button"
                      disabled={!pastedText.trim()}
                      onClick={handleParsePastedSpecs}
                      className="w-full sm:w-auto bg-primary text-primary-foreground font-bold px-6 py-2.5 rounded-xl text-sm transition-all hover:opacity-90 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
                    >
                      <FaBolt size={14} />
                      <span>Parse Specifications</span>
                    </button>
                  </div>
                </div>
              )}

              {/* URL Import Mode */}
              {importMode === 'url' && (
                <form onSubmit={handleImportSpecsFromUrl} className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <input
                      type="url"
                      value={importUrl}
                      onChange={(e) => setImportUrl(e.target.value)}
                      placeholder="Paste Amazon / Flipkart / Product Page URL"
                      className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary pr-8"
                    />
                    {importUrl && (
                      <button
                        type="button"
                        onClick={() => setImportUrl('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs font-bold"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={importLoading || !importUrl.trim()}
                    className="bg-primary text-primary-foreground font-bold px-6 py-2.5 rounded-xl text-sm transition-all hover:opacity-90 flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed shrink-0 cursor-pointer shadow-xs"
                  >
                    {importLoading ? (
                      <>
                        <FaSpinner className="animate-spin" size={15} />
                        <span>Fetching Specifications...</span>
                      </>
                    ) : (
                      <>
                        <FaDownload size={14} />
                        <span>Fetch Specifications</span>
                      </>
                    )}
                  </button>
                </form>
              )}

              {/* Screenshot Import Mode */}
              {importMode === 'screenshots' && (
                <div className="space-y-4">
                  <div>
                    <h5 className="font-bold text-sm text-foreground">Import Specifications from Screenshots</h5>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Upload screenshots of the product's Specifications section. You can upload multiple screenshots.
                    </p>
                  </div>

                  <div
                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (e.dataTransfer.files) handleAddScreenshots(e.dataTransfer.files);
                    }}
                    className="border-2 border-dashed border-primary/40 hover:border-primary bg-background/60 hover:bg-background/90 transition-all rounded-xl p-6 text-center flex flex-col items-center justify-center space-y-3"
                  >
                    <div className="p-3 bg-primary/10 rounded-full text-primary">
                      <FaImage size={24} />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-foreground">Upload screenshots of the product's Specifications section.</p>
                      <p className="text-[11px] text-muted-foreground mt-1">You can upload multiple screenshots.</p>
                    </div>

                    <label className="bg-primary text-primary-foreground hover:bg-primary/90 font-bold px-5 py-2.5 rounded-xl text-xs flex items-center gap-2 cursor-pointer shadow-xs transition-all">
                      <FaPlus size={13} />
                      <span>+ Upload Screenshots</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/jpg"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files) {
                            handleAddScreenshots(e.target.files)
                            e.target.value = ''
                          }
                        }}
                      />
                    </label>

                    <div className="pt-2 border-t border-border/40 w-full text-center">
                      <p className="text-[11px] font-bold text-muted-foreground tracking-wide">
                        Supported: <span className="text-foreground">JPG</span> • <span className="text-foreground">JPEG</span> • <span className="text-foreground">PNG</span> • <span className="text-foreground">WEBP</span>
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">You can upload multiple images.</p>
                    </div>
                  </div>

                  {screenshotFiles.length > 0 && (
                    <div className="space-y-3 pt-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-foreground">
                          Uploaded Screenshots ({screenshotFiles.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => setScreenshotFiles([])}
                          className="text-[11px] font-bold text-rose-500 hover:underline cursor-pointer"
                        >
                          Clear All
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                        {screenshotFiles.map((sf, idx) => (
                          <div key={idx} className="relative group border border-border rounded-xl overflow-hidden bg-background shadow-xs">
                            <img src={sf.previewUrl} alt={`Screenshot ${idx + 1}`} className="w-full h-24 object-cover" />
                            <button
                              type="button"
                              onClick={() => handleRemoveScreenshot(idx)}
                              className="absolute top-1 right-1 bg-rose-500 text-white rounded-full p-1 shadow-md opacity-90 group-hover:opacity-100 hover:bg-rose-600 transition-all cursor-pointer"
                              title="Remove screenshot"
                            >
                              <FaTrashCan size={11} />
                            </button>
                            <div className="p-1 text-[10px] font-bold text-center text-muted-foreground truncate bg-muted/40">
                              {sf.file.name}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="flex justify-end pt-2">
                        <button
                          type="button"
                          disabled={screenshotImportLoading}
                          onClick={handleImportSpecsFromScreenshots}
                          className="bg-primary text-primary-foreground font-bold px-6 py-2.5 rounded-xl text-sm transition-all hover:opacity-90 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shadow-xs"
                        >
                          {screenshotImportLoading ? (
                            <>
                              <FaSpinner className="animate-spin" size={15} />
                              <span>Extracting & Organizing Specifications...</span>
                            </>
                          ) : (
                            <>
                              <FaBolt size={14} />
                              <span>Extract & Fill Specifications ({screenshotFiles.length})</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Specifications Found Editable Preview Card */}
            {showPastePreview && parsedPreviewSpecs && (
              <div className="bg-background border-2 border-primary/40 rounded-2xl p-5 shadow-lg space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
                  <div>
                    <h4 className="font-bold text-lg text-foreground flex items-center gap-2">
                      <FaCheck className="text-emerald-500" size={18} />
                      Specifications Found
                    </h4>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Review, edit, add, or remove specifications before applying them to your product.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowPastePreview(false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold border border-border hover:bg-muted text-muted-foreground transition-all cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyPastedSpecs}
                      className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2 rounded-xl text-xs flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                    >
                      <FaCheck size={13} />
                      <span>Apply Specifications</span>
                    </button>
                  </div>
                </div>

                {/* Parser Validation Status Banner */}
                {validationStatus && (
                  <div className={`p-3.5 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs font-bold ${
                    validationStatus.flaggedCount === 0
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30'
                  }`}>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold">
                        {validationStatus.flaggedCount === 0 ? '✓' : '⚠️'}
                      </span>
                      <span>{validationStatus.message}</span>
                    </div>
                    <span className="text-[11px] font-normal text-muted-foreground">
                      {validationStatus.validCount} verified cleanly • {validationStatus.flaggedCount} flagged
                    </span>
                  </div>
                )}

                {/* Grouped Preview Items */}
                <div className="space-y-6 max-h-[500px] overflow-y-auto pr-1">
                  {ALLOWED_GROUPS.map(groupName => {
                    const groupSpecs = parsedPreviewSpecs
                      .map((s, originalIdx) => ({ s, originalIdx }))
                      .filter(item => item.s.specGroup === groupName)

                    if (groupSpecs.length === 0) return null

                    return (
                      <div key={groupName} className="border border-border/80 rounded-xl p-4 bg-muted/20 space-y-3">
                        <div className="flex items-center justify-between border-b border-border/60 pb-2">
                          <h5 className="font-bold text-sm text-primary flex items-center gap-2">
                            <span>{groupName}</span>
                            <span className="text-[11px] font-semibold text-muted-foreground bg-background px-2 py-0.5 rounded-full border border-border">
                              {groupSpecs.length} specs
                            </span>
                          </h5>
                          <button
                            type="button"
                            onClick={() => handleAddPreviewSpecToGroup(groupName)}
                            className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <FaPlus size={10} />
                            <span>Add Row</span>
                          </button>
                        </div>

                        <div className="space-y-2">
                          {groupSpecs.map(({ s, originalIdx }) => (
                            <div key={originalIdx} className={`flex flex-col sm:flex-row items-center gap-2 bg-background p-2.5 rounded-lg border ${
                              s.isFlagged ? 'border-amber-500/60 bg-amber-500/5' : 'border-border/60'
                            }`}>
                              <div className="w-full sm:w-1/3 relative">
                                <input
                                  type="text"
                                  value={s.specKey}
                                  onChange={(e) => handleUpdatePreviewSpec(originalIdx, 'specKey', e.target.value)}
                                  placeholder="Specification Name"
                                  className={`w-full rounded-lg border bg-background px-3 py-1.5 text-xs font-semibold outline-none focus:border-primary ${
                                    s.isFlagged ? 'border-amber-500/50 text-amber-900 dark:text-amber-300' : 'border-border'
                                  }`}
                                />
                                {s.isFlagged && (
                                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-amber-500 text-[10px] font-bold" title={s.flagReason || 'Needs Review'}>
                                    ⚠️
                                  </span>
                                )}
                              </div>
                              <span className="hidden sm:inline text-muted-foreground font-bold text-xs">→</span>
                              <div className="w-full sm:flex-1 flex items-center gap-2">
                                <input
                                  type="text"
                                  value={s.specValue}
                                  onChange={(e) => handleUpdatePreviewSpec(originalIdx, 'specValue', e.target.value)}
                                  placeholder="Specification Value"
                                  className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                                />
                                {s.sourceGroup && s.sourceGroup !== s.specGroup && (
                                  <span className="hidden md:inline text-[9px] font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded border border-border shrink-0" title={`Source section: ${s.sourceGroup}`}>
                                    src: {s.sourceGroup}
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleDeletePreviewSpec(originalIdx)}
                                className="text-rose-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 p-1.5 rounded-lg transition-all shrink-0 cursor-pointer"
                                title="Delete specification"
                              >
                                <FaTrashCan size={13} />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  })}

                  {/* Unclassified / Needs Review Section */}
                  {unclassifiedPreview.length > 0 && (
                    <div className="border-2 border-amber-500/40 bg-amber-500/5 rounded-xl p-4 space-y-3">
                      <h5 className="font-bold text-xs text-amber-700 dark:text-amber-400 flex items-center gap-2">
                        <span>⚠️ Unclassified / Needs Review ({unclassifiedPreview.length})</span>
                      </h5>
                      <p className="text-[11px] text-muted-foreground">
                        The following lines could not be automatically paired. Assign them to a specification group or delete them.
                      </p>

                      <div className="space-y-2">
                        {unclassifiedPreview.map((item, uIdx) => (
                          <div key={uIdx} className="flex flex-col sm:flex-row items-center justify-between gap-2 bg-background p-2.5 rounded-lg border border-amber-500/30">
                            <span className="text-xs font-mono text-foreground truncate max-w-md flex-1">
                              "{item.line}"
                            </span>
                            <div className="flex items-center gap-2 shrink-0">
                              <Select onValueChange={(val) => { if (val) handleAssignUnclassifiedToGroup(uIdx, val as string, 'value') }}>
                                <SelectTrigger className="h-7 text-[11px] w-40">
                                  <SelectValue placeholder="Assign as Value..." />
                                </SelectTrigger>
                                <SelectContent>
                                  {ALLOWED_GROUPS.map(g => (
                                    <SelectItem key={g} value={g} className="text-xs">{g}</SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>

                              <button
                                type="button"
                                onClick={() => setUnclassifiedPreview(prev => prev.filter((_, i) => i !== uIdx))}
                                className="text-rose-500 hover:text-rose-600 p-1 cursor-pointer"
                              >
                                <FaTrashCan size={13} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer Actions */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-border pt-4">
                  <span className="text-xs text-muted-foreground">
                    Total Specifications: <strong className="text-foreground">{parsedPreviewSpecs.length}</strong>
                  </span>
                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      type="button"
                      onClick={() => setShowPastePreview(false)}
                      className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl text-xs font-bold border border-border hover:bg-muted text-muted-foreground transition-all cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyPastedSpecs}
                      className="flex-1 sm:flex-initial bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-6 py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-md transition-all cursor-pointer"
                    >
                      <FaCheck size={13} />
                      <span>Apply Specifications</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
            
            {(() => {
              const groups = Array.from(new Set(globalSpecs.map(s => s.specGroup || 'General')))
              return (
                <div className="border border-border rounded-xl p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-2">
                    <h4 className="font-bold text-primary">Common Specifications <span className="text-muted-foreground font-normal text-sm ml-2">(Applied to all variants)</span></h4>
                    <button 
                      onClick={handleLoadCategoryTemplate} 
                      disabled={loadingTemplate}
                      className="text-sm bg-primary/10 text-primary hover:bg-primary/20 px-4 py-1.5 rounded-lg font-bold transition-colors flex items-center gap-2"
                    >
                      <FaListCheck size={14} />
                      {loadingTemplate ? 'Loading...' : 'Load Category Template'}
                    </button>
                  </div>
                  
                  {groups.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No specs added.</p>
                  ) : (
                    <div className="space-y-4">
                      {groups.map((group, groupIdx) => (
                        <div key={groupIdx} className="bg-muted/30 rounded-lg p-4 border border-border">
                          <div className="flex justify-between items-center mb-3">
                            <input 
                              value={group} 
                              onChange={(e) => handleUpdateGroupName(group, e.target.value)}
                              className="font-bold bg-transparent border-none outline-none focus:ring-1 focus:ring-primary rounded px-1 -ml-1 text-sm flex-1"
                            />
                            <div className="flex items-center gap-3">
                              <button onClick={() => handleAddSpecToGroup(group)} className="text-xs text-primary font-bold hover:underline whitespace-nowrap">+ Add Spec</button>
                              <button onClick={() => handleDeleteSpecGroup(group)} className="text-rose-500 hover:bg-rose-50 p-1.5 rounded-lg transition-colors" title="Delete Entire Group"><FaTrashCan size={16} /></button>
                            </div>
                          </div>
                          <div className="space-y-2">
                            {globalSpecs.map((s, i) => s.specGroup === group && (
                              <div key={i} className="flex gap-2 items-center">
                                <input placeholder="Key (e.g. Processor)" value={s.specKey} onChange={e => handleUpdateSpec(i, 'specKey', e.target.value)} className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm" />
                                <input placeholder="Value (e.g. Snapdragon 8 Gen 3)" value={s.specValue} onChange={e => handleUpdateSpec(i, 'specValue', e.target.value)} className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm" />
                                <button onClick={() => handleDeleteSpec(i)} className="text-rose-500 hover:bg-rose-50 p-2 rounded-lg" title="Delete Spec"><FaTrashCan size={16} /></button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  
                  <button onClick={() => handleAddSpecToGroup('New Group')} className="text-sm bg-muted text-foreground px-4 py-2 rounded-lg font-bold border border-border">
                    + Add New Group
                  </button>
                </div>
              )
            })()}

            <div className="flex justify-between pt-4">
              <button onClick={() => setCurrentStep(3)} className="border border-border font-bold px-6 py-2 rounded-xl">Back</button>
              <button onClick={() => { setCurrentStep(5); setHighestStepReached(Math.max(highestStepReached, 5)) }} className="bg-primary text-primary-foreground font-bold px-6 py-2 rounded-xl">Next: Images</button>
            </div>
          </div>
        )}

        {/* Step 5: Images & Publish */}
        {currentStep === 5 && (
          <div className="space-y-6 animate-in fade-in slide-in-from-right-4">
            <h3 className="text-lg font-bold border-b border-border pb-2">Images & Publish</h3>
            <p className="text-sm text-muted-foreground">Upload images for each variant. The first image will be used as the primary image.</p>
            

            {/* Global/Common Images Upload */}
            <div
              className={`bg-primary/5 border-2 p-4 rounded-xl shadow-sm mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-all ${
                dragActiveColor === 'global'
                  ? 'border-primary bg-primary/10 ring-2 ring-primary/20'
                  : 'border-primary/20'
              }`}
              onDragOver={(e) => {
                e.preventDefault()
                e.stopPropagation()
                if (e.dataTransfer.types.includes('Files')) {
                  setDragActiveColor('global')
                }
              }}
              onDragLeave={(e) => {
                e.preventDefault()
                e.stopPropagation()
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setDragActiveColor(null)
                }
              }}
              onDrop={async (e) => {
                e.preventDefault()
                e.stopPropagation()
                setDragActiveColor(null)

                if (variants.length === 0) {
                  toast.warning('Please create at least one product variant in Step 3 before uploading variant images.')
                  return
                }

                await handleProcessAndUploadImages(e, 'global', (urls) => {
                  setVariants(prev =>
                    prev.map(varItem => ({
                      ...varItem,
                      images: [...(varItem.images || []), ...urls]
                    }))
                  )
                  toast.success(`Successfully added ${urls.length} image(s) to all colors!`)
                })
              }}
            >
              <div>
                <h4 className="text-sm font-bold text-primary flex items-center gap-2"><FaImage size={16} /> Global Images</h4>
                <p className="text-xs text-muted-foreground mt-1">Upload common images (like charger, box) here to automatically add them to ALL colors.</p>
              </div>
              
              <label 
                className={`shrink-0 h-10 px-4 flex items-center justify-center gap-2 border-2 border-dashed rounded-lg cursor-pointer transition-colors ${
                  uploadProgress.some(item => item.target === 'global') ? 'opacity-70 pointer-events-none' : ''
                } ${
                  dragActiveColor === 'global' 
                    ? 'border-primary bg-primary/20' 
                    : 'border-primary/40 hover:bg-primary/10'
                }`}
              >
                {uploadProgress.some(item => item.target === 'global') ? (
                  <div className="flex items-center gap-2">
                    <div className="size-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                    <span className="text-xs font-bold text-primary animate-pulse">Uploading to all colors...</span>
                  </div>
                ) : (
                  <>
                    <FaPlus size={16} className="text-primary" />
                    <span className="text-xs font-bold text-primary">{dragActiveColor === 'global' ? 'Drop Images Here' : 'Upload to All Colors'}</span>
                  </>
                )}
                <input 
                  type="file" 
                  accept="image/jpeg,image/png,image/webp,image/gif,image/*"
                  multiple
                  className="hidden"
                  disabled={uploadProgress.some(item => item.target === 'global')}
                  onChange={async (e) => {
                    if (variants.length === 0) {
                      toast.warning('Please create at least one product variant in Step 3 before uploading variant images.')
                      e.target.value = ''
                      return
                    }
                    await handleProcessAndUploadImages(e, 'global', (urls) => {
                      setVariants(prev =>
                        prev.map(varItem => ({
                          ...varItem,
                          images: [...(varItem.images || []), ...urls]
                        }))
                      )
                      toast.success(`Successfully added ${urls.length} image(s) to all colors!`)
                    })
                    e.target.value = ''
                  }}
                />
              </label>
            </div>

            {/* Feature Images Section (Completely separate from Global and Color Images) */}
            <div className="rounded-2xl border-2 border-dashed border-primary/30 bg-gradient-to-br from-primary/5 via-card to-background p-5 shadow-sm space-y-4 mt-6">
              <div className="flex items-center justify-between border-b border-border/70 pb-3">
                <div>
                  <h4 className="text-base font-bold text-foreground flex items-center gap-2">
                    <FaImage className="text-primary" size={17} /> Feature Images
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Upload high-impact marketing / showcase images for this specific product. These will appear ONLY in the Feature Images section.
                  </p>
                </div>
                {featureImages.length > 0 && (
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-primary/15 text-primary">
                    {featureImages.length} image{featureImages.length === 1 ? '' : 's'}
                  </span>
                )}
              </div>

              {/* Drag & Drop Upload Zone */}
              <div
                className={`relative rounded-xl border-2 border-dashed p-8 text-center transition-all flex flex-col items-center justify-center cursor-pointer select-none ${
                  dragActiveColor === 'feature-images'
                    ? 'border-primary bg-primary/15 ring-2 ring-primary/30 scale-[1.01]'
                    : 'border-primary/40 hover:border-primary/70 hover:bg-primary/5 bg-card/50'
                } ${
                  uploadProgress.some(item => item.target === 'feature-images')
                    ? 'pointer-events-none opacity-80'
                    : ''
                }`}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  if (e.dataTransfer.types.includes('Files')) {
                    setDragActiveColor('feature-images')
                  }
                }}
                onDragLeave={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setDragActiveColor(null)
                  }
                }}
                onDrop={async (e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setDragActiveColor(null)

                  await handleProcessAndUploadImages(e, 'feature-images', (urls) => {
                    const newItems: ProductFeatureImage[] = urls.map((url, idx) => ({
                      id: `pfi_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
                      url,
                      caption: ''
                    }))
                    setFeatureImages(prev => [...prev, ...newItems])
                    toast.success(`Successfully uploaded ${urls.length} feature image(s)!`)
                  })
                }}
                onClick={() => featureFileInputRef.current?.click()}
              >
                <input
                  ref={featureFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/*"
                  multiple
                  className="hidden"
                  disabled={uploadProgress.some(item => item.target === 'feature-images')}
                  onChange={async (e) => {
                    await handleProcessAndUploadImages(e, 'feature-images', (urls) => {
                      const newItems: ProductFeatureImage[] = urls.map((url, idx) => ({
                        id: `pfi_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
                        url,
                        caption: ''
                      }))
                      setFeatureImages(prev => [...prev, ...newItems])
                      toast.success(`Successfully uploaded ${urls.length} feature image(s)!`)
                    })
                    e.target.value = ''
                  }}
                />

                {uploadProgress.some(item => item.target === 'feature-images') ? (
                  <div className="flex flex-col items-center justify-center">
                    <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary mb-2.5 animate-spin">
                      <FaSpinner size={22} />
                    </div>
                    <p className="text-sm font-bold text-foreground">
                      Uploading Feature Images...
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Please wait while your image files are being uploaded
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary mb-2.5">
                      <FaPlus size={20} />
                    </div>
                    <p className="text-sm font-bold text-foreground">
                      {dragActiveColor === 'feature-images' ? 'Drop Feature Images Here' : '+ Add Feature Images'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Drag & drop images anywhere inside this box, or click to browse (multiple files supported)
                    </p>
                  </>
                )}
              </div>

              {/* Uploaded Feature Images Grid */}
              {featureImages.length > 0 && (
                <div className="pt-2">
                  <p className="text-xs font-semibold text-muted-foreground mb-3">
                    Uploaded Feature Images ({featureImages.length}):
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {featureImages.map((img, idx) => (
                      <div
                        key={img.id || idx}
                        className="group relative rounded-xl border border-border bg-card p-2.5 shadow-sm space-y-2"
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg bg-muted border border-border">
                          <img
                            src={img.url}
                            alt={img.caption || `Feature image ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault()
                              e.stopPropagation()
                              setFeatureImages(prev => prev.filter((_, i) => i !== idx))
                              toast.success('Feature image removed')
                            }}
                            className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-rose-600 text-white shadow-md hover:bg-rose-700 transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                            title="Remove Feature Image"
                            aria-label="Remove Feature Image"
                          >
                            <FaTrashCan size={12} />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={img.caption || ''}
                          onChange={(e) => {
                            const val = e.target.value
                            setFeatureImages(prev => prev.map((item, i) => i === idx ? { ...item, caption: val } : item))
                          }}
                          placeholder="Caption (optional)"
                          className="w-full rounded-md border border-border bg-background px-2 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {uploadProgress.length > 0 && (
              <div className="space-y-2.5 mt-4">
                <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground px-1">
                  <span className="flex items-center gap-1.5">
                    <FaSpinner className="animate-spin text-primary size-3.5" />
                    Uploading ({uploadProgress.length} file{uploadProgress.length === 1 ? '' : 's'})...
                  </span>
                  <span>Please do not close the window</span>
                </div>
                {uploadProgress.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-primary/20 bg-primary/5 p-3 shadow-sm transition-all"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0 flex items-center gap-2.5">
                        <FaSpinner className="size-3.5 animate-spin text-primary shrink-0" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {item.fileName}
                          </p>

                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {item.target === 'global'
                              ? 'Uploading to all colors...'
                              : item.target === 'feature-images'
                              ? 'Uploading Feature Image...'
                              : `Uploading to ${item.target}...`}
                          </p>
                        </div>
                      </div>

                      <span className="shrink-0 text-xs font-bold text-primary font-mono">
                        {item.progress}%
                      </span>
                    </div>

                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-primary/20">
                      <div
                        className="h-full rounded-full bg-primary transition-all duration-200"
                        style={{
                          width: `${item.progress}%`
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}




            <div className="space-y-6 mt-4">
              {Array.from(new Set(variants.map(v => v.color || 'Default Color'))).map(color => {
                // Find the first variant with this color to get the images array
                const representativeVariant = variants.find(v => (v.color || 'Default Color') === color);
                const currentImages = representativeVariant?.images || [];

                return (
                  <div
  key={color}
  className={`relative bg-card border p-4 rounded-xl shadow-sm space-y-4 transition-all ${
    dragActiveColor === color
      ? 'border-primary bg-primary/5 ring-2 ring-primary/20'
      : 'border-border'
  }`}
  onDragOver={(e) => {
    e.preventDefault()
    e.stopPropagation()

    if (e.dataTransfer.types.includes('Files')) {
      setDragActiveColor(color)
    }
  }}
  onDragLeave={(e) => {
    e.preventDefault()
    e.stopPropagation()

    // Prevent flickering while moving inside child elements
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragActiveColor(null)
    }
  }}
  onDrop={async (e) => {
    e.preventDefault()
    e.stopPropagation()
    setDragActiveColor(null)

    await handleProcessAndUploadImages(e, color, (urls) => {
      setVariants(prev =>
        prev.map(varItem =>
          (varItem.color || 'Default Color') === color
            ? {
                ...varItem,
                images: [...(varItem.images || []), ...urls]
              }
            : varItem
        )
      )
      toast.success(`Successfully added ${urls.length} image(s) to ${color}!`)
    })
  }}
>
<div className="flex items-center justify-between border-b border-border pb-2">
  <div className="flex items-center gap-2">
    <button
      type="button"
      onClick={() =>
        setImageSelectorColor(
          imageSelectorColor === color ? null : color
        )
      }
      className="relative flex items-center justify-center"
      title={`Select ${color} display image`}
    >
      <span
        className="size-5 rounded-full ring-2 ring-offset-2 ring-border shadow-sm transition-transform hover:scale-110"
        style={getColorDotStyle(color)}
      />

      {imageSelectorColor === color && (
        <span className="absolute -right-1 -bottom-1 flex size-3.5 items-center justify-center rounded-full bg-primary text-white text-[8px]">
          ✓
        </span>
      )}
    </button>

    <div>

      {pickedColors[color] && (
  <span
  className="inline-block size-2.5 rounded-full border border-slate-300 shadow-sm shrink-0"
  style={{ backgroundColor: pickedColors[color] }}
  title={pickedColors[color]}
/>
)}
      <h4 className="text-sm font-bold">
        {color}
      </h4>

      <span className="text-xs text-muted-foreground">
        {variants.filter(
          v => (v.color || 'Default Color') === color
        ).length} variants
      </span>
    </div>
  </div>

  <button
    type="button"
    onClick={() =>
      setImageSelectorColor(
        imageSelectorColor === color ? null : color
      )
    }
    className="text-xs font-semibold text-primary hover:underline"
  >
    {imageSelectorColor === color
      ? 'Close'
      : 'Select Display Photo'}
  </button>
</div>

{imageSelectorColor === color && currentImages.length > 0 && (
  <div className="w-full rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
    <p className="text-xs font-semibold text-primary">
      Select the photo you want to use for {color}
    </p>
    <p className="text-[11px] text-muted-foreground mt-0.5">
      Click "Use as Display" on any photo. That photo will become the first/primary image.
    </p>
  </div>
)}
                    
                    <div className="flex flex-wrap gap-4 pb-2">
                      {currentImages.map((img, imgIdx) => (
                        <div 
                          key={imgIdx} 
                          draggable={dragEnabledImage?.color === color && dragEnabledImage?.index === imgIdx}
                          onDragStart={(e) => {
                            setDraggedImage({ color, index: imgIdx })
                          }}
                          onDragOver={(e) => {
                            e.preventDefault()
                          }}
                          onDrop={async (e) => {
                            e.preventDefault()
                            e.stopPropagation()

                            const extracted = extractFilesFromEvent(e)
                            if (extracted.length > 0) {
                              setDragActiveColor(null)
                              await handleProcessAndUploadImages(extracted, color, (urls) => {
                                setVariants(prev =>
                                  prev.map(varItem =>
                                    (varItem.color || 'Default Color') === color
                                      ? {
                                          ...varItem,
                                          images: [...(varItem.images || []), ...urls]
                                        }
                                      : varItem
                                  )
                                )
                                toast.success(`Successfully added ${urls.length} image(s) to ${color}!`)
                              })
                              return
                            }

                            if (draggedImage && draggedImage.color === color && draggedImage.index !== imgIdx) {
                              handleMoveImage(color, draggedImage.index, imgIdx)
                              setDraggedImage(null)
                              setDragEnabledImage(null)
                            }
                          }}
                          onDragEnd={() => {
                            setDraggedImage(null)
                            setDragEnabledImage(null)
                          }}
                          className={`relative shrink-0 group transition-all ${draggedImage?.color === color && draggedImage?.index === imgIdx ? 'opacity-50 scale-95' : ''}`}
                        >
                          <img src={img} alt="Variant" className="w-24 h-24 object-cover rounded-lg border border-border" />

                          <button
  type="button"
  onClick={(e) => {
    e.preventDefault()
    e.stopPropagation()
    handlePickImageColor(color, img)
  }}
  className="absolute bottom-1 right-1 z-20 flex items-center justify-center rounded-full bg-white p-1.5 text-slate-700 shadow-md border border-slate-200 hover:bg-primary hover:text-white transition-colors"
  title={`Pick colour from ${color} photo`}
>
  <Pencil size={12} />
</button>
                          
                          {imageSelectorColor === color && (
  <button
    type="button"
    onClick={(e) => {
      e.preventDefault()
      e.stopPropagation()

      if (imgIdx !== 0) {
        handleMoveImage(color, imgIdx, 0)
      }

      setImageSelectorColor(null)
    }}
    className={`mt-1 w-24 rounded-md px-1.5 py-1 text-[9px] font-bold transition-colors ${
      imgIdx === 0
        ? 'bg-emerald-100 text-emerald-700 cursor-default'
        : 'bg-primary text-primary-foreground hover:bg-primary/90'
    }`}
  >
    {imgIdx === 0 ? '✓ Display Photo' : 'Use as Display'}
  </button>
)}


                          {/* Drag Handle */}
                          <div 
                            className="absolute top-1 right-1/2 translate-x-1/2 bg-black/40 text-white rounded cursor-grab active:cursor-grabbing p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                            onMouseDown={() => setDragEnabledImage({ color, index: imgIdx })}
                            onMouseUp={() => setDragEnabledImage(null)}
                            onMouseLeave={() => setDragEnabledImage(null)}
                            title="Drag to reorder"
                          >
                            <FaCircleQuestion size={14} />
                          </div>

                          <button 
                            onClick={async () => {
                              try {
                                setLoading(true);
                                await apiClient.deleteImage(img);
                                const newImages = [...currentImages];
                                newImages.splice(imgIdx, 1);
                                setVariants(variants.map(varItem => 
                                  (varItem.color || 'Default Color') === color 
                                    ? { ...varItem, images: newImages } 
                                    : varItem
                                ));
                              } catch (err) {
                                toast.error('Failed to delete image');
                              } finally {
                                setLoading(false);
                              }
                            }}
                            className="absolute -top-2 -right-2 bg-rose-500 text-white rounded-full p-1 shadow-md opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <FaTrashCan size={12} />
                          </button>
                          {imgIdx === 0 && (
                            <span className="absolute bottom-1 left-1 bg-primary text-primary-foreground text-[10px] font-bold px-1.5 py-0.5 rounded shadow-sm pointer-events-none">Primary</span>
                          )}
                          {imgIdx > 0 && (
                            <button 
                              onClick={(e) => { e.preventDefault(); handleMoveImage(color, imgIdx, imgIdx - 1); }}
                              className="absolute top-1/2 left-1 -translate-y-1/2 bg-black/50 text-white rounded-full p-1 shadow-md opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <FaChevronLeft size={12} />
                            </button>
                          )}
                          {imgIdx < currentImages.length - 1 && (
                            <button 
                              onClick={(e) => { e.preventDefault(); handleMoveImage(color, imgIdx, imgIdx + 1); }}
                              className="absolute top-1/2 right-1 -translate-y-1/2 bg-black/50 text-white rounded-full p-1 shadow-md opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                              <FaChevronRight size={12} />
                            </button>
                          )}
                          {imgIdx > 0 && (
                            <button 
                              onClick={(e) => { e.preventDefault(); handleMoveImage(color, imgIdx, 0); }}
                              className="absolute top-1 left-1 bg-blue-500 text-white rounded-sm px-1.5 py-0.5 text-[10px] font-bold shadow-md opacity-0 group-hover:opacity-100 transition-opacity z-10"
                            >
                              Set Primary
                            </button>
                          )}
                        </div>
                      ))}
                      
                      <label 
                        className={`shrink-0 w-24 h-24 flex flex-col items-center justify-center border-2 border-dashed rounded-lg cursor-pointer transition-colors relative ${
                          uploadProgress.some(item => item.target === color)
                            ? 'opacity-80 pointer-events-none'
                            : ''
                        } ${
                          dragActiveColor === color 
                            ? 'border-primary bg-primary/10' 
                            : 'border-border hover:bg-muted/50'
                        }`}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (dragActiveColor !== color) setDragActiveColor(color);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragActiveColor(null);
                        }}
                        onDrop={async (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragActiveColor(null);

                          await handleProcessAndUploadImages(e, color, (urls) => {
                            setVariants(prev =>
                              prev.map(varItem =>
                                (varItem.color || 'Default Color') === color
                                  ? { ...varItem, images: [...(varItem.images || []), ...urls] }
                                  : varItem
                              )
                            );
                            toast.success(`Successfully added ${urls.length} image(s) to ${color}!`);
                          });
                        }}
                      >
                        {uploadProgress.some(item => item.target === color) ? (
                          <div className="flex flex-col items-center justify-center p-1 text-center">
                            <FaSpinner size={18} className="animate-spin text-primary mb-1" />
                            <span className="text-[10px] font-bold text-primary leading-tight">Uploading...</span>
                          </div>
                        ) : (
                          <>
                            <FaPlus size={24} className="text-muted-foreground" />
                            <span className="text-[10px] font-semibold text-muted-foreground mt-1 text-center leading-tight">Add<br/>Image</span>
                          </>
                        )}
                        <input 
                          type="file" 
                          accept="image/jpeg,image/png,image/webp,image/gif,image/*" 
                          multiple
                          disabled={uploadProgress.some(item => item.target === color)}
                          className="hidden" 
                          onChange={async (e) => {
                            await handleProcessAndUploadImages(e, color, (urls) => {
                              setVariants(prev =>
                                prev.map(varItem =>
                                  (varItem.color || 'Default Color') === color
                                    ? {
                                        ...varItem,
                                        images: [...(varItem.images || []), ...urls]
                                      }
                                    : varItem
                                )
                              )
                              toast.success(`Successfully added ${urls.length} image(s) to ${color}!`)
                            })
                            e.target.value = ''
                          }}
                        />
                      </label>
                    </div>
                  </div>
                )
              })}
            </div>
            
            {/* Trending Phone Spotlight Option */}
            <div className="mt-8 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5">
              <label className="flex items-start gap-3.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isTrending}
                  onChange={(e) => setIsTrending(e.target.checked)}
                  className="mt-1 size-4 rounded border-border text-primary focus:ring-primary cursor-pointer"
                />
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-foreground text-sm">
                      Feature this phone in Trending Phones?
                    </span>
                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-400 border border-amber-500/30">
                      Homepage Spotlight
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                    Check this option to display this mobile phone in the prominent &quot;Trending Phones&quot; section on the homepage. Leave unchecked for regular catalog listing.
                  </p>
                </div>
              </label>
            </div>

            <div className="mt-8 flex justify-between">
              <button onClick={() => setCurrentStep(4)} className="text-sm font-bold px-4 py-2 border border-border rounded-xl">Back</button>
              <button 
                disabled={loading} 
                onClick={handlePublish} 
                className="bg-primary text-primary-foreground font-bold px-8 py-2 rounded-xl flex items-center gap-2 hover:bg-primary/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <FaCircleQuestion size={18} /> {loading ? 'Publishing...' : 'Publish Product'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
