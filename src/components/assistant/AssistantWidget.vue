<script setup lang="ts">
import { useAssistant } from '../../composables/useAssistant'
import AssistantHeader from './AssistantHeader.vue'
import AssistantEmptyState from './AssistantEmptyState.vue'
import AssistantMessageList from './AssistantMessageList.vue'
import AssistantComposer from './AssistantComposer.vue'
import AssistantSettingsDialog from './AssistantSettingsDialog.vue'

const assistant = useAssistant()

function handlePickPrompt(prompt: string) {
  void assistant.send(prompt)
}
</script>

<template>
  <template v-if="assistant.canUse.value">
    <div class="assistant-root">
      <button
        v-if="!assistant.isOpen.value"
        type="button"
        class="assistant-launcher"
        aria-label="打开 AI 助手"
        @click="assistant.openPanel"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.9"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="m8 11 2.5-2.5L13 11l3-3" />
        </svg>
        <span>AI 助手</span>
        <span
          v-if="assistant.hasMessages.value || assistant.streaming.value"
          class="launcher-dot"
          aria-hidden="true"
        />
      </button>

      <section
        v-else
        class="assistant-panel"
        role="dialog"
        aria-label="循势 AI 助手"
      >
        <AssistantHeader
          :agent-name="assistant.boundAgent.value?.name ?? ''"
          :has-messages="assistant.hasMessages.value"
          :notice="assistant.agentNotice.value"
          @new-chat="assistant.startNewChat()"
          @close="assistant.closePanel"
        />

        <AssistantMessageList
          v-if="assistant.hasMessages.value"
          :messages="assistant.messages.value"
          :streaming="assistant.streaming.value"
          :can-retry="assistant.bindingState.value === 'ready' && !!assistant.lastFailedPrompt.value"
          @retry="assistant.retryLast"
        />
        <AssistantEmptyState
          v-else
          :binding-state="assistant.bindingState.value"
          :agents-error="assistant.agentsError.value"
          :has-any-agent="assistant.agents.value.length > 0"
          :stock="assistant.activeStock.value"
          @refresh-agents="assistant.refreshAgents()"
          @open-settings="assistant.openSettings"
          @pick-prompt="handlePickPrompt"
        />

        <AssistantComposer
          :draft="assistant.draft.value"
          :streaming="assistant.streaming.value"
          :disabled="assistant.bindingState.value !== 'ready'"
          :has-messages="assistant.hasMessages.value"
          :active-stock="assistant.activeStock.value"
          :selectable-stocks="assistant.selectableStocks.value"
          :pending-switch-stock="assistant.pendingSwitchStock.value"
          :error="assistant.composerError.value"
          @update:draft="assistant.setDraft"
          @select-stock="assistant.selectLinkedStock"
          @switch-page-stock="assistant.switchToPageStock"
          @send="assistant.send()"
          @stop="assistant.stop"
        />
      </section>
    </div>

    <AssistantSettingsDialog
      :open="assistant.settingsOpen.value"
      :agents="assistant.agents.value"
      :loading="assistant.agentsLoading.value"
      :error="assistant.agentsError.value"
      :bound-agent-id="assistant.boundAgentId.value"
      :binding-state="assistant.bindingState.value"
      @close="assistant.closeSettings"
      @refresh="assistant.refreshAgents({ preserveNotice: true })"
      @save="assistant.saveBoundAgent"
      @clear="assistant.clearBoundAgent"
    />
  </template>
</template>

<style scoped>
.assistant-root {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 40;
}

.assistant-launcher {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 12px 18px;
  border: 0;
  border-radius: 999px;
  background: var(--accent);
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  box-shadow: 0 10px 26px rgba(37, 54, 92, 0.28);
  transition: background 0.15s, transform 0.15s;
}

.assistant-launcher:hover {
  background: var(--accent-hover);
  transform: translateY(-1px);
}

.launcher-dot {
  position: absolute;
  top: 7px;
  right: 9px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #dce4f4;
  border: 1.5px solid var(--accent);
}

.assistant-panel {
  width: 400px;
  height: min(640px, calc(100vh - 48px));
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 18px;
  background: var(--surface);
  border: 1px solid var(--field-border);
  box-shadow: 0 20px 56px rgba(32, 42, 59, 0.18);
}

@media (max-width: 800px) {
  .assistant-root {
    right: 16px;
    bottom: 16px;
  }

  .assistant-panel {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100dvh;
    border-radius: 0;
    border: 0;
    box-shadow: none;
  }
}
</style>
