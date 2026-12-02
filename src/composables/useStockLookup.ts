import { onScopeDispose, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { stockApi } from '../lib/api'
import type { Stock, StockSignalStatus } from '../types'

const MAX_RECENT = 8
const SEARCH_DEBOUNCE_MS = 180

export function useStockLookup() {
  const route = useRoute()
  const router = useRouter()
  const query = shallowRef('')
  const suggestions = shallowRef<Stock[]>([])
  const searching = shallowRef(false)
  const searchError = shallowRef('')
  const status = shallowRef<StockSignalStatus | null>(null)
  const loading = shallowRef(false)
  const refreshing = shallowRef(false)
  const error = shallowRef('')
  const activeQuery = shallowRef('')
  const recentStocks = shallowRef<Stock[]>([])

  let searchRevision = 0
  let searchController: AbortController | null = null
  let searchTimer: ReturnType<typeof setTimeout> | undefined
  let lookupRevision = 0
  let lookupController: AbortController | null = null

  function cancelSearch() {
    clearTimeout(searchTimer)
    searchTimer = undefined
    searchRevision++
    searchController?.abort()
    searchController = null
    searching.value = false
  }

  function rememberStock(stock: Stock) {
    recentStocks.value = [stock, ...recentStocks.value.filter((item) => item.code !== stock.code)].slice(0, MAX_RECENT)
  }

  function setQuery(value: string) {
    query.value = value
    searchError.value = ''
    cancelSearch()
    const trimmed = value.trim()
    if (!trimmed) {
      suggestions.value = []
      return
    }
    const seq = ++searchRevision
    searching.value = true
    searchTimer = setTimeout(() => {
      const controller = new AbortController()
      searchController = controller
      void stockApi.searchStocks(trimmed, 15, controller.signal)
        .then((res) => {
          if (seq !== searchRevision || controller.signal.aborted) return
          suggestions.value = Array.isArray(res.items) ? res.items : []
        })
        .catch(() => {
          if (seq !== searchRevision || controller.signal.aborted) return
          suggestions.value = []
          searchError.value = '候选搜索暂不可用，可直接输入完整代码或名称查询'
        })
        .finally(() => {
          if (seq === searchRevision) searching.value = false
        })
    }, SEARCH_DEBOUNCE_MS)
  }

  async function lookup(target: string, options: { refresh?: boolean; syncUrl?: boolean } = {}) {
    const trimmed = target.trim()
    if (!trimmed) {
      error.value = '请输入股票名称或 6 位主板代码'
      return
    }
    const { refresh = false, syncUrl = true } = options
    cancelSearch()
    suggestions.value = []
    lookupController?.abort()
    const controller = new AbortController()
    lookupController = controller
    const seq = ++lookupRevision
    activeQuery.value = trimmed
    error.value = ''
    if (refresh && status.value) {
      refreshing.value = true
    } else {
      loading.value = true
      status.value = null
    }
    try {
      const data = await stockApi.stockStatus(trimmed, refresh, controller.signal)
      if (seq !== lookupRevision || controller.signal.aborted) return
      status.value = data
      query.value = data.stock.name || data.stock.code
      activeQuery.value = data.stock.code
      rememberStock(data.stock)
      if (syncUrl && route.query.code !== data.stock.code) {
        void router.replace({ query: { code: data.stock.code } })
      }
    } catch (e) {
      if (seq !== lookupRevision || controller.signal.aborted) return
      error.value = e instanceof Error ? e.message : '单股信号区间查询失败，请稍后重试'
    } finally {
      if (seq === lookupRevision) {
        loading.value = false
        refreshing.value = false
      }
    }
  }

  function selectStock(stock: Stock) {
    query.value = stock.name || stock.code
    void lookup(stock.code)
  }

  function submit() {
    const trimmed = query.value.trim()
    if (!trimmed) {
      error.value = '请输入股票名称或 6 位主板代码'
      return
    }
    void lookup(trimmed)
  }

  function refreshCurrent() {
    const code = status.value?.stock.code || activeQuery.value || query.value.trim()
    if (!code || loading.value || refreshing.value) return
    void lookup(code, { refresh: true })
  }

  function retry() {
    const target = activeQuery.value || query.value.trim()
    if (target) void lookup(target)
  }

  function clearSuggestions() {
    cancelSearch()
    suggestions.value = []
  }

  watch(
    () => [route.query.code, route.query.q],
    ([code, q]) => {
      const target = typeof code === 'string' && code.trim()
        ? code.trim()
        : typeof q === 'string' && q.trim()
          ? q.trim()
          : ''
      if (!target) return
      if (status.value?.stock.code === target || activeQuery.value === target) return
      query.value = target
      void lookup(target, { syncUrl: typeof code !== 'string' || !code.trim() })
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    cancelSearch()
    lookupRevision++
    lookupController?.abort()
  })

  return {
    query,
    suggestions,
    searching,
    searchError,
    status,
    loading,
    refreshing,
    error,
    recentStocks,
    setQuery,
    selectStock,
    submit,
    refreshCurrent,
    retry,
    clearSuggestions,
  }
}
