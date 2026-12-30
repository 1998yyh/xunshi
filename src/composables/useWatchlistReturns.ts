import { computed, shallowRef, watch, type Ref } from 'vue'
import { stockApi } from '../lib/api'
import { chinaToday } from '../lib/domain'
import { nextWatchlistCheck } from '../lib/intraday'
import { ApiError } from '../lib/http'
import { cacheReturnBatch, cachedReturn, canRetryReturn, returnKey } from '../lib/watchlist-return-cache'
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
  const scheduledCheck = shallowRef(0)
  const signature = computed(() => items.value.map(returnKey).join('|'))
  const failed = computed(() => [...returns.value.values()].some(canRetryReturn))

  watch([signature, () => session.revision], ([list], _, onCleanup) => {
    if (!list || !session.user) return
    let next = nextWatchlistCheck(Date.now())
    let timer: number | undefined
    function schedule() {
      window.clearTimeout(timer)
      if (document.hidden) return
      const now = Date.now()
      if (now >= next) {
        scheduledCheck.value = now
        next = nextWatchlistCheck(now)
      }
      timer = window.setTimeout(schedule, next - now)
    }
    document.addEventListener('visibilitychange', schedule)
    onCleanup(() => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', schedule)
    })
    schedule()
  }, { immediate: true })

  watch([signature, () => session.revision, retryKey, scheduledCheck], ([list, revision, retry, check], previous, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    const hits = new Map<string, WatchlistReturn>()
    const missing: WatchItem[] = []
    const retryFailed = retry > 0 && retry !== previous[2]
    const sameList = previous[0] === list && previous[1] === revision
    const refreshing = check > 0 && check !== previous[3] && sameList
    const today = chinaToday()
    if (session.user) {
      for (const item of items.value) {
        const last = sameList && (retryFailed || refreshing) ? returns.value.get(item.id) : undefined
        const settled = last && last.returnPercent !== null && last.adjustment === 'qfq' && !canRetryReturn(last)
          && (last.exitKind === 's_close' || last.exitPriceDate === today)
        const hit = settled ? last : cachedReturn(item, retryFailed || refreshing)
        if (hit) hits.set(item.id, hit)
        else {
          if (last && last.returnPercent !== null) hits.set(item.id, last)
          missing.push(item)
        }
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
        if (controller.signal.aborted || revision !== session.revision || signature.value !== list) return
        const matched = cacheReturnBatch(batch, fetched, startedAt)
        const next = new Map(returns.value)
        for (const item of batch) {
          const value = matched.get(item.id) ?? unavailableReturn(item)
          const last = next.get(item.id)
          next.set(item.id, last && last.returnPercent !== null && value.reason === '行情暂不可用'
            ? { ...last, dailyState: 'stale' } : value)
        }
        returns.value = next
      }
    }

    void Promise.all([worker(), worker()])
  }, { immediate: true })

  return { returns, failed, retry: () => { retryKey.value++ } }
}
