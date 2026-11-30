'use client'

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { apiClient } from '@/lib/apiClient'
import type { StoreSettingResponseDTO } from '@/lib/types'

interface AdminSettingsContextType {
  adminSettings: StoreSettingResponseDTO | null
  hyperlocalEnabled: boolean
  loadingSettings: boolean
  refreshAdminSettings: () => Promise<void>
}

const AdminSettingsContext = createContext<AdminSettingsContextType>({
  adminSettings: null,
  hyperlocalEnabled: false,
  loadingSettings: true,
  refreshAdminSettings: async () => {},
})

export function AdminSettingsProvider({
  enabled,
  children,
}: {
  enabled: boolean
  children: React.ReactNode
}) {
  const [adminSettings, setAdminSettings] = useState<StoreSettingResponseDTO | null>(null)
  const [loadingSettings, setLoadingSettings] = useState(true)

  const refreshAdminSettings = useCallback(async () => {
    if (!enabled) {
      setLoadingSettings(false)
      return
    }
    try {
      const res = await apiClient.getAdminStoreSettings()
      if (res.data?.data) {
        setAdminSettings(res.data.data)
      }
    } catch {
      // Fall back to safe defaults (hyperlocalEnabled = false)
    } finally {
      setLoadingSettings(false)
    }
  }, [enabled])

  useEffect(() => {
    refreshAdminSettings()
  }, [refreshAdminSettings])

  return (
    <AdminSettingsContext.Provider
      value={{
        adminSettings,
        hyperlocalEnabled: adminSettings?.hyperlocalEnabled === true,
        loadingSettings,
        refreshAdminSettings,
      }}
    >
      {children}
    </AdminSettingsContext.Provider>
  )
}

export function useAdminSettings() {
  return useContext(AdminSettingsContext)
}
