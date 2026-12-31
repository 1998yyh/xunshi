import type {
  AssistantBlock,
  AssistantStreamEvent,
  AssistantTextBlock,
  AssistantToolCall,
  AssistantTurn,
  AssistantTurnStatus,
} from '../types.ts'

const TOOL_LABELS: Record<string, string> = {
  web_search: '联网搜索',
  calculator: '计算器',
  delegate_task: '子任务分析',
}

export function formatToolLabel(name: string): string {
  return Object.hasOwn(TOOL_LABELS, name) ? TOOL_LABELS[name]! : name
}

export function createAssistantTurn(id: string, startedAt?: number): AssistantTurn {
  return { id, blocks: [], status: 'running', startedAt, roundEnded: false }
}

/** 最后一次工具调用之前的文字属于过渡过程，正式回复仅展示其后正文。 */
export function splitAssistantTurnBlocks(turn: AssistantTurn) {
  const process: AssistantBlock[] = []
  const answer: AssistantTextBlock[] = []
  let lastTool = turn.blocks.length - 1
  while (lastTool >= 0 && turn.blocks[lastTool]?.kind !== 'tool') lastTool--
  turn.blocks.forEach((block, index) => {
    if (block.kind !== 'tool' && !block.content.trim()) return
    if (block.kind === 'text' && !block.interim && index > lastTool) answer.push(block)
    else process.push(block)
  })
  return { process, answer }
}

function asText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function getTextBlock(turn: AssistantTurn, kind: 'text' | 'reasoning'): AssistantTextBlock {
  const key = kind === 'text' ? 'textIndex' : 'reasoningIndex'
  let index = turn[key]
  if (index === undefined) {
    index = turn.blocks.length
    turn.blocks.push({ kind, id: `${turn.id}:${kind}:${index}`, content: '' })
    turn[key] = index
  }
  return turn.blocks[index] as AssistantTextBlock
}

function findRoundTool(turn: AssistantTurn, callId: unknown): AssistantToolCall | undefined {
  for (let i = turn.blocks.length - 1; i >= (turn.roundStart ?? 0); i--) {
    const block = turn.blocks[i]
    if (block?.kind === 'tool' && block.callId === callId) return block
  }
  return undefined
}

export function applyAssistantStreamEvent(
  turn: AssistantTurn,
  { event, data }: AssistantStreamEvent,
  now = Date.now(),
): void {
  switch (event) {
    case 'task.reset':
      turn.blocks = []
      turn.textIndex = turn.reasoningIndex = turn.roundStart = undefined
      turn.roundEnded = false
      break
    case 'draft.clear':
      turn.blocks.splice(turn.roundStart ?? turn.blocks.length)
      turn.textIndex = turn.reasoningIndex = undefined
      turn.roundEnded = false
      break
    case 'draft.snapshot':
      if (data.reasoning || turn.reasoningIndex !== undefined) getTextBlock(turn, 'reasoning').content = asText(data.reasoning)
      if (data.text || turn.textIndex !== undefined) getTextBlock(turn, 'text').content = asText(data.text)
      break
    case 'model.started':
      turn.roundStart = turn.blocks.length
      turn.textIndex = undefined
      turn.reasoningIndex = undefined
      turn.roundEnded = false
      break
    case 'text.delta':
      getTextBlock(turn, 'text').content += asText(data.text)
      break
    case 'reasoning.delta':
      getTextBlock(turn, 'reasoning').content += asText(data.text)
      break
    case 'tool.started': {
      if (typeof data.callId !== 'string' || typeof data.name !== 'string' || findRoundTool(turn, data.callId)) break
      const args = data.args && typeof data.args === 'object' && !Array.isArray(data.args)
        ? data.args as Record<string, unknown>
        : {}
      turn.blocks.push({
        kind: 'tool',
        id: `${turn.id}:tool:${turn.blocks.length}`,
        callId: data.callId,
        name: data.name,
        args,
        content: '',
        status: 'running',
        startedAt: now,
      })
      turn.roundEnded = false
      break
    }
    case 'tool.uncertain':
    case 'tool.completed': {
      const tool = findRoundTool(turn, data.callId)
      if (tool?.status === 'running' || (tool?.status === 'interrupted' && event === 'tool.completed')) {
        tool.content = asText(data.content)
        tool.status = event === 'tool.uncertain' || data.interrupted === true ? 'interrupted' : data.isError === true ? 'error' : 'done'
        if (tool.startedAt !== undefined) tool.elapsedMs = Math.max(0, now - tool.startedAt)
      }
      break
    }
    case 'model.completed': {
      if (asText(data.content) || turn.textIndex !== undefined) getTextBlock(turn, 'text').content = asText(data.content)
      if (asText(data.reasoning) || turn.reasoningIndex !== undefined) getTextBlock(turn, 'reasoning').content = asText(data.reasoning)
      const hasTools = Array.isArray(data.toolCalls) && data.toolCalls.length > 0
      if (hasTools && turn.textIndex !== undefined) {
        getTextBlock(turn, 'text').interim = true
      }
      turn.roundEnded = !hasTools
      break
    }
    case 'error':
      throw new Error(asText(data.message) || '执行失败，请稍后重试')
  }
}

export function finishAssistantTurn(
  turn: AssistantTurn,
  status: AssistantTurnStatus,
  now = Date.now(),
  error?: string,
): void {
  turn.status = status
  turn.error = error
  if (turn.startedAt !== undefined) turn.elapsedMs = Math.max(0, now - turn.startedAt)
  for (const block of turn.blocks) {
    if (block.kind === 'tool' && block.status === 'running') {
      block.status = 'interrupted'
    }
  }
}

export function cloneAssistantTurn(turn: AssistantTurn): AssistantTurn {
  return { ...turn, blocks: turn.blocks.map((block) => ({ ...block })) }
}

/** 仅当模型完成当前最终轮且无运行中工具调用时，才视为完整回复。 */
export function isAssistantTurnComplete(turn: AssistantTurn): boolean {
  return turn.roundEnded && !turn.blocks.some((block) => block.kind === 'tool' && block.status === 'running')
}
