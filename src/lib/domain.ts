import type { SignalKind, StockSignalStatus, WatchlistPriceSource } from '../types'

const quoteLabels: Record<WatchlistPriceSource, string> = {
  eastmoney: '东方财富',
  tencent: '腾讯备用',
  ths: '同花顺备用',
  'eastmoney-trends': '分时收盘',
}

export function quoteSourceLabel(source: WatchlistPriceSource): string {
  return Object.hasOwn(quoteLabels, source) ? quoteLabels[source] : ''
}

/** 日期按上海时区计算，避免部署机器时区改变默认查询日。 */
export function chinaToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now)
  const get = (key: string) => parts.find((p) => p.type === key)!.value
  return `${get('year')}-${get('month')}-${get('day')}`
}
export function validDate(value: string, today = chinaToday()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value && value <= today
}
/** 历史列表按上海日期保留含今天在内的最近 30 个自然日。 */
export function isRecentScanDate(value: string, today = chinaToday()): boolean {
  if (!validDate(value, today)) return false
  const earliest = new Date(`${today}T00:00:00Z`)
  earliest.setUTCDate(earliest.getUTCDate() - 29)
  return value >= earliest.toISOString().slice(0, 10)
}
export function parseCodes(text: string): string[] {
  const codes = [...new Set(text.split(/[\s,，;；]+/).filter(Boolean).map((s) => s.toLowerCase()))]
  if (!codes.length) throw new Error('请输入至少一个股票代码')
  if (codes.length > 500) throw new Error('单次最多扫描 500 个代码')
  if (codes.some((code) => !/^(sh|sz)?\d{6}$/.test(code))) throw new Error('请使用六位股票代码，可带 sh 或 sz 前缀')
  return codes
}
export function safeRedirect(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/signals'
  return ['/signals', '/lookup', '/watchlist'].includes(value.split(/[?#]/)[0] ?? '') ? value : '/signals'
}
export function formatTime(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value))
}
export function signalLabel(signal: SignalKind, value?: string | null): string {
  if (signal === 'B') return 'B 信号'
  if (signal === 'S') return 'S 信号'
  return value ? `其他信号（值 ${value}）` : '其他信号'
}
export interface IntervalSummary {
  badge: string
  headline: string
  detail: string
  tone: 'b' | 's' | 'neutral'
}
export function describeStockInterval(status: StockSignalStatus): IntervalSummary {
  const days = status.daysInInterval
  if (status.interval === 'B' && status.currentSignalDate) {
    const headline = days === 0 ? '今日出现 B，尚未出现 S' : `B 区间已持续 ${days} 天，尚未出现 S`
    const prev = status.previousEvent?.signal === 'S'
      ? ` · 上一次 S 为 ${status.previousEvent.date}`
      : ''
    return {
      badge: '当前处于 B 区间',
      headline,
      detail: `最近 B 信号日 ${status.currentSignalDate} · 按自然日统计截至 ${status.asOfDate}${prev}`,
      tone: 'b',
    }
  }
  if (status.interval === 'S' && status.currentSignalDate) {
    const headline = days === 0 ? '今日已触发 S' : `已 S ${days} 天`
    const prev = status.previousEvent?.signal === 'B'
      ? ` · 上一轮 B 为 ${status.previousEvent.date}${status.previousCycleDays !== null ? `（该轮持续 ${status.previousCycleDays} 天）` : ''}`
      : ''
    return {
      badge: '当前处于 S 区间',
      headline,
      detail: `最近 S 信号日 ${status.currentSignalDate} · 按自然日统计截至 ${status.asOfDate}${prev}`,
      tone: 's',
    }
  }
  if (status.interval === 'OTHER' && status.currentSignalDate) {
    const valueText = status.currentSignalValue ? `（原始值 ${status.currentSignalValue}）` : ''
    const headline = days === 0 ? `今日出现非标准多空信号${valueText}` : `非标准多空信号${valueText}，已持续 ${days} 天`
    return {
      badge: '非标准 B/S 信号',
      headline,
      detail: `最近信号日 ${status.currentSignalDate} · 截至 ${status.asOfDate}，请结合下方历史序列确认`,
      tone: 'neutral',
    }
  }
  return {
    badge: '暂无历史信号',
    headline: '暂未查到 B/S 历史信号记录',
    detail: `截至 ${status.asOfDate}，数据源未返回该股票的历史信号事件`,
    tone: 'neutral',
  }
}
