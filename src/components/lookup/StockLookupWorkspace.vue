<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { NButton } from 'naive-ui'
import { useAuth } from '../../composables/useAuth'
import { useWatchlist } from '../../composables/useWatchlist'
import { useStockLookup } from '../../composables/useStockLookup'
import { useStockSectors } from '../../composables/useStockSectors'
import { useStockPerformance } from '../../composables/useStockPerformance'
import { useRegisterAssistantStocks } from '../../composables/useAssistantContext'
import { chinaToday, describeStockInterval, validDate } from '../../lib/domain'
import type { AssistantStockContext } from '../../types'
import PageHeader from '../ui/PageHeader.vue'
import EmptyState from '../ui/EmptyState.vue'
import StockSearchBar from './StockSearchBar.vue'
import StockStatusHero from './StockStatusHero.vue'
import StockSignalTimeline from './StockSignalTimeline.vue'

const route = useRoute()
const auth = useAuth()
const pool = useWatchlist()
const {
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
} = useStockLookup()

const targetRows = computed(() => (status.value ? [status.value.stock] : []))
const performanceRows = computed(() => (status.value?.currentSignalDate ? [status.value.stock] : []))
const performanceDate = computed(() => status.value?.currentSignalDate ?? '')

const { sectors, failed: sectorsFailed, retry: retrySectors } = useStockSectors(targetRows)
const { performance, failed: performanceFailed, retry: retryPerformance } = useStockPerformance(performanceRows, performanceDate)

const currentSector = computed(() => (status.value ? sectors.value.get(status.value.stock.code) : undefined))
const currentPerformance = computed(() => (status.value ? performance.value.get(status.value.stock.code) : undefined))
const watchItem = computed(() => {
  if (!auth.state.user || !status.value) return undefined
  return pool.state.items.find((item) => item.code === status.value!.stock.code)
})

const lookupAutoStock = computed<AssistantStockContext | null>(() => {
  if (!status.value) return null
  const currentToday = chinaToday()
  const safeDate = validDate(status.value.asOfDate, currentToday) ? status.value.asOfDate : currentToday
  const summary = describeStockInterval(status.value)
  return {
    code: status.value.stock.code,
    name: status.value.stock.name,
    date: safeDate,
    signalDate: status.value.latestBDate,
    statusLabel: `${summary.badge}（${summary.headline}）`,
    sourcePage: 'lookup',
  }
})

const lookupCandidates = computed<AssistantStockContext[]>(() => {
  const currentToday = chinaToday()
  const items: AssistantStockContext[] = []
  if (lookupAutoStock.value) items.push(lookupAutoStock.value)
  for (const stock of recentStocks.value) {
    items.push({
      code: stock.code,
      name: stock.name,
      date: currentToday,
      sourcePage: 'lookup',
    })
  }
  return items
})

useRegisterAssistantStocks({
  autoStock: lookupAutoStock,
  candidates: lookupCandidates,
})

const loginRedirect = computed(() =>
  status.value ? `/lookup?code=${encodeURIComponent(status.value.stock.code)}` : route.fullPath,
)

async function addWatchlist() {
  if (!status.value || !status.value.currentSignalDate || status.value.interval !== 'B') return
  await pool.add([status.value.stock], status.value.currentSignalDate)
}
</script>

<template>
  <PageHeader
    eyebrow="STOCK INTERVAL LOOKUP"
    title="查清区间，把握节奏。"
    description="按股票名称或代码查询当前处于 B 区间（尚未出现 S）还是已进入 S 区间及持续天数。"
  >
    <router-link
      to="/signals"
      class="button secondary"
    >
      返回信号筛选
    </router-link>
  </PageHeader>

  <StockSearchBar
    :query="query"
    :suggestions="suggestions"
    :searching="searching"
    :search-error="searchError"
    :busy="loading || refreshing"
    :recent-stocks="recentStocks"
    @update:query="setQuery"
    @select="selectStock"
    @submit="submit"
    @clear-suggestions="clearSuggestions"
  />

  <div
    v-if="error"
    class="notice error"
    role="alert"
  >
    {{ error }}
    <NButton
      text
      class="text-button"
      @click="retry"
    >
      重新查询
    </NButton>
  </div>

  <div
    v-if="pool.state.error && auth.state.user"
    class="notice error"
    role="alert"
  >
    {{ pool.state.error }}
    <NButton
      text
      class="text-button"
      @click="pool.load"
    >
      重试观察池查询
    </NButton>
  </div>

  <div
    v-if="pool.state.message"
    class="notice success"
    role="status"
  >
    {{ pool.state.message }}
  </div>

  <section
    v-if="loading"
    class="panel lookup-loading-panel"
  >
    <div
      class="loading-state"
      role="status"
    >
      <span class="spinner" />正在读取股票历史信号并计算区间状态…
    </div>
  </section>

  <template v-else-if="status">
    <StockStatusHero
      :status="status"
      :sector="currentSector"
      :performance="currentPerformance"
      :sectors-failed="sectorsFailed"
      :performance-failed="performanceFailed"
      :authenticated="!!auth.state.user"
      :watch-item="watchItem"
      :pool-busy="pool.state.busy"
      :refreshing="refreshing"
      :login-redirect="loginRedirect"
      @refresh="refreshCurrent"
      @add-watchlist="addWatchlist"
      @retry-sectors="retrySectors"
      @retry-performance="retryPerformance"
    />

    <StockSignalTimeline
      :events="status.recentEvents"
      :total-events="status.totalEvents"
      :first-event-date="status.firstEventDate"
      :as-of-date="status.asOfDate"
    />
  </template>

  <section
    v-else-if="!error"
    class="panel lookup-empty-panel"
  >
    <EmptyState
      title="输入股票名称或代码开始查询"
      description="支持模糊搜索名称（如“茅台”“浦发”）或 6 位沪深主板代码（如 600519、000001），即时判断当前处于 B 区间还是已 S 多少天。"
    />
  </section>
</template>

<style scoped>
.lookup-loading-panel,
.lookup-empty-panel {
  margin-top: 22px;
}
</style>
