import { computed, shallowRef, watch } from 'vue'
import { assistantApi, type ResearchConversationContext } from '../lib/assistant-api'
import {
  applyAssistantStreamEvent,
  cloneAssistantTurn,
  createAssistantTurn,
  finishAssistantTurn,
  isAssistantTurnComplete,
} from '../lib/assistant-events'
import {
  clearSavedAgentId,
  readSavedAgentId,
  resolveBoundAgent,
  writeSavedAgentId,
} from '../lib/assistant-storage'
import { chinaToday, validDate } from '../lib/domain'
import { ApiError } from '../lib/http'
import { acceptanceUnknown, readCommittedTurn, TaskStream, terminal, type TaskFrame, type TaskRef } from '../lib/task-stream'
import { session } from '../lib/session'
import type {
  AssistantAgent,
  AssistantBindingState,
  AssistantMessage,
  AssistantStockContext,
} from '../types'
import { useAssistantContext } from './useAssistantContext'

const MAX_MESSAGE_LENGTH = 10_000
const MAX_TITLE_LENGTH = 80

const extraUsers = new Set(
  String(import.meta.env.VITE_ASSISTANT_USERS ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
)

const isOpen = shallowRef(false)
const settingsOpen = shallowRef(false)
const agents = shallowRef<AssistantAgent[]>([])
const agentsLoaded = shallowRef(false)
const agentsLoading = shallowRef(false)
const agentsError = shallowRef('')
const boundAgentId = shallowRef('')
const agentNotice = shallowRef('')

const linkedStock = shallowRef<AssistantStockContext | null>(null)
const conversationStock = shallowRef<AssistantStockContext | null>(null)
const conversationId = shallowRef('')
const messages = shallowRef<AssistantMessage[]>([])
const draft = shallowRef('')
const streaming = shallowRef(false)
const error = shallowRef('')
const composerError = shallowRef('')
const lastFailedPrompt = shallowRef('')

let manualOverride = false
let lastAutoCode = ''
let contextPromptSent = false
let messageSeq = 0
let agentRequestSeq = 0
let agentController: AbortController | null = null
let streamController: AbortController | null = null
let runSeq = 0
let activeTask: TaskStream | undefined
type SendIntent = { conversationId: string; text: string; key: string }
let reconnect: SendIntent | TaskRef | undefined
let disconnected: TaskStream | undefined

function abortAgents() {
  agentRequestSeq++
  agentController?.abort()
  agentController = null
  agentsLoading.value = false
}

function abortStream() {
  runSeq++
  const pending = activeTask ?? disconnected
  activeTask = disconnected = undefined
  if (pending) void pending.cancel().catch(() => { /* 已切换会话，迟到结果不得回填。 */ })
  streamController?.abort()
  streamController = null
  streaming.value = false
}

function resetConversationState() {
  abortStream()
  reconnect = undefined
  conversationId.value = ''
  conversationStock.value = null
  messages.value = []
  error.value = ''
  composerError.value = ''
  lastFailedPrompt.value = ''
  contextPromptSent = false
}

function resetAll() {
  abortAgents()
  resetConversationState()
  isOpen.value = false
  settingsOpen.value = false
  agents.value = []
  agentsLoaded.value = false
  agentsError.value = ''
  boundAgentId.value = ''
  agentNotice.value = ''
  linkedStock.value = null
  draft.value = ''
  manualOverride = false
  lastAutoCode = ''
}

function normalizeDate(value: string): string {
  const today = chinaToday()
  return validDate(value, today) ? value : today
}

function buildConversationContext(stock: AssistantStockContext | null): ResearchConversationContext {
  if (!stock || !/^\d{6}$/.test(stock.code)) return { kind: 'general' }
  return {
    kind: 'stock',
    code: stock.code,
    date: normalizeDate(stock.date),
  }
}

function buildConversationTitle(prompt: string, stock: AssistantStockContext | null): string {
  const base = stock
    ? `[循势] ${stock.name || stock.code} (${stock.code})`
    : `[循势] ${prompt.replace(/\s+/g, ' ').trim().slice(0, 24)}`
  return base.slice(0, MAX_TITLE_LENGTH)
}

function buildContextPrefix(stock: AssistantStockContext | null, includeContext: boolean): string {
  if (!includeContext || !stock) return ''
  const parts = [
    `股票：${stock.name || stock.code}（${stock.code}）`,
    `查询截止日：${normalizeDate(stock.date)}`,
  ]
  if (stock.signalDate) parts.push(`B 信号日：${stock.signalDate}`)
  if (stock.statusLabel) parts.push(`状态：${stock.statusLabel}`)
  return `[循势页面上下文｜${parts.join('｜')}]\n\n`
}

function resolveFreshStock(stock: AssistantStockContext | null): AssistantStockContext | null {
  if (!stock) return null
  const auto = pageContext.autoStock.value
  if (auto && auto.code === stock.code) return auto
  const candidate = pageContext.candidates.value.find((item) => item.code === stock.code)
  return candidate ?? stock
}

function preserveStockChoice(): { stock: AssistantStockContext | null; override: boolean } {
  const autoCode = pageContext.autoStock.value?.code ?? ''
  if (hasMessages.value) {
    const current = conversationStock.value
    return {
      stock: current,
      override: manualOverride || (current?.code ?? '') !== autoCode,
    }
  }
  if (manualOverride) {
    return { stock: linkedStock.value, override: true }
  }
  return { stock: linkedStock.value ?? pageContext.autoStock.value, override: false }
}

const pageContext = useAssistantContext()

const canUse = computed(() => {
  const user = session.user
  if (!user) return false
  return user.role === 'admin' || extraUsers.has(user.id) || extraUsers.has(user.username)
})

const resolution = computed(() =>
  agentsLoaded.value ? resolveBoundAgent(agents.value, boundAgentId.value) : null,
)

const boundAgent = computed(() => resolution.value?.agent ?? null)

const bindingState = computed<AssistantBindingState>(() => {
  if (!canUse.value || !boundAgentId.value) return 'unbound'
  if (!agentsLoaded.value) {
    if (agentsError.value) return 'error'
    return 'loading'
  }
  return resolution.value?.status ?? 'unavailable'
})

const hasMessages = computed(() => messages.value.length > 0)

const activeStock = computed(() =>
  hasMessages.value ? conversationStock.value : linkedStock.value,
)

const pendingSwitchStock = computed(() => {
  if (!hasMessages.value) return null
  const auto = pageContext.autoStock.value
  if (!auto) return null
  if (conversationStock.value?.code === auto.code) return null
  return auto
})

const selectableStocks = computed(() => {
  const items = [...pageContext.candidates.value]
  if (linkedStock.value && !items.some((item) => item.code === linkedStock.value!.code)) {
    items.unshift(linkedStock.value)
  }
  return items
})

// 未开启对话时，页面自动关联股票变化即同步（尊重用户在当前股下显式取消/手选）
watch(pageContext.autoStock, (nextAuto) => {
  const nextCode = nextAuto?.code ?? ''
  if (hasMessages.value) {
    lastAutoCode = nextCode
    return
  }
  if (nextCode !== lastAutoCode) {
    lastAutoCode = nextCode
    manualOverride = false
    linkedStock.value = nextAuto
    return
  }
  if (!manualOverride) {
    linkedStock.value = nextAuto
  }
})

// 页面数据刷新（例如观察池「立即检查」后 S 状态变更）时，同步未开聊时的已关联股票快照
watch(pageContext.candidates, (nextCandidates) => {
  if (hasMessages.value || !linkedStock.value) return
  const fresh = nextCandidates.find((item) => item.code === linkedStock.value!.code)
  if (fresh) linkedStock.value = fresh
})

watch(
  () => session.revision,
  () => {
    resetAll()
    const user = session.user
    if (user && canUse.value) {
      boundAgentId.value = readSavedAgentId(user.id) ?? ''
    }
  },
  { immediate: true },
)

async function refreshAgents(options: { preserveNotice?: boolean } = {}) {
  const user = session.user
  if (!user || !canUse.value) return
  abortAgents()
  const seq = agentRequestSeq
  const revision = session.revision
  const controller = new AbortController()
  agentController = controller
  agentsLoading.value = true
  agentsError.value = ''
  if (!options.preserveNotice) agentNotice.value = ''

  try {
    const list = await assistantApi.listAgents(controller.signal)
    if (seq !== agentRequestSeq || revision !== session.revision || controller.signal.aborted) return
    agents.value = list
    agentsLoaded.value = true
    if (resolveBoundAgent(list, boundAgentId.value).status === 'ready') {
      agentNotice.value = ''
    }
  } catch (cause) {
    if (seq !== agentRequestSeq || revision !== session.revision || controller.signal.aborted) return
    if (cause instanceof Error && cause.name === 'AbortError') return
    agentsError.value = cause instanceof Error ? cause.message : 'Agent 列表加载失败，请重试'
  } finally {
    if (seq === agentRequestSeq) agentsLoading.value = false
  }
}

function openPanel() {
  if (!canUse.value) return
  isOpen.value = true
  if (!hasMessages.value && !manualOverride && pageContext.autoStock.value) {
    linkedStock.value = pageContext.autoStock.value
    lastAutoCode = pageContext.autoStock.value.code
  }
  if (!agentsLoaded.value && !agentsLoading.value) {
    void refreshAgents({ preserveNotice: true })
  }
}

function closePanel() {
  isOpen.value = false
}

function togglePanel() {
  if (isOpen.value) closePanel()
  else openPanel()
}

function openSettings() {
  if (!canUse.value) return
  settingsOpen.value = true
  if (!agentsLoading.value) {
    void refreshAgents({ preserveNotice: true })
  }
}

function closeSettings() {
  settingsOpen.value = false
}

function saveBoundAgent(agentId: string) {
  const user = session.user
  if (!user || !canUse.value) return
  const exists = agents.value.some((item) => item.id === agentId)
  if (!exists) return
  const changed = boundAgentId.value !== agentId
  boundAgentId.value = agentId
  agentNotice.value = ''
  writeSavedAgentId(user.id, agentId)
  if (changed) {
    // 切换绑定 Agent 统一开启新对话，保留当前关联状态（含显式取消关联）与输入草稿
    const preserved = preserveStockChoice()
    resetConversationState()
    linkedStock.value = preserved.stock
    manualOverride = preserved.override
    lastAutoCode = pageContext.autoStock.value?.code ?? ''
  }
  settingsOpen.value = false
}

function clearBoundAgent() {
  const user = session.user
  if (!user || !canUse.value) return
  const preserved = preserveStockChoice()
  clearSavedAgentId(user.id)
  boundAgentId.value = ''
  agentNotice.value = ''
  resetConversationState()
  linkedStock.value = preserved.stock
  manualOverride = preserved.override
  lastAutoCode = pageContext.autoStock.value?.code ?? ''
  settingsOpen.value = false
}

function startNewChat(nextStock?: AssistantStockContext | null) {
  resetConversationState()
  if (nextStock !== undefined) {
    linkedStock.value = nextStock
    manualOverride = true
  } else {
    linkedStock.value = pageContext.autoStock.value
    lastAutoCode = pageContext.autoStock.value?.code ?? ''
    manualOverride = false
  }
}

function selectLinkedStock(code: string | null) {
  if (hasMessages.value) return
  manualOverride = true
  if (!code) {
    linkedStock.value = null
    return
  }
  const found = selectableStocks.value.find((item) => item.code === code)
  if (found) linkedStock.value = found
}

function switchToPageStock() {
  const auto = pageContext.autoStock.value
  if (!auto) return
  startNewChat(auto)
}

export async function stopAssistantForLogout() {
  const pending = activeTask ?? disconnected
  if (!pending) { abortStream(); return }
  // 退出请求使原 Cookie 失效，先用原身份取消。网络故障不能阻塞用户退出。
  await Promise.race([
    pending.cancel().catch(() => undefined),
    new Promise(resolve => setTimeout(resolve, 1500)),
  ])
  abortStream()
}

async function stop() {
  if (!streaming.value) return
  if (activeTask) {
    const pending = activeTask
    try {
      await pending.cancel()
    } catch {
      if (pending === activeTask) error.value = '未能确认停止，任务可能仍在执行，请重试。'
    }
    return
  }
  abortStream()
  const next = [...messages.value]
  const last = next[next.length - 1]
  if (last?.role === 'assistant' && last.turn?.status === 'running') {
    const turn = cloneAssistantTurn(last.turn)
    finishAssistantTurn(turn, 'stopped', Date.now())
    next[next.length - 1] = { ...last, turn }
    messages.value = next
  }
}

function handleAgentUnavailable(unavailableAgentId: string, promptToPreserve: string) {
  // 保留 localStorage 中的 boundAgentId（不自动切选其他 Agent），仅从启用列表中剔除失效项使状态立刻转为 unavailable
  const preserved = preserveStockChoice()
  agents.value = agents.value.filter((item) => item.id !== unavailableAgentId)
  agentsLoaded.value = true
  resetConversationState()
  linkedStock.value = preserved.stock
  manualOverride = preserved.override
  lastAutoCode = pageContext.autoStock.value?.code ?? ''
  if (promptToPreserve && !draft.value.trim()) {
    draft.value = promptToPreserve
  }
  agentNotice.value = '已绑定的 Agent 已停用或删除，循势不会自动切换到其他 Agent。请在设置中更换绑定，或前往 Admin 重新启用。'
  void refreshAgents({ preserveNotice: true })
}

async function send(promptOverride?: string) {
  const user = session.user
  if (!user || !canUse.value || streaming.value) return
  const raw = (promptOverride ?? draft.value).trim()
  if (!raw) return
  if (bindingState.value !== 'ready' || !boundAgent.value) {
    error.value = '当前绑定的 Agent 不可用，请先在设置中完成绑定。'
    return
  }

  const retry = promptOverride !== undefined ? reconnect : undefined
  if (!retry && (disconnected || reconnect)) {
    composerError.value = '上一条回复尚未确认，请先重试连接或开启新对话。'
    return
  }
  const baseStock = hasMessages.value ? conversationStock.value : linkedStock.value
  const currentStock = !contextPromptSent ? resolveFreshStock(baseStock) : baseStock
  const shouldIncludeContext = !contextPromptSent && Boolean(currentStock)
  const prefix = buildContextPrefix(currentStock, shouldIncludeContext)
  const maxPromptLength = Math.max(0, MAX_MESSAGE_LENGTH - prefix.length)
  if (!retry && raw.length > maxPromptLength) {
    if (promptOverride !== undefined && !draft.value.trim()) {
      draft.value = raw
    }
    composerError.value = `输入内容过长（当前 ${raw.length} 字，最多可发送 ${maxPromptLength} 字），请精简后再试。`
    return
  }

  const usedAgent = boundAgent.value
  if (promptOverride === undefined) draft.value = ''
  error.value = ''
  composerError.value = ''
  lastFailedPrompt.value = ''

  if (currentStock !== baseStock) {
    if (hasMessages.value) conversationStock.value = currentStock
    else linkedStock.value = currentStock
  }

  const outgoing = `${prefix}${raw}`

  const assistantMsgId = `asst-${++messageSeq}`
  const userMsgId = `user-${++messageSeq}`
  const startedAt = Date.now()
  const turn = createAssistantTurn(assistantMsgId, startedAt)

  if (!hasMessages.value) {
    conversationStock.value = currentStock
  }

  messages.value = [
    ...messages.value,
    { id: userMsgId, role: 'user', content: raw, createdAt: new Date(startedAt).toISOString() },
    {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      agentName: usedAgent.name,
      turn,
      createdAt: new Date(startedAt).toISOString(),
    },
  ]

  // eslint-disable-next-line no-unused-vars -- 函数类型签名参数由 TypeScript 检查。
  const patchAssistant = (mutator: (draftTurn: ReturnType<typeof createAssistantTurn>) => void) => {
    const index = messages.value.findIndex((item) => item.id === assistantMsgId)
    if (index < 0) return
    const target = messages.value[index]!
    if (!target.turn) return
    const nextTurn = cloneAssistantTurn(target.turn)
    mutator(nextTurn)
    const nextMessages = [...messages.value]
    nextMessages[index] = { ...target, turn: nextTurn }
    messages.value = nextMessages
  }

  disconnected = undefined
  reconnect = undefined
  abortStream()
  const seq = runSeq
  const revision = session.revision
  const controller = new AbortController()
  streamController = controller
  streaming.value = true
  let stage: 'create' | 'submit' | 'subscribe' = 'create'
  let input: SendIntent | TaskRef | undefined
  const current = () => revision === session.revision && session.user?.id === user.id
  const visible = () => current() && seq === runSeq && !controller.signal.aborted
  const receive = (event: TaskFrame) => {
    if (visible()) patchAssistant(turn => applyAssistantStreamEvent(turn, event))
  }

  try {
    let activeConversationId = conversationId.value
    if (!activeConversationId) {
      const created = await assistantApi.createConversation(
        {
          agentId: usedAgent.id,
          title: buildConversationTitle(raw, currentStock),
          context: buildConversationContext(currentStock),
        },
        controller.signal,
      )
      if (seq !== runSeq || revision !== session.revision || controller.signal.aborted) return
      activeConversationId = created.id
      conversationId.value = created.id
    }

    stage = 'submit'
    input = retry ?? { conversationId: activeConversationId, text: outgoing, key: crypto.randomUUID() }
    const stream = new TaskStream(assistantApi, input, current, task => {
      if (!visible()) return
      stage = 'subscribe'
      error.value = task.status === 'waiting_reconciliation' ? '正在核对工具执行结果，请勿重复提交。'
        : task.status === 'paused' ? '此任务已暂停，可在管理端恢复或在此停止。' : ''
    })
    activeTask = stream
    const result = await stream.follow(controller.signal, receive)
    if (!visible()) return
    if (result.status === 'cancelled') {
      patchAssistant(turn => finishAssistantTurn(turn, 'stopped'))
      error.value = result.hasUnresolvedOperations ? '任务已停止，已发出的工具操作仍待核对。' : ''
      return
    }
    if (result.status === 'failed') throw new Error(result.lastErrorMessage || '回复生成失败，请稍后重试')
    const isComplete = () => {
      const finalTurn = messages.value.find(item => item.id === assistantMsgId)?.turn
      return finalTurn && isAssistantTurnComplete(finalTurn)
    }
    if (stream.needsHistory || !isComplete()) {
      await readCommittedTurn(assistantApi, activeConversationId, result, controller.signal, receive)
      if (!visible()) return
    }
    if (!isComplete()) throw new Error('任务已完成，暂未读取到完整回复，请重试。')
    if (shouldIncludeContext) contextPromptSent = true
    patchAssistant((draftTurn) => {
      finishAssistantTurn(draftTurn, 'done', Date.now())
    })
  } catch (cause) {
    if (revision !== session.revision) return
    if (seq !== runSeq || (cause instanceof Error && cause.name === 'AbortError')) return
    const status = cause instanceof ApiError ? cause.status : 0
    const task = activeTask?.task
    // 受理响应丢失时复用提交键。已受理后只重新订阅或读取消息，不重新生成。
    if (task && status !== 404 && task.status !== 'failed' && task.status !== 'cancelled') {
      reconnect = task
      if (!terminal(task)) disconnected = activeTask
    } else if (!task && input && acceptanceUnknown(cause)) {
      reconnect = input
    }

    // 创建会话返回 404/410 或受理任务返回 410：明确属于 Agent 失效
    if ((stage === 'create' && (status === 404 || status === 410)) || (stage === 'submit' && !task && status === 410)) {
      handleAgentUnavailable(usedAgent.id, raw)
      return
    }

    // 已受理的任务消失时，先只读核对原会话是否已有完整结果，不能重连失效任务或自动重发。
    if (status === 404 && (task || stage === 'submit')) {
      if (task) {
        reconnect = disconnected = undefined
        try {
          await readCommittedTurn(assistantApi, conversationId.value, task, controller.signal, receive)
          if (!visible()) return
          if (shouldIncludeContext) contextPromptSent = true
          patchAssistant(turn => finishAssistantTurn(turn, 'done', Date.now()))
          error.value = ''
          return
        } catch {
          if (!visible()) return
        }
      }
      conversationId.value = ''
      contextPromptSent = false
      let stillActive = true
      try {
        const latestAgents = await assistantApi.listAgents(controller.signal)
        if (seq !== runSeq || revision !== session.revision || controller.signal.aborted) return
        agents.value = latestAgents
        agentsLoaded.value = true
        stillActive = latestAgents.some((item) => item.id === usedAgent.id)
      } catch {
        // 核查失败时保守按会话失效处理，不误判为 Agent 停用
      }
      if (!visible()) return
      if (!stillActive) {
        handleAgentUnavailable(usedAgent.id, raw)
        return
      }
      const sessionMissingMsg = task
        ? '原任务已无法读取，已提交的操作可能已生效，请先核对结果。下一条消息将开启新会话。'
        : '当前会话已不存在，点击重试将开启新会话。'
      if (task && !draft.value.trim()) draft.value = raw
      lastFailedPrompt.value = task ? '' : raw
      error.value = task ? '' : sessionMissingMsg
      patchAssistant((draftTurn) => {
        finishAssistantTurn(draftTurn, 'failed', Date.now(), sessionMissingMsg)
      })
      return
    }

    const msg = cause instanceof Error ? cause.message : '回复生成失败，请稍后重试'
    // 已终止的轮次仍有外部写待核实时，禁止从错误卡片再次提交同一问题。
    const needsReview = task?.status === 'failed' && task.hasUnresolvedOperations
    lastFailedPrompt.value = needsReview ? '' : raw
    patchAssistant((draftTurn) => {
      finishAssistantTurn(draftTurn, 'failed', Date.now(), msg)
    })
    error.value = needsReview ? '' : msg
  } finally {
    if (seq === runSeq) {
      streaming.value = false
      activeTask = undefined
      streamController = null
    }
  }
}

async function retryLast() {
  const prompt = lastFailedPrompt.value
  if (!prompt || streaming.value) return
  if (bindingState.value !== 'ready' || !boundAgent.value) {
    if (!draft.value.trim()) draft.value = prompt
    return
  }
  const next = [...messages.value]
  if (next.at(-1)?.role === 'assistant' && next.at(-1)?.turn?.status === 'failed') {
    next.pop()
    if (next.at(-1)?.role === 'user' && next.at(-1)?.content === prompt) {
      next.pop()
    }
    messages.value = next
    if (!messages.value.length && !reconnect) {
      contextPromptSent = false
      conversationStock.value = null
    }
  }
  await send(prompt)
}

function setDraft(value: string) {
  draft.value = value
  if (composerError.value) composerError.value = ''
}

export function useAssistant() {
  return {
    canUse,
    isOpen,
    settingsOpen,
    agents,
    agentsLoaded,
    agentsLoading,
    agentsError,
    boundAgentId,
    boundAgent,
    bindingState,
    agentNotice,
    linkedStock,
    conversationStock,
    activeStock,
    pendingSwitchStock,
    selectableStocks,
    messages,
    hasMessages,
    draft,
    streaming,
    error,
    composerError: computed(() => composerError.value || (lastFailedPrompt.value ? '' : error.value)),
    lastFailedPrompt,
    openPanel,
    closePanel,
    togglePanel,
    openSettings,
    closeSettings,
    refreshAgents,
    saveBoundAgent,
    clearBoundAgent,
    startNewChat,
    selectLinkedStock,
    switchToPageStock,
    setDraft,
    send,
    stop,
    retryLast,
  }
}
