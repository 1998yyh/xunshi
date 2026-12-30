<script setup lang="ts">
import { computed, defineAsyncComponent, h, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useAuth } from '../../composables/useAuth'
import { useStockIntraday } from '../../composables/useStockIntraday'
import { intervals, shanghaiTime } from '../../lib/intraday'
import type { Stock, WatchItem } from '../../types'
import StockQuoteSummary from './StockQuoteSummary.vue'

const StockIntradayChart = defineAsyncComponent({
  loader: () => import('./StockIntradayChart.vue'),
  loadingComponent: () => h('p', { class: 'chart-placeholder' }, '正在绘制分时图…'),
  errorComponent: () => h('p', { class: 'chart-placeholder' }, '图表资源加载失败，请刷新页面'),
  delay: 0,
  timeout: 15_000,
})

const props = defineProps<{
  rows: readonly (Stock | WatchItem)[]
  initialIndex: number
  signalDate?: string
}>()
const emit = defineEmits<{ close: [] }>()
const route = useRoute()
const auth = useAuth()
const dialog = useTemplateRef<HTMLDialogElement>('dialog')
// 打开时按当时的筛选和排序固定顺序，后台更新涨幅不改变正在查看的股票。
const rows = [...props.rows]
const index = shallowRef(props.initialIndex)
const stock = computed(() => rows[index.value])
const signal = computed(() => {
  const item = stock.value
  if (!('entrySignalDate' in item)) return { kind: 'B', date: props.signalDate }
  return item.status === 'triggered'
    ? { kind: 'S', date: item.triggeredSignalDate }
    : { kind: 'B', date: item.entrySignalDate }
})
const code = computed(() => stock.value.code)
const { quote, phase, interval, issue, message, loading, canRetry, retry } = useStockIntraday(code, auth.state.user?.id)

function step(direction: -1 | 1) {
  const next = index.value + direction
  if (rows[next]) index.value = next
}

function onKeydown(event: KeyboardEvent) {
  if (event.target instanceof HTMLSelectElement || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return
  if (event.key === 'ArrowLeft') step(-1)
  if (event.key === 'ArrowRight') step(1)
}

onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => dialog.value?.close())
watch(() => auth.state.revision, () => emit('close'), { flush: 'sync' })
</script>

<template>
  <dialog
    ref="dialog"
    class="intraday-dialog"
    aria-labelledby="stock-market-title"
    @cancel.prevent="emit('close')"
    @click.self="emit('close')"
    @keydown.stop="onKeydown"
  >
    <div class="sheet">
      <header class="dialog-top">
        <div class="ticker">
          <h2 id="stock-market-title">
            {{ stock.name || '未命名股票' }}
          </h2>
          <span class="ticker-code">{{ stock.market.toUpperCase() }} {{ stock.code }}</span>
          <span
            class="signal-badge"
            :class="signal.kind === 'S' ? 's' : 'b'"
          >
            {{ signal.kind }} 信号{{ signal.date ? ' · ' + signal.date : '' }}
          </span>
        </div>
        <button
          type="button"
          class="close"
          aria-label="关闭行情"
          @click="emit('close')"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 20 20"
            aria-hidden="true"
          ><path
            d="M4 4L16 16M16 4L4 16"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          /></svg>
        </button>
      </header>

      <section
        v-if="auth.state.user"
        class="market-body"
        aria-label="分时行情"
      >
        <StockQuoteSummary
          v-if="quote"
          :quote="quote"
        />
        <div class="chart-header">
          <h3>分时</h3>
          <span class="phase">{{ phase }}</span>
          <label class="refresh">
            刷新间隔
            <select
              v-model.number="interval"
              aria-label="分时图刷新间隔"
            >
              <option
                v-for="seconds in intervals"
                :key="seconds"
                :value="seconds"
              >{{ seconds }} 秒</option>
            </select>
          </label>
        </div>
        <p
          v-if="message"
          class="notice-line"
          role="status"
        >
          {{ message }}
          <button
            v-if="phase !== '交易中' && issue && issue !== 'blocked'"
            type="button"
            class="retry"
            :disabled="loading || !canRetry"
            @click="retry"
          >
            {{ canRetry ? '重试' : '稍后重试' }}
          </button>
        </p>
        <template v-if="quote">
          <StockIntradayChart
            :key="code"
            :quote="quote"
          />
          <p class="timestamp">
            东方财富 · {{ quote.date }}
            <span v-if="quote.asOf">行情时间 {{ shanghaiTime(quote.asOf) }}</span>
            <span v-else>行情时间未知</span>
          </p>
        </template>
        <div
          v-else
          class="empty-chart"
          role="status"
        >
          <span
            v-if="loading"
            class="spinner"
          />
          {{ loading ? '正在读取分时行情…' : '暂无可展示的分时数据' }}
        </div>
      </section>
      <section
        v-else
        class="guest"
      >
        <h3>登录后查看分时行情</h3>
        <p>也可以直接查看这只股票的 B/S 信号记录。</p>
        <router-link
          class="button primary compact"
          :to="{ path: '/login', query: { redirect: route.fullPath } }"
        >
          登录查看行情
        </router-link>
      </section>

      <footer class="dialog-footer">
        <div class="switcher">
          <button
            class="step"
            type="button"
            :disabled="index === 0"
            @click="step(-1)"
          >
            上一只
          </button>
          <span>{{ index + 1 }} / {{ rows.length }}</span>
          <button
            class="step"
            type="button"
            :disabled="index === rows.length - 1"
            @click="step(1)"
          >
            下一只
          </button>
        </div>
        <router-link
          class="lookup"
          :to="{ path: '/lookup', query: { code } }"
        >
          个股信号 →
        </router-link>
        <button
          type="button"
          class="button primary compact back"
          @click="emit('close')"
        >
          返回列表
        </button>
      </footer>
    </div>
  </dialog>
</template>

<style scoped>
:global(html:has(.intraday-dialog[open])) { overflow: hidden; }
.intraday-dialog {
  width: min(720px, calc(100% - 32px));
  max-width: none;
  max-height: calc(100dvh - 32px);
  border: 0;
  padding: 0;
  color: var(--ink);
  background: var(--surface);
  border-radius: 16px;
  box-shadow: 0 20px 80px #15274438;
  font-variant-numeric: tabular-nums;
  overscroll-behavior: contain;
}
.intraday-dialog::backdrop { background: rgb(18 32 57 / 38%); }
.sheet { padding: 0 24px; }
.dialog-top, .ticker, .dialog-footer, .switcher, .chart-header, .refresh, .timestamp {
  display: flex;
  align-items: center;
  gap: 10px;
}
.dialog-top, .dialog-footer { position: sticky; background: var(--surface); z-index: 1; }
.dialog-top { top: 0; justify-content: space-between; padding: 15px 0 3px; }
.ticker { flex-wrap: wrap; gap: 5px 10px; }
.ticker h2 { font-size: 19px; overflow-wrap: anywhere; }
.ticker-code, .phase, .refresh, .timestamp, .switcher span { color: var(--muted); font-size: 12px; }
.signal-badge { font-size: 11px; }
.close, .step, .refresh select { background: transparent; color: var(--accent); border: 1px solid var(--field-border); border-radius: 8px; }
.close { width: 34px; height: 34px; padding: 0; border: 0; display: grid; place-items: center; color: var(--muted); flex: none; }
.close:hover, .step:not(:disabled):hover { color: var(--accent-hover); background: var(--accent-soft); }
.dialog-footer { bottom: 0; padding: 13px 0 16px; border-top: 1px solid var(--line); gap: 16px; }
.switcher { margin-right: auto; }
.step { min-height: 35px; padding: 5px 12px; font-size: 12px; font-weight: 550; }
.step:disabled { opacity: .45; cursor: default; }
.lookup, .retry { color: var(--accent); font-size: 12px; font-weight: 550; }
.lookup:hover, .retry:hover { text-decoration: underline; }
.chart-header { padding: 12px 0; }
.chart-header h3 { font-size: 15px; }
.refresh { margin-left: auto; }
.refresh select { padding: 5px 8px; min-width: 78px; min-height: 32px; font-weight: 550; cursor: pointer; background: var(--subtle); }
.refresh select:focus-visible { outline: 2px solid var(--focus); }
.timestamp { font-size: 11px; padding: 5px 0 13px; justify-content: space-between; }
.notice-line { color: var(--danger); font-size: 12px; line-height: 1.6; margin-bottom: 8px; }
.retry { background: none; border: none; }
.guest, .empty-chart, :deep(.chart-placeholder) { text-align: center; padding: 50px 0; }
.guest p { margin: 10px 0 20px; color: var(--muted); font-size: 13px; }
.empty-chart, :deep(.chart-placeholder) { color: var(--muted); font-size: 13px; min-height: 265px; display: flex; align-items: center; justify-content: center; gap: 9px; }
@media (max-width: 540px) {
  .intraday-dialog { width: calc(100% - 16px); max-height: calc(100dvh - 20px); border-radius: 13px; }
  .sheet { padding: 0 15px; }
  .ticker { gap: 4px 7px; }
  .ticker h2 { font-size: 16px; }
  .ticker-code { font-size: 11px; }
  .signal-badge { font-size: 10px; padding: 4px 6px; }
  .dialog-top { padding: 9px 0 4px; }
  .dialog-footer { gap: 6px; padding: 10px 0 12px; }
  .back { display: none; }
  .switcher { gap: 7px; }
  .step, .close, .lookup { min-height: 40px; }
  .step { padding: 5px 9px; }
  .lookup { display: inline-flex; align-items: center; }
  .timestamp { font-size: 10px; }
  .refresh select { min-height: 36px; }
}
</style>
