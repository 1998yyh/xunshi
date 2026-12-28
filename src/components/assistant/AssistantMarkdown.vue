<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef } from 'vue'
import { parseAssistantMarkdown } from '../../lib/assistant-markdown'
import AssistantInline from './AssistantInline.vue'

const props = defineProps<{ content: string }>()
const blocks = computed(() => parseAssistantMarkdown(props.content))
const copiedKey = shallowRef('')
let timer: ReturnType<typeof setTimeout> | undefined

async function copyCode(key: string, text: string) {
  try {
    await navigator.clipboard.writeText(text)
    copiedKey.value = key
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (copiedKey.value === key) copiedKey.value = ''
    }, 1500)
  } catch {
    /* 剪贴板不可用时静默降级 */
  }
}

onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <div class="assistant-md">
    <template
      v-for="block in blocks"
      :key="block.key"
    >
      <h3
        v-if="block.kind === 'heading'"
        class="md-heading"
        :class="`md-h${block.level}`"
      >
        <AssistantInline :nodes="block.children" />
      </h3>

      <p
        v-else-if="block.kind === 'paragraph'"
        class="md-paragraph"
      >
        <AssistantInline :nodes="block.children" />
      </p>

      <blockquote
        v-else-if="block.kind === 'blockquote'"
        class="md-quote"
      >
        <p
          v-for="(line, index) in block.lines"
          :key="index"
          class="md-quote-line"
        >
          <AssistantInline :nodes="line" />
        </p>
      </blockquote>

      <ol
        v-else-if="block.kind === 'list' && block.ordered"
        class="md-list md-ol"
      >
        <li
          v-for="(item, index) in block.items"
          :key="index"
          class="md-list-item"
        >
          <AssistantInline :nodes="item" />
        </li>
      </ol>

      <ul
        v-else-if="block.kind === 'list'"
        class="md-list md-ul"
      >
        <li
          v-for="(item, index) in block.items"
          :key="index"
          class="md-list-item"
        >
          <AssistantInline :nodes="item" />
        </li>
      </ul>

      <div
        v-else-if="block.kind === 'table'"
        class="assistant-table-wrap"
      >
        <table class="md-table">
          <thead>
            <tr>
              <th
                v-for="(header, col) in block.headers"
                :key="col"
                class="md-th"
              >
                <AssistantInline :nodes="header" />
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, rowIndex) in block.rows"
              :key="rowIndex"
            >
              <td
                v-for="(cell, col) in row"
                :key="col"
                class="md-td"
              >
                <AssistantInline :nodes="cell" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div
        v-else-if="block.kind === 'code'"
        class="md-code-block"
      >
        <div class="md-code-header">
          <span class="md-code-lang">{{ block.language }}</span>
          <button
            type="button"
            class="md-code-copy"
            @click="copyCode(block.key, block.content)"
          >
            {{ copiedKey === block.key ? '已复制' : '复制' }}
          </button>
        </div>
        <pre class="md-code-pre"><code class="md-code-text">{{ block.content }}</code></pre>
      </div>

      <hr
        v-else-if="block.kind === 'hr'"
        class="md-hr"
      >
    </template>
  </div>
</template>

<style scoped>
.assistant-md {
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 13px;
  line-height: 1.65;
  color: var(--ink);
  word-break: break-word;
}

.md-heading {
  margin: 4px 0 0;
  font-weight: 650;
  line-height: 1.4;
  color: var(--ink);
}

.md-h1 {
  font-size: 15px;
}

.md-h2 {
  font-size: 14px;
}

.md-h3,
.md-h4 {
  font-size: 13px;
}

.md-paragraph {
  margin: 0;
  white-space: pre-wrap;
}

.md-quote {
  margin: 0;
  padding: 6px 10px;
  border-left: 3px solid var(--accent-border);
  background: var(--subtle);
  border-radius: 0 6px 6px 0;
  color: #46536a;
  font-size: 12.5px;
}

.md-quote-line {
  margin: 0;
}

.md-list {
  margin: 0;
  padding-left: 18px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.md-list-item {
  line-height: 1.6;
}

.assistant-table-wrap {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
}

.md-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.md-th {
  padding: 7px 10px;
  text-align: left;
  font-weight: 600;
  color: #46536a;
  background: var(--subtle);
  border-bottom: 1px solid var(--line);
  white-space: nowrap;
}

.md-td {
  padding: 6px 10px;
  border-top: 1px solid var(--line);
  color: var(--ink);
  white-space: nowrap;
}

.md-code-block {
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow: hidden;
  background: var(--subtle);
}

.md-code-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 5px 10px;
  border-bottom: 1px solid var(--line);
  background: var(--canvas);
  font-size: 11px;
  color: var(--muted);
}

.md-code-lang {
  font-weight: 600;
}

.md-code-copy {
  border: 0;
  background: transparent;
  color: var(--accent);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 4px;
}

.md-code-copy:hover {
  background: var(--accent-soft);
}

.md-code-pre {
  margin: 0;
  padding: 10px;
  overflow-x: auto;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px;
  line-height: 1.5;
}

.md-code-text {
  color: var(--ink);
}

.md-hr {
  margin: 4px 0;
  border: 0;
  border-top: 1px solid var(--line);
}
</style>
