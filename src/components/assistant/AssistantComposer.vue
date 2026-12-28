<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import type { AssistantStockContext } from '../../types'

const props = defineProps<{
  draft: string
  streaming: boolean
  disabled: boolean
  hasMessages: boolean
  activeStock: AssistantStockContext | null
  selectableStocks: readonly AssistantStockContext[]
  pendingSwitchStock: AssistantStockContext | null
  error?: string
  placeholder?: string
}>()

const emit = defineEmits<{
  'update:draft': [value: string]
  selectStock: [code: string | null]
  switchPageStock: []
  send: []
  stop: []
}>()

const inputRef = useTemplateRef<HTMLTextAreaElement>('textarea')
const canSend = computed(() => !props.disabled && !props.streaming && props.draft.trim().length > 0)

function onInput(event: Event) {
  emit('update:draft', (event.target as HTMLTextAreaElement).value)
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.shiftKey) return
  if (event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if (canSend.value) emit('send')
}

function onStockChange(event: Event) {
  const value = (event.target as HTMLSelectElement).value
  emit('selectStock', value || null)
}

function focusInput() {
  inputRef.value?.focus()
}

defineExpose({ focusInput })
</script>

<template>
  <div class="composer-wrap">
    <div
      v-if="pendingSwitchStock"
      class="switch-banner"
    >
      <span class="switch-text">当前正在查看 {{ pendingSwitchStock.name || pendingSwitchStock.code }}（{{ pendingSwitchStock.code }}）</span>
      <button
        type="button"
        class="switch-btn"
        @click="emit('switchPageStock')"
      >
        切换并开启新对话
      </button>
    </div>

    <p
      v-if="error"
      class="composer-error"
      role="alert"
    >
      {{ error }}
    </p>

    <div class="composer-card">
      <textarea
        ref="textarea"
        :value="draft"
        class="composer-input"
        rows="2"
        :placeholder="placeholder || (hasMessages ? '继续追问…' : '输入你的问题…')"
        :disabled="disabled && !streaming"
        aria-label="输入你的问题"
        @input="onInput"
        @keydown="onKeydown"
      />

      <div class="composer-footer">
        <div class="stock-context-slot">
          <label
            v-if="!hasMessages"
            class="stock-select-wrap"
          >
            <select
              class="stock-select"
              :value="activeStock?.code ?? ''"
              aria-label="关联股票"
              @change="onStockChange"
            >
              <option value="">关联股票（自由提问）</option>
              <option
                v-for="item in selectableStocks"
                :key="item.code"
                :value="item.code"
              >
                {{ item.name || item.code }} {{ item.code }}
              </option>
            </select>
          </label>
          <span
            v-else-if="activeStock"
            class="stock-chip"
            :title="`数据截止日 ${activeStock.date}`"
          >
            {{ activeStock.name || activeStock.code }} · {{ activeStock.date }}
          </span>
          <span
            v-else
            class="stock-chip muted-chip"
          >
            自由对话
          </span>
        </div>

        <button
          v-if="streaming"
          type="button"
          class="action-btn stop-btn"
          aria-label="停止生成"
          @click="emit('stop')"
        >
          <span
            class="stop-square"
            aria-hidden="true"
          />
        </button>
        <button
          v-else
          type="button"
          class="action-btn send-btn"
          :class="{ 'send-ready': canSend }"
          :disabled="!canSend"
          aria-label="发送消息"
          @click="emit('send')"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2.2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M12 19V5m-6 6 6-6 6 6" />
          </svg>
        </button>
      </div>
    </div>

    <p class="disclaimer">
      AI 回复仅供参考，请核对数据来源和日期。
    </p>
  </div>
</template>

<style scoped>
.composer-wrap {
  padding: 10px 14px 12px;
  border-top: 1px solid var(--line);
  background: var(--surface);
  flex-shrink: 0;
}

.switch-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  font-size: 11.5px;
  color: #25365c;
}

.switch-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.switch-btn {
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
  flex-shrink: 0;
  padding: 2px 4px;
}

.switch-btn:hover {
  text-decoration: underline;
}

.composer-error {
  margin-bottom: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  background: #fdf3f1;
  border: 1px solid #f0d3ce;
  color: var(--danger);
  font-size: 11.5px;
  line-height: 1.5;
}

.composer-card {
  border: 1px solid var(--field-border);
  border-radius: 14px;
  background: var(--surface);
  padding: 10px 10px 8px 12px;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.composer-card:focus-within {
  border-color: var(--focus);
  box-shadow: 0 0 0 3px rgba(140, 170, 234, 0.22);
}

.composer-input {
  width: 100%;
  resize: none;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--ink);
  font-size: 13px;
  line-height: 1.5;
  max-height: 110px;
}

.composer-input::placeholder {
  color: #9098a8;
}

.composer-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 6px;
}

.stock-context-slot {
  min-width: 0;
  flex: 1;
}

.stock-select-wrap {
  display: inline-block;
  max-width: 100%;
}

.stock-select {
  max-width: 100%;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--subtle);
  color: #46536a;
  font-size: 12px;
}

.stock-chip {
  display: inline-flex;
  align-items: center;
  max-width: 100%;
  padding: 4px 8px;
  border-radius: 8px;
  background: var(--accent-soft);
  color: var(--accent);
  font-size: 11.5px;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.muted-chip {
  background: var(--subtle);
  color: var(--muted);
}

.action-btn {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 50%;
  flex-shrink: 0;
  transition: background 0.15s;
}

.send-btn {
  background: #e6ecf5;
  color: #8b9ab2;
  cursor: not-allowed;
}

.send-ready {
  background: var(--accent);
  color: #fff;
  cursor: pointer;
}

.send-ready:hover {
  background: var(--accent-hover);
}

.stop-btn {
  background: var(--accent);
  color: #fff;
}

.stop-btn:hover {
  background: var(--accent-hover);
}

.stop-square {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: #fff;
}

.disclaimer {
  margin-top: 8px;
  text-align: center;
  font-size: 10.5px;
  color: var(--muted);
}
</style>
