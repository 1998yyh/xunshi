<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue'
import type { AssistantAgent, AssistantBindingState } from '../../types'

const props = defineProps<{
  open: boolean
  agents: readonly AssistantAgent[]
  loading: boolean
  error: string
  boundAgentId: string
  bindingState: AssistantBindingState
}>()

const emit = defineEmits<{
  close: []
  refresh: []
  save: [agentId: string]
  clear: []
}>()

const pendingId = shallowRef('')

const currentBoundMissing = computed(
  () => Boolean(props.boundAgentId) && props.bindingState === 'unavailable',
)

const canSave = computed(
  () => Boolean(pendingId.value) && props.agents.some((item) => item.id === pendingId.value),
)

watch(
  () => props.open,
  (opened) => {
    if (!opened) return
    pendingId.value = props.agents.some((item) => item.id === props.boundAgentId)
      ? props.boundAgentId
      : ''
  },
  { immediate: true },
)

watch(
  () => props.agents,
  (list) => {
    if (!props.open) return
    if (pendingId.value && !list.some((item) => item.id === pendingId.value)) {
      pendingId.value = ''
    } else if (!pendingId.value && props.boundAgentId && list.some((item) => item.id === props.boundAgentId)) {
      pendingId.value = props.boundAgentId
    }
  },
)

function onKeydown(event: KeyboardEvent) {
  if (props.open && event.key === 'Escape') {
    event.stopPropagation()
    emit('close')
  }
}

function handleSave() {
  if (!canSave.value) return
  emit('save', pendingId.value)
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="settings-backdrop"
      @click.self="emit('close')"
    >
      <section
        class="settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="循势设置"
      >
        <header class="dialog-header">
          <div class="dialog-heading">
            <h2 class="dialog-title">
              循势设置
            </h2>
            <p class="dialog-sub">
              为循势一对一绑定一个 Agent；对话中不可切换，配置仅保存在当前浏览器。
            </p>
          </div>
          <button
            type="button"
            class="icon-close"
            aria-label="关闭设置"
            @click="emit('close')"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div class="dialog-body">
          <div class="section-row">
            <span class="section-label">绑定 AI 助手 Agent</span>
            <div class="section-links">
              <button
                type="button"
                class="link-btn"
                :disabled="loading"
                @click="emit('refresh')"
              >
                {{ loading ? '刷新中…' : '刷新列表' }}
              </button>
              <a
                href="/admin/ai/agents"
                target="_blank"
                rel="noopener noreferrer"
                class="link-btn"
              >
                前往 Admin 管理 ↗
              </a>
            </div>
          </div>

          <div
            v-if="currentBoundMissing"
            class="warning-banner"
            role="status"
          >
            当前已绑定的 Agent 已停用或删除，循势不会自动切换到其他 Agent。请在下方重新选择并保存，或前往 Admin 重新启用原 Agent。
          </div>

          <div
            v-if="loading && !agents.length"
            class="dialog-state"
            role="status"
          >
            <span class="spinner" />
            <span>正在读取已启用的 Agent…</span>
          </div>

          <div
            v-else-if="error && !agents.length"
            class="dialog-state error-state"
            role="alert"
          >
            <p class="state-msg">
              {{ error }}
            </p>
            <button
              type="button"
              class="secondary-btn"
              @click="emit('refresh')"
            >
              重新加载
            </button>
          </div>

          <div
            v-else-if="!agents.length"
            class="dialog-state"
          >
            <p class="state-msg">
              当前账号下还没有已启用的普通 Agent，请先在 Admin 创建并启用后再绑定。
            </p>
          </div>

          <div
            v-else
            class="agent-list"
            role="radiogroup"
            aria-label="选择绑定的 Agent"
          >
            <label
              v-for="item in agents"
              :key="item.id"
              class="agent-card"
              :class="{ 'agent-card-selected': pendingId === item.id }"
            >
              <input
                v-model="pendingId"
                type="radio"
                name="xunshi-bound-agent"
                class="agent-radio"
                :value="item.id"
              >
              <span class="agent-card-body">
                <span class="agent-card-top">
                  <strong class="agent-card-name">{{ item.name }}</strong>
                  <span
                    v-if="item.id === boundAgentId"
                    class="bound-tag"
                  >当前绑定</span>
                </span>
                <span class="agent-card-meta">
                  <span>{{ item.modelName }}</span>
                  <span
                    v-if="item.enabledTools.includes('web_search')"
                    class="tool-tag"
                  >联网搜索</span>
                </span>
                <span
                  v-if="item.description"
                  class="agent-card-desc"
                >{{ item.description }}</span>
              </span>
            </label>
          </div>

          <p class="binding-hint">
            提示：更换或解除绑定将开启新对话；已绑定的 Agent 若在 Admin 被停用或删除，循势助手将暂停调用，不会自动跳转到其他 Agent。
          </p>
        </div>

        <footer class="dialog-footer">
          <button
            v-if="boundAgentId"
            type="button"
            class="danger-link-btn"
            @click="emit('clear')"
          >
            解除绑定
          </button>
          <span
            v-else
            class="footer-spacer"
          />
          <div class="footer-actions">
            <button
              type="button"
              class="secondary-btn"
              @click="emit('close')"
            >
              取消
            </button>
            <button
              type="button"
              class="primary-btn"
              :disabled="!canSave"
              @click="handleSave"
            >
              保存绑定
            </button>
          </div>
        </footer>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.settings-backdrop {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(32, 42, 59, 0.36);
}

.settings-dialog {
  width: min(500px, 100%);
  max-height: min(640px, calc(100dvh - 40px));
  display: flex;
  flex-direction: column;
  border-radius: 16px;
  background: var(--surface);
  border: 1px solid var(--field-border);
  box-shadow: 0 24px 64px rgba(32, 42, 59, 0.22);
  overflow: hidden;
}

.dialog-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 22px 16px;
  border-bottom: 1px solid var(--line);
}

.dialog-heading {
  min-width: 0;
}

.dialog-title {
  font-size: 18px;
  font-weight: 650;
  color: var(--ink);
}

.dialog-sub {
  margin-top: 6px;
  font-size: 12px;
  line-height: 1.55;
  color: var(--muted);
}

.icon-close {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
  flex-shrink: 0;
}

.icon-close:hover {
  background: var(--subtle);
  color: var(--ink);
}

.dialog-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 22px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.section-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.section-label {
  font-size: 12.5px;
  font-weight: 650;
  color: var(--ink);
}

.section-links {
  display: inline-flex;
  align-items: center;
  gap: 12px;
}

.link-btn {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--accent);
  font-size: 12px;
  font-weight: 500;
}

.link-btn:hover {
  text-decoration: underline;
}

.link-btn:disabled {
  color: var(--muted);
  cursor: not-allowed;
  text-decoration: none;
}

.warning-banner {
  padding: 10px 12px;
  border-radius: 10px;
  background: #fbf5ed;
  border: 1px solid #efe4d4;
  color: #8c5a2f;
  font-size: 12px;
  line-height: 1.55;
}

.dialog-state {
  padding: 24px 16px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--subtle);
  color: var(--muted);
  font-size: 12.5px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
}

.error-state {
  background: #fdf3f1;
  border-color: #f0d3ce;
  color: var(--danger);
}

.state-msg {
  line-height: 1.55;
}

.agent-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.agent-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px;
  border-radius: 10px;
  border: 1px solid var(--line);
  background: var(--surface);
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}

.agent-card:hover {
  background: var(--subtle);
}

.agent-card-selected {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.agent-radio {
  margin-top: 3px;
  accent-color: var(--accent);
  flex-shrink: 0;
}

.agent-card-body {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.agent-card-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.agent-card-name {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink);
}

.bound-tag {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--surface);
  border: 1px solid var(--accent-border);
  color: var(--accent);
  font-size: 10.5px;
  font-weight: 500;
}

.agent-card-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11.5px;
  color: var(--muted);
}

.tool-tag {
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--subtle);
  border: 1px solid var(--line);
  color: #46536a;
  font-size: 10.5px;
}

.agent-card-desc {
  font-size: 11.5px;
  line-height: 1.5;
  color: #46536a;
}

.binding-hint {
  font-size: 11.5px;
  line-height: 1.55;
  color: var(--muted);
}

.dialog-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 22px;
  border-top: 1px solid var(--line);
  background: var(--subtle);
}

.footer-spacer {
  flex: 1;
}

.footer-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.danger-link-btn {
  border: 0;
  padding: 6px 4px;
  background: transparent;
  color: var(--danger);
  font-size: 12px;
  font-weight: 500;
}

.danger-link-btn:hover {
  text-decoration: underline;
}

.secondary-btn,
.primary-btn {
  min-height: 36px;
  padding: 0 14px;
  border-radius: 8px;
  font-size: 12.5px;
  font-weight: 550;
}

.secondary-btn {
  border: 1px solid var(--field-border);
  background: var(--surface);
  color: var(--ink);
}

.secondary-btn:hover {
  background: var(--canvas);
}

.primary-btn {
  border: 1px solid var(--accent);
  background: var(--accent);
  color: #fff;
}

.primary-btn:hover:not(:disabled) {
  background: var(--accent-hover);
}

.primary-btn:disabled {
  background: #9fb0d3;
  border-color: #9fb0d3;
  cursor: not-allowed;
}

@media (max-width: 800px) {
  .settings-backdrop {
    padding: 12px;
  }

  .dialog-header,
  .dialog-body,
  .dialog-footer {
    padding-left: 16px;
    padding-right: 16px;
  }
}
</style>
