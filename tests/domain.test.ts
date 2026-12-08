import test from 'node:test'
import { sortSignalRows, nextSignalSort, signalSortOrder, type SignalSort } from '../src/lib/signal-sort.ts'
import { sortWatchlistRows } from '../src/lib/watchlist-sort.ts'
import type { StockPerformance, StockSectors, StockSignalStatus, TableSortOrder, WatchItem, WatchlistReturn } from '../src/types.ts'
import assert from 'node:assert/strict'
import { chinaToday, validDate, isRecentScanDate, parseCodes, safeRedirect, describeStockInterval, signalLabel } from '../src/lib/domain.ts'

test('上海跨日与合法日期校验', () => {
  assert.equal(chinaToday(new Date('2026-10-25T16:30:00Z')), '2026-10-26')
  assert.equal(validDate('2024-02-29', '2026-10-26'), true)
  for (const date of ['2026-02-29', '2026-02-30', '2026-13-01', '2026-1-01', '2026-10-27', '']) assert.equal(validDate(date, '2026-10-26'), false)
})
test('批量代码支持中文分隔符并拒绝空值、非法格式和超限', () => {
  assert.deepEqual(parseCodes('600519，SZ000001; 600519\n002292'), ['600519', 'sz000001', '002292'])
  assert.throws(() => parseCodes('  '), /至少一个/)
  assert.throws(() => parseCodes('123,abc'), /六位/)
  assert.throws(() => parseCodes(Array.from({ length: 501 }, (_, i) => String(i).padStart(6, '0')).join(',')), /500/)
})
test('登录回跳只允许三个业务页面，拦截外部网址与登录循环', () => {
  assert.equal(safeRedirect('/signals?date=2026-09-10'), '/signals?date=2026-09-10')
  assert.equal(safeRedirect('/lookup?code=600519'), '/lookup?code=600519')
  assert.equal(safeRedirect('/watchlist'), '/watchlist')
  for (const value of ['https://example.com', '//example.com', '/\\example.com', '/login', '/unknown', null, ['/watchlist']]) assert.equal(safeRedirect(value), '/signals')
})

test('涨幅排序按数值比较，零有效，缺失/非有限值始终置后且同值稳定', () => {
  const rows = ['missing', 'zero', 'up', 'down', 'tie', 'invalid', 'pending'].map((code) => ({ code, market: 'sh', name: code }))
  const performance = new Map<string, StockPerformance>([
    ['zero', quote('zero', 0, -2)], ['up', quote('up', 12.34, 3)],
    ['down', quote('down', -3, 100)], ['tie', quote('tie', 12.34, 3)],
    ['invalid', quote('invalid', Number.NaN, Number.POSITIVE_INFINITY)], ['pending', quote('pending', null, null)],
  ])
  const codes = (sort: SignalSort) => sortSignalRows(rows, sort, performance, new Map()).map((item) => item.code)
  assert.deepEqual(codes('day-desc'), ['up', 'tie', 'zero', 'down', 'missing', 'invalid', 'pending'])
  assert.deepEqual(codes('day-asc'), ['down', 'zero', 'up', 'tie', 'missing', 'invalid', 'pending'])
  assert.deepEqual(codes('since-desc'), ['down', 'up', 'tie', 'zero', 'missing', 'invalid', 'pending'])
  assert.deepEqual(codes('since-asc'), ['zero', 'up', 'tie', 'down', 'missing', 'invalid', 'pending'])
  assert.strictEqual(sortSignalRows(rows, 'default', performance, new Map()), rows)
  assert.deepEqual(rows.map((item) => item.code), ['missing', 'zero', 'up', 'down', 'tie', 'invalid', 'pending'])
  // 仅一列有数据时，两种涨幅独立判断缺失。
  performance.set('pending', quote('pending', null, 200))
  assert.equal(codes('since-desc')[0], 'pending')
  assert.equal(codes('day-desc').at(-1), 'pending')
})

test('板块按明确 level=1 的行业名称拼音排序，不使用二级、概念或失败数据', () => {
  const rows = ['bank', 'missing', 'food', 'power', 'tie', 'secondary', 'failed'].map((code) => ({ code, market: 'sh', name: code }))
  const sectors = new Map<string, StockSectors>([
    ['bank', sector('bank', [{ code: '2', name: '白酒', level: 2 }, { code: '1', name: '银行', level: 1 }])],
    ['food', sector('food', [{ code: '1', name: '食品饮料', level: 1 }])],
    ['power', sector('power', [{ code: '1', name: '电力', level: 1 }])],
    ['tie', sector('tie', [{ code: '1', name: '食品饮料', level: 1 }])],
    ['secondary', sector('secondary', [{ code: '2', name: '半导体', level: 2 }])],
    ['failed', { ...sector('failed', [{ code: '1', name: '保险', level: 1 }]), status: 'unavailable' }],
  ])
  assert.deepEqual(sortSignalRows(rows, 'industry-asc', new Map(), sectors).map((row) => row.code), ['power', 'food', 'tie', 'bank', 'missing', 'secondary', 'failed'])
  assert.deepEqual(sortSignalRows(rows, 'industry-desc', new Map(), sectors).map((row) => row.code), ['bank', 'food', 'tie', 'power', 'missing', 'secondary', 'failed'])
})

test('表头排序三态循环，涨幅先降序，板块先升序，切换列重新开始', () => {
  assert.equal(nextSignalSort('default', 'day'), 'day-desc')
  assert.equal(nextSignalSort('day-desc', 'day'), 'day-asc')
  assert.equal(nextSignalSort('day-asc', 'day'), 'default')
  assert.equal(nextSignalSort('day-asc', 'since'), 'since-desc')
  assert.equal(nextSignalSort('default', 'industry'), 'industry-asc')
  assert.equal(nextSignalSort('industry-asc', 'industry'), 'industry-desc')
  assert.equal(nextSignalSort('industry-desc', 'industry'), 'default')
  assert.equal(signalSortOrder('day-desc', 'day'), 'descending')
  assert.equal(signalSortOrder('industry-asc', 'industry'), 'ascending')
  assert.equal(signalSortOrder('since-asc', 'day'), 'none')
})

function quote(code: string, dayPercent: number | null, sincePercent: number | null): StockPerformance {
  return { code, dayPercent, sincePercent, date: '2026-09-10', dayReason: null, sinceReason: null, quoteAsOf: null, source: 'eastmoney', adjustment: 'qfq', fetchedAt: '2026-10-27T00:00:00Z' }
}
function sector(code: string, industries: StockSectors['industries']): StockSectors {
  return { code, industries, concepts: [{ code: 'concept', name: '保险' }], status: 'ready', source: 'eastmoney', fetchedAt: null }
}


test('历史扫描只包含今天在内的近 30 个自然日，跨月跨年及闰年边界准确', () => {
  assert.equal(isRecentScanDate('2026-10-27', '2026-10-27'), true)
  assert.equal(isRecentScanDate('2026-09-28', '2026-10-27'), true)
  for (const value of ['2026-09-27', '2026-10-28', '2026-09-31', '', '2026-9-28']) assert.equal(isRecentScanDate(value, '2026-10-27'), false)
  assert.equal(isRecentScanDate('2025-12-03', '2026-01-01'), true)
  assert.equal(isRecentScanDate('2025-12-02', '2026-01-01'), false)
  assert.equal(isRecentScanDate('2024-02-01', '2024-03-01'), true)
  assert.equal(isRecentScanDate('2024-01-31', '2024-03-01'), false)
  assert.equal(isRecentScanDate('2024-02-29', '2024-03-01'), true)
})

test('单股信号区间文案覆盖 B/S 多日、当日触发、非标准信号与无历史记录', () => {
  const baseStatus: StockSignalStatus = {
    stock: { code: '600519', market: 'sh', name: '贵州茅台' },
    asOfDate: '2026-12-01',
    interval: 'B',
    currentSignal: 'B',
    currentSignalValue: '1',
    currentSignalDate: '2026-10-12',
    daysInInterval: 50,
    latestBDate: '2026-10-12',
    latestSDate: '2026-09-09',
    previousEvent: { date: '2026-09-09', value: '0', signal: 'S' },
    previousCycleDays: 33,
    firstEventDate: '2023-06-13',
    totalEvents: 40,
    recentEvents: [],
    source: 'sina',
    fetchedAt: '2026-12-01T08:00:00Z',
  }
  const bRunning = describeStockInterval(baseStatus)
  assert.equal(bRunning.tone, 'b')
  assert.equal(bRunning.headline, 'B 区间已持续 50 天，尚未出现 S')
  assert.match(bRunning.detail, /2026-10-12.*2026-12-01.*2026-09-09/)

  assert.equal(describeStockInterval({ ...baseStatus, daysInInterval: 0 }).headline, '今日出现 B，尚未出现 S')

  const sStatus = describeStockInterval({
    ...baseStatus,
    interval: 'S',
    currentSignal: 'S',
    currentSignalValue: '0',
    currentSignalDate: '2026-11-30',
    daysInInterval: 1,
    latestBDate: '2026-09-30',
    latestSDate: '2026-11-30',
    previousEvent: { date: '2026-09-30', value: '1', signal: 'B' },
    previousCycleDays: 61,
  })
  assert.equal(sStatus.tone, 's')
  assert.equal(sStatus.headline, '已 S 1 天')
  assert.match(sStatus.detail, /2026-11-30.*2026-09-30.*61 天/)

  assert.equal(describeStockInterval({ ...baseStatus, interval: 'S', currentSignal: 'S', currentSignalValue: '0', daysInInterval: 0 }).headline, '今日已触发 S')

  const other = describeStockInterval({ ...baseStatus, interval: 'OTHER', currentSignal: 'OTHER', currentSignalValue: '2', daysInInterval: 3 })
  assert.equal(other.tone, 'neutral')
  assert.match(other.headline, /原始值 2.*3 天/)

  const none = describeStockInterval({ ...baseStatus, interval: 'NONE', currentSignal: null, currentSignalValue: null, currentSignalDate: null, daysInInterval: null })
  assert.equal(none.tone, 'neutral')
  assert.match(none.headline, /暂未查到/)

  assert.equal(signalLabel('B', '1'), 'B 信号')
  assert.equal(signalLabel('S', '0'), 'S 信号')
  assert.equal(signalLabel('OTHER', '2'), '其他信号（值 2）')
})

test('观察池所有顺序都把待次日开盘放在末尾，数值排序区分真实零、缺失和加载中', () => {
  const rows: WatchItem[] = ['wait1', 'missing', 'zero', 'gain', 'wait2', 'tie', 'loading', 'loss'].map(id => ({
    id, name: id, code: id, market: 'sh', entrySignalDate: '2026-12-07',
    status: 'watching', triggeredSignalDate: null, createdAt: '2026-12-07',
  }))
  const values = new Map<string, WatchlistReturn>()
  function setReturn(id: string, returnPercent: number | null, reason: string | null = null) {
    values.set(id, {
      id, code: id, entrySignalDate: '2026-12-07', entryPriceDate: null, entryOpenPrice: null,
      exitPriceDate: null, exitClosePrice: null, exitKind: null, returnPercent, reason,
      source: 'eastmoney', adjustment: 'qfq', fetchedAt: '2026-12-08T02:00:00Z',
    })
  }
  setReturn('wait1', null, '待次日开盘')
  setReturn('missing', null, '行情暂不可用')
  setReturn('zero', 0)
  setReturn('gain', 12)
  setReturn('wait2', null, '待次日开盘')
  setReturn('tie', 12)
  setReturn('loss', -2)
  const ids = (order: TableSortOrder) => sortWatchlistRows(rows, values, order).map(row => row.id)
  assert.deepEqual(ids('none'), ['missing', 'zero', 'gain', 'tie', 'loading', 'loss', 'wait1', 'wait2'])
  assert.deepEqual(ids('descending'), ['gain', 'tie', 'zero', 'loss', 'missing', 'loading', 'wait1', 'wait2'])
  assert.deepEqual(ids('ascending'), ['loss', 'zero', 'gain', 'tie', 'missing', 'loading', 'wait1', 'wait2'])
  setReturn('loading', -5)
  assert.equal(ids('ascending')[0], 'loading')
  assert.equal(rows[0].id, 'wait1')
})
