import type { AssistantAgent } from '../types.ts'

const STORAGE_PREFIX = 'xunshi.assistant.agent.v1:'

function storageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`
}

export function readSavedAgentId(userId: string): string | null {
  try {
    const value = globalThis.localStorage?.getItem(storageKey(userId))
    return value && value.trim() ? value.trim() : null
  } catch {
    return null
  }
}

export function writeSavedAgentId(userId: string, agentId: string): void {
  try {
    globalThis.localStorage?.setItem(storageKey(userId), agentId)
  } catch {
    /* 浏览器禁用本地存储时仅影响跨刷新记忆，不阻断对话 */
  }
}

export function clearSavedAgentId(userId: string): void {
  try {
    globalThis.localStorage?.removeItem(storageKey(userId))
  } catch {
    /* 忽略受限存储异常 */
  }
}

export interface BoundAgentResolution {
  status: 'unbound' | 'unavailable' | 'ready'
  agent: AssistantAgent | null
}

/** 严格一对一解析已绑定的 Agent，绝不自动选中首个或回退至其他 Agent。 */
export function resolveBoundAgent(
  agents: readonly AssistantAgent[],
  savedId: string | null,
): BoundAgentResolution {
  const targetId = savedId?.trim() || ''
  if (!targetId) {
    return { status: 'unbound', agent: null }
  }
  const match = agents.find((item) => item.id === targetId)
  if (!match) {
    return { status: 'unavailable', agent: null }
  }
  return { status: 'ready', agent: match }
}
