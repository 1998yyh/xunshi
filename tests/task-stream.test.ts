import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SessionError } from '../src/lib/browser-session.ts'
import { createSseDecoder, watchStream } from '../src/lib/sse.ts'
import { acceptanceUnknown, readCommittedTurn, TaskStream, type TaskFrame, type TaskRef } from '../src/lib/task-stream.ts'

type Api = ConstructorParameters<typeof TaskStream>[0]
const request = { conversationId: 'c', text: '同一意图', key: 'original' }
const running: TaskRef = { taskId: 't', status: 'running', version: '2', currentRunId: 'r' }
const done: TaskRef = { ...running, status: 'completed', version: '3', currentRunId: null, resultMessageId: 'a' }
const signal = () => new AbortController().signal
function mock(overrides: Partial<Api>): Api {
  return {
    async createTask() { return running },
    async getTask() { throw new Error('意外查询') },
    async controlTask() { throw new Error('意外控制') },
    async subscribeTask() { throw new Error('意外订阅') },
    ...overrides,
  }
}

function persisted(id: string, event: string, payload: Record<string, unknown> = {}): TaskFrame {
  return { id, event, data: {
    taskId: 't', runId: 'r', sequence: id, version: event === 'task.created' ? '1' : event === 'task.completed' ? '3' : '2',
    attemptId: 'a1', stepId: 's1', payload,
  } }
}

function draft(seq: number, text: string, event = 'text.delta', runId = 'r'): TaskFrame {
  return { event, data: {
    taskId: 't', runId, chunkSeq: seq, attemptId: 'a1', stepId: 's1', payload: { text },
  } }
}

test('SSE 游标保留 64 位十进制精度，空闲计时可取消', async () => {
  const events: TaskFrame[] = []
  const decoder = createSseDecoder(frame => events.push(frame))
  decoder.push('id: 9007199254740')
  decoder.push('993\r\nevent: tool.started\r\ndata: {}\r\n\r\n: keep-alive\n\n')
  decoder.finish()
  assert.equal(events[0]?.id, '9007199254740993')
  const watched = watchStream(signal(), 5)
  watched.touch()
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.equal(watched.signal.reason.name, 'TimeoutError')
  const closed = watchStream(signal(), 5)
  closed.clear()
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.equal(closed.signal.aborted, false)
})

test('受理丢响应只同键重试一次，已完成时读取原任务详情，换号后禁止重试', async () => {
  const calls: string[] = []
  const api = mock({
    async createTask(id, text, key) {
      calls.push([id, text, key].join('-'))
      if (calls.length === 1) throw new TypeError('network')
      return { taskId: 't', status: 'completed', version: '3' }
    },
    async getTask() { return done },
  })
  const stream = new TaskStream(api, request, () => true)
  assert.deepEqual(await stream.follow(signal(), () => {}), done)
  assert.equal(stream.needsHistory, true)
  assert.deepEqual(calls, ['c-同一意图-original', 'c-同一意图-original'])
  calls.length = 0
  const expired = new TaskStream(api, request, () => false)
  await assert.rejects(expired.follow(signal(), () => {}), TypeError)
  assert.equal(calls.length, 1)
})

test('临时块缺失带最后持久游标重连，补全草稿并忽略旧运行、重复块与定稿后的迟到增量', async () => {
  const cursors: string[] = []
  const frames: TaskFrame[] = []
  const api = mock({
    async subscribeTask(_id, cursor, emit) {
      cursors.push(cursor)
      emit({ event: 'task.snapshot', data: { task: running, cursor: '3' } })
      emit(persisted('1', 'task.created', { status: 'pending' }))
      if (cursors.length === 1) {
        emit(draft(1, '一'))
        emit(draft(3, '三'))
        return
      }
      emit(draft(3, '一二三', 'draft.snapshot'))
      emit(draft(3, '三'))
      emit(draft(4, '过期', 'text.delta', 'old-run'))
      emit(draft(4, '四'))
      emit(persisted('2', 'model.completed', { content: '一二三四' }))
      emit(persisted('2', 'model.completed', { content: '重复' }))
      emit(draft(5, '迟到'))
      emit(persisted('3', 'task.completed', { messageId: 'a' }))
    },
  })
  const stream = new TaskStream(api, running, () => true)
  const result = await stream.follow(signal(), frame => frames.push(frame))
  assert.equal(result.status, 'completed')
  assert.equal(result.resultMessageId, 'a')
  assert.deepEqual(cursors, ['0', '1'])
  assert.deepEqual(frames.map(f => f.event), ['model.started', 'text.delta', 'draft.snapshot', 'text.delta', 'model.completed', 'task.completed'])
  assert.equal(stream.needsHistory, false)
})

test('权威事件缺口不能越过，游标重置时清空原进度，模型定稿不能代替任务成功', async () => {
  const cursors: string[] = []
  const frames: TaskFrame[] = []
  const api = mock({
    async subscribeTask(_id, cursor, emit) {
      cursors.push(cursor)
      if (cursors.length === 1) {
        emit(persisted('1', 'model.completed', { content: '不能提前完成' }))
        emit(persisted('3', 'task.completed'))
        return
      }
      emit({ event: 'task.snapshot', data: { task: running, cursorReset: true } })
      emit(persisted('1', 'model.completed', { content: '新模型' }))
      emit(persisted('2', 'task.failed', { message: '提交失败' }))
    },
  })
  const stream = new TaskStream(api, running, () => true)
  const result = await stream.follow(signal(), frame => frames.push(frame))
  assert.deepEqual(cursors, ['0', '1'])
  assert.equal(result.status, 'failed')
  assert.equal(result.lastErrorMessage, '提交失败')
  assert.deepEqual(frames.map(f => f.event), ['model.started', 'model.completed', 'task.reset', 'model.started', 'model.completed'])
})

test('停止等待迟到的受理确认，重复点击合并，版本冲突读取新版本，网络重试沿用命令键', async () => {
  const calls: { key: string; version: string }[] = []
  const api = mock({
    async createTask() { return { ...running, status: 'pending', version: '1', currentRunId: null } },
    async getTask() { return running },
    async controlTask(id, action, version, key) {
      assert.equal(id, 't')
      assert.equal(action, 'cancel')
      calls.push({ version, key })
      if (calls.length === 1) throw new SessionError('认领已发生', 409)
      if (calls.length === 2) throw new TypeError('network')
      return { ...done, status: 'cancelled' }
    },
  })
  const stream = new TaskStream(api, request, () => true)
  const settled = await Promise.all([stream.follow(signal(), () => {}), stream.cancel(), stream.cancel()])
  assert.ok(settled.every(task => task.status === 'cancelled'))
  assert.deepEqual(calls.map(x => x.version), ['1', '2', '2'])
  assert.notEqual(calls[0]?.key, calls[1]?.key)
  assert.equal(calls[1]?.key, calls[2]?.key)
})

test('已提交的终态优先于同时发出的停止命令，禁止重发创建', async () => {
  const api = mock({
    async controlTask() { throw new SessionError('已完成', 409) },
    async getTask() { return done },
    async createTask() { throw new Error('不应重发') },
  })
  const stream = new TaskStream(api, running, () => true)
  assert.equal((await stream.cancel()).status, 'completed')
  assert.equal(stream.needsHistory, true)
})

test('跨页重建完整轮次，只接受该任务的连续消息和完整工具配对', async () => {
  const messages = [
    { id: 'q', ordinal: 0, taskId: 't', role: 'user', content: '问题' },
    { id: 'call', ordinal: 1, taskId: 't', role: 'assistant', content: '查询', toolCalls: [{ id: 'tool', name: 'query', args: {} }] },
    { id: 'result', ordinal: 2, taskId: 't', role: 'tool', content: '结果', toolCallId: 'tool' },
    { id: 'a', ordinal: 3, taskId: 't', role: 'assistant', content: '长结果'.repeat(5000) },
  ]
  const api = { async messages(_id: string, _signal: AbortSignal, page: number, taskId: string) {
    assert.equal(taskId, 't')
    return { items: messages.slice().reverse().slice((page - 1) * 2, page * 2), totalPages: 2 }
  } }
  const frames: TaskFrame[] = []
  await readCommittedTurn(api, 'c', done, signal(), frame => frames.push(frame))
  assert.deepEqual(frames.map(f => f.event), ['task.reset', 'model.started', 'model.completed', 'tool.started', 'tool.completed', 'model.started', 'model.completed'])
  assert.equal(frames.at(-1)?.data.content, messages[3]!.content)
  messages[2]!.taskId = 'other-task'
  await assert.rejects(readCommittedTurn(api, 'c', done, signal(), () => {}), /不匹配/)
  messages[2]!.taskId = 't'
  messages[2]!.toolCallId = 'unexpected'
  await assert.rejects(readCommittedTurn(api, 'c', done, signal(), () => {}), /完整回复/)
})

test('模型尝试中断时撤回旧草稿，迟到文本不能污染同一步骤的新回答', async () => {
  const frames: TaskFrame[] = []
  const stream = new TaskStream(mock({
    async subscribeTask(_id, _cursor, emit) {
      emit(draft(1, '原草稿'))
      emit(persisted('1', 'model.failed'))
      emit(draft(2, '旧尝试的迟到文本'))
      const next = draft(1, '新草稿')
      next.data.attemptId = 'a2'
      emit(next)
      const complete = persisted('2', 'model.completed', { content: '新回答' })
      complete.data.attemptId = 'a2'
      emit(complete)
      emit(persisted('3', 'task.completed'))
    },
  }), request, () => true)
  await stream.follow(signal(), frame => frames.push(frame))
  assert.equal(frames.filter(frame => frame.event === 'draft.clear').length, 1)
  assert.deepEqual(frames.filter(frame => frame.event === 'text.delta').map(frame => frame.data.text), ['原草稿', '新草稿'])
  assert.equal(frames.find(frame => frame.event === 'model.completed')?.data.content, '新回答')
})


test('受理超时不能丢掉原请求键，明确拒绝和占用冲突不当成丢包', () => {
  for (const error of [new TypeError('断网'), new DOMException('超时', 'TimeoutError'), new Error('数据不完整')]) {
    assert.equal(acceptanceUnknown(error), true)
  }
  for (const status of [0, 408, 500, 502, 503, 504]) assert.equal(acceptanceUnknown(new SessionError('未知', status)), true)
  for (const status of [400, 401, 403, 404, 409, 410, 422]) assert.equal(acceptanceUnknown(new SessionError('拒绝', status)), false)
})
