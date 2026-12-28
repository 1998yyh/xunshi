<script setup lang="ts">
defineProps<{
  agentName: string
  hasMessages: boolean
  notice: string
}>()

const emit = defineEmits<{
  newChat: []
  close: []
}>()
</script>

<template>
  <header class="assistant-header">
    <div class="header-left">
      <span
        class="assistant-logo"
        aria-hidden="true"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.9"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="m8 11 2.5-2.5L13 11l3-3" />
        </svg>
      </span>
      <span class="agent-title">{{ agentName || '循势助手' }}</span>
    </div>

    <div class="header-actions">
      <button
        v-if="hasMessages"
        type="button"
        class="header-btn"
        aria-label="新对话"
        @click="emit('newChat')"
      >
        + 新对话
      </button>
      <button
        type="button"
        class="icon-btn"
        aria-label="收起助手"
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
    </div>
  </header>

  <div
    v-if="notice"
    class="agent-notice"
    role="status"
  >
    {{ notice }}
  </div>
</template>

<style scoped>
.assistant-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--line);
  background: var(--surface);
  flex-shrink: 0;
}

.header-left {
  min-width: 0;
  flex: 1;
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.assistant-logo {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--accent);
  color: #fff;
  flex-shrink: 0;
}

.agent-title {
  font-size: 14px;
  font-weight: 650;
  color: var(--ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.header-btn {
  border: 1px solid transparent;
  background: transparent;
  color: #46536a;
  font-size: 12px;
  font-weight: 500;
  padding: 5px 8px;
  border-radius: 8px;
  white-space: nowrap;
}

.header-btn:hover {
  background: var(--subtle);
  color: var(--accent);
}

.icon-btn {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--muted);
}

.icon-btn:hover {
  background: var(--subtle);
  color: var(--ink);
}

.agent-notice {
  padding: 8px 14px;
  background: #fbf5ed;
  border-bottom: 1px solid #efe4d4;
  color: #8c5a2f;
  font-size: 12px;
  line-height: 1.5;
  flex-shrink: 0;
}
</style>
