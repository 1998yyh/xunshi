import type { AssistantStreamEvent } from '../types.ts'

const MAX_BUFFER_LENGTH = 2_000_000

/**
 * 流式 SSE 帧解码器：支持跨 chunk 缓冲、CRLF/LF 分帧与多行 data 拼接，
 * 对单帧超长或非法 JSON 主动抛出异常以中断损坏流。
 */
// eslint-disable-next-line no-unused-vars -- 函数类型签名参数由 TypeScript 检查。
export function createSseDecoder(onEvent: (event: AssistantStreamEvent) => void) {
  let buffer = ''

  function dispatch(frame: string) {
    if (frame.length > 2_000_000) throw new Error('单条流式事件过大，已停止接收')
    let event = 'message'
    let id: string | undefined
    const data: string[] = []
    for (const line of frame.split(/\r?\n/)) {
      if (line.startsWith('id:')) id = line.slice(3).trim()
      if (line.startsWith('event:')) event = line.slice(6).trim()
      if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''))
    }
    if (!data.length) return
    const raw = data.join('\n')
    if (raw === '[DONE]') return
    let payload: unknown
    try {
      payload = JSON.parse(raw)
    } catch {
      throw new Error('服务返回了无法解析的流式数据')
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('流式事件格式不正确')
    }
    onEvent({ ...(id !== undefined ? { id } : {}), event, data: payload as Record<string, unknown> })
  }

  return {
    push(text: string) {
      buffer += text
      let match: RegExpExecArray | null
      while ((match = /\r?\n\r?\n/.exec(buffer))) {
        const frame = buffer.slice(0, match.index)
        buffer = buffer.slice(match.index + match[0].length)
        dispatch(frame)
      }
      if (buffer.length > MAX_BUFFER_LENGTH) {
        throw new Error('单条流式事件过大，已停止接收')
      }
    },
    finish() {
      if (buffer.trim()) dispatch(buffer)
      buffer = ''
    },
  }
}

/** 服务端每 15 秒发心跳。只在连续三个周期没有字节时中断本次订阅，由任务层携游标重连。 */
export function watchStream(signal: AbortSignal, timeout = 45_000) {
  const idle = new AbortController()
  let timer: ReturnType<typeof setTimeout>
  const clear = () => clearTimeout(timer)
  function touch() {
    clear()
    timer = setTimeout(() => idle.abort(new DOMException('订阅心跳超时', 'TimeoutError')), timeout)
  }
  touch()
  return { signal: AbortSignal.any([signal, idle.signal]), touch, clear }
}
