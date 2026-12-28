import { onScopeDispose, readonly, shallowRef, watch, type ComputedRef } from 'vue'
import { session } from '../lib/session'
import type { AssistantStockContext } from '../types'

const autoStock = shallowRef<AssistantStockContext | null>(null)
const candidates = shallowRef<AssistantStockContext[]>([])
let activeOwner: symbol | null = null

function dedupeStocks(items: readonly AssistantStockContext[]): AssistantStockContext[] {
  const seen = new Set<string>()
  const result: AssistantStockContext[] = []
  for (const item of items) {
    if (!/^\d{6}$/.test(item.code) || seen.has(item.code)) continue
    seen.add(item.code)
    result.push(item)
    if (result.length >= 100) break
  }
  return result
}

watch(() => session.revision, () => {
  autoStock.value = null
  candidates.value = []
})

export function useAssistantContext() {
  return {
    autoStock: readonly(autoStock),
    candidates: readonly(candidates),
  }
}

export function useRegisterAssistantStocks(source: {
  autoStock: ComputedRef<AssistantStockContext | null>
  candidates: ComputedRef<AssistantStockContext[]>
}) {
  const owner = Symbol('assistant-stock-context')
  activeOwner = owner

  watch(
    [source.autoStock, source.candidates],
    ([nextAuto, nextCandidates]) => {
      if (activeOwner !== owner) return
      autoStock.value = nextAuto && /^\d{6}$/.test(nextAuto.code) ? nextAuto : null
      candidates.value = dedupeStocks(nextCandidates)
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    if (activeOwner === owner) {
      activeOwner = null
      autoStock.value = null
      candidates.value = []
    }
  })
}
