<script setup lang="ts">
import { NButton } from 'naive-ui'
import { shallowRef } from 'vue'
import type { TableSortOrder, WatchItem, WatchlistReturn } from '../../types'
import TableSortHeader from '../ui/TableSortHeader.vue'
import EmptyState from '../ui/EmptyState.vue'
import WatchlistReturnCell from './WatchlistReturnCell.vue'
import StockMarketDialog from '../market/StockMarketDialog.vue'
defineProps<{ items: readonly WatchItem[]; busy: boolean; sort: TableSortOrder; returns: ReadonlyMap<string, WatchlistReturn> }>()
const emit = defineEmits<{ remove: [id: string]; 'toggle-sort': [] }>()
const confirming = shallowRef('')
const marketIndex = shallowRef<number | null>(null)
function confirm(id: string) { confirming.value = ''; emit('remove', id) }
</script>
<template>
  <div
    v-if="items.length"
    class="table-scroll watchlist-scroll"
  >
    <table class="data-table">
      <thead>
        <tr>
          <th>股票</th><th>入池信号日期</th><th>跟踪状态</th><th>S 信号日期</th><TableSortHeader
            label="距 B 点涨幅"
            :order="sort"
            description="点击切换高到低、低到高、默认顺序；待次日开盘始终排在最后"
            @toggle="emit('toggle-sort')"
          /><th class="align-right">
            操作
          </th>
        </tr>
      </thead><tbody>
        <tr
          v-for="(item, index) in items"
          :key="item.id"
          :class="{ 'triggered-row': item.status === 'triggered', 'has-signal-date': item.triggeredSignalDate }"
        >
          <td class="stock-identity">
            <button
              type="button"
              aria-haspopup="dialog"
              class="stock-name stock-link"
              @click="marketIndex = index"
            >
              {{ item.name || '未命名股票' }}
            </button>
            <span class="stock-code">{{ item.market.toUpperCase() }} {{ item.code }}</span>
          </td>
          <td class="entry-date mono">
            <span class="mobile-date-label">入池</span>
            <time :datetime="item.entrySignalDate">{{ item.entrySignalDate }}</time>
          </td>
          <td class="watch-status">
            <span
              class="signal-badge"
              :class="item.status === 'triggered' ? 's' : 'watching'"
            >{{ item.status === 'triggered' ? 'S 已触发' : '持续观察' }}</span>
          </td>
          <td
            class="signal-date mono"
            :class="{ 'danger-text': item.status === 'triggered' }"
          >
            <span class="mobile-date-label">S 信号</span>
            <time
              v-if="item.triggeredSignalDate"
              :datetime="item.triggeredSignalDate"
            >{{ item.triggeredSignalDate }}</time>
            <template v-else>
              —
            </template>
          </td>
          <WatchlistReturnCell :value="returns.get(item.id)" />
          <td class="watch-actions align-right">
            <div class="row-actions">
              <span
                class="confirm-actions"
                :class="{ 'actions-hidden': confirming !== item.id }"
              ><NButton
                text
                type="error"
                class="text-button danger-text"
                :disabled="busy"
                @click="confirm(item.id)"
              >确认移除</NButton><NButton
                text
                class="text-button muted"
                @click="confirming = ''"
              >取消</NButton></span><NButton
                text
                class="text-button"
                :class="{ 'actions-hidden': confirming === item.id }"
                :disabled="busy"
                :aria-label="`移除 ${item.name || item.code}`"
                @click="confirming = item.id"
              >
                移除
              </NButton>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <EmptyState
    v-else
    title="没有符合条件的股票"
    description="调整搜索内容或切换状态筛选。"
  />
  <StockMarketDialog
    v-if="marketIndex !== null"
    :rows="items"
    :initial-index="marketIndex"
    @close="marketIndex = null"
  />
</template>

<style scoped>
.row-actions {
  display: inline-grid;
  align-items: center;
  justify-items: end;
}

.row-actions > * {
  grid-area: 1 / 1;
}

/* 两种操作共享占位，切换时保留较宽一组的尺寸。 */
.actions-hidden {
  visibility: hidden;
}

.mobile-date-label { display: none; }

@media (max-width: 800px) {
  .watchlist-scroll .data-table,
  .watchlist-scroll tbody { display: block; }

  .watchlist-scroll thead { display: none; }

  .watchlist-scroll tr {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    grid-template-areas:
      "stock performance"
      "status performance"
      "entry actions";
    gap: 4px 8px;
    padding: 12px 14px 6px;
    border-top: 1px solid var(--line);
  }

  .watchlist-scroll tr.has-signal-date {
    grid-template-areas:
      "stock performance"
      "status performance"
      "entry actions"
      "signal actions";
  }

  .watchlist-scroll td {
    display: block;
    min-width: 0;
    padding: 0;
    border: 0;
    white-space: normal;
  }

  .stock-identity { grid-area: stock; }
  .stock-name { font-size: 16px; line-height: 1.35; overflow-wrap: anywhere; }
  .stock-code { margin-top: 2px; font-size: 11px; }
  .watch-status { grid-area: status; }
  .signal-badge { font-size: 11px; padding: 2px 7px; }
  .watchlist-scroll .entry-date { grid-area: entry; align-self: center; }
  .watchlist-scroll .signal-date { grid-area: signal; align-self: start; }
  .watchlist-scroll .has-signal-date .entry-date { align-self: end; }
  .watchlist-scroll tr:not(.has-signal-date) .signal-date { display: none; }
  .mobile-date-label {
    display: inline-block;
    margin-right: 5px;
    font-family: var(--n-font-family, sans-serif);
    color: var(--muted);
  }

  .watch-actions { grid-area: actions; align-self: center; text-align: right; }
  .confirm-actions { gap: 6px; }
  .row-actions .text-button { min-width: 44px; min-height: 44px; font-size: 12px; }
}
</style>
