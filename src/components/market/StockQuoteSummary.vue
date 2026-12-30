<script setup lang="ts">
import type { IntradayQuote } from '../../types'
import { priceText, signed } from '../../lib/intraday'

defineProps<{ quote: IntradayQuote }>()
</script>

<template>
  <div class="summary">
    <div
      class="price"
      :class="{ up: quote.change > 0, down: quote.change < 0 }"
    >
      <strong>{{ priceText(quote.price) }}</strong>
      <span>{{ signed(quote.change) }} &nbsp; {{ signed(quote.changePercent) }}%</span>
    </div>
    <dl class="metrics">
      <div><dt>今开</dt><dd>{{ priceText(quote.open) }}</dd></div>
      <div><dt>最高</dt><dd>{{ priceText(quote.high) }}</dd></div>
      <div><dt>昨收</dt><dd>{{ priceText(quote.prevClose) }}</dd></div>
      <div><dt>最低</dt><dd>{{ priceText(quote.low) }}</dd></div>
    </dl>
  </div>
</template>

<style scoped>
.summary, .metrics > div { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.summary { padding: 12px 0 16px; border-bottom: 1px solid var(--line); }
.price { font-size: 14px; font-weight: 550; white-space: nowrap; }
.price strong { display: block; margin-bottom: 5px; font-size: 32px; line-height: 1.1; letter-spacing: -.8px; }
.up { color: #bd4146; }
.down { color: var(--accent); }
.metrics { display: grid; grid-template-columns: repeat(2, 1fr); gap: 9px 28px; font-size: 13px; margin: 0; }
.metrics dt { color: var(--muted); }
.metrics dd { margin: 0; font-weight: 550; }
@media (max-width: 540px) {
  .summary { align-items: stretch; flex-direction: column; gap: 10px; padding: 10px 0 12px; }
  .price { display: flex; align-items: baseline; gap: 13px; font-size: 13px; }
  .price strong { font-size: 27px; margin: 0; }
  .metrics { display: flex; justify-content: space-between; gap: 4px; font-size: 12px; }
  .metrics > div { display: block; }
  .metrics dt { margin-bottom: 3px; font-size: 11px; }
}
</style>
