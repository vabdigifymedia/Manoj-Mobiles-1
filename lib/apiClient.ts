import axios, { AxiosInstance, InternalAxiosRequestConfig, AxiosResponse, AxiosError } from 'axios'
import Cookies from 'js-cookie'
import imageCompression from 'browser-image-compression'
import { normalizeImageFile } from './imageValidation'
import { isProductMutation, notifyProductCatalogChanged } from './productCatalogSync'
import {
  ApiResponse, PageResponse,
  StaffLoginRequestDTO, AuthResponseDTO, RefreshTokenRequestDTO,
  CategoryRequestDTO, CategoryResponseDTO,
  BrandRequestDTO, BrandResponseDTO,
  ProductRequestDTO, ProductResponseDTO, ProductListResponseDTO,
  ProductVariantRequestDTO, ProductVariantResponseDTO,
  ProductSpecificationRequestDTO,
  CreateHighlightRequestDTO, HighlightResponseDTO,
  CreateStaffRequestDTO, UserResponseDTO,
  OrderResponseDTO, DashboardStatsDTO,
  ProductFilterRequestDTO,
  SpecTemplateRequestDTO, SpecTemplateResponseDTO,
  ProductFeatureImage
} from './types'
import { API_BASE_URL } from './apiConfig'

// ===========================
// Axios Instance
// ===========================
const BASE_URL = API_BASE_URL

const axiosInstance: AxiosInstance = axios.create({
  baseURL: BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
})

// --- Request Interceptor: Attach Bearer Token ---
axiosInstance.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = Cookies.get('accessToken')
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// --- Response Interceptor: Auto Refresh Token on 401 ---
let isRefreshing = false
let failedQueue: { resolve: (value: unknown) => void; reject: (reason?: unknown) => void }[] = []

const processQueue = (error: AxiosError | null, token: string | null = null) => {
  failedQueue.forEach(prom => {
    if (error) prom.reject(error)
    else prom.resolve(token)
  })
  failedQueue = []
}

// Client-side in-flight deduplication + short-TTL memory cache for public GET endpoints
const CLIENT_READ_TTL_MS = 30_000
const clientReadCache = new Map<string, { value: Promise<AxiosResponse<any>>; expiresAt: number }>()

function cachedClientGet<T>(
  key: string,
  fetcher: () => Promise<AxiosResponse<T>>,
  ttlMs = CLIENT_READ_TTL_MS
): Promise<AxiosResponse<T>> {
  if (typeof window === 'undefined') return fetcher()
  const now = Date.now()
  const entry = clientReadCache.get(key)
  if (entry && entry.expiresAt > now) {
    return entry.value as Promise<AxiosResponse<T>>
  }
  const promise = fetcher().catch((err) => {
    clientReadCache.delete(key)
    throw err
  })
  clientReadCache.set(key, { value: promise, expiresAt: now + ttlMs })
  return promise
}

axiosInstance.interceptors.response.use(
  (response: AxiosResponse) => {
    const method = (response.config?.method || 'get').toLowerCase()
    if (method !== 'get' && method !== 'head' && method !== 'options') {
      clientReadCache.clear()
    }
    // Every successful product write (product, variant, highlight, image, status)
    // purges the cached storefront catalog so pages never serve stale products.
    if (isProductMutation(response.config?.url, response.config?.method)) {
      notifyProductCatalogChanged()
    }
    return response
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean }

    if ((error.response?.status === 401 || error.response?.status === 403) && !originalRequest._retry) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject })
        }).then(token => {
          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${token}`
          }
          return axiosInstance(originalRequest)
        }).catch(err => Promise.reject(err))
      }

      originalRequest._retry = true
      isRefreshing = true

      const refreshToken = Cookies.get('refreshToken')
      const userId = Cookies.get('userId')
      if (!refreshToken || !userId) {
        Cookies.remove('accessToken')
        Cookies.remove('refreshToken')
        Cookies.remove('userId')
        Cookies.remove('userName')
        Cookies.remove('userRole')
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('auth_session_expired'))
          if (window.location.pathname.startsWith('/admin')) {
            window.location.href = '/admin/login'
          }
        }
        return Promise.reject(error)
      }

      try {
        const { data } = await axios.post<ApiResponse<AuthResponseDTO>>(
          `${BASE_URL}/api/auth/refresh`,
          { refreshToken, userId } as RefreshTokenRequestDTO
        )
        const newToken = data.data.token
        Cookies.set('accessToken', newToken, { expires: 1 })
        Cookies.set('refreshToken', data.data.refreshToken, { expires: 7 })
        if (data.data.userId) Cookies.set('userId', data.data.userId, { expires: 7 })

        processQueue(null, newToken)
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${newToken}`
        }
        return axiosInstance(originalRequest)
      } catch (refreshError) {
        processQueue(refreshError as AxiosError, null)
        Cookies.remove('accessToken')
        Cookies.remove('refreshToken')
        Cookies.remove('userId')
        Cookies.remove('userName')
        Cookies.remove('userRole')
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('auth_session_expired'))
          if (window.location.pathname.startsWith('/admin')) {
            window.location.href = '/admin/login'
          }
        }
        return Promise.reject(refreshError)
      } finally {
        isRefreshing = false
      }
    }

    return Promise.reject(error)
  }
)

// ===========================
// API Client
// ===========================
export const apiClient = {
  // --- Auth ---
  login: (dto: StaffLoginRequestDTO) =>
    axiosInstance.post<ApiResponse<AuthResponseDTO>>('/api/auth/staff/login', dto),

  refreshToken: (dto: RefreshTokenRequestDTO) =>
    axiosInstance.post<ApiResponse<AuthResponseDTO>>('/api/auth/refresh', dto),

  // --- Categories ---
  getCategories: () =>
    cachedClientGet('categories', () =>
      axiosInstance.get<ApiResponse<CategoryResponseDTO[]>>('/api/public/categories')
    ),

  getCategoryById: (id: string) =>
    axiosInstance.get<ApiResponse<CategoryResponseDTO>>(`/api/public/categories/${id}`),

  createCategory: (dto: CategoryRequestDTO) =>
    axiosInstance.post<ApiResponse<CategoryResponseDTO>>('/api/categories', dto),

  updateCategory: (id: string, dto: CategoryRequestDTO) =>
    axiosInstance.put<ApiResponse<CategoryResponseDTO>>(`/api/categories/${id}`, dto),

  deleteCategory: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/categories/${id}`),

  // --- Brands ---
  getBrands: (page = 0, size = 50) =>
    cachedClientGet(`brands:${page}:${size}`, () =>
      axiosInstance.get<ApiResponse<PageResponse<BrandResponseDTO>>>(`/api/public/brands?page=${page}&size=${size}`)
    ),

  getBrandById: (id: string) =>
    axiosInstance.get<ApiResponse<BrandResponseDTO>>(`/api/public/brands/${id}`),

  createBrand: (dto: BrandRequestDTO) =>
    axiosInstance.post<ApiResponse<BrandResponseDTO>>('/api/brands', dto),

  updateBrand: (id: string, dto: BrandRequestDTO) =>
    axiosInstance.put<ApiResponse<BrandResponseDTO>>(`/api/brands/${id}`, dto),

  deleteBrand: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/brands/${id}`),

  // --- Products ---
  // NOTE: the public products endpoint accepts ONLY `page`, `size` and `sort`
  // (verified against the live API). The former `includeInactive` flag was
  // silently ignored by the backend, so it has been removed. Use
  // `lib/productCatalog.ts` (`fetchCatalogClient`) whenever the COMPLETE
  // catalog is required — a single `page=0&size=50` request only ever returns
  // the first (oldest) products.
  getProducts: (page = 0, size = 20, sort?: string) =>
    cachedClientGet(`products:${page}:${size}:${sort || ''}`, () =>
      axiosInstance.get<ApiResponse<PageResponse<ProductListResponseDTO>>>(
        `/api/public/products?page=${page}&size=${size}${sort ? `&sort=${encodeURIComponent(sort)}` : ''}`
      )
    ),

  getProductById: (id: string) =>
    axiosInstance.get<ApiResponse<ProductResponseDTO>>(`/api/public/products/${id}`),

  searchProducts: (q: string, page = 0, size = 20, sort?: string) =>
    axiosInstance.get<ApiResponse<PageResponse<ProductListResponseDTO>>>(
      `/api/public/products/search?q=${encodeURIComponent(q)}&page=${page}&size=${size}${sort ? `&sort=${encodeURIComponent(sort)}` : ''}`
    ),

  filterProducts: (dto: ProductFilterRequestDTO, page = 0, size = 20) =>
    axiosInstance.post<ApiResponse<PageResponse<ProductVariantResponseDTO>>>(`/api/public/products/filter?page=${page}&size=${size}`, dto),

  createProduct: (dto: ProductRequestDTO) =>
    axiosInstance.post<ApiResponse<ProductResponseDTO>>('/api/products', dto),

  updateProduct: (id: string, dto: ProductRequestDTO) =>
    axiosInstance.put<ApiResponse<ProductResponseDTO>>(`/api/products/${id}`, dto),

  deleteProduct: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/products/${id}`),

  updateProductStatus: (id: string, status: 'ACTIVE' | 'INACTIVE') =>
    axiosInstance.put<ApiResponse<void>>(`/api/products/${id}/status?status=${status}`),

  // --- Product Feature Images (hybrid serverless + client persistence) ---
  getProductFeatureImages: async (productId: string) => {
    try {
      const res = await fetch(`/product-feature-images/${productId}`, { cache: 'no-store' })
      if (!res.ok) {
        if (typeof window !== 'undefined') {
          const localData = localStorage.getItem(`pfi_${productId}`)
          if (localData) {
            try {
              const parsed = JSON.parse(localData)
              if (Array.isArray(parsed) && parsed.length > 0) {
                return { data: { success: true, data: parsed } } as any
              }
            } catch {}
          }
        }
        return { data: { success: false, data: [] } } as any
      }
      const json = await res.json()
      if (typeof window !== 'undefined') {
        if (Array.isArray(json?.data) && json.data.length > 0) {
          try {
            localStorage.setItem(`pfi_${productId}`, JSON.stringify(json.data))
          } catch {}
        } else {
          // If server returned empty, fallback to client-side cache
          const localData = localStorage.getItem(`pfi_${productId}`)
          if (localData) {
            try {
              const parsed = JSON.parse(localData)
              if (Array.isArray(parsed) && parsed.length > 0) {
                return { data: { success: true, data: parsed } } as any
              }
            } catch {}
          }
        }
      }
      return { data: json } as any
    } catch {
      if (typeof window !== 'undefined') {
        const localData = localStorage.getItem(`pfi_${productId}`)
        if (localData) {
          try {
            const parsed = JSON.parse(localData)
            if (Array.isArray(parsed) && parsed.length > 0) {
              return { data: { success: true, data: parsed } } as any
            }
          } catch {}
        }
      }
      return { data: { success: false, data: [] } } as any
    }
  },

  saveProductFeatureImages: async (productId: string, featureImages: ProductFeatureImage[]) => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`pfi_${productId}`, JSON.stringify(featureImages))
      } catch {}
    }
    try {
      const res = await fetch(`/product-feature-images/${productId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ featureImages }),
      })
      const json = await res.json()
      return { data: json } as any
    } catch {
      return { data: { success: false, data: featureImages } } as any
    }
  },

  // --- Variants ---
  createVariant: (dto: ProductVariantRequestDTO) =>
    axiosInstance.post<ApiResponse<ProductVariantResponseDTO>>('/api/products/variants', dto),

  updateVariant: (id: string, dto: ProductVariantRequestDTO) =>
    axiosInstance.put<ApiResponse<ProductVariantResponseDTO>>(`/api/products/variants/${id}`, dto),

  deleteVariant: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/products/variants/${id}`),

  addVariantImages: (variantId: string, imageUrls: string[]) =>
    axiosInstance.post<ApiResponse<void>>(`/api/products/variants/${variantId}/images`, imageUrls),

  addVariantSpecifications: (variantId: string, specs: ProductSpecificationRequestDTO[]) =>
    axiosInstance.post<ApiResponse<void>>(`/api/products/variants/${variantId}/specifications`, specs),

  // --- Highlights ---
  addHighlight: (productId: string, dto: CreateHighlightRequestDTO) =>
    axiosInstance.post<ApiResponse<HighlightResponseDTO>>(`/api/products/${productId}/highlights`, dto),

  updateHighlight: (highlightId: string, dto: Partial<CreateHighlightRequestDTO>) =>
    axiosInstance.put<ApiResponse<HighlightResponseDTO>>(`/api/products/highlights/${highlightId}`, dto),

  deleteHighlight: (highlightId: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/products/highlights/${highlightId}`),

  // --- Image Upload (Cloudinary) ---
  uploadImage: async (
  file: File,
  folder?: string,
  onProgress?: (progress: number) => void
) => {
    let fileToUpload = normalizeImageFile(file);
    // Compress images larger than 800KB
    if (fileToUpload.type.startsWith('image/') && fileToUpload.size > 800 * 1024) {
      try {
        fileToUpload = await imageCompression(fileToUpload, {
          maxSizeMB: 0.8,
          maxWidthOrHeight: 1920,
          useWebWorker: true,
          // Convert huge pngs to jpeg to save space (preserves transparency if possible but limits size)
          fileType: fileToUpload.type === 'image/png' && fileToUpload.size > 2 * 1024 * 1024 ? 'image/jpeg' : undefined
        });
      } catch (err) {
        console.error('Image compression failed', err);
      }
    }

    const formData = new FormData()
    formData.append('file', fileToUpload)
    const params = folder ? `?folder=${encodeURIComponent(folder)}` : ''
    return axiosInstance.post<ApiResponse<string>>(`/api/admin/upload${params}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (progressEvent: any) => {
        if (progressEvent.total && onProgress) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          onProgress(percent)
        }
      }
    })
  },

  uploadImageWithProgress: async (file: File, onProgress: (percent: number) => void, folder?: string) => {
    let fileToUpload = normalizeImageFile(file);
    // Compress images larger than 800KB
    if (fileToUpload.type.startsWith('image/') && fileToUpload.size > 800 * 1024) {
      try {
        fileToUpload = await imageCompression(fileToUpload, {
          maxSizeMB: 0.8,
          maxWidthOrHeight: 1920,
          useWebWorker: true,
          fileType: fileToUpload.type === 'image/png' && fileToUpload.size > 2 * 1024 * 1024 ? 'image/jpeg' : undefined
        });
      } catch (err) {
        console.error('Image compression failed', err);
      }
    }

    const formData = new FormData()
    formData.append('file', fileToUpload)
    const params = folder ? `?folder=${encodeURIComponent(folder)}` : ''
    return axiosInstance.post<ApiResponse<string>>(`/api/admin/upload${params}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (progressEvent: any) => {
        if (progressEvent.total) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total)
          onProgress(percent)
        }
      }
    })
  },

  deleteImage: (url: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/admin/upload?url=${encodeURIComponent(url)}`),

  // --- Users / Staff ---
  getUsers: (page = 0, size = 20) =>
    axiosInstance.get<ApiResponse<PageResponse<UserResponseDTO>>>(`/api/admin/users?page=${page}&size=${size}`),

  createStaff: (dto: CreateStaffRequestDTO) =>
    axiosInstance.post<ApiResponse<UserResponseDTO>>('/api/admin/users/create', dto),

  updateUser: (id: string, dto: CreateStaffRequestDTO) =>
    axiosInstance.put<ApiResponse<UserResponseDTO>>(`/api/admin/users/${id}`, dto),

  deleteUser: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/admin/users/${id}`),



  // --- Orders (Admin) ---
  getAdminOrders: (page = 0, size = 10) =>
    axiosInstance.get<ApiResponse<PageResponse<OrderResponseDTO>>>(`/api/admin/orders?page=${page}&size=${size}`),
  getAdminOrderById: (orderId: string) =>
    axiosInstance.get<ApiResponse<OrderResponseDTO>>(`/api/admin/orders/${orderId}`),
  getAdminOrderTracking: (orderId: string) =>
    axiosInstance.get<ApiResponse<import('./types').OrderTrackingSnapshotDTO>>(`/api/admin/orders/${orderId}/tracking`),
  getAdminOrderLiveLocation: (orderId: string) =>
    axiosInstance.get<ApiResponse<import('./types').LiveLocationDTO>>(`/api/admin/orders/${orderId}/live-location`),
  updateAdminOrderStatus: (orderId: string, dto: { status: string; remarks?: string }) =>
    axiosInstance.put<ApiResponse<OrderResponseDTO>>(`/api/admin/orders/${orderId}/status`, dto),
  syncAdminOrderRefund: (orderId: string) =>
    axiosInstance.post<ApiResponse<OrderResponseDTO>>(`/api/admin/orders/${orderId}/refund/sync`),
  retryAdminOrderRefund: (orderId: string, reason?: string) => {
    const query = reason?.trim() ? `?reason=${encodeURIComponent(reason.trim())}` : ''
    return axiosInstance.post<ApiResponse<OrderResponseDTO>>(`/api/admin/orders/${orderId}/refund/retry${query}`)
  },
  getAdminReturns: (page = 0, size = 20, status?: string) => {
    const query = new URLSearchParams({ page: String(page), size: String(size) })
    if (status && status !== 'ALL') query.set('status', status)
    return axiosInstance.get<
      ApiResponse<
        PageResponse<import('./types').ReturnRequestResponseDTO> |
        import('./types').ReturnRequestResponseDTO[]
      >
    >(`/api/admin/returns?${query.toString()}`)
  },
  updateAdminReturnStatus: (
    returnId: string,
    dto: { status: string; remarks?: string; reason?: string }
  ) =>
    axiosInstance.put<ApiResponse<import('./types').ReturnRequestResponseDTO>>(
      `/api/admin/returns/${returnId}/status`,
      dto
    ),
  assignAdminOrderPartner: (orderId: string, deliveryPartnerId: string) =>
    axiosInstance.post<ApiResponse<OrderResponseDTO>>(`/api/admin/orders/${orderId}/assign-partner`, { deliveryPartnerId }),
  autoDispatchAdminOrder: (orderId: string) =>
    axiosInstance.post<ApiResponse<import('./types').ShipmentResponseDTO>>(`/api/admin/orders/${orderId}/auto-dispatch`),
  assignAdminOrderAgent: (orderId: string, agentId: string) =>
    axiosInstance.post<ApiResponse<import('./types').ShipmentResponseDTO>>(`/api/admin/orders/${orderId}/assign-agent`, { agentId }),
  getAdminDeliveryAgents: (page = 0, size = 100) =>
    axiosInstance.get<ApiResponse<PageResponse<import('./types').DeliveryAgentResponseDTO>>>(`/api/admin/delivery-agents?page=${page}&size=${size}`),

  // --- Shiprocket Courier (Admin) ---
  getCourierServiceability: (deliveryPincode: string, cod = false, weight?: number) => {
    const query = new URLSearchParams({
      deliveryPincode: String(deliveryPincode),
      cod: String(cod),
    })
    if (weight != null && Number.isFinite(weight) && weight > 0) {
      query.set('weight', String(weight))
    }
    return axiosInstance.get<ApiResponse<import('./types').CourierServiceabilityResponseDTO>>(
      `/api/admin/orders/courier/serviceability?${query.toString()}`
    )
  },
  dispatchCourierOrder: (orderId: string, dto: import('./types').CourierDispatchRequestDTO = {}) =>
    axiosInstance.post<ApiResponse<import('./types').ShiprocketDispatchResponseDTO | OrderResponseDTO>>(
      `/api/admin/orders/${orderId}/courier/dispatch`,
      dto
    ),
  getCourierShippingLabel: (orderId: string) =>
    axiosInstance.post<ApiResponse<any>>(`/api/admin/orders/${orderId}/courier/label`),
  getAdminCourierTracking: (orderId: string) =>
    axiosInstance.get<ApiResponse<import('./types').CourierTrackingResponseDTO>>(`/api/admin/orders/${orderId}/courier/track`),

  // --- Dashboard ---
  getDashboardStats: () =>
    axiosInstance.get<ApiResponse<DashboardStatsDTO>>('/api/admin/analytics/dashboard'),

  // --- Cart ---
  getCart: () =>
    axiosInstance.get<ApiResponse<import('./types').CartResponseDTO>>('/api/user/cart'),

  addToCart: (dto: import('./types').AddToCartRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').CartResponseDTO>>('/api/user/cart/items', dto),

  updateCartItem: (itemId: string, qty: number) =>
    axiosInstance.put<ApiResponse<import('./types').CartResponseDTO>>(`/api/user/cart/items/${itemId}`, { qty }),

  updateCartItemProtectionPlan: (itemId: string, protectionPlanId: string | null) =>
    axiosInstance.patch<ApiResponse<import('./types').CartResponseDTO>>(
      `/api/user/cart/items/${itemId}/protection-plan`,
      { protectionPlanId }
    ),

  removeFromCart: (itemId: string) =>
    axiosInstance.delete<ApiResponse<import('./types').CartResponseDTO>>(`/api/user/cart/items/${itemId}`),

  clearCart: () =>
    axiosInstance.delete<ApiResponse<void>>('/api/user/cart/items'),

  // --- Customer Auth (Phone SMS OTP) ---
  sendOtp: (phone: string) =>
    axiosInstance.post<ApiResponse<string>>('/api/auth/send-otp', { phone }),

  loginWithOtp: (phone: string, otp: string) =>
    axiosInstance.post<ApiResponse<import('./types').AuthResponseDTO>>('/api/auth/login', { phone, otp }),

  customerRegister: (name: string, phone: string) =>
    axiosInstance.post<ApiResponse<import('./types').AuthResponseDTO>>('/api/auth/register', { name, phone }),

  // --- Customer Auth (Email OTP - Pine Labs Approval) ---
  checkEmail: (email: string) =>
    axiosInstance.post<ApiResponse<boolean>>('/api/auth/check-email', { email }),

  sendEmailOtp: (email: string) =>
    axiosInstance.post<ApiResponse<string>>('/api/auth/send-email-otp', { email }),

  loginWithEmailOtp: (email: string, otp: string) =>
    axiosInstance.post<ApiResponse<import('./types').AuthResponseDTO>>('/api/auth/login-email-otp', { email, otp }),

  registerWithEmailOtp: (dto: { name: string; email: string; phone: string; otp: string }) =>
    axiosInstance.post<ApiResponse<import('./types').AuthResponseDTO>>('/api/auth/register-email-otp', dto),

  customerLogout: (userId: string, refreshToken: string) =>
    axiosInstance.post<ApiResponse<void>>('/api/auth/logout', { userId, refreshToken }),

  // --- Profile ---
  getUserProfile: () =>
    axiosInstance.get<ApiResponse<import('./types').UserProfileResponseDTO>>('/api/users/profile'),

  updateUserProfile: (dto: import('./types').UpdateProfileRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').UserProfileResponseDTO>>('/api/users/profile', dto),

  // --- Addresses ---
  getUserAddresses: (page = 0, size = 10) =>
    axiosInstance.get<ApiResponse<PageResponse<import('./types').AddressResponseDTO>>>(`/api/user/addresses?page=${page}&size=${size}`),

  createAddress: (dto: import('./types').AddressRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').AddressResponseDTO>>('/api/user/addresses', dto),

  updateAddress: (id: string, dto: import('./types').AddressRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').AddressResponseDTO>>(`/api/user/addresses/${id}`, dto),

  deleteAddress: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/user/addresses/${id}`),

  // --- Delivery Options (Public & Customer) ---
  getPublicDeliveryOptions: (params: { pincode: string; lat?: number; lng?: number; cartTotal?: number }) => {
    const query = new URLSearchParams({ pincode: params.pincode })
    if (params.lat != null) query.set('lat', String(params.lat))
    if (params.lng != null) query.set('lng', String(params.lng))
    if (params.cartTotal != null) query.set('cartTotal', String(params.cartTotal))
    return axiosInstance.get<ApiResponse<import('./types').DeliveryOptionsResponseDTO>>(
      `/api/public/delivery/options?${query.toString()}`
    )
  },

  getUserDeliveryOptions: (addressId: string, cartTotal?: number) => {
    const query = new URLSearchParams({ addressId })
    if (cartTotal != null) query.set('cartTotal', String(cartTotal))
    return axiosInstance.get<ApiResponse<import('./types').DeliveryOptionsResponseDTO>>(
      `/api/user/orders/delivery-options?${query.toString()}`
    )
  },

  // --- Orders (Customer) ---
  getUserOrders: (page = 0, size = 10) =>
    axiosInstance.get<ApiResponse<PageResponse<import('./types').OrderResponseDTO>>>(`/api/user/orders?page=${page}&size=${size}`),

  getOrderById: (orderId: string) =>
    axiosInstance.get<ApiResponse<import('./types').OrderResponseDTO>>(`/api/user/orders/${orderId}`),

  getOrderTracking: (orderId: string) =>
    axiosInstance.get<ApiResponse<import('./types').OrderTrackingSnapshotDTO>>(`/api/user/orders/${orderId}/tracking`),

  getUserCourierTracking: (orderId: string) =>
    axiosInstance.get<ApiResponse<import('./types').CourierTrackingResponseDTO>>(`/api/user/orders/${orderId}/courier-tracking`),

  getOrderLiveLocation: (orderId: string) =>
    axiosInstance.get<ApiResponse<import('./types').LiveLocationDTO>>(`/api/user/orders/${orderId}/live-location`),

  placeOrder: (dto: import('./types').PlaceOrderRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').OrderResponseDTO>>('/api/user/orders', dto),

  verifyPayment: (orderId: string) =>
    axiosInstance.post<ApiResponse<import('./types').OrderResponseDTO>>(`/api/user/orders/${orderId}/verify-payment`),

  retryPayment: (orderId: string, returnUrl?: string) => {
    const query = returnUrl ? `?returnUrl=${encodeURIComponent(returnUrl)}` : ''
    return axiosInstance.post<ApiResponse<import('./types').OrderResponseDTO>>(
      `/api/user/orders/${orderId}/retry-payment${query}`
    )
  },

  cancelOrder: (orderId: string, reason: string) =>
    axiosInstance.post<ApiResponse<import('./types').OrderResponseDTO>>(`/api/user/orders/${orderId}/cancel`, { reason }),

  trackOrder: (orderId: string) =>
    axiosInstance.get<ApiResponse<import('./types').LocationResponseDTO>>(`/api/user/orders/${orderId}/track`),

  // --- Returns (Customer) ---
  createUserReturn: (dto: import('./types').CreateReturnRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').ReturnRequestResponseDTO>>('/api/user/returns', dto),

  getUserReturns: (page = 0, size = 20) =>
    axiosInstance.get<
      ApiResponse<
        PageResponse<import('./types').ReturnRequestResponseDTO> |
        import('./types').ReturnRequestResponseDTO[]
      >
    >(`/api/user/returns?page=${page}&size=${size}`),

  getUserReturnById: (returnId: string) =>
    axiosInstance.get<ApiResponse<import('./types').ReturnRequestResponseDTO>>(`/api/user/returns/${returnId}`),

  // --- Delivery Agent APIs ---
  getAgentShipments: (page = 0, size = 20) =>
    axiosInstance.get<ApiResponse<PageResponse<import('./types').ShipmentResponseDTO>>>(`/api/agent/shipments?page=${page}&size=${size}`),

  updateAgentAvailability: (isAvailable: boolean) =>
    axiosInstance.put<ApiResponse<import('./types').DeliveryAgentResponseDTO>>('/api/agent/availability', { isAvailable }),

  sendAgentHeartbeat: (dto: import('./types').AgentHeartbeatRequestDTO) =>
    axiosInstance.post<ApiResponse<void>>('/api/agent/heartbeat', dto),

  sendAgentLocation: (dto: import('./types').AgentLocationRequestDTO) =>
    axiosInstance.post<ApiResponse<void>>('/api/agent/location', dto),

  updateAgentShipmentStatus: (shipmentId: string, status: 'OUT_FOR_DELIVERY' | 'DELIVERED') =>
    axiosInstance.put<ApiResponse<import('./types').ShipmentResponseDTO>>(
      `/api/agent/shipments/${shipmentId}/status?status=${encodeURIComponent(status)}`
    ),

  pushDeliveryLiveLocation: (
    orderId: string,
    dto: { lat: number; lng: number; heading?: number; speedKmh?: number }
  ) =>
    axiosInstance.post<ApiResponse<void>>(`/api/delivery/orders/${orderId}/live-location`, dto),

  // --- Wishlist ---
  getWishlist: (page = 0, size = 20) =>
    axiosInstance.get<ApiResponse<PageResponse<import('./types').WishlistItemDTO>>>(`/api/user/wishlist?page=${page}&size=${size}`),

  addToWishlist: (variantId: string) =>
    axiosInstance.post<ApiResponse<import('./types').WishlistItemDTO>>(`/api/user/wishlist/${variantId}`),

  removeFromWishlist: (variantId: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/user/wishlist/${variantId}`),

  moveWishlistToCart: (variantId: string) =>
    axiosInstance.post<ApiResponse<void>>(`/api/user/wishlist/${variantId}/move-to-cart`),

  // --- Compare ---
  getCompareList: () =>
    axiosInstance.get<ApiResponse<import('./types').CompareItemDTO[]>>('/api/user/compare'),

  addToCompareList: (variantId: string) =>
    axiosInstance.post<ApiResponse<import('./types').CompareItemDTO>>(`/api/user/compare/${variantId}`),

  removeFromCompareList: (variantId: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/user/compare/${variantId}`),

  clearCompareList: () =>
    axiosInstance.delete<ApiResponse<void>>('/api/user/compare'),

  // --- Coupons ---
  getActiveCoupons: () =>
    axiosInstance.get<ApiResponse<import('./types').ActiveCouponResponseDTO[]>>('/api/user/coupons/active'),

  applyCoupon: (code: string, cartTotal: number) =>
    axiosInstance.post<ApiResponse<import('./types').ApplyCouponResponseDTO>>('/api/user/coupons/apply', { code, cartTotal }),

  // --- Pincode ---
  checkPincode: (pincode: string) =>
    axiosInstance.get<ApiResponse<import('./types').PincodeCheckResponseDTO>>(`/api/public/pincode/check/${pincode}`),

  // --- Reels ---
  getPublicReels: () =>
    axiosInstance.get<ApiResponse<import('./types').InstagramReelResponseDTO[]>>('/api/public/reels'),

  getAdminReels: () =>
    axiosInstance.get<ApiResponse<import('./types').InstagramReelResponseDTO[]>>('/api/reels'),

  createReel: (dto: import('./types').InstagramReelRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').InstagramReelResponseDTO>>('/api/reels', dto),

  updateReel: (id: string, dto: import('./types').InstagramReelRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').InstagramReelResponseDTO>>(`/api/reels/${id}`, dto),

  deleteReel: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/reels/${id}`),

  // --- Reviews ---
  getProductReviews: (productId: string, page = 0, size = 10) =>
    axiosInstance.get<ApiResponse<PageResponse<import('./types').ReviewResponseDTO>>>(`/api/public/products/${productId}/reviews?page=${page}&size=${size}`),

  getRatingSummary: (productId: string) =>
    axiosInstance.get<ApiResponse<import('./types').RatingSummaryDTO>>(`/api/public/products/${productId}/ratings-summary`),

  createReview: (dto: import('./types').CreateReviewRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').ReviewResponseDTO>>('/api/user/reviews', dto),

  // --- Banners ---
  getPublicBanners: (type?: import('./types').BannerType) =>
    axiosInstance.get<ApiResponse<import('./types').BannerResponseDTO[]>>(`/api/public/banners${type ? `?type=${type}` : ''}`),

  getAdminBanners: () =>
    axiosInstance.get<ApiResponse<import('./types').BannerResponseDTO[]>>('/api/admin/banners'),

  createBanner: (dto: import('./types').BannerRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').BannerResponseDTO>>('/api/admin/banners', dto),

  updateBanner: (id: string, dto: import('./types').BannerRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').BannerResponseDTO>>(`/api/admin/banners/${id}`, dto),

  deleteBanner: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/admin/banners/${id}`),

  updateBannerStatus: (id: string, active: boolean) =>
    axiosInstance.put<ApiResponse<void>>(`/api/admin/banners/${id}/status?active=${active}`),

  reorderBanners: (dto: import('./types').ReorderRequestDTO) =>
    axiosInstance.put<ApiResponse<void>>('/api/admin/banners/reorder', dto),

  // --- Homepage Layout & Section Position Manager ---
  getHomepageLayout: async (): Promise<{ success: boolean; data: import('./homepageLayoutTypes').HomepageSectionConfig[]; message?: string }> => {
    try {
      const token = Cookies.get('accessToken')
      const headers: Record<string, string> = {}
      if (token) {
        headers.Authorization = `Bearer ${token}`
      }
      const res = await fetch('/api/admin/homepage-layout', { cache: 'no-store', headers })
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: Failed to fetch layout`)
      }
      return await res.json()
    } catch (err: any) {
      console.error('getHomepageLayout error:', err)
      return { success: false, data: [] }
    }
  },

  saveHomepageLayout: async (sections: import('./homepageLayoutTypes').HomepageSectionConfig[]): Promise<{ success: boolean; data?: any; message?: string }> => {
    const token = Cookies.get('accessToken')
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
    const res = await fetch('/api/admin/homepage-layout', {
      method: 'POST',
      headers,
      body: JSON.stringify({ sections }),
    })
    const json = await res.json()
    if (!res.ok || !json.success) {
      throw new Error(json.message || `HTTP ${res.status}: Failed to publish homepage layout`)
    }
    return json
  },

  getPublicHomepageLayout: async (): Promise<{ success: boolean; data: import('./homepageLayoutTypes').HomepageSectionConfig[]; message?: string }> => {
    try {
      const res = await fetch('/api/public/homepage-layout', { cache: 'no-store' })
      return await res.json()
    } catch {
      return { success: false, data: [] }
    }
  },

  // --- Store Settings ---
  getPublicStoreSettings: () =>
    cachedClientGet('public-settings', () =>
      axiosInstance.get<ApiResponse<import('./types').StoreSettingResponseDTO>>('/api/public/settings')
    ),

  getAdminStoreSettings: () =>
    axiosInstance.get<ApiResponse<import('./types').StoreSettingResponseDTO>>('/api/admin/settings'),

  updateAdminStoreSettings: (dto: import('./types').StoreSettingRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').StoreSettingResponseDTO>>('/api/admin/settings', dto),

  // --- Common Feature Images (reusable marketing images stored locally) ---
  getPublicFeatureImages: async () => {
    try {
      const res = await fetch('/feature-images', { cache: 'no-store' })
      const json = await res.json()
      return { data: json } as any
    } catch {
      return { data: { success: false, data: [] } } as any
    }
  },
  getAdminCommonFeatureImages: async () => {
    try {
      const res = await fetch('/feature-images-admin', { cache: 'no-store' })
      const json = await res.json()
      return { data: json } as any
    } catch {
      return { data: { success: false, data: [] } } as any
    }
  },
  saveAdminCommonFeatureImages: async (items: import('./commonFeatureImages').CommonFeatureImage[]) => {
    try {
      const res = await fetch('/feature-images-admin', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(items),
      })
      const json = await res.json()
      return { data: json } as any
    } catch {
      return { data: { success: false } } as any
    }
  },

  // --- FAQs ---
  getPublicFaqs: () =>
    axiosInstance.get<ApiResponse<import('./types').FaqResponseDTO[]>>('/api/public/faqs'),

  getAdminFaqs: () =>
    axiosInstance.get<ApiResponse<import('./types').FaqResponseDTO[]>>('/api/admin/faqs'),

  createFaq: (dto: import('./types').FaqRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').FaqResponseDTO>>('/api/admin/faqs', dto),

  updateFaq: (id: string, dto: import('./types').FaqRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').FaqResponseDTO>>(`/api/admin/faqs/${id}`, dto),

  deleteFaq: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/admin/faqs/${id}`),

  updateFaqStatus: (id: string, active: boolean) =>
    axiosInstance.put<ApiResponse<void>>(`/api/admin/faqs/${id}/status?active=${active}`),

  reorderFaqs: (dto: import('./types').ReorderRequestDTO) =>
    axiosInstance.put<ApiResponse<void>>('/api/admin/faqs/reorder', dto),

  // --- Spec Templates ---
  getSpecTemplates: () =>
    axiosInstance.get<ApiResponse<SpecTemplateResponseDTO[]>>('/api/admin/spec-templates'),

  getSpecTemplateByCategoryId: (categoryId: string) =>
    axiosInstance.get<ApiResponse<SpecTemplateResponseDTO>>(`/api/admin/spec-templates/category/${categoryId}`),

  saveSpecTemplate: (dto: SpecTemplateRequestDTO) =>
    axiosInstance.post<ApiResponse<SpecTemplateResponseDTO>>('/api/admin/spec-templates', dto),

  deleteSpecTemplate: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/admin/spec-templates/${id}`),

  // --- Variant Templates & Category Configs ---
  getVariantTemplates: async () => {
    try {
      const res = await fetch('/api/variant-templates', { cache: 'no-store' })
      return await res.json() as { success: boolean; data: (import('./variantTemplates').VariantTemplate & { usageCount?: number; categoryIds?: string[] })[] }
    } catch {
      return { success: false, data: [] }
    }
  },

  getVariantTemplateById: async (id: string) => {
    try {
      const res = await fetch(`/api/variant-templates/${id}`, { cache: 'no-store' })
      return await res.json() as { success: boolean; data?: import('./variantTemplates').VariantTemplate; message?: string }
    } catch {
      return { success: false, message: 'Network error' }
    }
  },

  saveVariantTemplate: async (template: Partial<import('./variantTemplates').VariantTemplate>) => {
    try {
      const res = await fetch('/api/variant-templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(template)
      })
      return await res.json() as { success: boolean; data?: import('./variantTemplates').VariantTemplate; message?: string }
    } catch {
      return { success: false, message: 'Network error' }
    }
  },

  deleteVariantTemplate: async (id: string) => {
    try {
      const res = await fetch(`/api/variant-templates/${id}`, {
        method: 'DELETE'
      })
      return await res.json() as { success: boolean; message?: string }
    } catch {
      return { success: false, message: 'Network error' }
    }
  },

  getCategoryConfigs: async () => {
    try {
      const res = await fetch('/api/category-configs', { cache: 'no-store' })
      return await res.json() as { success: boolean; data: Record<string, import('./variantTemplates').CategoryProductConfig> }
    } catch {
      return { success: false, data: {} }
    }
  },

  saveCategoryConfig: async (config: import('./variantTemplates').CategoryProductConfig) => {
    try {
      const res = await fetch('/api/category-configs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config)
      })
      return await res.json() as { success: boolean; data?: import('./variantTemplates').CategoryProductConfig; message?: string }
    } catch {
      return { success: false, message: 'Network error' }
    }
  },

  getProductVariantAttributes: async (productId: string) => {
    try {
      const res = await fetch(`/api/variant-attributes/${productId}`, { cache: 'no-store' })
      return await res.json() as { success: boolean; data: Record<string, Record<string, any>> }
    } catch {
      return { success: false, data: {} }
    }
  },

  saveProductVariantAttributes: async (productId: string, attributesMap: Record<string, Record<string, any>>) => {
    try {
      const res = await fetch(`/api/variant-attributes/${productId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(attributesMap)
      })
      return await res.json() as { success: boolean; data?: any; message?: string }
    } catch {
      return { success: false, message: 'Network error' }
    }
  },

  // --- Brand Categories ---
  getBrandCategories: async () => {
    try {
      const res = await fetch('/api/brand-categories', { cache: 'no-store' })
      return await res.json() as { success: boolean; data: Record<string, string[]> }
    } catch {
      return { success: false, data: {} }
    }
  },

  saveBrandCategories: async (brandId: string, categoryIds: string[]) => {
    try {
      const res = await fetch('/api/brand-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brandId, categoryIds })
      })
      return await res.json() as { success: boolean; data?: any; message?: string }
    } catch {
      return { success: false, message: 'Network error' }
    }
  },

  // --- Spec Importer ---
  importSpecsFromUrl: async (url: string) => {
    // Calling local Next.js API route directly
    const res = await fetch('/api/import-specs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    })
    return res.json() as Promise<{
      success: boolean
      count?: number
      message?: string
      data?: { specGroup: string; specKey: string; specValue: string }[]
    }>
  },

  importSpecsFromImage: async (payload: { image?: string; images?: string[]; text?: string }) => {
    const res = await fetch('/api/import-specs-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    return res.json() as Promise<{
      success: boolean
      count?: number
      message?: string
      data?: { specGroup: string; specKey: string; specValue: string }[]
    }>
  },

  // --- Bulk Enquiry ---
  submitBulkEnquiry: (dto: import('./types').SubmitBulkEnquiryRequestDTO) =>
    axiosInstance.post<ApiResponse<void>>('/api/public/bulk-enquiry', dto),

  getBulkEnquiries: (page = 0, size = 20, status?: string) =>
    axiosInstance.get<ApiResponse<PageResponse<import('./types').BulkEnquiryResponseDTO>>>(
      `/api/admin/bulk-enquiry?page=${page}&size=${size}${status ? `&status=${status}` : ''}`
    ),

  updateBulkEnquiryStatus: (id: string, status: string) =>
    axiosInstance.put<ApiResponse<void>>(`/api/admin/bulk-enquiry/${id}/status`, { status }),

  // --- Admin Locations ---
  getAdminCities: (page = 0, size = 100) =>
    axiosInstance.get<ApiResponse<PageResponse<import('./types').CityResponseDTO>>>(`/api/admin/cities?page=${page}&size=${size}`),
  createAdminCity: (dto: import('./types').CreateCityRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').CityResponseDTO>>('/api/admin/cities', dto),
  updateAdminCity: (id: string, dto: import('./types').UpdateCityRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').CityResponseDTO>>(`/api/admin/cities/${id}`, dto),
  deleteAdminCity: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/admin/cities/${id}`),

  getAdminPincodes: (cityId?: string, page = 0, size = 100) =>
    axiosInstance.get<ApiResponse<PageResponse<import('./types').PincodeResponseDTO>>>(`/api/admin/pincodes?page=${page}&size=${size}${cityId ? `&cityId=${cityId}` : ''}`),
  createAdminPincode: (dto: import('./types').CreatePincodeRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').PincodeResponseDTO>>('/api/admin/pincodes', dto),
  updateAdminPincode: (id: string, dto: import('./types').UpdatePincodeRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').PincodeResponseDTO>>(`/api/admin/pincodes/${id}`, dto),
  deleteAdminPincode: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/admin/pincodes/${id}`),

  // --- Admin Delivery Partners ---
  getAdminDeliveryPartners: (search = '', page = 0, size = 100) =>
    axiosInstance.get<ApiResponse<PageResponse<import('./types').DeliveryPartnerResponseDTO>>>(
      `/api/admin/delivery-partners?page=${page}&size=${size}${search ? `&search=${search}` : ''}`
    ),
  getActiveDeliveryPartners: () =>
    axiosInstance.get<ApiResponse<import('./types').DeliveryPartnerResponseDTO[]>>('/api/admin/delivery-partners/active'),
  createAdminDeliveryPartner: (dto: import('./types').CreateDeliveryPartnerRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').DeliveryPartnerResponseDTO>>('/api/admin/delivery-partners', dto),
  updateAdminDeliveryPartner: (id: string, dto: import('./types').UpdateDeliveryPartnerRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').DeliveryPartnerResponseDTO>>(`/api/admin/delivery-partners/${id}`, dto),
  toggleAdminDeliveryPartnerStatus: (id: string) =>
    axiosInstance.patch<ApiResponse<import('./types').DeliveryPartnerResponseDTO>>(`/api/admin/delivery-partners/${id}/toggle-status`),
  deleteAdminDeliveryPartner: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/admin/delivery-partners/${id}`),

  // --- Bank Cards & Per-Product Card Discounts ---
  getAdminBankCards: () =>
    axiosInstance.get<ApiResponse<import('./types').BankCardResponseDTO[]>>('/api/admin/bank-cards'),

  createAdminBankCard: (dto: import('./types').CreateBankCardRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').BankCardResponseDTO>>('/api/admin/bank-cards', dto),

  updateAdminBankCard: (id: string, dto: import('./types').UpdateBankCardRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').BankCardResponseDTO>>(`/api/admin/bank-cards/${id}`, dto),

  toggleAdminBankCardStatus: (id: string) =>
    axiosInstance.patch<ApiResponse<import('./types').BankCardResponseDTO>>(`/api/admin/bank-cards/${id}/toggle-status`),

  deleteAdminBankCard: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/admin/bank-cards/${id}`),

  getPublicBankCards: () =>
    axiosInstance.get<ApiResponse<import('./types').BankCardResponseDTO[]>>('/api/public/bank-cards'),

  getCartBankOffers: (items: import('./types').CartBankOfferItemInput[]) =>
    axiosInstance.post<ApiResponse<import('./types').CartBankOfferOptionDTO[]>>('/api/public/bank-cards/cart-offers', { items }),

  saveProductCardDiscounts: (
    productId: string,
    cardDiscounts: import('./types').ProductCardDiscountInputDTO[]
  ) =>
    axiosInstance.put<ApiResponse<import('./types').ProductCardDiscountDTO[]>>(
      `/api/products/${productId}/card-discounts`,
      { cardDiscounts }
    ),

  // --- Backend Sequential Invoices & Tax Settings ---
  generateAdminOrderInvoice: (orderId: string) =>
    axiosInstance.post<ApiResponse<import('./types').BackendOrderInvoiceDTO>>(
      `/api/admin/orders/${encodeURIComponent(orderId)}/invoice/generate`
    ),

  getAdminOrderInvoice: (orderId: string) =>
    axiosInstance.get<ApiResponse<import('./types').BackendOrderInvoiceDTO>>(
      `/api/admin/orders/${encodeURIComponent(orderId)}/invoice`
    ),

  getCustomerOrderInvoice: (orderId: string) =>
    axiosInstance.get<ApiResponse<import('./types').BackendOrderInvoiceDTO>>(
      `/api/user/orders/${encodeURIComponent(orderId)}/invoice`
    ),

  getAdminInvoiceSettings: () =>
    axiosInstance.get<ApiResponse<import('./types').InvoiceSettingsDTO>>('/api/admin/invoice-settings'),

  updateAdminInvoiceSettings: (dto: Partial<import('./types').InvoiceSettingsDTO>) =>
    axiosInstance.put<ApiResponse<import('./types').InvoiceSettingsDTO>>('/api/admin/invoice-settings', dto),

  // --- Onsitego Protection Plans & Extended Warranty ---
  getAdminProtectionPlans: () =>
    axiosInstance.get<ApiResponse<import('./types').ProtectionPlanResponseDTO[]>>('/api/admin/protection-plans'),

  createAdminProtectionPlan: (dto: import('./types').CreateProtectionPlanRequestDTO) =>
    axiosInstance.post<ApiResponse<import('./types').ProtectionPlanResponseDTO>>('/api/admin/protection-plans', dto),

  updateAdminProtectionPlan: (id: string, dto: import('./types').UpdateProtectionPlanRequestDTO) =>
    axiosInstance.put<ApiResponse<import('./types').ProtectionPlanResponseDTO>>(`/api/admin/protection-plans/${id}`, dto),

  toggleAdminProtectionPlanStatus: (id: string) =>
    axiosInstance.patch<ApiResponse<import('./types').ProtectionPlanResponseDTO>>(`/api/admin/protection-plans/${id}/toggle-status`),

  deleteAdminProtectionPlan: (id: string) =>
    axiosInstance.delete<ApiResponse<void>>(`/api/admin/protection-plans/${id}`),

  saveProductProtectionPlans: (
    productId: string,
    protectionPlans: import('./types').ProductProtectionPlanInputDTO[]
  ) =>
    axiosInstance.put<ApiResponse<import('./types').ProductProtectionPlanDTO[]>>(
      `/api/products/${productId}/protection-plans`,
      { protectionPlans }
    ),

  updateAdminOrderItemProtectionStatus: (
    orderId: string,
    itemId: string,
    dto: {
      protectionActivationStatus: import('./types').ProtectionActivationStatus
      protectionPolicyNumber?: string | null
    }
  ) =>
    axiosInstance.patch<ApiResponse<import('./types').OrderResponseDTO>>(
      `/api/admin/orders/${encodeURIComponent(orderId)}/items/${encodeURIComponent(itemId)}/protection-status`,
      dto
    ),
}

// ===========================
// Helpers
// ===========================
export const formatINR = (value: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value)

// ===========================
// Server-side fetch helper for SSR pages (no auth needed, public endpoints only)
// ===========================
export async function serverFetch<T>(
  path: string,
  options?: { revalidate?: number; tags?: string[]; noStore?: boolean }
): Promise<T | null> {
  // Server-side fetch needs a full URL (no browser origin available)
  const serverUrl = API_BASE_URL
  try {
    // `noStore` is used for catalog data so a newly published product is visible
    // on the very next request; product details use a short revalidate + tag.
    const normalizedPath = path.startsWith('/') ? path : `/${path}`
    const fetchOptions: any = options?.noStore
      ? { cache: 'no-store' }
      : { next: { revalidate: options?.revalidate ?? 30, tags: options?.tags } }
    const res = await fetch(`${serverUrl}${normalizedPath}`, fetchOptions)
    if (!res.ok) return null
    const json = await res.json()
    return json.data as T
  } catch {
    return null
  }
}

export { axiosInstance }

