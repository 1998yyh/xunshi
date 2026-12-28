<script setup lang="ts">
import type { InlineNode } from '../../lib/assistant-markdown'

defineOptions({ name: 'AssistantInline' })
defineProps<{ nodes: readonly InlineNode[] }>()
</script>

<template>
  <template
    v-for="(node, index) in nodes"
    :key="index"
  >
    <strong
      v-if="node.kind === 'strong'"
      class="md-strong"
    ><AssistantInline :nodes="node.children" /></strong>
    <em
      v-else-if="node.kind === 'em'"
      class="md-em"
    ><AssistantInline :nodes="node.children" /></em>
    <code
      v-else-if="node.kind === 'code'"
      class="md-code"
    >{{ node.text }}</code>
    <a
      v-else-if="node.kind === 'link'"
      :href="node.href"
      target="_blank"
      rel="noopener noreferrer"
      class="md-link"
    >{{ node.text }}</a>
    <template v-else>
      {{ node.text }}
    </template>
  </template>
</template>

<style scoped>
.md-strong {
  font-weight: 600;
  color: var(--ink);
}

.md-em {
  font-style: italic;
}

.md-code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--subtle);
  border: 1px solid var(--line);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  color: var(--ink);
}

.md-link {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 2px;
  word-break: break-all;
}

.md-link:hover {
  color: var(--accent-hover);
}
</style>
