<script setup lang="ts">
import { NButton, NInput, NSelect } from 'naive-ui'
import type { TableSortOrder, WatchItem } from '../../types'
import UiIcon from '../ui/UiIcon.vue'

const filter = defineModel<'all' | WatchItem['status']>('filter', { required: true })
const search = defineModel<string>('search', { required: true })
const sort = defineModel<TableSortOrder>('sort', { required: true })
const filters = [
  { value: 'all', label: '全部' },
  { value: 'watching', label: '持续观察' },
  { value: 'triggered', label: 'S 已触发' },
] as const
const sortOptions: { label: string; value: TableSortOrder }[] = [
  { label: '默认排序', value: 'none' },
  { label: '涨幅从高到低', value: 'descending' },
  { label: '涨幅从低到高', value: 'ascending' },
]
</script>

<template>
  <div class="watchlist-toolbar">
    <div
      class="filter-tabs"
      role="group"
      aria-label="观察状态"
    >
      <NButton
        v-for="option in filters"
        :key="option.value"
        quaternary
        size="small"
        :aria-pressed="filter === option.value"
        @click="filter = option.value"
      >
        {{ option.label }}
      </NButton>
    </div>
    <NInput
      v-model:value="search"
      class="watchlist-search"
      :input-props="{ type: 'search', 'aria-label': '搜索观察池' }"
      clearable
      placeholder="名称或代码"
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
      aria-label="观察池排序"
      :options="sortOptions"
      :menu-props="{ role: 'listbox', 'aria-label': '观察池排序' }"
      :node-props="option => ({ role: 'option', 'aria-selected': option.value === sort })"
    />
  </div>
</template>

<style scoped>
.watchlist-sort-select { display: none; }

@media (max-width: 800px) {
  .watchlist-toolbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(112px, 0.7fr);
    gap: 8px;
    padding: 0 12px 12px;
  }

  .filter-tabs {
    grid-column: 1 / -1;
    gap: 2px;
    background: var(--subtle);
    border-radius: 8px;
  }

  .filter-tabs .n-button { min-height: 44px; font-size: 12px; }
  .watchlist-search { min-width: 0; }
  .watchlist-sort-select { display: block; min-width: 0; }
}
</style>
