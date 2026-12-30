<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import { init, use, type ECharts } from 'echarts/core'
import { BarChart, LineChart } from 'echarts/charts'
import { GridComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { chartData, shanghaiTime } from '../../lib/intraday'
import type { IntradayQuote } from '../../types'
import { intradayOptions, plotLayout } from './intraday-options'

use([GridComponent, LineChart, BarChart, CanvasRenderer])
const props = defineProps<{ quote: IntradayQuote }>()
const surface = useTemplateRef<HTMLDivElement>('surface')
const dataset = computed(() => chartData(props.quote))
const selected = shallowRef<number | null>(null)
const last = computed(() => props.quote.points.length - 1)
const cursor = computed(() => Math.min(selected.value ?? last.value, last.value))
const point = computed(() => props.quote.points[cursor.value])
// 最后一个点可能用下一分钟标记，此处仅展示真实报价时间。
const time = computed(() => cursor.value === last.value
  ? (props.quote.asOf ? shanghaiTime(props.quote.asOf) : '末点')
  : point.value.time)
const average = computed(() => point.value.average?.toFixed(3) ?? '—')
const quantity = computed(() => point.value.volume.toLocaleString('zh-CN'))
const layout = shallowRef(plotLayout(600, 260, props.quote.prevClose))
const marker = computed(() => {
  if (selected.value === null) return null
  const { top, priceHeight, left, right } = layout.value
  const { labels, extent } = dataset.value
  const x = labels.indexOf(point.value.time) / (labels.length - 1)
  const y = top + (1 - (point.value.price - props.quote.prevClose) / extent) * priceHeight / 2
  return { left: `calc(${x * 100}% + ${left - x * (left + right)}px)`, top: `${y}px` }
})
let chart: ECharts | undefined
let observer: ResizeObserver | undefined

function render() {
  const root = surface.value
  if (!root?.clientWidth || !root.clientHeight) return
  if (!chart) chart = init(root, undefined, { renderer: 'canvas' })
  else if (chart.getWidth() !== root.clientWidth || chart.getHeight() !== root.clientHeight) chart.resize()
  layout.value = plotLayout(root.clientWidth, root.clientHeight, props.quote.prevClose)
  chart.setOption(intradayOptions(props.quote, dataset.value, layout.value), { notMerge: true })
}

function inspect(event: PointerEvent) {
  if (!surface.value) return
  const box = surface.value.getBoundingClientRect()
  const { left, right } = layout.value
  const { slots } = dataset.value
  const offset = (event.clientX - box.left - left) / (box.width - left - right)
  let column = Math.max(0, Math.min(slots.length - 1, Math.round(offset * (slots.length - 1))))
  while (column > 0 && slots[column] === undefined) column--
  selected.value = slots[column] ?? 0
}

function leave(event: PointerEvent) {
  // 触屏松手会立即触发 pointerleave。保留选点，点图外或滚动时再清空。
  if (event.pointerType !== 'touch') selected.value = null
}

function navigate(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft') selected.value = Math.max(0, cursor.value - 1)
  else if (event.key === 'ArrowRight') selected.value = Math.min(last.value, cursor.value + 1)
  else if (event.key === 'Home') selected.value = 0
  else if (event.key === 'End') selected.value = null
  else return
  event.stopPropagation()
  event.preventDefault()
}
onMounted(() => {
  observer = new ResizeObserver(render)
  observer.observe(surface.value!)
  render()
})
watch(() => props.quote, (value, previous) => {
  if (value.date !== previous.date) selected.value = null
  render()
}, { flush: 'post' })
onBeforeUnmount(() => {
  observer?.disconnect()
  chart?.dispose()
  chart = undefined
})
</script>

<template>
  <div class="readings">
    <b class="clock">{{ time }}</b>
    <span class="legend price">价格 <b>{{ point.price.toFixed(2) }}</b></span>
    <span class="legend mean">均价 <b>{{ average }}</b></span>
    <span>成交量 <b>{{ quantity }}</b> 手</span>
  </div>
  <div
    class="plot"
    tabindex="0"
    role="slider"
    aria-label="分时图，左右键查看各分钟行情"
    aria-valuemin="0"
    :aria-valuemax="last"
    :aria-valuenow="cursor"
    :aria-valuetext="time + ' 价格 ' + point.price + ' 均价 ' + average + ' 成交量 ' + quantity + ' 手'"
    @pointerdown="inspect"
    @pointermove="inspect"
    @pointerleave="leave"
    @pointercancel="selected = null"
    @blur="selected = null"
    @keydown="navigate"
  >
    <div
      ref="surface"
      class="surface"
      aria-hidden="true"
    />
    <template v-if="marker">
      <i
        class="vertical"
        :style="{ left: marker.left, top: layout.top + 'px', bottom: layout.bottom + 'px' }"
      />
      <i
        class="horizontal"
        :style="{ top: marker.top, left: layout.left + 'px', right: layout.right + 'px' }"
      />
      <i
        class="pin"
        :style="marker"
      />
    </template>
  </div>
</template>

<style scoped>
.readings { display: flex; flex-wrap: wrap; gap: 5px 18px; color: var(--muted); font-size: 12px; margin-bottom: 7px; }
.readings b { color: var(--ink); font-weight: 550; }
.clock { min-width: 54px; }
.legend::before { content: ''; display: inline-block; width: 13px; height: 2px; border-radius: 1px; margin: 0 5px 3px 0; }
.price::before { background: #2d61be; }
.mean::before { background: #bd7b1d; }
.plot { position: relative; height: 275px; touch-action: pan-y; cursor: crosshair; outline-offset: 3px; }
.plot:focus-visible { outline: 2px solid var(--focus); }
.surface { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.vertical, .horizontal, .pin { position: absolute; pointer-events: none; }
.vertical { border-left: 1px dashed #8394b0; }
.horizontal { border-top: 1px dashed #8394b0; }
.pin { width: 8px; height: 8px; transform: translate(-50%, -50%); border-radius: 50%; background: #2d61be; box-shadow: 0 0 0 2px #fff; }
@media (max-width: 540px) {
  .plot { height: 235px; }
  .readings { gap: 4px 10px; font-size: 11px; }
}
@media (max-width: 447px) {
  .readings { display: grid; grid-template-columns: auto auto; justify-content: space-between; }
  .readings > :nth-child(even) { text-align: right; }
}
</style>
