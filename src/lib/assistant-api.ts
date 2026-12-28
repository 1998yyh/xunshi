import { browserSession } from './browser-session'
import { createSseDecoder } from './sse'
import type { AssistantAgent, AssistantStreamEvent } from '../types'

interface AgentPage {
  items: AssistantAgent[]
  total: number
  page: number
  limit: number
  totalPages: number
}

export type ResearchConversationContext =
  | { kind: 'general' }
  | { kind: 'stock'; date: string; code: string }

export interface CreateResearchConversationPayload {
  agentId: string
  title?: string
  context: ResearchConversationContext
}

const MAX_AGENT_PAGES = 20

export const assistantApi = {
  async listAgents(signal?: AbortSignal): Promise<AssistantAgent[]> {
    const items: AssistantAgent[] = []
    for (let page = 1; page <= MAX_AGENT_PAGES; page++) {
      const result = await browserSession.request<AgentPage>(`/api/agents?page=${page}&limit=100`, { signal })
      items.push(...result.items.filter((item) => item.isActive))
      if (page >= result.totalPages || !result.items.length) break
    }
    return items
  },

  createConversation(payload: CreateResearchConversationPayload, signal?: AbortSignal) {
    return browserSession.request<{ id: string }>('/api/stock-research/conversations', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    })
  },

  async streamMessage(
    conversationId: string,
    content: string,
    // eslint-disable-next-line no-unused-vars -- 函数类型签名参数由 TypeScript 检查。
    onEvent: (event: AssistantStreamEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
    try {
      const { response, revision } = await browserSession.open(
        `/api/stock-research/conversations/${encodeURIComponent(conversationId)}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({ content }),
          headers: { Accept: 'text/event-stream' },
          signal,
        },
      )
      if (!response.headers.get('Content-Type')?.includes('text/event-stream') || !response.body) {
        throw new Error('服务未返回流式响应')
      }
      reader = response.body.getReader()
      const textDecoder = new TextDecoder()
      const sseDecoder = createSseDecoder(onEvent)
      while (true) {
        const { value, done } = await reader.read()
        // 每个数据块都复核身份代际，防止登出或切换账号后将旧流写入新界面。
        browserSession.assertRevision(revision)
        if (signal.aborted) throw new DOMException('已停止生成', 'AbortError')
        if (done) break
        sseDecoder.push(textDecoder.decode(value, { stream: true }))
      }
      sseDecoder.push(textDecoder.decode())
      sseDecoder.finish()
    } finally {
      await reader?.cancel().catch(() => {})
      reader?.releaseLock()
    }
  },
}
