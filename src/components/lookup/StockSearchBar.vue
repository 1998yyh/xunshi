<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import { NButton, NInput } from 'naive-ui'
import type { Stock } from '../../types'
import UiIcon from '../ui/UiIcon.vue'

const props = defineProps<{
  query: string
  suggestions: readonly Stock[]
  searching: boolean
  searchError: string
  busy: boolean
  recentStocks: readonly Stock[]
}>()

const emit = defineEmits<{
  'update:query': [value: string]
  select: [stock: Stock]
  submit: []
  clearSuggestions: []
}>()

const focused = shallowRef(false)
const activeIndex = shallowRef(-1)

const showDropdown = computed(() =>
  focused.value && props.query.trim().length > 0 && (props.searching || props.suggestions.length > 0 || !!props.searchError),
)

watch(() => props.suggestions, () => {
  activeIndex.value = props.suggestions.length ? 0 : -1
})

function onInput(value: string) {
  focused.value = true
  emit('update:query', value)
}

function choose(stock: Stock) {
  focused.value = false
  activeIndex.value = -1
  emit('select', stock)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    focused.value = false
    activeIndex.value = -1
    emit('clearSuggestions')
    return
  }
  if (event.key === 'ArrowDown' && props.suggestions.length) {
    event.preventDefault()
    focused.value = true
    activeIndex.value = (activeIndex.value + 1) % props.suggestions.length
    return
  }
  if (event.key === 'ArrowUp' && props.suggestions.length) {
    event.preventDefault()
    focused.value = true
    activeIndex.value = activeIndex.value <= 0 ? props.suggestions.length - 1 : activeIndex.value - 1
    return
  }
  if (event.key === 'Enter') {
    event.preventDefault()
    if (showDropdown.value && activeIndex.value >= 0 && props.suggestions[activeIndex.value]) {
      choose(props.suggestions[activeIndex.value])
      return
    }
    focused.value = false
    emit('submit')
  }
}

function onBlur() {
  // 延迟收起，确保鼠标点击候选项在失焦前先触发。
  setTimeout(() => { focused.value = false }, 120)
}
</script>

<template>
  <section class="panel search-panel">
    <div class="section-heading">
      <div>
        <h2>股票区间查询</h2>
        <p>输入沪深主板股票名称、简称或 6 位代码，查看当前处于 B 区间还是 S 区间及持续天数。</p>
      </div>
      <span class="subtle-badge">公开查询 · 无需登录</span>
    </div>

    <form
      class="lookup-form"
      @submit.prevent="emit('submit')"
    >
      <div class="lookup-field-wrap">
        <label
          for="stock-lookup-input"
          class="field-label"
        >股票名称或代码</label>
        <div class="lookup-input-row">
          <div class="combobox-wrap">
            <NInput
              :value="query"
              size="large"
              clearable
              placeholder="例如：贵州茅台、浦发、600519、sh600000"
              :input-props="{
                id: 'stock-lookup-input',
                role: 'combobox',
                'aria-autocomplete': 'list',
                'aria-expanded': showDropdown,
                'aria-controls': 'stock-lookup-listbox',
                autocomplete: 'off',
              }"
              @update:value="onInput"
              @focus="focused = true"
              @blur="onBlur"
              @keydown="onKeydown"
            >
              <template #prefix>
                <UiIcon
                  name="search"
                  :size="15"
                />
              </template>
            </NInput>

            <div
              v-if="showDropdown"
              id="stock-lookup-listbox"
              class="suggestions-dropdown"
              role="listbox"
              aria-label="匹配股票候选"
            >
              <div
                v-if="searching"
                class="suggestion-hint"
              >
                正在匹配沪深主板股票…
              </div>
              <div
                v-else-if="searchError"
                class="suggestion-hint"
              >
                {{ searchError }}
              </div>
              <button
                v-for="(item, index) in suggestions"
                v-else
                :key="item.code"
                type="button"
                role="option"
                class="suggestion-option"
                :class="{ 'is-active': index === activeIndex }"
                :aria-selected="index === activeIndex"
                @mousedown.prevent="choose(item)"
              >
                <span class="suggestion-main">
                  <strong class="suggestion-name">{{ item.name || '未命名股票' }}</strong>
                  <span class="suggestion-code">{{ item.code }}</span>
                </span>
                <span class="market-tag">{{ item.market.toUpperCase() }}</span>
              </button>
            </div>
          </div>

          <NButton
            type="primary"
            size="large"
            attr-type="submit"
            class="lookup-submit"
            :disabled="busy || !query.trim()"
          >
            {{ busy ? '查询中…' : '查询区间' }}
          </NButton>
        </div>
      </div>
    </form>

    <div
      v-if="recentStocks.length"
      class="recent-strip"
    >
      <span class="recent-label">最近查询</span>
      <div class="recent-chips">
        <button
          v-for="item in recentStocks"
          :key="item.code"
          type="button"
          class="recent-chip"
          :disabled="busy"
          @click="choose(item)"
        >
          <span>{{ item.name || item.code }}</span>
          <small class="mono">{{ item.code }}</small>
        </button>
      </div>
    </div>

    <div class="form-bottom">
      <p>覆盖沪深主板非 ST 股票（600/601/603/605/000/001/002/003）。天数按上海时区自然日统计。</p>
    </div>
  </section>
</template>

<style scoped>
.search-panel {
  overflow: visible;
}

.lookup-form {
  padding: 0 25px 22px;
}

.lookup-field-wrap {
  width: 100%;
}

.lookup-input-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.combobox-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
}

.lookup-submit {
  flex-shrink: 0;
  min-width: 110px;
}

.suggestions-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  right: 0;
  z-index: 30;
  background: var(--surface);
  border: 1px solid var(--field-border);
  border-radius: 10px;
  box-shadow: 0 10px 28px #1e293b1a;
  max-height: 280px;
  overflow-y: auto;
  padding: 6px;
}

.suggestion-hint {
  padding: 10px 12px;
  font-size: 11px;
  color: var(--muted);
}

.suggestion-option {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 9px 12px;
  border: 0;
  background: transparent;
  border-radius: 7px;
  text-align: left;
  color: var(--ink);
  transition: background 0.12s;
}

.suggestion-option:hover,
.suggestion-option.is-active {
  background: var(--accent-soft);
}

.suggestion-main {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.suggestion-name {
  font-size: 13px;
  font-weight: 550;
  color: var(--ink);
}

.suggestion-code {
  font-size: 11px;
  font-family: ui-monospace, monospace;
  color: var(--muted);
}

.recent-strip {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
  padding: 0 25px 18px;
}

.recent-label {
  font-size: 10px;
  color: var(--muted);
  flex-shrink: 0;
}

.recent-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
}

.recent-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 7px;
  border: 1px solid var(--line);
  background: var(--subtle);
  color: var(--ink);
  font-size: 11px;
  transition: background 0.12s, border-color 0.12s;
}

.recent-chip:hover:not(:disabled) {
  background: var(--accent-soft);
  border-color: var(--accent-border);
  color: var(--accent);
}

.recent-chip small {
  color: var(--muted);
  font-size: 10px;
}

@media (max-width: 800px) {
  .lookup-form {
    padding: 0 20px 18px;
  }

  .lookup-input-row {
    flex-direction: column;
    align-items: stretch;
  }

  .lookup-submit {
    width: 100%;
  }

  .recent-strip {
    padding: 0 20px 16px;
  }
}
</style>
