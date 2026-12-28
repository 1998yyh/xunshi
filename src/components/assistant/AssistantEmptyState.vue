<script setup lang="ts">
import { computed } from 'vue'
import type { AssistantBindingState, AssistantStockContext } from '../../types'

const props = defineProps<{
  bindingState: AssistantBindingState
  agentsError: string
  hasAnyAgent: boolean
  stock: AssistantStockContext | null
}>()

const emit = defineEmits<{
  refreshAgents: []
  openSettings: []
  pickPrompt: [prompt: string]
}>()

const title = computed(() =>
  props.stock ? `想了解${props.stock.name || props.stock.code}的哪些数据？` : '想了解哪只股票？',
)

const subtitle = computed(() => {
  if (!props.stock) return '从下方关联一只股票，或直接输入你的问题。'
  const parts = [`${props.stock.code} · 查询截止日 ${props.stock.date}`]
  if (props.stock.signalDate) parts.push(`B 信号日 ${props.stock.signalDate}`)
  return parts.join('\n')
})

const prompts = computed(() =>
  props.stock
    ? [
        '最近 5 个交易日的量价有什么变化？',
        '收盘价与 5 日、20 日均线相差多少？',
        '近期有没有明显放量或重大公告消息？请列出来源与日期。',
      ]
    : [
        'B 信号和 S 信号分别代表什么？',
        '怎么看一只股票近期是否放量？',
        '如何结合均线和成交量复盘个股走势？',
      ],
)
</script>

<template>
  <div class="empty-wrap">
    <div
      v-if="bindingState === 'loading'"
      class="state-card"
      role="status"
    >
      <span class="spinner" />
      <p class="state-title">
        正在读取绑定信息…
      </p>
    </div>

    <div
      v-else-if="bindingState === 'error'"
      class="state-card"
      role="alert"
    >
      <p class="state-title">
        绑定状态读取失败
      </p>
      <p class="state-desc">
        {{ agentsError || '暂时无法读取 Agent 列表，请重试。' }}
      </p>
      <button
        type="button"
        class="state-btn"
        @click="emit('refreshAgents')"
      >
        重试
      </button>
    </div>

    <div
      v-else-if="bindingState === 'unbound'"
      class="state-card"
    >
      <p class="state-title">
        尚未绑定 AI 助手
      </p>
      <p class="state-desc">
        请在设置中为循势指定一对一绑定的 Agent，绑定后对话窗口内不可随意切换。
      </p>
      <div class="state-actions">
        <button
          type="button"
          class="state-btn primary"
          @click="emit('openSettings')"
        >
          打开设置
        </button>
        <a
          v-if="!hasAnyAgent"
          href="/admin/ai/agents"
          target="_blank"
          rel="noopener noreferrer"
          class="state-btn"
        >
          前往 Admin 创建 ↗
        </a>
      </div>
    </div>

    <div
      v-else-if="bindingState === 'unavailable'"
      class="state-card"
      role="alert"
    >
      <p class="state-title">
        已绑定的 Agent 已停用或不可用
      </p>
      <p class="state-desc">
        循势不会自动切换到其他 Agent。请在设置中更换绑定，或前往 Admin 重新启用原 Agent。
      </p>
      <div class="state-actions">
        <button
          type="button"
          class="state-btn primary"
          @click="emit('openSettings')"
        >
          打开设置
        </button>
        <button
          type="button"
          class="state-btn"
          @click="emit('refreshAgents')"
        >
          重新检查
        </button>
        <a
          href="/admin/ai/agents"
          target="_blank"
          rel="noopener noreferrer"
          class="state-btn"
        >
          前往 Admin ↗
        </a>
      </div>
    </div>

    <div
      v-else
      class="welcome-inner"
    >
      <div class="welcome-head">
        <h3 class="welcome-title">
          {{ title }}
        </h3>
        <p class="welcome-sub">
          {{ subtitle }}
        </p>
      </div>

      <p class="suggest-label">
        试试这样问
      </p>
      <div class="suggest-list">
        <button
          v-for="item in prompts"
          :key="item"
          type="button"
          class="suggest-item"
          @click="emit('pickPrompt', item)"
        >
          <span class="suggest-text">{{ item }}</span>
          <span
            class="suggest-arrow"
            aria-hidden="true"
          >↗</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.empty-wrap {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  padding: 20px 16px;
}

.welcome-inner {
  margin-block: auto;
}

.state-card {
  margin-block: auto;
  padding: 20px 16px;
  border-radius: 12px;
  background: var(--subtle);
  border: 1px solid var(--line);
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.state-title {
  font-size: 14px;
  font-weight: 650;
  color: var(--ink);
}

.state-desc {
  font-size: 12px;
  line-height: 1.6;
  color: var(--muted);
}

.state-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
}

.state-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid var(--field-border);
  background: var(--surface);
  color: var(--ink);
  font-size: 12px;
  font-weight: 500;
}

.state-btn:hover {
  background: var(--subtle);
}

.state-btn.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}

.state-btn.primary:hover {
  background: var(--accent-hover);
}

.welcome-head {
  margin-bottom: 20px;
}

.welcome-title {
  font-size: 19px;
  line-height: 1.35;
  font-weight: 650;
  color: var(--ink);
  letter-spacing: -0.3px;
}

.welcome-sub {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--muted);
  white-space: pre-line;
}

.suggest-label {
  margin-bottom: 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--muted);
}

.suggest-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.suggest-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 11px 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--surface);
  color: var(--ink);
  font-size: 12.5px;
  line-height: 1.45;
  text-align: left;
  transition: border-color 0.15s, background 0.15s;
}

.suggest-item:hover {
  border-color: var(--accent-border);
  background: var(--accent-soft);
}

.suggest-text {
  min-width: 0;
}

.suggest-arrow {
  color: var(--muted);
  font-size: 13px;
  flex-shrink: 0;
}
</style>
