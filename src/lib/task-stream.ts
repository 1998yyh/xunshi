/* eslint-disable no-unused-vars -- TypeScript 校验接口签名参数。 */
import { SessionError } from './browser-session.ts'

export type TaskStatus = 'pending' | 'running' | 'paused' | 'retry_wait' | 'waiting_children'
  | 'waiting_reconciliation' | 'waiting_approval' | 'completed' | 'failed' | 'cancelled'
export interface TaskRef {
  taskId: string
  version: string
  status: TaskStatus
  currentRunId?: string | null
  conversationId?: string | null
  inputText?: string
  pauseRequested?: boolean
  waitReason?: string | null
  hasUnresolvedOperations?: boolean
  resultMessageId?: string | null
  lastErrorMessage?: string | null
  operations?: { operationId: string; toolName: string; businessOutcome: string; receiptId?: string | null }[]
}
export interface TaskFrame { id?: string; event: string; data: Record<string, unknown> }
export type TaskAction = 'cancel' | 'pause' | 'resume'

interface TaskApi {
  createTask(conversationId: string, text: string, key: string): Promise<TaskRef>
  getTask(id: string, signal?: AbortSignal): Promise<TaskRef>
  subscribeTask(id: string, cursor: string, receive: (frame: TaskFrame) => void, signal: AbortSignal): Promise<void>
  controlTask(id: string, action: TaskAction, expectedVersion: string, key: string): Promise<TaskRef>
}

export function terminal(task: TaskRef) {
  return ['completed', 'failed', 'cancelled'].includes(task.status)
}

function transient(error: unknown) {
  return error instanceof TypeError || (error instanceof Error && error.name === 'TimeoutError')
    || (error instanceof SessionError && [408, 502, 503, 504].includes(error.status))
}

/** 自动重试耗尽后，超时、网络异常和服务端错误均无法证明任务未受理。 */
export function acceptanceUnknown(error: unknown) {
  return transient(error) || !(error instanceof SessionError) || error.status === 0 || error.status >= 500
}

// 仅重试同一写入意图，始终使用原键和原请求体。身份变化或明确拒绝时不重发。
async function onceMore<T>(write: () => Promise<T>, current: () => boolean) {
  try { return await write() }
  catch (error) {
    if (!current() || !transient(error)) throw error
    return write()
  }
}

function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve() }, ms)
    function stop() { clearTimeout(timer); reject(signal.reason) }
    signal.addEventListener('abort', stop, { once: true })
  })
}

const statuses: Record<string, TaskStatus> = {
  'task.created': 'pending', 'task.claimed': 'running', 'task.paused': 'paused',
  'task.resumed': 'pending', 'task.completed': 'completed', 'task.failed': 'failed', 'task.cancelled': 'cancelled',
}
const decimal = (value: unknown): value is string => typeof value === 'string' && /^\d{1,20}$/.test(value)
class SequenceGap extends Error {}

/** 每次发送各持有一份状态。持久事件游标和模型尝试内的临时块序号互不覆盖。 */
export class TaskStream {
  private readonly api: TaskApi
  private readonly current: () => boolean
  private readonly changed: (task: TaskRef) => void
  private readonly accepted: Promise<TaskRef>
  private subscription?: AbortController
  private cancelling?: Promise<TaskRef>
  task?: TaskRef
  private cursor = '0'
  private attempt = ''
  private chunk = 0
  private readonly closedAttempts = new Set<string>()
  private readonly completedSteps = new Set<string>()
  private finalModel = false
  private committedEvent = false

  constructor(api: TaskApi, input: { conversationId: string; text: string; key: string } | TaskRef,
    current: () => boolean, changed: (task: TaskRef) => void = () => {}) {
    this.api = api
    this.current = current
    this.changed = changed
    // POST 不与 SSE 共用 AbortSignal。受理响应迟到时，停止命令仍能取得原任务 ID。
    this.accepted = ('taskId' in input ? Promise.resolve(input) :
      onceMore(() => api.createTask(input.conversationId, input.text, input.key), current)
    ).then(task => this.update(task))
  }

  private update(next: TaskRef) {
    if (!next.taskId || !decimal(next.version) || (this.task && next.taskId !== this.task.taskId)) {
      throw new Error('任务响应与当前请求不匹配')
    }
    if (this.task && (BigInt(next.version) < BigInt(this.task.version)
      || (terminal(this.task) && next.status !== this.task.status))) return this.task
    this.task = next
    if (this.current()) this.changed(next)
    return next
  }

  async control(action: TaskAction): Promise<TaskRef> {
    await this.accepted
    for (let tries = 0; ; tries++) {
      const task = this.task!
      if (terminal(task)) return task
      if (!this.current()) throw new DOMException('登录身份已变化', 'AbortError')
      const key = crypto.randomUUID()
      try {
        const result = await onceMore(() => this.api.controlTask(task.taskId, action, task.version, key), this.current)
        return this.update(result)
      } catch (error) {
        if (!(error instanceof SessionError) || error.status !== 409 || !this.current()) throw error
        const latest = this.update(await this.api.getTask(task.taskId))
        // 受理和认领可能发生在用户点停止的同一瞬间。仅取消在取回新版本后再次尝试。
        if (terminal(latest)) return latest
        if (action !== 'cancel' || tries > 0 || latest.version === task.version) throw error
      }
    }
  }

  cancel(): Promise<TaskRef> {
    this.cancelling ??= this.control('cancel').then(task => {
      if (terminal(task)) this.subscription?.abort()
      return task
    }).finally(() => { this.cancelling = undefined })
    return this.cancelling
  }

  // 已经结束的任务只推送终态快照，不能用可能截短的 resultSummary 代替完整回答。
  get needsHistory() { return !this.committedEvent || !this.finalModel }

  private receive(frame: TaskFrame, emit: (frame: TaskFrame) => void) {
    const { event, data, id } = frame
    const task = this.task!
    if (event === 'task.snapshot') {
      const view = data.task as TaskRef
      if (!view || view.taskId !== task.taskId) throw new Error('订阅返回了其他任务的快照')
      if (data.cursorReset === true) {
        this.cursor = '0'
        this.closedAttempts.clear()
        this.completedSteps.clear()
        this.attempt = ''
        this.chunk = 0
        this.finalModel = this.committedEvent = false
        emit({ event: 'task.reset', data: {} })
      }
      if (this.attempt && task.currentRunId !== view.currentRunId) this.clearDraft(emit)
      this.update(view)
      return
    }
    if (terminal(task) || data.taskId !== task.taskId) return
    const payload = data.payload as Record<string, unknown> | undefined
    if (!payload || typeof payload !== 'object') throw new Error('任务事件格式不正确')
    const attempt = String(data.attemptId ?? '')
    const step = String(data.stepId ?? '')
    if (['draft.snapshot', 'text.delta', 'reasoning.delta'].includes(event)) {
      if (!attempt || !data.runId || data.runId !== task.currentRunId || this.closedAttempts.has(attempt) || this.completedSteps.has(step)) return
      const seq = Number(data.chunkSeq ?? payload.lastChunkSeq)
      if (!Number.isSafeInteger(seq) || seq <= 0) return
      if (attempt !== this.attempt) {
        this.clearDraft(emit)
        this.attempt = attempt
        this.chunk = 0
        emit({ event: 'model.started', data: {} })
      }
      if (seq <= this.chunk) return
      if (event !== 'draft.snapshot' && seq !== this.chunk + 1) throw new SequenceGap()
      emit({ event, data: payload })
      this.chunk = seq
      return
    }
    const sequence = id ?? data.sequence
    if (!decimal(sequence) || (data.sequence !== undefined && sequence !== data.sequence)) throw new SequenceGap()
    if (BigInt(sequence) <= BigInt(this.cursor)) return
    if (BigInt(sequence) !== BigInt(this.cursor) + 1n) throw new SequenceGap()

    // task.snapshot 可能领先于正在补读的事件。补回展示内容，但不得倒退控制版本。
    if (event.startsWith('task.') && decimal(data.version) && BigInt(data.version) >= BigInt(task.version)) {
      const status = statuses[event] ?? (payload.status as TaskStatus | undefined) ?? task.status
      const currentRunId = event === 'task.claimed' ? String(data.runId) : status === 'running' ? task.currentRunId : null
      if (this.attempt && task.currentRunId !== currentRunId && status !== 'completed') this.clearDraft(emit)
      this.update({
        ...task, status, currentRunId, version: data.version,
        pauseRequested: event === 'task.pause_requested' || payload.pauseRequested === true,
        waitReason: typeof payload.waitReason === 'string' ? payload.waitReason : null,
        hasUnresolvedOperations: typeof payload.hasUnresolvedOperations === 'boolean' ? payload.hasUnresolvedOperations : task.hasUnresolvedOperations,
        resultMessageId: typeof payload.messageId === 'string' ? payload.messageId : task.resultMessageId,
        lastErrorMessage: typeof payload.message === 'string' ? payload.message : task.lastErrorMessage,
      })
    }
    if (event === 'model.failed') {
      if (attempt && this.attempt === attempt) this.clearDraft(emit)
      if (attempt) this.closedAttempts.add(attempt)
    } else if (event === 'model.completed' && (!step || !this.completedSteps.has(step))) {
      if (!this.attempt || attempt !== this.attempt) {
        this.clearDraft(emit)
        emit({ event: 'model.started', data: {} })
      }
      emit({ event, data: payload })
      this.attempt = ''
      if (step) this.completedSteps.add(step)
      if (attempt) this.closedAttempts.add(attempt)
      this.finalModel = !Array.isArray(payload.toolCalls) || !payload.toolCalls.length
    } else if (event.startsWith('tool.') || event.startsWith('delegate.')) {
      emit({ event, data: payload })
    } else if (event === 'task.completed') {
      this.committedEvent = true
      emit({ event, data: payload })
    }
    this.cursor = sequence
  }

  private clearDraft(emit: (frame: TaskFrame) => void) {
    if (!this.attempt) return
    this.closedAttempts.add(this.attempt)
    this.attempt = ''
    emit({ event: 'draft.clear', data: {} })
  }

  async follow(signal: AbortSignal, emit: (frame: TaskFrame) => void): Promise<TaskRef> {
    await this.accepted
    if (this.cancelling) await this.cancelling.catch(() => undefined)
    const subscription = new AbortController()
    this.subscription = subscription
    const reading = AbortSignal.any([signal, subscription.signal])
    try {
      let retries = 0
      const initial = this.task!
      // 同号重放的简要引用可能已是终态。补读详情以保留错误、结果消息 ID 与待核对回执。
      if (terminal(initial) && !('currentRunId' in initial)) {
        reading.throwIfAborted()
        if (!this.current()) throw new DOMException('登录身份已变化', 'AbortError')
        this.update(await this.api.getTask(initial.taskId, reading))
      }
      while (!terminal(this.task!)) {
        reading.throwIfAborted()
        if (!this.current()) throw new DOMException('登录身份已变化', 'AbortError')
        const id = this.task!.taskId
        const before = this.cursor
        try {
          await this.api.subscribeTask(id, this.cursor, frame => {
            reading.throwIfAborted()
            if (this.current()) this.receive(frame, emit)
          }, reading)
        } catch (error) {
          if (!transient(error) && !(error instanceof SequenceGap)) throw error
        }
        if (terminal(this.task!)) break
        reading.throwIfAborted()
        if (before !== this.cursor) retries = 0
        if (retries >= 3) {
          this.update(await this.api.getTask(id, reading))
          if (!terminal(this.task!)) throw new Error('连接意外中断，任务仍在执行。请重新连接。')
          break
        }
        await wait(250 * 2 ** retries++, reading)
      }
    } catch (error) {
      if (!subscription.signal.aborted || !terminal(this.task!)) throw error
    } finally {
      this.subscription = undefined
    }
    return this.task!
  }
}

interface PublishedMessage {
  id: string
  taskId?: string | null
  ordinal?: number | null
  role: string
  content: string
  reasoning?: string | null
  toolCalls?: { id: string; name: string; args: Record<string, unknown> }[] | null
  toolCallId?: string | null
  isError?: boolean
  totalTokens?: number | null
}

/** 用已发布的整轮消息还原终态，拒绝把其他轮次或半轮误当成任务结果。 */
export async function readCommittedTurn(
  api: { messages(id: string, signal: AbortSignal, page: number, taskId: string): Promise<{ items: PublishedMessage[]; totalPages: number }> },
  conversationId: string, task: TaskRef, signal: AbortSignal, emit: (frame: TaskFrame) => void,
) {
  const messages: PublishedMessage[] = []
  const ids = new Set<string>()
  const invalid = () => new Error('任务已完成，暂未读取到完整回复，请重新连接。')
  for (let page = 1; ; page++) {
    const result = await api.messages(conversationId, signal, page, task.taskId)
    signal.throwIfAborted()
    if (result.items.some(message => message.taskId !== task.taskId)) throw new Error('任务结果与当前对话不匹配')
    if (!Number.isSafeInteger(result.totalPages) || !result.items.length) throw invalid()
    for (const item of result.items) {
      if (!item.id || ids.has(item.id)) throw invalid()
      ids.add(item.id)
      messages.push(item)
    }
    if (page >= result.totalPages) break
  }
  messages.reverse()
  const last = messages.at(-1)
  if (messages[0]?.role !== 'user' || last?.role !== 'assistant' || last.toolCalls?.length ||
    (task.resultMessageId && task.resultMessageId !== last.id)) throw invalid()
  const pending = new Set<string>()
  for (const [ordinal, row] of messages.entries()) {
    if (row.ordinal != null && row.ordinal !== ordinal) throw invalid()
    if (!ordinal) continue
    if (row.role === 'assistant' && !pending.size) {
      for (const call of row.toolCalls ?? []) {
        if (!call.id || pending.has(call.id)) throw invalid()
        pending.add(call.id)
      }
    } else if (row.role !== 'tool' || !row.toolCallId || !pending.delete(row.toolCallId)) {
      throw invalid()
    }
  }
  if (pending.size) throw invalid()
  emit({ event: 'task.reset', data: {} })
  for (const message of messages) {
    if (message.role === 'assistant') {
      emit({ event: 'model.started', data: {} })
      emit({ event: 'model.completed', data: { ...message } })
      for (const call of message.toolCalls ?? []) emit({ event: 'tool.started', data: { ...call, callId: call.id } })
    } else if (message.role === 'tool') {
      emit({ event: 'tool.completed', data: { callId: message.toolCallId, content: message.content, isError: message.isError } })
    }
  }
}
