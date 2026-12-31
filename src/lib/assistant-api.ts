import { browserSession } from './browser-session.ts'
import type { TaskAction, TaskRef } from './task-stream.ts'
import { createSseDecoder, watchStream } from './sse.ts'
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

export interface TurnMessage {
  id: string
  taskId: string
  role: string
  content: string
  reasoning?: string | null
  toolCalls?: { id: string; name: string; args: Record<string, unknown> }[] | null
  toolCallId?: string | null
  isError?: boolean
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

  createTask(conversationId: string, text: string, key: string) {
    return browserSession.request<TaskRef>('/api/agent/v2/tasks', {
      method: 'POST', headers: { 'Idempotency-Key': key },
      body: JSON.stringify({ conversationId, mode: 'turn', input: { text } }),
      signal: AbortSignal.timeout(15_000),
    })
  },

  getTask(id: string, signal?: AbortSignal) {
    return browserSession.request<TaskRef>(`/api/agent/v2/tasks/${encodeURIComponent(id)}`, {
      signal: AbortSignal.any([AbortSignal.timeout(15_000), ...(signal ? [signal] : [])]),
      headers: { 'X-Tuanzi-Session-Touch': 'false' },
    })
  },

  controlTask(id: string, action: TaskAction, expectedVersion: string, key: string) {
    return browserSession.request<TaskRef>(`/api/agent/v2/tasks/${encodeURIComponent(id)}/${action}`, {
      method: 'POST', headers: { 'Idempotency-Key': key },
      body: JSON.stringify({ expectedVersion }), signal: AbortSignal.timeout(10_000),
    })
  },

  messages(conversationId: string, signal: AbortSignal, page: number, taskId: string) {
    const query = new URLSearchParams({ taskId, page: String(page), limit: '100' })
    return browserSession.request<{ items: TurnMessage[]; totalPages: number }>(
      `/api/conversations/${encodeURIComponent(conversationId)}/messages?${query}`, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
        headers: { 'X-Tuanzi-Session-Touch': 'false' },
      },
    )
  },

  async subscribeTask(
    taskId: string,
    cursor: string,
    // eslint-disable-next-line no-unused-vars -- 函数类型签名参数由 TypeScript 检查。
    onEvent: (event: AssistantStreamEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    const watch = watchStream(signal)
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined
    try {
      const { response, revision } = await browserSession.open(
        `/api/agent/v2/tasks/${encodeURIComponent(taskId)}/events`,
        {
          method: 'GET',
          headers: {
            Accept: 'text/event-stream', 'X-Tuanzi-Session-Touch': 'false',
            ...(cursor !== '0' ? { 'Last-Event-ID': cursor } : {}),
          },
          signal: watch.signal,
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
        watch.signal.throwIfAborted()
        watch.touch()
        // 每个数据块都复核身份代际，防止登出或切换账号后将旧流写入新界面。
        browserSession.assertRevision(revision)
        if (done) break
        sseDecoder.push(textDecoder.decode(value, { stream: true }))
      }
      sseDecoder.push(textDecoder.decode())
      sseDecoder.finish()
    } catch (error) {
      watch.signal.throwIfAborted()
      throw error
    } finally {
      watch.clear()
      await reader?.cancel().catch(() => {})
      reader?.releaseLock()
    }
  },
}
