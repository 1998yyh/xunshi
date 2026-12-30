import type { IntradayInterval, IntradayQuote } from '../types'

export const intervals = [5, 10, 30] as const

export function intervalFromStorage(value: string | null): IntradayInterval {
  return intervals.find(seconds => String(seconds) === value) ?? 10
}

// 沪深交易所休市日，详见 README 引用的年度休市公告。周末即使调休上班也不开市。
const closures = [
  ['2026-01-01', '2026-01-03'], ['2026-02-15', '2026-02-23'], ['2026-04-04', '2026-04-06'],
  ['2026-05-01', '2026-05-05'], ['2026-06-19', '2026-06-21'], ['2026-09-25', '2026-09-27'],
  ['2026-10-01', '2026-10-07'],
  ['2027-01-01', '2027-01-03'], ['2027-02-05', '2027-02-13'], ['2027-04-03', '2027-04-05'],
  ['2027-05-01', '2027-05-05'], ['2027-06-09', '2027-06-09'], ['2027-09-15', '2027-09-15'],
  ['2027-10-01', '2027-10-07'],
] as const

const offset = 8 * 3600_000
const dayMs = 24 * 3600_000
const minuteMs = 60_000

function tradingDay(localMidnight: number) {
  const local = new Date(localMidnight)
  if ([0, 6].includes(local.getUTCDay())) return false
  const date = local.toISOString().slice(0, 10)
  return !closures.some(([from, to]) => from <= date && date <= to)
}

/** 开盘及两轮收盘采集后检查观察池，不做高频轮询。 */
export function nextWatchlistCheck(now: number) {
  let localDay = Math.floor((now + offset) / dayMs) * dayMs
  while (true) {
    if (tradingDay(localDay)) {
      for (const minute of [570, 915, 1035]) {
        const at = localDay - offset + minute * minuteMs
        if (at > now) return at
      }
    }
    localDay += dayMs
  }
}

/** next 是下一次状态切换的时间戳。休市仅设一个开市唤醒器，不轮询接口。 */
export function marketWindow(now: number) {
  const localMidnight = Math.floor((now + offset) / dayMs) * dayMs
  const midnight = localMidnight - offset
  const minutes = (now - midnight) / minuteMs
  if (tradingDay(localMidnight)) {
    if (minutes < 570) return { phase: '未开盘', next: midnight + 570 * minuteMs } as const
    if (minutes < 690) return { phase: '交易中', next: midnight + 690 * minuteMs } as const
    if (minutes < 780) return { phase: '午间休市', next: midnight + 780 * minuteMs } as const
    if (minutes < 900) return { phase: '交易中', next: midnight + 900 * minuteMs } as const
  }
  let nextDay = localMidnight + dayMs
  while (!tradingDay(nextDay)) nextDay += dayMs
  return { phase: '已休市', next: nextDay - offset + 570 * minuteMs } as const
}

export function shanghaiTime(value: string) {
  return new Date(Date.parse(value) + offset).toISOString().slice(11, 19)
}

/** 盘中即使接口正常，也可能只有前一交易日或长时间没有更新的行情。 */
export function tradingNotice(quote: Pick<IntradayQuote, 'date' | 'asOf'>, now: number) {
  if (quote.date < new Date(now + offset).toISOString().slice(0, 10)) {
    return `尚无今日行情，当前展示 ${quote.date} 的分时数据`
  }
  if (quote.asOf && now - Date.parse(quote.asOf) > 120_000) {
    return '最新行情距现在已超过 2 分钟，请留意行情时间'
  }
  return ''
}

export function signed(value: number) {
  return (value > 0 ? '+' : '') + value.toFixed(2)
}

export function priceText(value: number | null) {
  return value === null ? '—' : value.toFixed(2)
}

// 交易分钟格不包含午休。上游通常从 13:01 起按分钟结束时间标记下午的点。
function minuteLabels(first: number, last: number) {
  return Array.from({ length: last - first + 1 }, (_, i) => {
    const m = first + i
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  })
}
const morning = minuteLabels(570, 690)
const afternoon = minuteLabels(781, 900)
export function chartData(quote: IntradayQuote) {
  const byTime = new Map(quote.points.map((point, index) => [point.time, index]))
  const labels = [...morning, ...(byTime.has('13:00') ? ['13:00'] : []), ...afternoon]
  const slots = labels.map(time => byTime.get(time))
  const points = slots.map(index => index === undefined ? null : quote.points[index])
  const spread = quote.points.reduce((max, p) => Math.max(max,
    Math.abs(p.price - quote.prevClose), Math.abs((p.average ?? p.price) - quote.prevClose)), 0)
  // 昨收居中，至少保留两分钱的上下空间，平盘时坐标轴仍然有效。
  const extent = Math.max(0.02, Math.ceil(spread * 1.05 * 50) / 50)
  return { labels, slots, points, extent }
}
