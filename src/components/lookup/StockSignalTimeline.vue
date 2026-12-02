<script setup lang="ts">
import { signalLabel } from '../../lib/domain'
import type { StockSignalEvent } from '../../types'
import EmptyState from '../ui/EmptyState.vue'

defineProps<{
  events: readonly StockSignalEvent[]
  totalEvents: number
  firstEventDate: string | null
  asOfDate: string
}>()

function badgeClass(signal: StockSignalEvent['signal']) {
  if (signal === 'B') return 'b'
  if (signal === 'S') return 's'
  return 'watching'
}

function eventDescription(event: StockSignalEvent, index: number) {
  const prefix = index === 0 ? '最新信号 · ' : ''
  if (event.signal === 'B') return `${prefix}进入 B 区间（信号值 1）`
  if (event.signal === 'S') return `${prefix}触发 S 信号，进入 S 区间（信号值 0）`
  return `${prefix}数据源返回非标准多空信号（原始值 ${event.value}）`
}
</script>

<template>
  <section class="panel timeline-panel">
    <div class="section-heading results-heading">
      <div>
        <h2>
          近期信号记录
          <span class="count-badge">{{ events.length }}</span>
        </h2>
        <p>
          {{
            firstEventDate
              ? `数据源历史起自 ${firstEventDate}，截至 ${asOfDate} 共 ${totalEvents} 条事件；按时间倒序展示最近 ${events.length} 条`
              : `截至 ${asOfDate} 暂无历史信号事件`
          }}
        </p>
      </div>
    </div>

    <div
      v-if="events.length"
      class="table-scroll timeline-scroll"
    >
      <table class="data-table">
        <thead>
          <tr>
            <th>信号日期</th>
            <th>信号类型</th>
            <th>区间说明</th>
            <th class="align-right">
              距上一信号间隔
            </th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(event, index) in events"
            :key="`${event.date}-${event.value}`"
            :class="{ 'latest-row': index === 0 }"
          >
            <td
              class="mono date-cell"
              data-label="信号日期"
            >
              {{ event.date }}
            </td>
            <td data-label="信号类型">
              <span
                class="signal-badge"
                :class="badgeClass(event.signal)"
              >{{ signalLabel(event.signal, event.value) }}</span>
            </td>
            <td
              class="desc-cell"
              data-label="区间说明"
            >
              {{ eventDescription(event, index) }}
            </td>
            <td
              class="align-right mono"
              data-label="距上一信号间隔"
            >
              {{ event.spanDays !== null ? `${event.spanDays} 天` : '起始记录' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <EmptyState
      v-else
      title="暂无历史信号记录"
      description="新浪财经未返回该股票截至当前日期的 B/S 历史信号。"
    />

    <div class="table-note">
      天数均按上海时区自然日计算（非交易日计数）。历史覆盖范围以新浪财经实际返回为准。
    </div>
  </section>
</template>

<style scoped>
.timeline-panel {
  margin-top: 22px;
}

.latest-row {
  background: var(--subtle);
}

.date-cell {
  color: var(--ink);
  font-weight: 550;
}

.desc-cell {
  white-space: normal;
  line-height: 1.6;
}

@media (max-width: 800px) {
  .timeline-scroll .data-table,
  .timeline-scroll tbody {
    display: block;
  }

  .timeline-scroll thead {
    display: none;
  }

  .timeline-scroll tr {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 14px;
    padding: 18px 20px;
    border-bottom: 1px solid var(--line);
  }

  .timeline-scroll tr:last-child {
    border-bottom: 0;
  }

  .timeline-scroll td {
    display: block;
    padding: 0;
    border: 0;
    white-space: normal;
    text-align: left;
  }

  .timeline-scroll td.desc-cell {
    grid-column: 1 / -1;
  }

  .timeline-scroll td[data-label]::before {
    content: attr(data-label);
    display: block;
    font-size: 10px;
    color: var(--muted);
    margin-bottom: 6px;
  }
}
</style>
