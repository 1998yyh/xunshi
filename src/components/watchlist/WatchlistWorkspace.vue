<script setup lang="ts">
import { NButton } from 'naive-ui'
import { computed, shallowRef } from 'vue'
import type { AssistantStockContext, TableSortOrder } from '../../types'
import { sortWatchlistRows } from '../../lib/watchlist-sort'
import { chinaToday } from '../../lib/domain'
import { useAuth } from '../../composables/useAuth'
import { useWatchlist } from '../../composables/useWatchlist'
import { useWatchlistReturns } from '../../composables/useWatchlistReturns'
import { useRegisterAssistantStocks } from '../../composables/useAssistantContext'
import PageHeader from '../ui/PageHeader.vue'
import EmptyState from '../ui/EmptyState.vue'
import WatchlistTable from './WatchlistTable.vue'
import WatchlistToolbar from './WatchlistToolbar.vue'
const auth = useAuth()
const pool = useWatchlist()
const bReturns = useWatchlistReturns(computed(() => pool.state.items))
const filter = shallowRef<'all' | 'watching' | 'triggered'>('all')
const search = shallowRef('')
const sort = shallowRef<TableSortOrder>('none')
const calculationNote = '检查入池信号日之后的 S 信号。涨幅从 B 点后首个交易日开盘算至 S 日收盘，未触发 S 时算至最近收盘。优先使用前复权日线，分时收盘价单独标注未复权。更新延迟时以列出的收盘日期为准。'
const visible = computed(() => pool.state.items.filter((item) => (filter.value === 'all' || item.status === filter.value) && `${item.code} ${item.name}`.toLowerCase().includes(search.value.trim().toLowerCase())))
const ordered = computed(() => sortWatchlistRows(visible.value, bReturns.returns.value, sort.value))
const watchlistCandidates = computed<AssistantStockContext[]>(() => {
  if (!auth.state.user) return []
  const currentToday = chinaToday()
  return pool.state.items.map((item) => ({
    code: item.code,
    name: item.name,
    date: currentToday,
    signalDate: item.entrySignalDate,
    statusLabel: item.status === 'triggered'
      ? `S 已触发（${item.triggeredSignalDate ?? '见列表'}）`
      : '持续观察（尚未触发 S）',
    sourcePage: 'watchlist',
  }))
})
useRegisterAssistantStocks({
  autoStock: computed(() => null),
  candidates: watchlistCandidates,
})
function toggleReturnSort() {
  const next: Record<TableSortOrder, TableSortOrder> = { none: 'descending', descending: 'ascending', ascending: 'none' }
  sort.value = next[sort.value]
}
</script>
<template>
  <PageHeader
    class="watchlist-intro"
    eyebrow="PERSONAL WATCHLIST"
    title="我的观察池"
    description="跟踪入池后的信号变化，触发 S 信号时优先展示。"
  >
    <router-link
      to="/signals"
      class="button primary"
    >
      去筛选股票 →
    </router-link>
  </PageHeader>
  <section
    v-if="!auth.state.user"
    class="panel guest-panel"
  >
    <EmptyState
      title="登录，开始你的长期观察"
      description="使用现有团子账号，同步已关注股票与信号状态。"
    >
      <router-link
        to="/login?redirect=/watchlist"
        class="button primary"
      >
        登录并查看观察池
      </router-link>
    </EmptyState>
  </section>
  <template v-else>
    <div class="stats-grid watchlist-stats">
      <div class="stat-card">
        <span>池内股票</span><strong>{{ pool.state.loading || pool.state.error ? '—' : pool.state.items.length }}<small>/ 100</small></strong><small>按账户独立保存</small>
      </div><div class="stat-card">
        <span>持续观察</span><strong>{{ pool.state.loading || pool.state.error ? '—' : pool.state.items.length - pool.triggered.value }}<small>只</small></strong><small>入池后尚未出现 S 信号</small>
      </div><div class="stat-card warning-stat">
        <span>S 信号触发</span><strong>{{ pool.state.loading || pool.state.error ? '—' : pool.triggered.value }}<small>只</small></strong><small>默认顺序优先展示已触发股票</small>
      </div>
    </div>
    <div class="watchlist-feedback">
      <details class="mobile-calculation">
        <summary>涨幅与检查说明</summary>
        <p>{{ calculationNote }}</p>
      </details>
      <div
        v-if="pool.state.error"
        class="notice error"
        role="alert"
      >
        {{ pool.state.error }}<NButton
          text
          class="text-button"
          @click="pool.load"
        >
          重新加载
        </NButton>
      </div>
      <div
        v-else-if="pool.state.message"
        class="notice success"
        role="status"
      >
        {{ pool.state.message }}
      </div>
    </div>
    <section class="panel watchlist-panel">
      <div class="section-heading">
        <div><h2>我的观察清单</h2><p>{{ calculationNote }}</p></div><div class="heading-actions">
          <NButton
            v-if="bReturns.failed.value"
            size="small"
            quaternary
            @click="bReturns.retry"
          >
            重试涨幅
          </NButton><NButton
            size="small"
            :disabled="pool.state.busy || pool.state.loading || !pool.state.items.length"
            @click="pool.check"
          >
            {{ pool.state.busy ? '处理中…' : '立即检查' }}
          </NButton>
        </div>
      </div>
      <WatchlistToolbar
        v-model:filter="filter"
        v-model:search="search"
        v-model:sort="sort"
      />
      <div
        v-if="pool.state.loading"
        class="loading-state"
        role="status"
      >
        <span class="spinner" />正在同步观察池…
      </div>
      <WatchlistTable
        v-else-if="pool.state.items.length"
        :items="ordered"
        :sort="sort"
        :busy="pool.state.busy"
        :returns="bReturns.returns.value"
        @toggle-sort="toggleReturnSort"
        @remove="pool.remove"
      />
      <EmptyState
        v-else
        :title="pool.state.error ? '观察池暂时无法读取' : '你的观察池还是空的'"
        description="在信号筛选中勾选股票，即可加入并持续跟踪。"
      >
        <router-link
          to="/signals"
          class="button secondary"
        >
          前往信号筛选
        </router-link>
      </EmptyState>
    </section>
  </template>
</template>

<style scoped>
.mobile-calculation { display: none; }

.heading-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.watchlist-feedback {
  min-block-size: 48px;
}

.watchlist-feedback .notice {
  min-block-size: 48px;
  margin: 0;
}

.watchlist-feedback .text-button {
  padding-block: 0;
}

@media (max-width: 800px) {
  .watchlist-intro {
    align-items: center;
    gap: 8px;
    margin-bottom: 14px;
  }

  .watchlist-intro :deep(.eyebrow),
  .watchlist-intro :deep(.page-description),
  .watchlist-stats .stat-card > small,
  .watchlist-panel .section-heading p { display: none; }

  .watchlist-intro :deep(.button),
  .heading-actions .n-button { min-height: 44px; }

  .watchlist-stats {
    gap: 0;
    margin: 0;
    overflow: hidden;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
  }

  .watchlist-stats .stat-card {
    padding: 10px 12px;
    border: 0;
    border-radius: 0;
  }

  .watchlist-stats .stat-card + .stat-card { border-left: 1px solid var(--line); }
  .watchlist-stats .stat-card > span { font-size: 11px; }
  .watchlist-stats .stat-card > strong { margin: 3px 0 0; font-size: 22px; }

  .watchlist-feedback {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 8px;
    min-height: 52px;
  }

  .mobile-calculation { display: block; color: var(--muted); font-size: 12px; }
  .mobile-calculation summary { padding: 13px 0; cursor: pointer; }
  .mobile-calculation[open] { flex-basis: 100%; }
  .mobile-calculation p { padding-bottom: 12px; line-height: 1.65; }

  .watchlist-feedback .notice {
    flex: 1 1 175px;
    min-block-size: 44px;
    padding: 4px 8px;
    gap: 4px;
  }

  .watchlist-feedback .text-button { min-height: 34px; }
  .watchlist-panel .section-heading { gap: 8px; padding: 8px 12px; }
  .heading-actions { gap: 2px; flex-wrap: wrap; justify-content: flex-end; }
}
</style>
