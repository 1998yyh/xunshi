<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { NButton } from 'naive-ui'
import { describeStockInterval, formatTime, quoteSourceLabel } from '../../lib/domain'
import type { StockPerformance, StockSectors, StockSignalStatus, WatchItem } from '../../types'

const props = defineProps<{
  status: StockSignalStatus
  sector?: StockSectors
  performance?: StockPerformance
  sectorsFailed: boolean
  performanceFailed: boolean
  authenticated: boolean
  watchItem?: WatchItem
  poolBusy: boolean
  refreshing: boolean
  loginRedirect: string
}>()

const emit = defineEmits<{
  refresh: []
  addWatchlist: []
  retrySectors: []
  retryPerformance: []
}>()

const conceptsExpanded = shallowRef(false)
watch(() => props.status.stock.code, () => { conceptsExpanded.value = false })

const summary = computed(() => describeStockInterval(props.status))

const canAddWatchlist = computed(() =>
  props.status.interval === 'B' && !!props.status.currentSignalDate && !props.watchItem,
)

const industriesText = computed(() => {
  if (!props.sector) return '加载中…'
  if (props.sector.status === 'unavailable') return '暂不可用'
  return props.sector.industries.map((item) => item.name).join(' / ') || '暂未提供'
})

const concepts = computed(() => props.sector?.concepts ?? [])
const visibleConcepts = computed(() => conceptsExpanded.value ? concepts.value : concepts.value.slice(0, 6))

function formatPercent(value: number) {
  return `${value > 0 ? '+' : ''}${(Object.is(value, -0) ? 0 : value).toFixed(2)}%`
}

function percentTone(value: number | null | undefined) {
  if (value === null || value === undefined || value === 0) return 'muted'
  return value > 0 ? 'return-up' : 'return-down'
}

const performanceLabel = computed(() => {
  if (!props.status.currentSignalDate) return '区间参考涨幅'
  if (props.status.interval === 'B') return `自 B 日（${props.status.currentSignalDate}）收盘至今`
  if (props.status.interval === 'S') return `自 S 日（${props.status.currentSignalDate}）收盘至今`
  return `自信号日（${props.status.currentSignalDate}）收盘至今`
})

const performanceSourceLabel = computed(() => {
  const perf = props.performance
  if (!perf || (perf.dayPercent === null && perf.sincePercent === null)) return ''
  return quoteSourceLabel(perf.source)
})

const quoteTime = computed(() =>
  props.performance?.quoteAsOf ? formatTime(props.performance.quoteAsOf) : '',
)
</script>

<template>
  <section class="panel status-panel">
    <div class="section-heading status-heading">
      <div class="stock-identity">
        <div class="stock-title-row">
          <h2 class="stock-title">
            {{ status.stock.name || '未命名股票' }}
          </h2>
          <span class="stock-code-pill mono">{{ status.stock.code }}</span>
          <span class="market-tag">{{ status.stock.market.toUpperCase() }}</span>
          <span
            v-if="watchItem"
            class="signal-badge"
            :class="watchItem.status === 'triggered' ? 's' : 'watching'"
          >
            {{ watchItem.status === 'triggered' ? `观察池 · S 已触发（${watchItem.triggeredSignalDate || '已确认'}）` : `已在观察池 · 入池 ${watchItem.entrySignalDate}` }}
          </span>
        </div>
        <p>数据读取时间 {{ formatTime(status.fetchedAt) }} · 信号来源：新浪财经</p>
      </div>

      <div class="status-actions">
        <NButton
          size="small"
          :disabled="refreshing"
          @click="emit('refresh')"
        >
          {{ refreshing ? '刷新中…' : '刷新信号' }}
        </NButton>
        <NButton
          v-if="authenticated && canAddWatchlist"
          type="primary"
          size="small"
          :disabled="poolBusy"
          @click="emit('addWatchlist')"
        >
          {{ poolBusy ? '处理中…' : '加入观察池' }}
        </NButton>
        <router-link
          v-else-if="!authenticated && canAddWatchlist"
          :to="{ path: '/login', query: { redirect: loginRedirect } }"
          class="button primary compact"
        >
          登录并加入观察池
        </router-link>
        <router-link
          v-else-if="watchItem"
          to="/watchlist"
          class="button secondary compact"
        >
          查看观察池 →
        </router-link>
      </div>
    </div>

    <div
      class="verdict-banner"
      :class="`tone-${summary.tone}`"
      role="region"
      aria-label="当前信号区间结论"
    >
      <div class="verdict-main">
        <span
          class="verdict-badge"
          :class="`tone-${summary.tone}`"
        >{{ summary.badge }}</span>
        <strong class="verdict-headline">{{ summary.headline }}</strong>
        <p class="verdict-detail">
          {{ summary.detail }}
        </p>
      </div>
      <div
        v-if="status.daysInInterval !== null"
        class="verdict-counter"
      >
        <span class="counter-label">{{ status.interval === 'S' ? '已 S 天数' : '当前区间持续' }}</span>
        <strong class="counter-value">{{ status.daysInInterval }}<small>天</small></strong>
        <span class="counter-note">自然日 · 含当日为 0 天</span>
      </div>
    </div>

    <div class="metrics-grid">
      <div class="metric-box">
        <span class="metric-label">最近 B 信号日</span>
        <strong class="metric-value mono">{{ status.latestBDate || '—' }}</strong>
        <small class="metric-sub">
          {{ status.interval === 'B' ? '当前正处于该 B 信号区间' : status.latestBDate ? '此前最近一次 B 信号' : '历史数据中暂无 B 信号' }}
        </small>
      </div>

      <div class="metric-box">
        <span class="metric-label">最近 S 信号日</span>
        <strong class="metric-value mono">{{ status.latestSDate || '—' }}</strong>
        <small class="metric-sub">
          {{ status.interval === 'S' ? '当前已进入 S 区间' : status.interval === 'B' ? (status.latestSDate ? '本轮 B 之后尚未出现 S' : '历史数据中尚未出现 S') : '以历史序列为准' }}
        </small>
      </div>

      <div class="metric-box">
        <span class="metric-label">{{ performanceLabel }}</span>
        <template v-if="status.currentSignalDate">
          <div class="perf-values">
            <strong
              v-if="performance?.sincePercent !== null && performance?.sincePercent !== undefined"
              class="metric-value"
              :class="percentTone(performance.sincePercent)"
            >{{ formatPercent(performance.sincePercent) }}</strong>
            <strong
              v-else
              class="metric-value muted-value"
            >{{ performance?.sinceReason === '基准日未收盘' ? '待收盘' : performance ? performance.sinceReason || '暂不可用' : '加载中…' }}</strong>
          </div>
          <small class="metric-sub perf-meta">
            <span v-if="performance?.dayPercent !== null && performance?.dayPercent !== undefined">
              信号日当日 <em :class="percentTone(performance.dayPercent)">{{ formatPercent(performance.dayPercent) }}</em>
            </span>
            <span v-else-if="performance">
              信号日当日 {{ performance.dayReason || '暂不可用' }}
            </span>
            <span v-if="performanceSourceLabel"> · {{ performanceSourceLabel }}</span>
            <span v-if="quoteTime"> · 截至 {{ quoteTime }}</span>
            <NButton
              v-if="performanceFailed"
              text
              class="text-button retry-inline"
              @click="emit('retryPerformance')"
            >
              重试涨幅
            </NButton>
          </small>
        </template>
        <template v-else>
          <strong class="metric-value muted-value">—</strong>
          <small class="metric-sub">暂无基准信号日期</small>
        </template>
      </div>
    </div>

    <div class="sector-bar">
      <div class="sector-row">
        <span class="sector-key">所属行业</span>
        <span class="sector-val">{{ industriesText }}</span>
        <NButton
          v-if="sectorsFailed"
          text
          class="text-button"
          @click="emit('retrySectors')"
        >
          重试板块查询
        </NButton>
      </div>
      <div class="sector-row">
        <span class="sector-key">主题概念</span>
        <span
          v-if="!sector"
          class="muted"
        >加载中…</span>
        <span
          v-else-if="sector.status === 'unavailable'"
          class="muted"
        >暂不可用</span>
        <div
          v-else-if="concepts.length"
          class="concept-list"
        >
          <span
            v-for="concept in visibleConcepts"
            :key="concept.code"
            class="concept-tag"
          >{{ concept.name }}</span>
          <NButton
            v-if="concepts.length > 6"
            text
            class="text-button"
            :aria-expanded="conceptsExpanded"
            @click="conceptsExpanded = !conceptsExpanded"
          >
            {{ conceptsExpanded ? '收起' : `+${concepts.length - 6}` }}
          </NButton>
        </div>
        <span
          v-else
          class="muted"
        >暂无主题概念</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.status-panel {
  margin-top: 22px;
}

.status-heading {
  border-bottom: 1px solid var(--line);
  flex-wrap: wrap;
}

.stock-identity {
  min-width: 0;
}

.stock-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.stock-title {
  font-size: 20px;
  font-weight: 650;
  color: var(--ink);
}

.stock-code-pill {
  font-size: 12px;
  color: var(--muted);
  padding: 2px 8px;
  border-radius: 5px;
  background: var(--subtle);
  border: 1px solid var(--line);
}

.status-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.verdict-banner {
  margin: 22px 25px 0;
  padding: 22px 24px;
  border-radius: 12px;
  border: 1px solid var(--line);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
}

.verdict-banner.tone-b {
  background: var(--accent-soft);
  border-color: var(--accent-border);
}

.verdict-banner.tone-s {
  background: #fbf5ed;
  border-color: #efe4d4;
}

.verdict-banner.tone-neutral {
  background: var(--subtle);
  border-color: var(--line);
}

.verdict-main {
  min-width: 0;
  flex: 1;
}

.verdict-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 6px;
}

.verdict-badge.tone-b {
  background: var(--accent);
  color: #fff;
}

.verdict-badge.tone-s {
  background: #b36849;
  color: #fff;
}

.verdict-badge.tone-neutral {
  background: #46536a;
  color: #fff;
}

.verdict-headline {
  display: block;
  margin-top: 12px;
  font-size: 24px;
  line-height: 1.35;
  font-weight: 650;
  color: var(--ink);
  letter-spacing: -0.4px;
}

.verdict-detail {
  margin-top: 8px;
  font-size: 12px;
  color: var(--muted);
  line-height: 1.7;
}

.verdict-counter {
  flex-shrink: 0;
  text-align: right;
  padding-left: 24px;
  border-left: 1px solid var(--line);
}

.counter-label {
  display: block;
  font-size: 11px;
  color: var(--muted);
}

.counter-value {
  display: block;
  margin: 6px 0 4px;
  font-size: 38px;
  line-height: 1.1;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
}

.tone-b .counter-value {
  color: var(--accent);
}

.tone-s .counter-value {
  color: #ac7646;
}

.counter-value small {
  font-size: 13px;
  font-weight: 500;
  margin-left: 4px;
  color: var(--muted);
}

.counter-note {
  font-size: 10px;
  color: var(--muted);
}

.metrics-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  padding: 20px 25px;
}

.metric-box {
  padding: 16px 18px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--subtle);
}

.metric-label {
  display: block;
  font-size: 11px;
  color: var(--muted);
}

.metric-value {
  display: block;
  margin: 10px 0 6px;
  font-size: 20px;
  font-weight: 600;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}

.muted-value {
  color: var(--muted);
  font-size: 16px;
}

.metric-sub {
  display: block;
  font-size: 11px;
  color: var(--muted);
  line-height: 1.65;
}

.perf-meta em {
  font-style: normal;
  font-weight: 600;
}

.return-up {
  color: var(--danger);
}

.return-down {
  color: var(--accent);
}

.retry-inline {
  margin-left: 6px;
}

.sector-bar {
  padding: 16px 25px 20px;
  border-top: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 12px;
}

.sector-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.sector-key {
  font-size: 11px;
  color: var(--muted);
  min-width: 56px;
  flex-shrink: 0;
}

.sector-val {
  color: var(--ink);
  font-weight: 500;
}

.concept-list {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}

.concept-tag {
  padding: 3px 8px;
  border-radius: 5px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 11px;
  line-height: 1.6;
}

@media (max-width: 800px) {
  .verdict-banner {
    margin: 16px 20px 0;
    padding: 18px;
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }

  .verdict-headline {
    font-size: 19px;
  }

  .verdict-counter {
    width: 100%;
    text-align: left;
    padding-left: 0;
    padding-top: 14px;
    border-left: 0;
    border-top: 1px solid var(--line);
  }

  .counter-value {
    font-size: 30px;
  }

  .metrics-grid {
    grid-template-columns: 1fr;
    padding: 16px 20px;
    gap: 12px;
  }

  .sector-bar {
    padding: 14px 20px 18px;
  }
}
</style>
