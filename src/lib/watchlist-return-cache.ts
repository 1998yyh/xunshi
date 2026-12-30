import type { WatchItem, WatchlistReturn } from '../types'
import { chinaToday, quoteSourceLabel } from './domain'

const storageKey = 'xunshi.watchlist-returns.v1'
const minute = 60_000
const day = 24 * 60 * minute

interface CachedReturn {
  key: string
  expiresAt: number
  value: WatchlistReturn
}

let owner: string | null | undefined
const entries = new Map<string, CachedReturn>()

export function returnKey(item: WatchItem) {
  return [item.id, item.code, item.entrySignalDate, item.status, item.triggeredSignalDate ?? ''].join(':')
}

function isFreshEntry(entry: CachedReturn | null): entry is CachedReturn {
  const value = entry?.value
  return typeof entry?.key === 'string' && Number.isFinite(entry.expiresAt) && entry.expiresAt > Date.now()
    && typeof value?.id === 'string' && typeof value.code === 'string' && typeof value.entrySignalDate === 'string'
    && quoteSourceLabel(value.source) !== ''
    && (value.source === 'eastmoney-trends' ? value.adjustment === 'none' : value.adjustment === 'qfq')
    && (value.dailyState === undefined || ['cached', 'stale', 'incomplete'].includes(value.dailyState))
    && [value.returnPercent, value.entryOpenPrice, value.exitClosePrice].every(v => v === null || Number.isFinite(v))
    && [value.entryPriceDate, value.exitPriceDate, value.reason].every(v => v === null || typeof v === 'string')
}

function persist() {
  try {
    if (owner && entries.size) {
      sessionStorage.setItem(storageKey, JSON.stringify({ owner, entries: [...entries.values()] }))
    } else {
      sessionStorage.removeItem(storageKey)
    }
  } catch { /* 存储不可用时仍可在当前页面复用结果。 */ }
}

// 初次确认登录后才能恢复本标签页的缓存；后续身份代际变化一律清空。
export function beginReturnCacheSession(userId: string | null) {
  const canRestore = owner === undefined && userId !== null
  owner = userId
  entries.clear()
  if (canRestore) {
    try {
      const stored = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null')
      if (stored?.owner === owner && Array.isArray(stored.entries)) {
        for (const entry of stored.entries) {
          if (isFreshEntry(entry)) entries.set(entry.key, entry)
        }
      }
    } catch { /* 旧格式或损坏的缓存由本次查询重建。 */ }
  }
  persist()
}

export function pruneReturnCache(items: readonly WatchItem[]) {
  const keys = new Set(items.map(returnKey))
  const before = entries.size
  for (const key of entries.keys()) if (!keys.has(key)) entries.delete(key)
  if (entries.size !== before) persist()
}

export function canRetryReturn(value: WatchlistReturn) {
  return value.reason === '行情暂不可用' || value.dailyState === 'incomplete' || value.dailyState === 'stale'
}

export function cachedReturn(item: WatchItem, retryFailed: boolean) {
  const entry = entries.get(returnKey(item))
  if (!entry || entry.expiresAt <= Date.now()) return undefined
  if (retryFailed && canRetryReturn(entry.value)) return undefined
  return entry.value
}

function expiresAt(value: WatchlistReturn, startedAt: number) {
  if (value.exitKind === 's_close' && value.returnPercent !== null && value.adjustment === 'qfq' && !canRetryReturn(value)) return startedAt + day
  let ttl = 5 * minute
  if (canRetryReturn(value)) ttl = 5000
  else if (value.returnPercent === null) ttl = minute
  // 日线口径按上海开盘、收盘和跨日变化，盘中请求不能缓存到收盘后。
  const today = chinaToday(new Date(startedAt))
  const midnight = Date.parse(today + 'T00:00:00+08:00')
  const open = midnight + (9 * 60 + 30) * minute
  const close = midnight + 15 * 60 * minute
  const nextBoundary = [open, close, midnight + day].find(time => time > startedAt) ?? midnight + day
  return Math.min(startedAt + ttl, nextBoundary)
}

export function cacheReturnBatch(items: readonly WatchItem[], rows: readonly WatchlistReturn[], startedAt: number) {
  const matched = new Map<string, WatchlistReturn>()
  for (const item of items) {
    const value = rows.find(row => row.id === item.id && row.code === item.code && row.entrySignalDate === item.entrySignalDate)
    if (!value) continue
    const key = returnKey(item)
    entries.set(key, { key, expiresAt: expiresAt(value, startedAt), value })
    matched.set(item.id, value)
  }
  if (matched.size) persist()
  return matched
}
