<script setup lang="ts">
import { computed } from 'vue'
import { quoteSourceLabel } from '../../lib/domain'
import type { WatchlistReturn } from '../../types'

const props = defineProps<{ value?: WatchlistReturn }>()

function formatPercent(value: number): string {
  const normalized = Object.is(value, -0) ? 0 : value
  return `${normalized > 0 ? '+' : ''}${normalized.toFixed(2)}%`
}

function shortDate(date: string): string {
  return date.length >= 10 ? date.slice(5) : date
}

const toneClass = computed(() => {
  const pct = props.value?.returnPercent
  if (pct === null || pct === undefined || pct === 0) return 'muted'
  return pct > 0 ? 'return-up' : 'return-down'
})

const basisText = computed(() => {
  const item = props.value
  if (!item || item.returnPercent === null || !item.entryPriceDate || !item.exitPriceDate) return ''
  const exitLabel = item.exitKind === 's_close' ? 'S收' : '收'
  return `${shortDate(item.entryPriceDate)} 开 → ${shortDate(item.exitPriceDate)} ${exitLabel}`
})

const sourceLabel = computed(() => {
  const item = props.value
  if (!item || item.returnPercent === null) return ''
  const source = quoteSourceLabel(item.source)
  return item.adjustment === 'none' ? `${source} · 未复权` : source
})

const sourceNote = computed(() => {
  if (!sourceLabel.value) return ''
  const item = props.value
  if (item?.dailyState === 'stale') return `${sourceLabel.value} · 更新延迟`
  if (item?.dailyState === 'cached' && item.adjustment === 'qfq') return `${sourceLabel.value} · 已缓存`
  return sourceLabel.value
})

const detailTitle = computed(() => {
  const item = props.value
  if (!item) return ''
  if (item.dailyState === 'incomplete') return '缺少可核对的连续日线，补齐后再计算涨幅'
  if (item.returnPercent === null) return ''
  const sourceText = item.adjustment === 'qfq' && sourceLabel.value ? `${sourceLabel.value}前复权` : sourceLabel.value
  const entryText = item.entryPriceDate && item.entryOpenPrice !== null ? `${item.entryPriceDate} 开盘 ${item.entryOpenPrice}` : ''
  const exitText = item.exitPriceDate && item.exitClosePrice !== null ? `${item.exitPriceDate} 收盘 ${item.exitClosePrice}` : ''
  const note = item.dailyState === 'stale' ? '最新收盘价暂缺，显示上次可核对的涨幅' : ''
  return [entryText, exitText, sourceText, note].filter(Boolean).join(' · ')
})
</script>

<template>
  <td
    class="return-cell"
    :title="detailTitle || undefined"
  >
    <small class="return-label">距 B 点涨幅</small>
    <span
      v-if="value?.returnPercent !== null && value?.returnPercent !== undefined"
      :class="toneClass"
    >{{ formatPercent(value.returnPercent) }}</span>
    <span
      v-else
      class="return-missing"
    >{{ value ? value.reason || '暂不可用' : '加载中…' }}</span>
    <small
      v-if="basisText"
      class="return-meta"
    >{{ basisText }}</small>
    <small
      v-if="sourceNote"
      class="return-source"
    >{{ sourceNote }}</small>
  </td>
</template>

<style scoped>
.return-cell {
  min-width: 132px;
  font-variant-numeric: tabular-nums;
}

.return-label { display: none; }

.return-up {
  color: var(--danger);
}

.return-down {
  color: var(--accent);
}

.return-missing {
  color: var(--muted);
  font-size: 11px;
}

.return-meta,
.return-source {
  display: block;
  color: var(--muted);
  font-size: 9px;
  margin-top: 4px;
}

@media (max-width: 800px) {
  .return-cell {
    grid-area: performance;
    min-width: 0;
    text-align: right;
    overflow-wrap: anywhere;
  }

  .return-label {
    display: block;
    color: var(--muted);
    font-size: 11px;
  }

  .return-cell > span { display: block; font-size: 21px; font-weight: 600; line-height: 1.3; }
  .return-cell .return-missing { margin-top: 3px; font-size: 14px; font-weight: 500; }
  .return-meta,
  .return-source {
    margin-top: 1px;
    font-size: 11px;
    line-height: 1.4;
  }
}
</style>
