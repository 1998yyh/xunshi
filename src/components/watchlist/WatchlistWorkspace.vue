<script setup lang="ts">
import { NButton, NInput, NSelect } from 'naive-ui'
import UiIcon from '../ui/UiIcon.vue'
import { computed, shallowRef } from 'vue'
import type { TableSortOrder } from '../../types'
import { sortWatchlistRows } from '../../lib/watchlist-sort'
import { useAuth } from '../../composables/useAuth'
import { useWatchlist } from '../../composables/useWatchlist'
import { useWatchlistReturns } from '../../composables/useWatchlistReturns'
import PageHeader from '../ui/PageHeader.vue'
import EmptyState from '../ui/EmptyState.vue'
import WatchlistTable from './WatchlistTable.vue'
const auth = useAuth()
const pool = useWatchlist()
const bReturns = useWatchlistReturns(computed(() => pool.state.items))
const filter = shallowRef<'all' | 'watching' | 'triggered'>('all')
const search = shallowRef('')
const sort = shallowRef<TableSortOrder>('none')
const sortOptions: { label: string; value: TableSortOrder }[] = [
  { label: '默认顺序', value: 'none' },
  { label: '距 B 点涨幅 · 高到低', value: 'descending' },
  { label: '距 B 点涨幅 · 低到高', value: 'ascending' },
]
const visible = computed(() => pool.state.items.filter((item) => (filter.value === 'all' || item.status === filter.value) && `${item.code} ${item.name}`.toLowerCase().includes(search.value.trim().toLowerCase())))
const ordered = computed(() => sortWatchlistRows(visible.value, bReturns.returns.value, sort.value))
function toggleReturnSort() {
  const next: Record<TableSortOrder, TableSortOrder> = { none: 'descending', descending: 'ascending', ascending: 'none' }
  sort.value = next[sort.value]
}
</script>
<template>
  <PageHeader
    eyebrow="PERSONAL WATCHLIST"
    title="把关注，留在观察池。"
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
    <div class="stats-grid">
      <div class="stat-card">
        <span>池内股票</span><strong>{{ pool.state.loading || pool.state.error ? '—' : pool.state.items.length }}<small>/ 100</small></strong><small>按账户独立保存</small>
      </div><div class="stat-card">
        <span>持续观察</span><strong>{{ pool.state.loading || pool.state.error ? '—' : pool.state.items.length - pool.triggered.value }}<small>只</small></strong><small>入池后尚未出现 S 信号</small>
      </div><div class="stat-card warning-stat">
        <span>S 信号触发</span><strong>{{ pool.state.loading || pool.state.error ? '—' : pool.triggered.value }}<small>只</small></strong><small>默认顺序优先展示已触发股票</small>
      </div>
    </div>
    <div class="watchlist-feedback">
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
    <section class="panel">
      <div class="section-heading">
        <div><h2>我的观察清单</h2><p>检查覆盖入池信号日之后的历史 S；距 B 点涨幅按 B 后次一交易日开盘至 S 日（或最新已收盘日）收盘计算。</p></div><div class="heading-actions">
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
      <div class="watchlist-toolbar">
        <div
          class="filter-tabs"
          role="group"
          aria-label="观察状态"
        >
          <NButton
            quaternary
            size="small"
            :aria-pressed="filter === 'all'"
            @click="filter = 'all'"
          >
            全部
          </NButton><NButton
            quaternary
            size="small"
            :aria-pressed="filter === 'watching'"
            @click="filter = 'watching'"
          >
            持续观察
          </NButton><NButton
            quaternary
            size="small"
            :aria-pressed="filter === 'triggered'"
            @click="filter = 'triggered'"
          >
            S 已触发
          </NButton>
        </div><NInput
          v-model:value="search"
          class="watchlist-search"
          :input-props="{ type: 'search', 'aria-label': '搜索观察池' }"
          clearable
          placeholder="搜索名称或代码"
        >
          <template #prefix>
            <UiIcon
              name="search"
              :size="16"
            />
          </template>
        </NInput>
        <NSelect
          v-model:value="sort"
          class="watchlist-sort-select"
          size="small"
          aria-label="观察池排序"
          :options="sortOptions"
          :menu-props="{ role: 'listbox', 'aria-label': '观察池排序' }"
          :node-props="option => ({ role: 'option', 'aria-selected': option.value === sort })"
        />
      </div>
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
.watchlist-sort-select {
  display: none;
}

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
  .watchlist-sort-select { display: block; width: 100%; }
  .watchlist-feedback,
  .watchlist-feedback .notice {
    min-block-size: 68px;
  }
}
</style>
