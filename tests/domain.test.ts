import test from 'node:test'
import { sortSignalRows, nextSignalSort, signalSortOrder, type SignalSort } from '../src/lib/signal-sort.ts'
import { sortWatchlistRows } from '../src/lib/watchlist-sort.ts'
import type { AssistantAgent, AssistantStreamEvent, StockPerformance, StockSectors, StockSignalStatus, TableSortOrder, WatchItem, WatchlistReturn } from '../src/types.ts'
import assert from 'node:assert/strict'
import { chinaToday, validDate, isRecentScanDate, parseCodes, safeRedirect, describeStockInterval, signalLabel, quoteSourceLabel } from '../src/lib/domain.ts'
import { createSseDecoder } from '../src/lib/sse.ts'
import { parseAssistantMarkdown } from '../src/lib/assistant-markdown.ts'
import { resolveBoundAgent } from '../src/lib/assistant-storage.ts'
import { applyAssistantStreamEvent, createAssistantTurn, finishAssistantTurn, isAssistantTurnComplete, splitAssistantTurnBlocks } from '../src/lib/assistant-events.ts'
import { chartData, intervalFromStorage, marketWindow, nextWatchlistCheck, shanghaiTime, tradingNotice } from '../src/lib/intraday.ts'
import type { IntradayQuote } from '../src/types.ts'

test('观察池分时收盘和前复权日线的来源明确区分', () => {
  assert.equal(quoteSourceLabel('eastmoney-trends'), '分时收盘')
  assert.equal(quoteSourceLabel('eastmoney'), '东方财富')
  assert.equal(quoteSourceLabel('ths'), '同花顺备用')
})

test('观察池仅在上海开盘与两次收盘采集后检查，跳过周末和已知休市日', () => {
  const timestamp = (s: string) => Date.parse(s + ':00+08:00')
  assert.equal(nextWatchlistCheck(timestamp('2026-12-30T09:29')), timestamp('2026-12-30T09:30'))
  assert.equal(nextWatchlistCheck(timestamp('2026-12-30T09:30')), timestamp('2026-12-30T15:15'))
  assert.equal(nextWatchlistCheck(timestamp('2026-12-30T15:15')), timestamp('2026-12-30T17:15'))
  assert.equal(nextWatchlistCheck(timestamp('2026-12-31T17:15')), timestamp('2027-01-04T09:30'))
})

test('分时刷新间隔只接受 5、10、30 秒，无效设置回退到 10 秒', () => {
  for (const seconds of [5, 10, 30]) assert.equal(intervalFromStorage(String(seconds)), seconds)
  for (const invalid of [null, '', '3', '0', '-10', '5.0', '5s', '3600']) assert.equal(intervalFromStorage(invalid), 10)
})

test('分时按北京时间定时，跳过午休、周末与跨年的休市日', () => {
  const windowAt = (local: string) => marketWindow(Date.parse(local + '+08:00'))
  assert.equal(windowAt('2026-12-30T09:29:59').phase, '未开盘')
  assert.equal(windowAt('2026-12-30T09:30:00').phase, '交易中')
  assert.equal(windowAt('2026-12-30T11:29:59').phase, '交易中')
  assert.deepEqual(windowAt('2026-12-30T11:30:00'), { phase: '午间休市', next: Date.parse('2026-12-30T05:00:00Z') })
  assert.equal(windowAt('2026-12-30T13:00:00').phase, '交易中')
  assert.equal(windowAt('2026-12-30T14:59:59').phase, '交易中')
  assert.equal(windowAt('2026-12-30T15:00:00').phase, '已休市')
  assert.equal(windowAt('2026-12-31T15:00:00').next, Date.parse('2027-01-04T01:30:00Z'))
  assert.equal(windowAt('2027-02-06T10:00:00').next, Date.parse('2027-02-15T01:30:00Z'))
  assert.equal(windowAt('2026-10-01T13:30:00').phase, '已休市')
  assert.equal(shanghaiTime('2026-12-30T02:15:03Z'), '10:15:03')
})

test('区分前一交易日、较早报价和当日有效快照，不把抓取时间当成行情时间', () => {
  const now = Date.parse('2026-12-30T02:15:03Z')
  const quote = { date: '2026-12-30', asOf: '2026-12-30T02:13:03Z' }
  assert.equal(tradingNotice(quote, now), '')
  assert.match(tradingNotice(quote, now + 1000), /2 分钟/)
  assert.equal(tradingNotice({ ...quote, asOf: null }, now), '')
  assert.match(tradingNotice(quote, now + 86400_000), /尚无今日行情/)
})

test('分时坐标以昨收为中心，不给午休和缺失分钟伪造行情，平盘轴仍有高度', () => {
  const quote: IntradayQuote = {
    source: 'eastmoney-trends', date: '2026-12-30', asOf: null, fetchedAt: '2026-12-30T05:00:20Z',
    prevClose: 10, open: 10, high: 10, low: 10, price: 10, change: 0, changePercent: 0,
    points: ['09:30', '11:30', '13:01'].map(time => ({ time, price: 10, average: null, volume: 0 })),
  }
  const flat = chartData(quote)
  assert.equal(flat.labels.length, 241)
  assert.equal(flat.labels.at(-1), '15:00')
  assert.equal(flat.points[1], null)
  assert.equal(flat.points[120]?.time, '11:30')
  assert.equal(flat.points[121]?.time, '13:01')
  assert.equal(flat.points[121]?.average, null)
  assert.ok(flat.extent > 0)
  quote.points.splice(2, 0, { time: '13:00', price: 8, average: 10, volume: 50 })
  const falling = chartData(quote)
  assert.equal(falling.labels.length, 242)
  assert.equal(falling.points[121]?.time, '13:00')
  assert.ok(falling.extent > 2)
})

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

test('SSE 解码器支持跨 chunk 分片、CRLF 多行 data、DONE 忽略及异常 JSON 拒绝', () => {
  const events: AssistantStreamEvent[] = []
  const decoder = createSseDecoder((event) => events.push(event))
  decoder.push('event: text.delta\r\ndata: {"text":"你')
  decoder.push('好"}\r\n\r\nevent: model.completed\ndata: {"content":\ndata: "你好"}\n\ndata: [DONE]\n\n')
  decoder.finish()
  assert.deepEqual(events, [
    { event: 'text.delta', data: { text: '你好' } },
    { event: 'model.completed', data: { content: '你好' } },
  ])
  const badDecoder = createSseDecoder(() => {})
  assert.throws(() => badDecoder.push('event: text.delta\ndata: {invalid}\n\n'), /无法解析/)
})

test('助手 Markdown 解析支持表格、列表、代码并拦截危险 HTML 与非 http 链接', () => {
  const blocks = parseAssistantMarkdown([
    '## 量价结论',
    '',
    '参考 <script>alert(1)</script> 和 [危险](javascript:alert(1)) 以及 [公告](https://example.com/a)',
    '',
    '| 日期 | 收盘价 | 成交量 |',
    '| --- | --- | --- |',
    '| 09-09 | 12.20 | 825 万股 |',
    '| 09-10 | 12.47 | 920 万股 |',
    '',
    '- 放量上涨',
    '- 站上 **MA5**',
    '',
    '```ts',
    'const x = 1',
    '```',
  ].join('\n'))
  assert.equal(blocks[0]?.kind, 'heading')
  assert.equal(blocks[1]?.kind, 'paragraph')
  if (blocks[1]?.kind === 'paragraph') {
    const links = blocks[1].children.filter((node) => node.kind === 'link')
    assert.equal(links.length, 1)
    assert.equal(links[0]?.kind === 'link' ? links[0].href : '', 'https://example.com/a')
    const rawText = blocks[1].children.map((node) => (node.kind === 'text' ? node.text : '')).join('')
    assert.match(rawText, /<script>alert\(1\)<\/script>/)
    assert.match(rawText, /危险/)
  }
  assert.equal(blocks[2]?.kind, 'table')
  if (blocks[2]?.kind === 'table') {
    assert.equal(blocks[2].headers.length, 3)
    assert.equal(blocks[2].rows.length, 2)
  }
  assert.equal(blocks[3]?.kind, 'list')
  assert.equal(blocks[4]?.kind, 'code')
})

test('一对一 Agent 绑定解析绝不自动选中首个或回退其他 Agent', () => {
  const list: AssistantAgent[] = [
    { id: 'a1', name: '股票助手', description: null, channelName: null, modelName: 'm1', enabledTools: [], isActive: true },
    { id: 'a2', name: '财报助手', description: null, channelName: null, modelName: 'm2', enabledTools: ['web_search'], isActive: true },
  ]
  assert.deepEqual(resolveBoundAgent([], null), { status: 'unbound', agent: null })
  assert.deepEqual(resolveBoundAgent(list.slice(0, 1), null), { status: 'unbound', agent: null })
  assert.deepEqual(resolveBoundAgent(list, null), { status: 'unbound', agent: null })
  assert.deepEqual(resolveBoundAgent(list, 'a2'), { status: 'ready', agent: list[1] })
  assert.deepEqual(resolveBoundAgent(list.slice(0, 1), 'a2'), { status: 'unavailable', agent: null })
  assert.deepEqual(resolveBoundAgent([], 'a2'), { status: 'unavailable', agent: null })
})

test('助手流式回合分离工具调用前旁白与最终正文，并在 error 事件时抛出错误', () => {
  const turn = createAssistantTurn('t1', 100)
  applyAssistantStreamEvent(turn, { event: 'model.started', data: {} }, 100)
  applyAssistantStreamEvent(turn, { event: 'text.delta', data: { text: '先查一下最新公告。' } }, 110)
  assert.equal(isAssistantTurnComplete(turn), false, '未收到 model.completed 时不得判定为完成')
  applyAssistantStreamEvent(turn, { event: 'tool.started', data: { callId: 'c1', name: 'web_search', args: { query: '600519' } } }, 120)
  assert.equal(isAssistantTurnComplete(turn), false, '存在运行中工具时不得判定为完成')
  applyAssistantStreamEvent(turn, { event: 'tool.completed', data: { callId: 'c1', content: 'ok', isError: false } }, 180)
  applyAssistantStreamEvent(turn, { event: 'model.completed', data: { content: '过渡文本', toolCalls: [{ id: 'c1', name: 'web_search', args: {} }] } }, 185)
  assert.equal(isAssistantTurnComplete(turn), false, '含 toolCalls 的过渡轮不得判定为完成')
  applyAssistantStreamEvent(turn, { event: 'model.started', data: {} }, 190)
  applyAssistantStreamEvent(turn, { event: 'text.delta', data: { text: '最终结论：量价配合。' } }, 210)
  applyAssistantStreamEvent(turn, { event: 'model.completed', data: { content: '最终结论：量价配合。' } }, 220)
  assert.equal(isAssistantTurnComplete(turn), true, '最终轮结束且无运行中工具才判定为完成')
  finishAssistantTurn(turn, 'done', 230)
  const sections = splitAssistantTurnBlocks(turn)
  assert.equal(sections.process.length, 2)
  assert.equal(sections.answer.length, 1)
  assert.equal(sections.answer[0]?.content, '最终结论：量价配合。')
  assert.throws(() => applyAssistantStreamEvent(turn, { event: 'error', data: { message: '模型超时' } }, 240), /模型超时/)
})
