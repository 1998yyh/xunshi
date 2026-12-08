import { computed, shallowRef, watch, type Ref } from 'vue'
import { stockApi } from '../lib/api'
import { ApiError } from '../lib/http'
import { cacheReturnBatch, cachedReturn, returnKey } from '../lib/watchlist-return-cache'
import { session } from '../lib/session'
import type { WatchItem, WatchlistReturn } from '../types'

function unavailableReturn(item: WatchItem): WatchlistReturn {
  return {
    id: item.id,
    code: item.code,
    entrySignalDate: item.entrySignalDate,
    entryPriceDate: null,
    entryOpenPrice: null,
    exitPriceDate: null,
    exitClosePrice: null,
    exitKind: null,
    returnPercent: null,
    reason: '行情暂不可用',
    source: 'eastmoney',
    adjustment: 'qfq',
    fetchedAt: new Date().toISOString(),
  }
}

export function useWatchlistReturns(items: Ref<readonly WatchItem[]>) {
  const returns = shallowRef<ReadonlyMap<string, WatchlistReturn>>(new Map())
  const retryKey = shallowRef(0)
  const signature = computed(() => items.value.map(returnKey).join('|'))
  const failed = computed(() => [...returns.value.values()].some((item) => item.returnPercent === null && item.reason === '行情暂不可用'))

  watch([signature, () => session.revision, retryKey], ([, revision, retry], previous, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    const hits = new Map<string, WatchlistReturn>()
    const missing: WatchItem[] = []
    const retryFailed = retry > 0 && retry !== previous[2]
    if (session.user) {
      for (const item of items.value) {
        const hit = cachedReturn(item, retryFailed)
        if (hit) hits.set(item.id, hit)
        else missing.push(item)
      }
    }
    returns.value = hits
    if (!missing.length) return
    const batches = Array.from({ length: Math.ceil(missing.length / 10) }, (_, index) => missing.slice(index * 10, index * 10 + 10))

    async function worker() {
      while (batches.length && !controller.signal.aborted) {
        const batch = batches.shift()!
        const startedAt = Date.now()
        let fetched: WatchlistReturn[] = []
        try {
          const data = await stockApi.watchlistReturns(batch.map(item => item.id), controller.signal)
          if (Array.isArray(data.items)) fetched = data.items
        } catch (error) {
          // 刷新可中断旧文档的网络请求。仅缓存服务端确认的暂时失败。
          if (error instanceof ApiError && (error.status >= 500 || error.status === 429)) {
            fetched = batch.map(unavailableReturn)
          }
        }
        if (controller.signal.aborted || revision !== session.revision) return
        const matched = cacheReturnBatch(batch, fetched, startedAt)
        const next = new Map(returns.value)
        for (const item of batch) next.set(item.id, matched.get(item.id) ?? unavailableReturn(item))
        returns.value = next
      }
    }

    void Promise.all([worker(), worker()])
  }, { immediate: true })

  return { returns, failed, retry: () => { retryKey.value++ } }
}
