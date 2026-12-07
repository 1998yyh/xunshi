import { computed, shallowRef, watch, type Ref } from 'vue'
import { stockApi } from '../lib/api'
import { session } from '../lib/session'
import type { WatchItem, WatchlistReturn } from '../types'

function itemSignature(item: WatchItem): string {
  return `${item.id}:${item.entrySignalDate}:${item.status}:${item.triggeredSignalDate ?? ''}`
}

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
  const signature = computed(() => items.value.map(itemSignature).join('|'))
  const failed = computed(() => [...returns.value.values()].some((item) => item.returnPercent === null && item.reason === '行情暂不可用'))

  watch(() => session.revision, () => {
    returns.value = new Map()
  })

  watch([signature, () => session.revision, retryKey], ([, revision], _previous, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    returns.value = new Map()
    if (!session.user) return
    const snapshot = [...items.value]
    if (!snapshot.length) return

    const itemMap = new Map(snapshot.map((item) => [item.id, item]))
    const ids = snapshot.map((item) => item.id)
    const batches = Array.from({ length: Math.ceil(ids.length / 10) }, (_, index) => ids.slice(index * 10, index * 10 + 10))

    async function worker() {
      while (batches.length && !controller.signal.aborted) {
        const batch = batches.shift()!
        let fetched: WatchlistReturn[] = []
        try {
          const data = await stockApi.watchlistReturns(batch, controller.signal)
          if (Array.isArray(data.items)) fetched = data.items
        } catch { /* 保留观察池列表，逐条标记行情暂不可用。 */ }
        if (controller.signal.aborted || revision !== session.revision) return
        const next = new Map(returns.value)
        for (const id of batch) {
          const target = itemMap.get(id)
          if (!target) continue
          next.set(id, fetched.find((row) => row.id === id) ?? unavailableReturn(target))
        }
        returns.value = next
      }
    }

    void Promise.all([worker(), worker()])
  }, { immediate: true })

  return { returns, failed, retry: () => { retryKey.value++ } }
}
