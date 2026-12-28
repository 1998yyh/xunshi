<script setup lang="ts">
import { nextTick, shallowRef, useTemplateRef, watch } from 'vue'
import { formatToolLabel, splitAssistantTurnBlocks } from '../../lib/assistant-events'
import type { AssistantBlock, AssistantMessage, AssistantToolCall, AssistantTurn } from '../../types'
import AssistantMarkdown from './AssistantMarkdown.vue'

const props = defineProps<{
  messages: readonly AssistantMessage[]
  streaming: boolean
  canRetry: boolean
}>()

const emit = defineEmits<{
  retry: []
}>()

const scrollRef = useTemplateRef<HTMLElement>('scroller')
const stickToBottom = shallowRef(true)

function toolStatusLabel(tool: AssistantToolCall): string {
  const name = formatToolLabel(tool.name)
  if (tool.status === 'running') return `正在调用 ${name}…`
  if (tool.status === 'error') return `${name} 调用失败`
  if (tool.status === 'interrupted') return `${name} 已中断`
  return `已调用 ${name}`
}

function summarizeProcess(blocks: readonly AssistantBlock[]): string {
  const tools = blocks.filter((block): block is AssistantToolCall => block.kind === 'tool')
  if (tools.length) {
    const running = tools.find((item) => item.status === 'running')
    if (running) return toolStatusLabel(running)
    const names = [...new Set(tools.map((item) => formatToolLabel(item.name)))]
    return `已调用 ${names.join('、')}`
  }
  return '思考过程'
}

function turnSections(turn: AssistantTurn) {
  return splitAssistantTurnBlocks(turn)
}

function isLastRetryable(index: number, turn: AssistantTurn): boolean {
  return props.canRetry && index === props.messages.length - 1 && turn.status === 'failed' && !props.streaming
}

function onScroll() {
  const el = scrollRef.value
  if (!el) return
  stickToBottom.value = el.scrollHeight - el.scrollTop - el.clientHeight < 60
}

function scrollToBottom(force = false) {
  const el = scrollRef.value
  if (!el) return
  if (force || stickToBottom.value) {
    el.scrollTop = el.scrollHeight
  }
}

watch(
  () => {
    const last = props.messages[props.messages.length - 1]
    const lastLen = last?.turn?.blocks.reduce((sum, block) => sum + (block.kind === 'tool' ? 1 : block.content.length), 0) ?? 0
    return `${props.messages.length}:${last?.turn?.status ?? ''}:${lastLen}`
  },
  async () => {
    await nextTick()
    scrollToBottom(false)
  },
)

watch(
  () => props.messages.length,
  async (len, prev) => {
    if (len > prev) {
      stickToBottom.value = true
      await nextTick()
      scrollToBottom(true)
    }
  },
)
</script>

<template>
  <div
    ref="scroller"
    class="message-list"
    @scroll="onScroll"
  >
    <template
      v-for="(msg, index) in messages"
      :key="msg.id"
    >
      <div
        v-if="msg.role === 'user'"
        class="msg-row msg-user-row"
      >
        <div class="user-bubble">
          {{ msg.content }}
        </div>
      </div>

      <div
        v-else-if="msg.turn"
        class="msg-row msg-assistant-row"
      >
        <div class="assistant-badge">
          <span
            class="assistant-dot"
            aria-hidden="true"
          />
          <span>{{ msg.agentName || '循势助手' }}</span>
        </div>

        <details
          v-if="turnSections(msg.turn).process.length"
          class="process-box"
        >
          <summary class="process-summary">
            {{ summarizeProcess(turnSections(msg.turn).process) }}
          </summary>
          <div class="process-body">
            <template
              v-for="block in turnSections(msg.turn).process"
              :key="block.id"
            >
              <div
                v-if="block.kind === 'tool'"
                class="tool-chip"
                :class="`tool-${block.status}`"
              >
                <span class="tool-chip-dot" />
                <span>{{ toolStatusLabel(block) }}</span>
              </div>
              <p
                v-else
                class="process-text"
              >
                {{ block.content }}
              </p>
            </template>
          </div>
        </details>

        <div
          v-for="block in turnSections(msg.turn).answer"
          :key="block.id"
          class="assistant-answer"
        >
          <AssistantMarkdown :content="block.content" />
        </div>

        <div
          v-if="msg.turn.status === 'running'"
          class="working-row"
          role="status"
        >
          <span class="pulse-dot" />
          <span>{{ turnSections(msg.turn).answer.length ? '正在生成回复…' : '正在思考…' }}</span>
        </div>

        <div
          v-else-if="msg.turn.status === 'stopped'"
          class="stopped-note"
        >
          已停止生成
        </div>

        <div
          v-if="msg.turn.error"
          class="error-box"
          role="alert"
        >
          <span class="error-text">{{ msg.turn.error }}</span>
          <button
            v-if="isLastRetryable(index, msg.turn)"
            type="button"
            class="retry-btn"
            @click="emit('retry')"
          >
            重试
          </button>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.message-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.msg-row {
  display: flex;
  flex-direction: column;
}

.msg-user-row {
  align-items: flex-end;
}

.user-bubble {
  max-width: 86%;
  padding: 9px 12px;
  border-radius: 12px 12px 4px 12px;
  background: var(--accent-soft);
  border: 1px solid var(--accent-border);
  color: var(--ink);
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-wrap;
  word-break: break-word;
}

.msg-assistant-row {
  align-items: flex-start;
  gap: 8px;
}

.assistant-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--accent);
}

.assistant-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
}

.process-box {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--subtle);
  font-size: 12px;
  color: #46536a;
}

.process-summary {
  padding: 6px 10px;
  cursor: pointer;
  font-weight: 500;
  list-style: none;
}

.process-summary::-webkit-details-marker {
  display: none;
}

.process-summary::before {
  content: '▸ ';
  color: var(--muted);
}

.process-box[open] .process-summary::before {
  content: '▾ ';
}

.process-body {
  padding: 6px 10px 8px;
  border-top: 1px solid var(--line);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tool-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  width: fit-content;
  padding: 3px 8px;
  border-radius: 999px;
  background: var(--surface);
  border: 1px solid var(--line);
  font-size: 11px;
  color: #46536a;
}

.tool-chip-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--accent);
}

.tool-error {
  border-color: #ecd1cc;
  color: var(--danger);
}

.tool-error .tool-chip-dot {
  background: var(--danger);
}

.tool-interrupted .tool-chip-dot {
  background: #ac7646;
}

.process-text {
  margin: 0;
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--muted);
  white-space: pre-wrap;
}

.assistant-answer {
  width: 100%;
  min-width: 0;
}

.working-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
}

.pulse-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
  animation: assistant-pulse 1.2s ease-in-out infinite;
}

@keyframes assistant-pulse {
  0%, 100% {
    opacity: 0.35;
  }
  50% {
    opacity: 1;
  }
}

.stopped-note {
  font-size: 11.5px;
  color: var(--muted);
}

.error-box {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #fdf3f1;
  border: 1px solid #f0d3ce;
  color: var(--danger);
  font-size: 12px;
}

.error-text {
  min-width: 0;
  line-height: 1.5;
}

.retry-btn {
  border: 1px solid #e6b8b0;
  background: var(--surface);
  color: var(--danger);
  border-radius: 6px;
  padding: 3px 8px;
  font-size: 11.5px;
  font-weight: 500;
  flex-shrink: 0;
}

.retry-btn:hover {
  background: #fae8e5;
}
</style>
