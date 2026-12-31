import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { createServer } from 'vite'
import net from 'node:net'
const probe = net.createServer(); await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve)); const testPort = probe.address().port; await new Promise(resolve => probe.close(resolve))
import { chromium } from 'playwright'
import { testIntraday } from './intraday.browser.mjs'
const server = await createServer({
  mode: process.env.TEST_DEPLOYMENT ? 'production' : 'test',
  server: { host: '127.0.0.1', port: testPort, strictPort: true },
  plugins: [{
    name: 'isolate-browser-test-api',
    configureServer(server) {
      // 页面跳转或关闭可能与 Playwright 取消请求同时发生。漏网请求也不能发到开发代理。
      server.middlewares.use((request, response, next) => {
        if (!/^\/(?:xunshi\/)?api(?:\/|\?|$)/.test(request.url ?? '')) return next()
        response.writeHead(503, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ message: '浏览器测试未匹配接口' }))
      })
    },
  }],
})
let browser, page, releaseRemove, releaseSectors, releasePerformance
try {
  await server.listen()
  const base = server.resolvedUrls.local[0]
  browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL })
  const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, permissions: ['clipboard-read', 'clipboard-write'] })
  page = await context.newPage()
  page.setDefaultTimeout(10000)
  // 固定上海业务日期，避免历史窗口随运行日期漂移。
  await page.clock.install({ time: new Date('2026-09-10T04:00:00Z') })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const one = { code: '600519', market: 'sh', name: '测试甲' }
  const two = { code: '000001', market: 'sz', name: '测试乙' }
  const pools = { alice: [], bob: [], owner: [] }
  let posts = 0, polls = 0, refreshes = 0, expire = false, denyRefresh = false, authenticatedUser = null
  const assistantAgentFixtures = [
    { id: '11111111-1111-4111-8111-111111111111', name: '股票研究助手', description: '行情与公告', channelName: '默认渠道', modelName: 'model-research', enabledTools: ['web_search'], isActive: true },
    { id: '22222222-2222-4222-8222-222222222222', name: '财报分析助手', description: '基本面', channelName: '默认渠道', modelName: 'model-fin', enabledTools: [], isActive: true },
  ]
  let activeAssistantAgents = assistantAgentFixtures
  let assistantListCalls = 0
  let assistantMessageStatus = 200
  let assistantMode = 'normal'
  const taskKeys = new Map(), taskViews = new Map(), cancellations = [], subscriptionCursors = []
  let releaseTask
  const taskApproval = new Promise(resolve => { releaseTask = resolve })
  const assistantCreatePayloads = []
  const assistantMessagePayloads = []
  let assistantConvSeq = 0
  let denyRemove = false, removeGate = null
  const returnRequests = []
  const watchReturnOverrides = new Map()
  let denyWatchlistReturns = false, interruptReturns = false
  let failWatchlistCheck = false
  let scanUpdatesWatchlist = false, watchlistReads = 0, watchlistChecks = 0
  const applyScannedSignal = (user) => {
    if (scanUpdatesWatchlist) pools[user] = pools[user].map((item) => item.code === one.code ? { ...item, status: 'triggered', triggeredSignalDate: '2026-09-10' } : item)
  }
  let denySectors = false
  let useThs = false
  let denyPerformance = false, performanceGate = null, pendingBaseline = false, useBackup = true, swappedQuotes = false
  const statusRequests = []
  let statusRefreshCount = 0
  const lookupCatalog = [one, two, { code: '600396', market: 'sh', name: '华电辽能' }]
  const stockStatuses = {
    [one.code]: () => ({
      stock: one,
      asOfDate: '2026-09-10',
      interval: 'B',
      currentSignal: 'B',
      currentSignalValue: '1',
      currentSignalDate: '2026-08-26',
      daysInInterval: statusRefreshCount > 0 ? 16 : 15,
      latestBDate: '2026-08-26',
      latestSDate: '2026-08-10',
      previousEvent: { date: '2026-08-10', value: '0', signal: 'S' },
      previousCycleDays: 16,
      firstEventDate: '2024-01-05',
      totalEvents: 24,
      recentEvents: [
        { date: '2026-08-26', value: '1', signal: 'B', spanDays: 16 },
        { date: '2026-08-10', value: '0', signal: 'S', spanDays: 22 },
        { date: '2026-07-19', value: '1', signal: 'B', spanDays: null },
      ],
      source: 'sina',
      fetchedAt: '2026-09-10T04:00:00Z',
    }),
    [two.code]: () => ({
      stock: two,
      asOfDate: '2026-09-10',
      interval: 'S',
      currentSignal: 'S',
      currentSignalValue: '0',
      currentSignalDate: '2026-08-29',
      daysInInterval: 12,
      latestBDate: '2026-08-05',
      latestSDate: '2026-08-29',
      previousEvent: { date: '2026-08-05', value: '1', signal: 'B' },
      previousCycleDays: 24,
      firstEventDate: '2024-02-01',
      totalEvents: 19,
      recentEvents: [
        { date: '2026-08-29', value: '0', signal: 'S', spanDays: 24 },
        { date: '2026-08-05', value: '1', signal: 'B', spanDays: 15 },
      ],
      source: 'sina',
      fetchedAt: '2026-09-10T04:00:00Z',
    }),
    '600396': () => ({
      stock: { code: '600396', market: 'sh', name: '华电辽能' },
      asOfDate: '2026-09-10',
      interval: 'OTHER',
      currentSignal: 'OTHER',
      currentSignalValue: '2',
      currentSignalDate: '2026-09-07',
      daysInInterval: 3,
      latestBDate: '2026-07-10',
      latestSDate: '2026-08-01',
      previousEvent: { date: '2026-08-01', value: '0', signal: 'S' },
      previousCycleDays: 37,
      firstEventDate: '2024-03-01',
      totalEvents: 12,
      recentEvents: [
        { date: '2026-09-07', value: '2', signal: 'OTHER', spanDays: 37 },
        { date: '2026-08-01', value: '0', signal: 'S', spanDays: 22 },
      ],
      source: 'sina',
      fetchedAt: '2026-09-10T04:00:00Z',
    }),
  }
  const performanceRequests = []
  let onPerformanceRequest = () => {}
  let manyRows = null
  const sectorRequests = []
  let onSectorRequest = () => {}
  let sectorGate = new Promise((resolve) => { releaseSectors = resolve })
  const sectorData = [
    { code: one.code, industries: [{ code: 'BK0438', name: '食品饮料', level: 1 }, { code: 'BK0896', name: '白酒', level: 2 }], concepts: ['超级品牌', '电商概念', '乡村振兴', '央国企改革', '西部大开发'].map((name, index) => ({ code: `BK${index}`, name })), status: 'ready', source: 'eastmoney', fetchedAt: '2026-10-26T10:00:00Z' },
    { code: two.code, industries: [{ code: 'BK0475', name: '银行', level: 1 }], concepts: [], status: 'ready', source: 'eastmoney', fetchedAt: '2026-10-26T10:00:00Z' },
  ]
  const defaultHistory = [{ date: '2026-09-10', found: 2 }, { date: '2026-09-09', found: 0 }, { date: '2026-08-12', found: 1 }, { date: '2026-08-11', found: 99 }]
  let historyEntries = defaultHistory
  let todayUnscanned = false
  const seen = []
  const run = (status) => ({ id: 'test-run', queryDate: '2026-09-10', status, total: 2, checked: status === 'done' ? 2 : 1, found: 2, failedCodes: [], updatedAt: '2026-09-10T07:00:00Z' })
  const results = (date) => ({ date, items: date === '2026-09-09' ? [] : manyRows ?? [one, two], found: date === '2026-09-09' ? 0 : manyRows?.length ?? 2, checked: manyRows?.length ?? 2, total: manyRows?.length ?? 2, failedCodes: [], scannedAt: '2026-09-10T07:00:00Z' })
  await page.route('**/api/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname.replace(/^\/(?:xunshi\/)?api/, ''), method = req.method()
    const user = authenticatedUser ?? 'alice'
    const reply = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) })
    if (path === '/auth/session') {
      if (method === 'DELETE') { authenticatedUser = null; return route.fulfill({ status: 204 }) }
      if (!authenticatedUser || expire) return reply({ message: '会话已过期' }, 401)
      const isAdmin = user === 'owner'
      return reply({ user: { id: user, username: user, email: `${user}@test.invalid`, role: isAdmin ? 'admin' : 'user' }, apps: isAdmin ? ['xunshi', 'admin'] : ['xunshi'], csrfToken: 'fixture-csrf', expiresAt: '2030-01-01T00:00:00Z' })
    }
    if (path === '/auth/login') { const name = req.postDataJSON().login; return reply({ accessToken: `access-${name}`, refreshToken: `refresh-${name}` }) }
    if (path === '/auth/refresh') {
      refreshes++
      await new Promise((resolve) => setTimeout(resolve, 100))
      if (denyRefresh) return reply({ message: 'refresh expired' }, 401)
      const owner = req.postDataJSON().refreshToken.includes('bob') ? 'bob' : 'alice'
      return reply({ accessToken: `renewed-${owner}`, refreshToken: `renewed-refresh-${owner}` })
    }
    if (expire && !req.headers().authorization?.startsWith('Bearer renewed-')) return reply({ message: 'access expired' }, 401)
    if (path === '/auth/profile') return reply({ id: user, username: user, email: `${user}@test.invalid`, role: user === 'owner' ? 'admin' : 'user' })
    if (path === '/agents' && method === 'GET') {
      assistantListCalls++
      return reply({ items: activeAssistantAgents, total: activeAssistantAgents.length, page: 1, limit: 100, totalPages: 1 })
    }
    if (path === '/stock-research/conversations' && method === 'POST') {
      const payload = req.postDataJSON()
      assistantCreatePayloads.push(payload)
      const id = `conv-${++assistantConvSeq}`
      return reply({ id, conversationId: id, context: payload.context, evidence: { available: true } }, 201)
    }
    if (path === '/agent/v2/tasks' && method === 'POST') {
      const payload = req.postDataJSON(), key = req.headers()['idempotency-key']
      assert.equal(req.headers()['x-tuanzi-csrf'], 'fixture-csrf')
      assert.ok(key && !taskKeys.has(key))
      assert.equal(payload.mode, 'turn')
      assert.match(payload.conversationId, /^conv-/)
      assistantMessagePayloads.push({ path, content: payload.input.text, key })
      if (assistantMessageStatus === 410) return reply({ message: '该 Agent 已停用' }, 410)
      if (assistantMessageStatus === 404) return reply({ message: '会话不存在' }, 404)
      const taskId = 'task-' + assistantMessagePayloads.length
      const view = { taskId, conversationId: payload.conversationId, status: 'pending', version: '1' }
      taskKeys.set(key, taskId)
      taskViews.set(taskId, { ...view, mode: assistantMode, text: payload.input.text })
      if (assistantMode === 'delay') await taskApproval
      return reply(view, 202)
    }
    if (path.startsWith('/agent/v2/tasks/')) {
      const [, , , , taskId, action] = path.split('/')
      const task = taskViews.get(taskId)
      assert.ok(task)
      if (action === 'cancel') {
        assert.equal(method, 'POST')
        assert.equal(req.headers()['x-tuanzi-csrf'], 'fixture-csrf')
        assert.ok(req.headers()['idempotency-key'] && !taskKeys.has(req.headers()['idempotency-key']))
        if (req.postDataJSON().expectedVersion !== task.version) return reply({ code: 'VERSION_CONFLICT', task }, 409)
        assert.equal(req.postDataJSON().expectedVersion, task.version)
        cancellations.push(taskId)
        Object.assign(task, { status: 'cancelled', version: '3', currentRunId: null })
        return reply(task)
      }
      assert.equal(method, 'GET')
      assert.equal(req.headers()['x-tuanzi-session-touch'], 'false')
      if (!action) return reply(task)
      assert.equal(action, 'events')
      assert.notEqual(task.mode, 'delay', '受理前点击停止时不应额外创建订阅')
      const after = Number(req.headers()['last-event-id'] ?? 0)
      subscriptionCursors.push([taskId, after])
      if (task.mode === 'deleted' || task.mode === 'archived') return reply({ message: '任务不存在' }, 404)
      const runId = 'run-' + taskId
      Object.assign(task, { status: 'running', currentRunId: runId, version: '2' })
      const frames = []
      const frame = (type, data, seq) => frames.push((seq ? 'id: ' + seq + '\n' : '') + 'event: ' + type + '\ndata: ' + JSON.stringify(data) + '\n\n')
      const persisted = (seq, type, payload, extra = {}) => {
        if (seq > after) frame(type, { kind: 'persisted', type, taskId, runId, version: String(task.version), sequence: String(seq), payload, ...extra }, seq)
      }
      if (task.mode === 'settled') {
        Object.assign(task, { status: 'completed', currentRunId: null, version: '3', resultMessageId: 'answer', resultSummary: '截断的回答' })
      }
      frame('task.snapshot', { task, cursor: '2', cursorReset: false })
      if (task.mode !== 'settled') {
        persisted(1, 'task.created', { status: 'pending' }, { version: '1' })
        persisted(2, 'task.claimed', { runId })
        const draft = { kind: 'ephemeral', taskId, runId, stepId: 's1', attemptId: 'a1', chunkSeq: 1, payload: { text: '先联网', lastChunkSeq: 1 } }
        frame('draft.snapshot', draft)
        if (task.mode === 'manual') {
          task.version = '3'
          persisted(3, 'task.failed', { message: '已停止自动核对，请核实原操作。', hasUnresolvedOperations: true })
        } else if (task.mode === 'failed') {
          task.version = '3'
          persisted(3, 'task.failed', { message: '隔离测试：模型未完成' })
        } else if (task.mode !== 'hold' && (task.mode !== 'disconnect' || after)) {
          frame('text.delta', { ...draft, chunkSeq: 2, payload: { text: '检索近期公告。' } })
          const tool = { id: 'call-1', name: 'web_search', args: { query: '600519 成交量' } }
          const answer = '近两个交易日量价回升：\n\n| 日期 | 收盘价 | 成交量 |\n| --- | --- | --- |\n| 09-09 | 12.20 | 825 万股 |\n| 09-10 | 12.47 | 920 万股 |\n\n参考 [示例来源](https://example.com/report)'
          persisted(3, 'model.completed', { content: '先联网检索近期公告。', toolCalls: [tool] }, { stepId: 's1', attemptId: 'a1' })
          persisted(4, 'tool.started', { ...tool, callId: tool.id })
          persisted(5, 'tool.completed', { callId: tool.id, content: 'retrieved', isError: false })
          persisted(6, 'model.completed', { content: answer }, { stepId: 's2', attemptId: 'a2' })
          task.version = '3'
          persisted(7, 'task.completed', { messageId: 'answer' })
        }
      }
      return route.fulfill({ contentType: 'text/event-stream; charset=utf-8', body: frames.join('') })
    }
    if (/^\/conversations\/[^/]+\/messages$/.test(path) && method === 'GET') {
      const taskId = url.searchParams.get('taskId'), task = taskViews.get(taskId)
      assert.equal(path, '/conversations/' + task.conversationId + '/messages')
      if (task.mode === 'deleted') return reply({ message: '会话已删除' }, 404)
      return reply({ items: [
        { taskId, id: 'answer', role: 'assistant', content: '终态重连全文' + '。'.repeat(4096) + '完整回答的最后一行' },
        { taskId, id: 'question', role: 'user', content: task.text },
      ], totalPages: 1 })
    }
    if (path === '/stock-signals/dates') return reply(historyEntries)
    if (path === '/stock-market/intraday') return reply({ code: url.searchParams.get('code'), quote: null, issue: 'unavailable', retryAfterSeconds: 10 })
    if (path === '/stock-signals/stocks') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase()
      const items = lookupCatalog.filter((item) => item.code.includes(q.replace(/^(?:sh|sz)/, '')) || item.name.toLowerCase().includes(q))
      return reply({ items })
    }
    if (path === '/stock-signals/status') {
      const q = (url.searchParams.get('query') || '').trim()
      const refresh = url.searchParams.get('refresh') === 'true'
      statusRequests.push({ query: q, refresh })
      if (refresh) statusRefreshCount++
      const normalized = q.toLowerCase().replace(/^(?:sh|sz)/, '')
      const matched = lookupCatalog.find((item) => item.code === normalized || item.name === q)
      if (!matched) return reply({ message: '未找到匹配的沪深主板股票，请检查名称或输入 6 位代码' }, 404)
      return reply(stockStatuses[matched.code]())
    }
    if (path === '/stock-signals/performance') {
      const codes = url.searchParams.get('codes').split(','), date = url.searchParams.get('date')
      performanceRequests.push({ codes, date })
      onPerformanceRequest()
      const denied = denyPerformance, pending = pendingBaseline
      if (performanceGate) await performanceGate
      if (denied) return reply({ message: '行情来源暂不可用' }, 503)
      return reply({ items: codes.map((code, index) => ({ code, date,
        dayPercent: date === '2026-09-08' ? 2.5 : index % 2 === 0 ? 12.34 : 0,
        sincePercent: pending ? null : swappedQuotes ? index % 2 === 0 ? -8 : 9 : index % 2 === 0 ? 56.78 : -3.21,
        dayReason: null, sinceReason: pending ? '基准日未收盘' : null,
        quoteAsOf: '2026-10-27T02:00:00Z', source: useThs ? 'ths' : useBackup && index % 2 === 1 ? 'tencent' : 'eastmoney', adjustment: 'qfq', fetchedAt: '2026-10-27T02:00:01Z',
      })) })
    }
    if (path === '/stock-signals/sectors') {
      const codes = url.searchParams.get('codes').split(',')
      sectorRequests.push(codes)
      onSectorRequest()
      const denied = denySectors
      if (sectorGate) await sectorGate
      if (denied) return reply({ message: '板块来源暂不可用' }, 503)
      return reply({ items: sectorData.filter((item) => codes.includes(item.code)) })
    }
    if (path === '/stock-signals') {
      const date = url.searchParams.get('date'); seen.push(date)
      if (todayUnscanned && date === '2026-09-10') return reply({ message: '尚未扫描' }, 404)
      if (date === '2026-09-08') await new Promise((resolve) => setTimeout(resolve, 300))
      if (date === '2026-09-07') return reply({ message: '尚未扫描' }, 404)
      if (date === '2026-09-04') return reply({ message: '数据源暂不可用' }, 503)
      return reply(results(date))
    }
    if (path === '/stock-signals/scans' && method === 'POST') {
      posts++
      const data = req.postDataJSON()
      if (data.codes) {
        if (data.refresh) applyScannedSignal(user)
        return reply({ result: { date: data.date, items: [one], requested: 1, cachedCount: data.refresh ? 0 : 1, fetchedCount: data.refresh ? 1 : 0, failed: [], invalid: [] } })
      }
      if (!data.refresh) return reply({ cached: true, run: run('done') })
      polls = 0; return reply({ cached: false, run: run('running') })
    }
    if (path === '/stock-signals/scans/test-run') { polls++; if (polls >= 2) applyScannedSignal(user); return reply({ run: run(polls >= 2 ? 'done' : 'running'), ...(polls >= 2 ? { items: [one, two] } : {}) }) }
    if (path === '/stock-signals/scans/failed-run') return reply({ run: run('failed') })
    if (path === '/stock-watchlist' && method === 'GET') { watchlistReads++; return reply({ items: pools[user] }) }
    if (path === '/stock-watchlist/returns' && method === 'GET') {
      const requested = (url.searchParams.get('ids') || '').split(',').filter(Boolean)
      returnRequests.push(requested)
      if (interruptReturns) return route.abort('failed')
      if (denyWatchlistReturns) return reply({ message: '行情暂不可用' }, 503)
      const list = requested.length ? pools[user].filter((item) => requested.includes(item.id)) : pools[user]
      return reply({
        items: list.map((item) => {
          if (item.status === 'triggered' && item.triggeredSignalDate) {
            return {
              id: item.id,
              code: item.code,
              entrySignalDate: item.entrySignalDate,
              entryPriceDate: '2026-09-11',
              entryOpenPrice: 10,
              exitPriceDate: item.triggeredSignalDate,
              exitClosePrice: 11.2,
              exitKind: 's_close',
              returnPercent: 12,
              reason: null,
              source: 'eastmoney',
              adjustment: 'qfq',
              fetchedAt: '2026-09-15T07:05:00.000Z',
            }
          }
          return {
            id: item.id,
            code: item.code,
            entrySignalDate: item.entrySignalDate,
            entryPriceDate: '2026-09-11',
            entryOpenPrice: 20,
            exitPriceDate: '2026-09-14',
            exitClosePrice: 19.3,
            exitKind: 'latest_close',
            returnPercent: -3.5,
            reason: null,
            source: 'tencent',
            adjustment: 'qfq',
            fetchedAt: '2026-09-14T07:05:00.000Z',
          }
        }).map(row => ({ ...row, ...watchReturnOverrides.get(row.id) })),
      })
    }
    if (path === '/stock-watchlist' && method === 'POST') {
      const added = req.postDataJSON().items.map((item) => ({ ...item, id: item.code, status: 'watching', triggeredSignalDate: null }))
      pools[user] = added; return reply({ items: added, added: added.map((item) => item.code), duplicated: [], invalid: [], overflow: [] })
    }
    if (path === '/stock-watchlist/check') {
      watchlistChecks++
      const watching = pools[user].filter((item) => item.status === 'watching')
      if (failWatchlistCheck) return reply({ checked: 0, triggered: 0, failed: watching.map((item) => `${item.market.toUpperCase()}${item.code}`), items: pools[user] })
      const triggered = watching.filter((item) => [one.code, '600396'].includes(item.code)).length
      pools[user] = pools[user].map((item) => item.status === 'watching' && [one.code, '600396'].includes(item.code) ? { ...item, status: 'triggered', triggeredSignalDate: item.code === '600396' ? '2026-09-15' : '2026-09-11' } : item)
      return reply({ checked: watching.length, triggered, failed: [], items: pools[user] })
    }
    if (path.startsWith('/stock-watchlist/') && method === 'DELETE') {
      if (removeGate) await removeGate
      if (denyRemove) return reply({ message: '移除失败，请稍后重试' }, 503)
      pools[user] = pools[user].filter((item) => item.id !== path.split('/').at(-1)); return route.fulfill({ status: 204 })
    }
    throw new Error(`未定义的测试请求: ${method} ${path}`)
  })
  await page.route('**/login?**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<meta charset="utf-8"><h1>统一登录</h1>' }))
  const login = async (name) => {
    await page.getByRole('heading', { name: '统一登录', exact: true }).waitFor()
    authenticatedUser = name
    const target = new URL(page.url()).searchParams.get('returnTo')
    assert.ok(target?.startsWith('/xunshi/'), '统一登录回跳须指向循势')
    // 模拟主站回跳，在当前测试挂载路径打开相同的业务页及查询参数。
    await page.goto(new URL(target.slice('/xunshi/'.length), base).href)
  }
  const rowCodes = () => page.locator('.signals-scroll .stock-code').allTextContents()
  const chooseSort = async (label) => {
    await page.locator('.result-sort-select').click()
    await page.getByRole('option', { name: label, exact: true }).click()
    await page.getByRole('listbox', { name: '结果排序', exact: true }).waitFor({ state: 'hidden' })
  }
  await mkdir('results', { recursive: true })
  await page.goto(base)
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  assert.deepEqual((await page.getByRole('columnheader').allTextContents()).map((text) => text.trim()), ['股票', '当日涨幅', '距今涨幅', '行业板块', '概念板块', '观察状态'])
  await page.getByRole('cell', { name: '+12.34%', exact: true }).waitFor()
  await page.getByRole('cell', { name: '0.00%', exact: true }).waitFor()
  await page.getByText('-3.21%', { exact: true }).waitFor()
  await page.getByText('+56.78%', { exact: true }).waitFor()
  assert.equal(performanceRequests[0].date, '2026-09-10', '当日涨幅请求的是筛选日期')
  await page.getByText(/东方财富优先，腾讯备用，收盘后可用同花顺/).waitFor()
  await page.locator('.quote-source').filter({ hasText: '腾讯备用' }).waitFor()
  assert.deepEqual(await page.locator('.quote-source').allTextContents(), ['东方财富', '腾讯备用'], '逐只标出实际来源')
  assert.ok(await page.getByRole('cell', { name: '加载中…', exact: true }).count() > 0, '板块加载不阻塞股票结果')
  await chooseSort('一级板块 · 拼音降序')
  assert.deepEqual(await rowCodes(), [one.code, two.code], '板块加载中保持原顺序')
  releaseSectors()
  sectorGate = null
  await page.getByRole('cell', { name: '食品饮料 / 白酒', exact: true }).waitFor()
  assert.deepEqual(await rowCodes(), [two.code, one.code], '板块补齐后自动应用排序')
  await chooseSort('默认顺序')
  const countsBeforeSort = [sectorRequests.length, performanceRequests.length, posts]
  const dayHeader = page.getByRole('button', { name: '当日涨幅排序', exact: true })
  await dayHeader.click()
  assert.deepEqual(await rowCodes(), [one.code, two.code])
  assert.equal(await page.locator('th').filter({ hasText: '当日涨幅' }).getAttribute('aria-sort'), 'descending')
  await dayHeader.click()
  assert.deepEqual(await rowCodes(), [two.code, one.code], '当日涨幅升序，真实零排在正数前')
  await dayHeader.click()
  assert.deepEqual(await rowCodes(), [one.code, two.code], '第三次点击恢复接口原顺序')
  await page.getByRole('button', { name: '距今涨幅排序', exact: true }).click()
  await page.getByRole('button', { name: '距今涨幅排序', exact: true }).click()
  assert.deepEqual(await rowCodes(), [two.code, one.code], '距今涨幅按负数到正数排序')
  await page.getByRole('button', { name: '行业板块排序', exact: true }).click()
  assert.deepEqual(await rowCodes(), [one.code, two.code], '一级板块拼音升序')
  await page.getByRole('button', { name: '行业板块排序', exact: true }).click()
  assert.deepEqual(await rowCodes(), [two.code, one.code], '一级板块拼音降序')
  await page.screenshot({ path: 'results/sorting-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await chooseSort('当日涨幅 · 高到低')
  assert.deepEqual(await rowCodes(), [one.code, two.code], '手机端下拉排序与表头共用状态')
  await chooseSort('距今涨幅 · 低到高')
  assert.deepEqual(await rowCodes(), [two.code, one.code])
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await page.screenshot({ path: 'results/sorting-mobile.png', fullPage: true })
  await chooseSort('默认顺序')
  await page.setViewportSize({ width: 1440, height: 1050 })
  assert.deepEqual([sectorRequests.length, performanceRequests.length, posts], countsBeforeSort, '排序不会重新查询板块、行情或创建扫描')
  console.log('✓ 表头三态、涨幅正负与零、一级行业排序、延迟补齐、手机排序及无新增请求')
  await page.getByRole('cell', { name: '暂无主题概念', exact: true }).waitFor()
  assert.equal(await page.getByText('西部大开发', { exact: true }).count(), 0)
  await page.getByRole('button', { name: '展开 测试甲 的概念板块', exact: true }).click()
  await page.getByText('西部大开发', { exact: true }).waitFor()
  await page.screenshot({ path: 'results/sectors-expanded-desktop.png', fullPage: true })
  await page.getByRole('button', { name: '收起 测试甲 的概念板块', exact: true }).click()
  denySectors = true
  await page.reload()
  await page.getByRole('button', { name: '重试板块查询', exact: true }).waitFor()
  assert.equal(await page.getByRole('cell', { name: '暂不可用', exact: true }).count(), 4)
  assert.equal(await page.getByRole('cell', { name: /测试甲.*600519/ }).count(), 1)
  denySectors = false
  await page.getByRole('button', { name: '重试板块查询', exact: true }).click()
  await page.getByRole('cell', { name: '食品饮料 / 白酒', exact: true }).waitFor()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '展开 测试甲 的概念板块', exact: true }).click()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await page.screenshot({ path: 'results/sectors-expanded-mobile.png', fullPage: true })
  await page.getByRole('button', { name: '收起 测试甲 的概念板块', exact: true }).click()
  await page.setViewportSize({ width: 1440, height: 1050 })
  console.log('✓ 行业层级、概念展开、空概念、非阻塞加载、接口失败降级及重试')
  assert.equal(await page.getByLabel('信号日期').inputValue(), '2026-09-10', '默认选择上海当天')
  // 组件库控件的真实菜单、键盘和窄屏布局，避免回退到浏览器原生选择器。
  assert.equal(await page.locator('select, input[type=date]').count(), 0)
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1050 })
    const historySelect = page.locator('.history-select')
    await historySelect.scrollIntoViewIfNeeded()
    const selection = historySelect.locator('.n-base-selection')
    const arrow = historySelect.locator('.n-base-suffix')
    const fieldBox = await selection.boundingBox(), arrowBox = await arrow.boundingBox()
    assert.ok(Math.abs(fieldBox.y + fieldBox.height / 2 - arrowBox.y - arrowBox.height / 2) <= 1, `${width}px：历史扫描箭头垂直居中`)
    assert.ok(fieldBox.x + fieldBox.width - arrowBox.x - arrowBox.width >= 10, `${width}px：箭头保留右侧间距`)
    await historySelect.click()
    await page.getByRole('option', { name: '2026-09-10 · B 2 只', exact: true }).waitFor()
    assert.equal(await page.getByRole('option', { name: '2026-08-12 · B 1 只', exact: true }).count(), 1, '保留窗口内最早一天')
    assert.equal(await page.getByRole('option', { name: '2026-08-11 · B 99 只', exact: true }).count(), 0, '隐藏超过 30 天的记录')
    await page.waitForFunction(() => { const menu = document.querySelector('.n-base-select-menu'); return menu && getComputedStyle(menu).opacity === '1' })
    const menuBox = await page.locator('.n-base-select-menu').boundingBox()
    assert.ok(menuBox.x >= 0 && menuBox.x + menuBox.width <= width + 1, `${width}px：下拉菜单不超出屏幕`)
    assert.ok(menuBox.y >= 0 && menuBox.y + menuBox.height <= 1051, `${width}px：下拉菜单在视口内可见`)
    await page.screenshot({ path: `results/ui-history-${width}.png` })
    await page.keyboard.press('Escape')
    await page.getByRole('option').first().waitFor({ state: 'hidden' })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  }
  await page.setViewportSize({ width: 1440, height: 1050 })
  await page.getByLabel('信号日期').click()
  await page.locator('.n-date-panel').waitFor()
  await page.waitForFunction(() => { const panel = document.querySelector('.n-date-panel'); return panel && getComputedStyle(panel).opacity === '1' })
  await page.screenshot({ path: 'results/ui-date-picker.png' })
  await page.keyboard.press('Escape')
  console.log('✓ 组件库下拉菜单、箭头居中、边距、Escape 关闭、日历及桌面/手机布局')
  historyEntries = defaultHistory.filter((item) => item.date !== '2026-09-10')
  todayUnscanned = true
  const beforeDefaultToday = seen.length
  const initialDateQuery = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/stock-signals'))
  await page.goto(base)
  await initialDateQuery
  assert.equal(await page.getByLabel('信号日期').inputValue(), '2026-09-10', '当天尚未扫描时仍默认今天，不自动选择最近缓存')
  await page.getByRole('heading', { name: '该日期尚未扫描' }).waitFor()
  assert.deepEqual(seen.slice(beforeDefaultToday), ['2026-09-10'], '首次进入只查询当天，不自动回退历史日期')
  await page.reload()
  await page.getByRole('heading', { name: '该日期尚未扫描' }).waitFor()
  assert.equal(await page.getByLabel('信号日期').inputValue(), '2026-09-10', '刷新默认当天')
  await page.locator('.history-select').click()
  await page.getByRole('option', { name: '2026-09-09 · B 0 只', exact: true }).click()
  await page.getByRole('heading', { name: '当日没有命中 B 信号' }).waitFor()
  await page.reload()
  await page.getByRole('heading', { name: '当日没有命中 B 信号' }).waitFor()
  assert.equal(await page.getByLabel('信号日期').inputValue(), '2026-09-09', '明确指定的历史日期链接仍可刷新查看')
  await page.locator('nav').getByRole('link', { name: '我的观察池', exact: true }).click()
  await page.waitForURL('**/watchlist')
  await page.locator('nav').getByRole('link', { name: '信号筛选', exact: true }).click()
  await page.getByRole('heading', { name: '该日期尚未扫描' }).waitFor()
  assert.equal(await page.getByLabel('信号日期').inputValue(), '2026-09-10', '离开历史查询再进入筛选页默认当天')
  assert.equal(posts, 0, '默认当天只查询缓存，不自动创建扫描')
  todayUnscanned = false
  console.log('✓ 当天无缓存仍默认今天、刷新与重新进入、手动历史查询和日期链接保留')
  await page.goto(`${base}signals?date=2026-08-11`)
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  assert.equal(await page.getByLabel('信号日期').inputValue(), '2026-09-10', '过期书签回到今天，即使最近缓存是昨天')
  await page.waitForURL('**/signals?date=2026-09-10')
  assert.equal(seen.includes('2026-08-11'), false, '不请求已过期日期')
  await page.locator('.history-select').click()
  assert.equal(await page.getByRole('option').filter({ hasText: '2026-08-11' }).count(), 0, '旧日期查询不会重新插入历史列表')
  await page.keyboard.press('Escape')
  historyEntries = [{ date: '2026-08-11', found: 99 }]
  await page.goto(base)
  await page.getByText('最近 30 天暂无历史扫描记录', { exact: true }).waitFor()
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  assert.equal(await page.getByLabel('信号日期').inputValue(), '2026-09-10', '全部过期时默认今天，不自动选择旧记录')
  assert.equal(await page.locator('.history-select').count(), 0)
  historyEntries = defaultHistory
  await page.goto(base)
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  console.log('✓ 近 30 天边界、过期书签归一且不请求旧日期、全部过期空态及默认今天')


  assert.equal(await page.locator('nav a').count(), 3)
  await page.getByRole('button', { name: '登录并扫描', exact: true }).click()
  await page.getByRole('heading', { name: '统一登录', exact: true }).waitFor()
  assert.equal(posts, 0)
  await login('alice')
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('accessToken')), null)
  console.log('✓ 公开缓存、独立登录和扫描回跳')

  await page.getByLabel('信号日期').fill('2026-09-09')
  await page.getByLabel('信号日期').press('Tab')
  await page.locator('.n-date-panel').waitFor({ state: 'hidden' })
  await page.getByRole('heading', { name: '当日没有命中 B 信号' }).waitFor()
  assert.ok(seen.includes('2026-09-09'))
  await page.getByLabel('信号日期').fill('2026-09-07')
  await page.getByLabel('信号日期').press('Tab')
  await page.locator('.n-date-panel').waitFor({ state: 'hidden' })
  await page.getByRole('heading', { name: '该日期尚未扫描' }).waitFor()
  await page.getByLabel('信号日期').fill('2026-09-04')
  await page.getByLabel('信号日期').press('Tab')
  await page.locator('.n-date-panel').waitFor({ state: 'hidden' })
  await page.getByRole('alert').filter({ hasText: '数据源暂不可用' }).waitFor()
  await page.locator('.history-select').click()
  await page.getByRole('option', { name: '2026-09-10 · B 2 只', exact: true }).click()
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  console.log('✓ 日期查询、空结果、未扫描、错误提示和历史选择')

  await page.getByRole('button', { name: '开始扫描', exact: true }).click()
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  assert.equal(posts, 1)
  await page.getByRole('button', { name: '忽略缓存，重新扫描', exact: true }).click()
  await page.getByText('服务端扫描中', { exact: true }).waitFor()
  await page.waitForTimeout(150)
  assert.match(page.url(), /run=test-run/)
  await page.reload()
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  assert.equal(posts, 2, '刷新页面只恢复轮询，不重复创建扫描')
  assert.ok(polls >= 2)
  await page.getByText('指定代码', { exact: true }).click()
  await page.getByLabel('股票代码', { exact: false }).fill('bad-code')
  await page.getByRole('button', { name: '开始扫描', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: '六位股票代码' }).waitFor()
  assert.equal(posts, 2)
  await page.getByLabel('股票代码', { exact: false }).fill('600519')
  await page.getByRole('button', { name: '开始扫描', exact: true }).click()
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  await page.waitForFunction(() => document.querySelectorAll('tbody tr').length === 1)
  await page.getByRole('button', { name: '复制代码', exact: true }).click()
  await page.getByText('已复制 1 个代码').waitFor()
  console.log('✓ 缓存复用、异步扫描刷新恢复、代码校验和复制')

  await page.getByText('全市场扫描', { exact: true }).click()
  await page.getByLabel('信号日期').fill('2026-09-10')
  await page.getByLabel('信号日期').press('Tab')
  await page.locator('.n-date-panel').waitFor({ state: 'hidden' })
  await page.getByRole('cell', { name: /测试乙.*000001/ }).waitFor()
  await page.getByLabel('选择 测试甲', { exact: true }).check()
  await chooseSort('当日涨幅 · 低到高')
  assert.deepEqual(await rowCodes(), [two.code, one.code])
  assert.equal(await page.getByLabel('选择 测试甲', { exact: true }).isChecked(), true, '排序后保留已选股票')
  assert.equal(await page.getByLabel('选择 测试乙', { exact: true }).isChecked(), false)
  await page.getByLabel('全选未入池股票（最多100只）').check()
  assert.equal(await page.getByLabel('选择 测试乙', { exact: true }).isChecked(), true)
  await page.getByLabel('全选未入池股票（最多100只）').uncheck()
  await page.getByLabel('选择 测试甲', { exact: true }).check()
  await page.getByRole('button', { name: '加入观察池 (1)', exact: true }).click()
  await page.getByText('已在观察池', { exact: true }).waitFor()
  await page.screenshot({ path: 'results/signals-desktop.png', fullPage: true })
  await page.locator('nav').getByRole('link', { name: '我的观察池', exact: true }).click()
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  await page.getByLabel('搜索观察池').fill('missing')
  await page.getByRole('heading', { name: '没有符合条件的股票' }).waitFor()
  await page.getByLabel('搜索观察池').fill('600519')
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  await page.getByRole('button', { name: 'S 已触发', exact: true }).click()
  await page.getByRole('heading', { name: '没有符合条件的股票' }).waitFor()
  await page.getByRole('button', { name: '立即检查', exact: true }).click()
  await page.getByRole('cell', { name: '2026-09-11', exact: true }).waitFor()
  await page.screenshot({ path: 'results/watchlist-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await page.screenshot({ path: 'results/watchlist-mobile.png', fullPage: true })
  await page.getByRole('button', { name: '移除 测试甲', exact: true }).click()
  await page.getByRole('button', { name: '取消', exact: true }).click()
  assert.equal(pools.alice.length, 1)
  await page.getByRole('button', { name: '移除 测试甲', exact: true }).click()
  await page.getByRole('button', { name: '确认移除', exact: true }).click()
  await page.getByRole('heading', { name: '你的观察池还是空的' }).waitFor()
  console.log('✓ 观察池增删、状态筛选、搜索、S 检查与手机布局')

  // 比较实际布局，覆盖确认操作、提示切换及慢请求引起的跳动。
  const cachedWatchIds = () => page.evaluate(() =>
    (JSON.parse(sessionStorage.getItem('xunshi.watchlist-returns.v1') ?? 'null')?.entries ?? [])
      .map(entry => entry.value.id).sort())
  const watchlistLayout = () => page.evaluate(() => {
    const rect = (element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x: x + scrollX, y: y + scrollY, width, height }
    }
    return {
      heading: rect(document.querySelector('.section-heading')),
      toolbar: rect(document.querySelector('.watchlist-toolbar')),
      cells: [...document.querySelectorAll('.watchlist-scroll th, .watchlist-scroll tbody tr:first-child td')].filter((element) => element.getClientRects().length).map(rect),
    }
  })
  for (const width of [1440, 390]) {
    pools.alice = [one, two].map((item) => ({ ...item, id: item.code, entrySignalDate: '2026-09-10', status: 'watching', triggeredSignalDate: null }))
    await page.setViewportSize({ width, height: 1050 })
    await page.reload()
    await page.getByRole('button', { name: '移除 测试甲', exact: true }).waitFor()
    await page.locator('.watchlist-scroll .return-source').last().waitFor()
    assert.deepEqual(await cachedWatchIds(), [one.code, two.code].sort())
    const initial = await watchlistLayout()
    await page.getByRole('button', { name: '移除 测试甲', exact: true }).click()
    assert.deepEqual(await watchlistLayout(), initial, `${width}px：展开确认不得改变列宽或行高`)
    assert.equal(await page.getByRole('button', { name: '确认移除', exact: true }).count(), 1, '隐藏操作不能暴露到无障碍树')
    await page.screenshot({ path: `results/watchlist-confirm-${width}.png`, fullPage: true })
    await page.getByRole('button', { name: '移除 测试乙', exact: true }).click()
    assert.deepEqual(await watchlistLayout(), initial, `${width}px：切换确认行时布局稳定`)
    assert.equal(await page.getByRole('button', { name: '确认移除', exact: true }).count(), 1)
    await page.getByRole('button', { name: '取消', exact: true }).click()
    assert.deepEqual(await watchlistLayout(), initial, `${width}px：取消确认时布局稳定`)
    assert.equal(pools.alice.length, 2)

    denyRemove = true
    await page.getByRole('button', { name: '移除 测试甲', exact: true }).click()
    await page.getByRole('button', { name: '确认移除', exact: true }).click()
    await page.getByRole('alert').filter({ hasText: '移除失败，请稍后重试' }).waitFor()
    assert.deepEqual(await watchlistLayout(), initial, `${width}px：错误提示不得推移列表`)
    assert.equal(pools.alice.length, 2, '失败时保留原数据')
    assert.deepEqual(await cachedWatchIds(), [one.code, two.code].sort(), '移除失败时原缓存继续有效')

    denyRemove = false
    removeGate = new Promise((resolve) => { releaseRemove = resolve })
    await page.getByRole('button', { name: '移除 测试甲', exact: true }).click()
    await page.getByRole('button', { name: '确认移除', exact: true }).click()
    await page.getByRole('button', { name: '处理中…', exact: true }).waitFor()
    assert.deepEqual(await watchlistLayout(), initial, `${width}px：请求等待期间布局稳定`)
    assert.equal(await page.getByRole('button', { name: '移除 测试甲', exact: true }).isDisabled(), true)
    releaseRemove()
    removeGate = null
    await page.getByRole('status').filter({ hasText: '已从观察池移除' }).waitFor()
    assert.equal(await page.getByRole('button', { name: '移除 测试甲', exact: true }).count(), 0)
    assert.equal(pools.alice.length, 1)
    assert.deepEqual(await cachedWatchIds(), [two.code], '成功移除只清除该条目的个人缓存')
    const afterRemoval = await watchlistLayout()
    assert.deepEqual(afterRemoval.heading, initial.heading, `${width}px：移除后清单标题位置稳定`)
    assert.deepEqual(afterRemoval.toolbar, initial.toolbar, `${width}px：移除后筛选栏位置稳定`)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))

    await page.getByRole('button', { name: '移除 测试乙', exact: true }).click()
    await page.getByRole('button', { name: '确认移除', exact: true }).click()
    await page.getByRole('heading', { name: '你的观察池还是空的' }).waitFor()
    assert.deepEqual(await cachedWatchIds(), [], '移除末项后清空涨幅缓存')
  }
  console.log('✓ 桌面与手机移除确认、取消、切换行、失败、慢请求、成功及末项空态的布局回归')

  pools.alice = [{ code: '600396', market: 'sh', name: '华电辽能' }, two].map((item) => ({ ...item, id: item.code, entrySignalDate: '2026-09-10', status: 'watching', triggeredSignalDate: null }))
  await page.setViewportSize({ width: 1440, height: 1050 })
  await page.reload()
  await page.getByRole('button', { name: '移除 华电辽能', exact: true }).waitFor()
  failWatchlistCheck = true
  await page.getByRole('button', { name: '立即检查', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '检查未完成：2 只历史信号读取失败，请重试' }).waitFor()
  assert.equal(pools.alice.filter((item) => item.status === 'triggered').length, 0)
  failWatchlistCheck = false
  await page.getByRole('button', { name: '立即检查', exact: true }).click()
  await page.getByRole('cell', { name: '2026-09-15', exact: true }).waitFor()
  await page.getByRole('columnheader', { name: '距 B 点涨幅', exact: true }).waitFor()
  await page.getByText('+12.00%', { exact: true }).waitFor()
  await page.getByText('-3.50%', { exact: true }).waitFor()
  await page.getByRole('status').filter({ hasText: '新增 1 只 S，池内已触发 1 只' }).waitFor()
  await page.getByRole('button', { name: '立即检查', exact: true }).click()
  await page.getByRole('status').filter({ hasText: '新增 0 只 S，池内已触发 1 只' }).waitFor()
  assert.equal(await page.getByRole('cell', { name: '2026-09-15', exact: true }).count(), 1)
  await page.screenshot({ path: 'results/watchlist-history-desktop.png', fullPage: true })
  console.log('✓ 历史检查失败提示、旧日期 S 展示及新增数量与已触发数量区分')

  // 隔离 ID，以实际 HTTP 请求批次验证刷新、状态变化与两个缓存期限。
  const cachedA = 'cache-600519', cachedB = 'cache-000001'
  pools.alice = [one, two].map((item) => ({ ...item, id: 'cache-' + item.code, entrySignalDate: '2026-09-01', status: 'watching', triggeredSignalDate: null }))
  watchReturnOverrides.set(cachedA, { source: 'ths' })
  const priorTime = await page.evaluate(() => Date.now())
  await page.clock.setSystemTime(new Date('2026-09-10T06:59:00Z'))
  returnRequests.length = 0
  const cachedRow = (name) => page.getByRole('row').filter({ has: page.getByRole('button', { name: '移除 ' + name, exact: true }) })
  const watchPrice = () => cachedRow(two.name).getByText('-3.50%', { exact: true }).waitFor()
  await page.reload()
  await watchPrice()
  assert.deepEqual(returnRequests.splice(0), [[cachedA, cachedB]])
  await page.reload()
  await watchPrice()
  assert.deepEqual(returnRequests.splice(0), [], '同标签页刷新命中缓存时不请求涨幅')
  await page.getByRole('button', { name: '立即检查', exact: true }).click()
  await cachedRow(one.name).getByText('+12.00%', { exact: true }).waitFor()
  assert.deepEqual(returnRequests.splice(0), [[cachedA]], '只重新计算刚触发 S 的股票')
  const thsCell = cachedRow(one.name).locator('.return-cell')
  await thsCell.getByText('同花顺备用', { exact: true }).waitFor()
  assert.match(await thsCell.getAttribute('title'), /收盘 11.2 · 同花顺备用前复权/)
  watchReturnOverrides.delete(cachedA)
  await page.clock.setSystemTime(new Date('2026-09-10T07:00:00Z'))
  denyWatchlistReturns = true
  await page.reload()
  const retryReturns = page.getByRole('button', { name: '重试涨幅', exact: true })
  await retryReturns.waitFor()
  await thsCell.getByText('同花顺备用', { exact: true }).waitFor()
  assert.deepEqual(returnRequests.splice(0), [[cachedB]], '收盘后重新请求观察中条目，沿用已触发 S 的涨幅')
  await page.reload()
  await retryReturns.waitFor()
  assert.deepEqual(returnRequests.splice(0), [], '取数失败后立即刷新复用短缓存')
  denyWatchlistReturns = false
  await retryReturns.click()
  await watchPrice()
  assert.deepEqual(returnRequests.splice(0), [[cachedB]], '手动重试立即绕过失败缓存，只请求失败条目')
  await page.clock.setSystemTime(new Date('2026-09-10T07:06:00Z'))
  await page.reload()
  await watchPrice()
  assert.deepEqual(returnRequests.splice(0), [[cachedB]], '持续观察涨幅超过五分钟后重新获取')
  await page.clock.setSystemTime(new Date('2026-09-11T07:06:00Z'))
  await page.reload()
  await watchPrice()
  assert.deepEqual(returnRequests.splice(0), [[cachedA, cachedB]], '已触发 S 的涨幅超过一天后重新获取')
  pools.alice[1].entrySignalDate = '2026-09-02'
  interruptReturns = true
  await page.reload()
  await retryReturns.waitFor()
  assert.deepEqual(returnRequests.splice(0), [[cachedB]], 'B 日变化只重查对应条目')
  interruptReturns = false
  await page.reload()
  await watchPrice()
  assert.deepEqual(returnRequests.splice(0), [[cachedB]], '网络中断不能被持久化为行情缺失')
  await page.clock.setSystemTime(new Date(priorTime))
  console.log('✓ 距 B 点涨幅刷新零请求、状态变化、收盘边界、两种有效期及失败重试')

  const dailyA = 'daily-600519', dailyB = 'daily-000001'
  pools.alice = [one, two].map(item => ({ ...item, id: 'daily-' + item.code, entrySignalDate: '2026-09-10', status: 'watching', triggeredSignalDate: null }))
  watchReturnOverrides.set(dailyA, { source: 'eastmoney-trends', adjustment: 'none', dailyState: 'cached' })
  watchReturnOverrides.set(dailyB, { dailyState: 'incomplete', returnPercent: null, reason: '历史日线待补齐' })
  returnRequests.length = 0
  await page.reload()
  const firstDaily = cachedRow(one.name).locator('.return-cell')
  const secondDaily = cachedRow(two.name).locator('.return-cell')
  await firstDaily.getByText('分时收盘 · 未复权', { exact: true }).waitFor()
  assert.doesNotMatch(await firstDaily.getAttribute('title'), /前复权/)
  await secondDaily.getByText('历史日线待补齐', { exact: true }).waitFor()
  assert.deepEqual(returnRequests.splice(0), [[dailyA, dailyB]])
  watchReturnOverrides.set(dailyB, { dailyState: 'stale' })
  await retryReturns.click()
  await secondDaily.getByText('腾讯备用 · 更新延迟', { exact: true }).waitFor()
  assert.match(await secondDaily.getAttribute('title'), /2026-09-14 收盘 19.3.*最新收盘价暂缺/)
  assert.deepEqual(returnRequests.splice(0), [[dailyB]])
  watchReturnOverrides.set(dailyB, { dailyState: 'cached' })
  await page.reload()
  await firstDaily.getByText('分时收盘 · 未复权', { exact: true }).waitFor()
  await retryReturns.click()
  await secondDaily.getByText('腾讯备用 · 已缓存', { exact: true }).waitFor()
  assert.deepEqual(returnRequests.splice(0), [[dailyB]], '重试或刷新时保留已核对的分时收盘，仅重查缺口')
  assert.equal(await retryReturns.count(), 0)
  pools.alice[1].entrySignalDate = '2026-09-11'
  watchReturnOverrides.set(dailyB, { returnPercent: null, reason: '待今日收盘' })
  await page.reload()
  await secondDaily.getByText('待今日收盘', { exact: true }).waitFor()
  assert.equal(await retryReturns.count(), 0)
  assert.deepEqual(returnRequests.splice(0), [[dailyB]])
  watchReturnOverrides.clear()
  console.log('✓ 观察池未复权收盘、缺口、延迟、按条重试与盘中等待')

  const wakeA = 'wake-600519', wakeB = 'wake-000001'
  pools.alice = [
    { ...one, id: wakeA, entrySignalDate: '2026-09-10', status: 'triggered', triggeredSignalDate: '2026-09-14' },
    { ...two, id: wakeB, entrySignalDate: '2026-09-14', status: 'watching', triggeredSignalDate: null },
  ]
  watchReturnOverrides.set(wakeB, { returnPercent: null, reason: '待今日收盘' })
  await page.clock.setSystemTime(new Date('2026-09-15T06:50:00Z'))
  await page.reload()
  await secondDaily.getByText('待今日收盘', { exact: true }).waitFor()
  assert.deepEqual(returnRequests.splice(0), [[wakeA, wakeB]])
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  watchReturnOverrides.set(wakeB, { dailyState: 'cached', exitPriceDate: '2026-09-15' })
  await page.clock.fastForward(26 * 60 * 1000)
  assert.deepEqual(returnRequests.splice(0), [], '隐藏的观察池不会在采集后请求涨幅')
  await page.evaluate(() => {
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await secondDaily.getByText('腾讯备用 · 已缓存', { exact: true }).waitFor()
  assert.deepEqual(returnRequests.splice(0), [[wakeB]], '页面重新可见时只更新待收盘的条目')
  await page.clock.fastForward(120 * 60 * 1000)
  assert.deepEqual(returnRequests.splice(0), [], '当日已有有效前复权涨幅时不再重查')
  watchReturnOverrides.clear()
  await page.clock.setSystemTime(new Date(priorTime))
  console.log('✓ 采集后可见页面补查、隐藏暂停、已完成前复权数据免重查')

  const sortRows = [
    ['600001', '等待', null, '待次日开盘'],
    ['600002', '暂缺', null, '行情暂不可用'],
    ['600003', '下跌', -2],
    ['600004', '上涨', 10],
    ['600005', '持平', 0],
  ]
  pools.alice = sortRows.map(([code, name, returnPercent, reason]) => {
    const id = 'sort-' + code
    watchReturnOverrides.set(id, { returnPercent, reason: reason ?? null })
    return { id, code, name, market: 'sh', entrySignalDate: '2026-09-10', status: 'watching', triggeredSignalDate: null }
  })
  await page.reload()
  await page.getByText('待次日开盘', { exact: true }).waitFor()
  const sortedNames = () => page.locator('.watchlist-scroll .stock-name').allTextContents()
  const sortButton = page.getByRole('button', { name: '距 B 点涨幅排序', exact: true })
  const returnHeader = page.getByRole('columnheader', { name: '距 B 点涨幅', exact: true })
  const defaultNames = ['暂缺', '下跌', '上涨', '持平', '等待']
  assert.deepEqual(await sortedNames(), defaultNames)
  const readsBeforeSort = [watchlistReads, returnRequests.length]
  await sortButton.click()
  assert.equal(await returnHeader.getAttribute('aria-sort'), 'descending')
  assert.deepEqual(await sortedNames(), ['上涨', '持平', '下跌', '暂缺', '等待'])
  await sortButton.click()
  assert.equal(await returnHeader.getAttribute('aria-sort'), 'ascending')
  assert.deepEqual(await sortedNames(), ['下跌', '持平', '上涨', '暂缺', '等待'])
  await sortButton.click()
  assert.equal(await returnHeader.getAttribute('aria-sort'), 'none')
  assert.deepEqual(await sortedNames(), defaultNames)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.watchlist-sort-select').click()
  await page.getByRole('option', { name: '涨幅从低到高', exact: true }).click()
  await page.getByRole('listbox', { name: '观察池排序' }).waitFor({ state: 'hidden' })
  assert.deepEqual(await sortedNames(), ['下跌', '持平', '上涨', '暂缺', '等待'])
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 844 })
    const layout = await page.evaluate(() => {
      const firstRow = document.querySelector('.watchlist-scroll tbody tr')
      const name = firstRow.querySelector('.stock-identity').getBoundingClientRect()
      const metric = firstRow.querySelector('.return-cell').getBoundingClientRect()
      const price = firstRow.querySelector('.return-cell > span').getBoundingClientRect()
      const remove = firstRow.querySelector('.row-actions > button').getBoundingClientRect()
      const search = document.querySelector('.watchlist-search').getBoundingClientRect()
      const sort = document.querySelector('.watchlist-sort-select').getBoundingClientRect()
      return {
        fits: document.documentElement.scrollWidth <= innerWidth && firstRow.scrollWidth <= firstRow.clientWidth,
        paired: name.top === metric.top && name.right <= metric.left,
        firstPriceOnScreen: price.bottom + scrollY <= innerHeight,
        toolsAligned: search.top === sort.top && search.right <= sort.left,
        canTapRemove: remove.width >= 44 && remove.height >= 44,
      }
    })
    for (const [check, passes] of Object.entries(layout)) assert.ok(passes, width + 'px: ' + check)
    assert.equal(await page.locator('.watchlist-scroll .signal-date:visible').count(), 0)
  }
  const calculation = page.locator('.mobile-calculation')
  await calculation.locator('summary').click()
  assert.equal(await calculation.locator('p').isVisible(), true)
  await calculation.locator('summary').click()
  assert.equal(await calculation.locator('p').isVisible(), false)
  const searchWatchlist = page.getByRole('searchbox', { name: '搜索观察池' })
  await searchWatchlist.fill('等待')
  assert.deepEqual(await sortedNames(), ['等待'])
  await searchWatchlist.fill('')
  assert.deepEqual(await sortedNames(), ['下跌', '持平', '上涨', '暂缺', '等待'])
  assert.deepEqual([watchlistReads, returnRequests.length], readsBeforeSort, '切换排序及搜索均不请求接口')
  await page.setViewportSize({ width: 1440, height: 1050 })
  assert.equal(await returnHeader.getAttribute('aria-sort'), 'ascending')
  watchReturnOverrides.clear()
  console.log('✓ 观察池桌面和手机排序、待次日开盘固定置底、搜索联动及零新增请求')

  const resetScannedWatch = () => { pools.alice = [{ ...one, id: 'scan-watch', entrySignalDate: '2026-09-09', status: 'watching', triggeredSignalDate: null }] }
  resetScannedWatch()
  await page.locator('nav').getByRole('link', { name: '信号筛选', exact: true }).click()
  await page.getByText('0 只已触发 S 信号', { exact: true }).waitFor()
  const beforeCachedRead = watchlistReads, beforeScanCheck = watchlistChecks
  await page.getByRole('button', { name: '开始扫描', exact: true }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent.trim() === '开始扫描' && !button.disabled))
  assert.equal(watchlistReads, beforeCachedRead, '缓存命中不重复加载观察池')
  scanUpdatesWatchlist = true
  await page.getByRole('button', { name: '忽略缓存，重新扫描', exact: true }).click()
  await page.getByText('服务端扫描中', { exact: true }).waitFor()
  await page.reload()
  await page.getByText('1 只已触发 S 信号', { exact: true }).waitFor()
  assert.ok(watchlistReads > beforeCachedRead, '恢复扫描并完成后同步服务端观察池状态')
  resetScannedWatch()
  await page.reload()
  await page.getByText('0 只已触发 S 信号', { exact: true }).waitFor()
  await page.getByText('指定代码', { exact: true }).click()
  await page.getByLabel('股票代码', { exact: false }).fill(one.code)
  const beforeCodeRead = watchlistReads
  await page.getByRole('button', { name: '开始扫描', exact: true }).click()
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent.trim() === '开始扫描' && !button.disabled))
  assert.equal(watchlistReads, beforeCodeRead, '指定代码全命中缓存时不重查观察池')
  await page.getByRole('button', { name: '忽略缓存，重新扫描', exact: true }).click()
  await page.getByText('1 只已触发 S 信号', { exact: true }).waitFor()
  assert.equal(watchlistChecks, beforeScanCheck, '前端只同步状态，不重复发起新浪历史检查')
  await page.screenshot({ path: 'results/scan-watchlist-sync.png', fullPage: true })
  scanUpdatesWatchlist = false
  await page.locator('nav').getByRole('link', { name: '我的观察池', exact: true }).click()
  await page.waitForURL('**/watchlist')
  console.log('✓ 强制扫描完成和刷新恢复后同步 S 状态，缓存不重复查询，无额外历史取数')

  // 在退出前保留一条私人记录，切换账号后不得显示前一账户内容。
  pools.alice = [{ ...one, id: 'private-alice', entrySignalDate: '2026-09-10', status: 'watching', triggeredSignalDate: null }]
  await page.reload()
  await page.locator('.watchlist-toolbar').waitFor()
  await page.getByRole('button', { name: '移除 测试甲', exact: true }).waitFor()
  await page.getByText('-3.50%', { exact: true }).waitFor()
  assert.ok(await page.evaluate(() => sessionStorage.getItem('xunshi.watchlist-returns.v1')?.includes('private-alice')))
  await page.locator('nav').getByRole('link', { name: '信号筛选', exact: true }).click()
  await page.getByRole('heading', { name: '发现信号，建立观察。' }).waitFor()
  await page.getByRole('button', { name: '退出', exact: true }).click()
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor() // 公开信号结果
  assert.equal(await page.evaluate(() => sessionStorage.getItem('xunshi.watchlist-returns.v1')), null, '在其他页面退出也清除私人涨幅缓存')
  await page.locator('.account-box').getByRole('link', { name: '登录', exact: true }).click()
  await login('bob')
  await page.locator('nav').getByRole('link', { name: '我的观察池', exact: true }).click()
  await page.getByRole('heading', { name: '你的观察池还是空的' }).waitFor()
  assert.equal(await page.getByRole('cell', { name: /测试甲.*600519/ }).count(), 0)
  expire = true
  await page.reload()
  await page.getByRole('heading', { name: '登录，开始你的长期观察' }).waitFor()
  assert.equal(refreshes, 0)
  assert.equal(await page.evaluate(() => localStorage.getItem('xunshi.session.v1')), null)
  console.log('✓ 账户切换隔离与 Cookie 会话过期清理，无 JWT 刷新')

  expire = false
  await page.goto(`${base}signals?date=2026-09-10&run=failed-run`)
  await page.getByRole('alert').filter({ hasText: '扫描任务失败' }).waitFor()
  await page.goto(`${base}signals?date=2026-09-10`)
  await page.getByRole('cell', { name: /测试甲.*600519/ }).waitFor()
  await page.getByLabel('信号日期').fill('2026-09-09')
  await page.getByLabel('信号日期').press('Tab')
  await page.locator('.n-date-panel').waitFor({ state: 'hidden' })
  await page.getByRole('heading', { name: '当日没有命中 B 信号' }).waitFor()
  await page.setViewportSize({ width: 1440, height: 1050 })
  await page.screenshot({ path: 'results/empty-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await page.screenshot({ path: 'results/signals-mobile.png', fullPage: true })
  manyRows = Array.from({ length: 60 }, (_, index) => ({ code: String(600000 + index), market: 'sh', name: `批量股票${index}` }))
  sectorData.push(...manyRows.map((item) => ({ ...sectorData[0], code: item.code })))
  const beforeBatches = sectorRequests.length
  await page.goto(`${base}signals?date=2026-09-10`)
  await page.waitForFunction(() => [...document.querySelectorAll('.industry-cell')].filter((cell) => cell.textContent.trim() === '食品饮料 / 白酒').length === 60)
  assert.equal(sectorRequests.length - beforeBatches, 3, '60 只股票分三批查询')
  assert.ok(sectorRequests.slice(beforeBatches).every((codes) => codes.length <= 25))

  sectorGate = new Promise((resolve) => { releaseSectors = resolve })
  const beforeCancel = sectorRequests.length
  const twoStarted = new Promise((resolve) => { onSectorRequest = () => { if (sectorRequests.length === beforeCancel + 2) resolve() } })
  await page.reload()
  await twoStarted
  assert.equal(sectorRequests.length - beforeCancel, 2, '最多并发两个板块请求')
  await page.getByLabel('信号日期').fill('2026-09-09')
  await page.getByLabel('信号日期').press('Tab')
  await page.locator('.n-date-panel').waitFor({ state: 'hidden' })
  await page.getByRole('heading', { name: '当日没有命中 B 信号' }).waitFor()
  releaseSectors()
  sectorGate = null
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(sectorRequests.length - beforeCancel, 2, '日期切换后不再发送旧批次')
  assert.equal(await page.locator('.signals-scroll').count(), 0, '迟到板块响应不能恢复旧股票')
  console.log('✓ 板块分批、并发限制与切换日期取消旧请求')

  manyRows = null
  denyPerformance = true
  await page.goto(`${base}signals?date=2026-09-10`)
  await page.getByRole('button', { name: '重试涨幅查询', exact: true }).waitFor()
  assert.equal(await page.locator('.return-cell').filter({ hasText: '行情暂不可用' }).count(), 4)
  assert.equal(await page.getByRole('cell', { name: /测试甲.*600519/ }).count(), 1)
  assert.equal(await page.locator('.quote-source').count(), 0, '缺失数据不标成成功行情来源')
  denyPerformance = false
  useThs = true
  await page.getByRole('button', { name: '重试涨幅查询', exact: true }).click()
  await page.getByText('+56.78%', { exact: true }).waitFor()
  assert.deepEqual(await page.locator('.quote-source').allTextContents(), ['同花顺备用', '同花顺备用'])
  useThs = false
  await page.getByLabel('信号日期').fill('2026-09-08')
  await page.getByLabel('信号日期').press('Tab')
  await page.locator('.n-date-panel').waitFor({ state: 'hidden' })
  await page.getByText('+2.50%', { exact: true }).first().waitFor()
  assert.equal(performanceRequests.at(-1).date, '2026-09-08')
  assert.equal(await page.getByText('+12.34%', { exact: true }).count(), 0, '日期切换清除旧涨幅')

  pendingBaseline = true
  await page.reload()
  await page.getByText('待收盘', { exact: true }).first().waitFor()
  assert.equal(await page.getByText('+56.78%', { exact: true }).count(), 0, '未收盘时不展示假累计')
  pendingBaseline = false

  await page.setViewportSize({ width: 1440, height: 1050 })
  await page.goto(`${base}signals?date=2026-09-10`)
  await page.getByText('+56.78%', { exact: true }).waitFor()
  await page.screenshot({ path: 'results/returns-desktop.png', fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await page.screenshot({ path: 'results/returns-mobile.png', fullPage: true })
  await chooseSort('距今涨幅 · 高到低')
  assert.deepEqual(await rowCodes(), [one.code, two.code])
  swappedQuotes = true
  useBackup = false
  const quotesBeforeRefresh = performanceRequests.length
  const automaticRequest = new Promise((resolve) => { onPerformanceRequest = resolve })
  await page.clock.fastForward(31000)
  await automaticRequest
  await page.waitForFunction(() => [...document.querySelectorAll('.quote-source')].length === 2 && [...document.querySelectorAll('.quote-source')].every((node) => node.textContent === '东方财富'))
  assert.equal(await page.locator('.quote-source').filter({ hasText: '腾讯备用' }).count(), 0, '后端恢复主源后页面自动更新来源')
  assert.ok(performanceRequests.length > quotesBeforeRefresh, '页面可见时每 30 秒更新涨幅')
  assert.deepEqual(await rowCodes(), [two.code, one.code], '报价更新后保留排序选项并自动重新排序')

  const beforePerformanceCancel = performanceRequests.length
  performanceGate = new Promise((resolve) => { releasePerformance = resolve })
  const requested = new Promise((resolve) => { onPerformanceRequest = resolve })
  await page.reload()
  await requested
  await page.getByLabel('信号日期').fill('2026-09-09')
  await page.getByLabel('信号日期').press('Tab')
  await page.locator('.n-date-panel').waitFor({ state: 'hidden' })
  await page.getByRole('heading', { name: '当日没有命中 B 信号' }).waitFor()
  releasePerformance()
  performanceGate = null
  await page.clock.fastForward(31000)
  assert.equal(performanceRequests.length - beforePerformanceCancel, 1, '切换到空结果后取消旧报价和刷新计时器')
  assert.equal(await page.locator('.return-cell').count(), 0)
  console.log('✓ 筛选日涨幅、累计正负与零值、失败重试、待收盘、桌面/手机布局、自动刷新及取消')

  // 个股信号区间查询回归：列表跳转、名称候选、B/S/非标准区间、强制刷新、404、入池与身份隔离、桌面/手机布局。
  authenticatedUser = null
  pools.alice = []
  pools.bob = []
  await page.setViewportSize({ width: 1440, height: 1050 })
  await page.goto(`${base}signals?date=2026-09-10`)
  await page.getByRole('button', { name: '测试甲', exact: true }).click()
  await page.getByRole('heading', { name: '登录后查看分时行情' }).waitFor()
  await page.getByRole('link', { name: '个股信号 →' }).click()
  await page.waitForURL('**/lookup?code=600519')
  await page.getByText('B 区间已持续 15 天，尚未出现 S', { exact: true }).waitFor()
  await page.getByText('当前处于 B 区间', { exact: true }).waitFor()
  await page.getByText('食品饮料 / 白酒', { exact: true }).waitFor()
  await page.getByRole('link', { name: '登录并加入观察池', exact: true }).waitFor()
  await page.screenshot({ path: 'results/lookup-b-desktop.png', fullPage: true })

  await page.getByRole('button', { name: '刷新信号', exact: true }).click()
  await page.getByText('B 区间已持续 16 天，尚未出现 S', { exact: true }).waitFor()
  assert.equal(statusRequests.at(-1).refresh, true, '刷新信号携带 refresh=true')

  const lookupInput = page.getByLabel('股票名称或代码')
  useThs = true
  await lookupInput.fill('测试乙')
  await page.getByRole('option', { name: /测试乙.*000001/ }).click()
  await page.waitForURL('**/lookup?code=000001')
  await page.getByText('已 S 12 天', { exact: true }).waitFor()
  await page.getByText('当前处于 S 区间', { exact: true }).waitFor()
  await page.getByText(/上一轮 B 为 2026-08-05（该轮持续 24 天）/).waitFor()
  await page.locator('.status-panel').getByText(/同花顺备用/).waitFor()
  useThs = false
  await page.screenshot({ path: 'results/lookup-s-desktop.png', fullPage: true })

  await page.setViewportSize({ width: 390, height: 844 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '390px 个股查询页无横向溢出')
  await page.screenshot({ path: 'results/lookup-s-mobile.png', fullPage: true })
  await page.setViewportSize({ width: 1440, height: 1050 })

  await lookupInput.fill('华电辽能')
  await page.getByRole('button', { name: '查询区间', exact: true }).click()
  await page.getByText(/非标准多空信号（原始值 2），已持续 3 天/).waitFor()

  await lookupInput.fill('未知股票XYZ')
  await page.getByRole('button', { name: '查询区间', exact: true }).click()
  await page.getByRole('alert').filter({ hasText: '未找到匹配的沪深主板股票' }).waitFor()

  await page.getByRole('button', { name: /测试甲.*600519/ }).click()
  await page.getByText('B 区间已持续 16 天，尚未出现 S', { exact: true }).waitFor()
  await page.getByRole('link', { name: '登录并加入观察池', exact: true }).click()
  await page.getByRole('heading', { name: '统一登录', exact: true }).waitFor()
  await login('alice')
  await page.waitForURL('**/lookup?code=600519')
  await page.getByRole('button', { name: '加入观察池', exact: true }).click()
  await page.getByText('已在观察池 · 入池 2026-08-26', { exact: true }).waitFor()
  assert.equal(pools.alice[0].entrySignalDate, '2026-08-26', '入池依据日采用当前 B 信号日')
  await page.getByRole('button', { name: '退出', exact: true }).click()
  await page.goto(`${base}lookup?code=600519`)
  await page.getByRole('link', { name: '登录并加入观察池', exact: true }).waitFor()
  console.log('✓ 个股信号区间查询（B/S/非标准/404、候选搜索、刷新、入池、退出隔离及桌面/手机布局）')

  // AI 助手回归：仅管理员可见、独立设置一对一绑定、停用禁止调用不跳选且保留草稿、区分会话 404 与 Agent 410、自动关联、SSE 流式渲染、跨页保留及手机端布局。
  assert.equal(await page.getByRole('button', { name: '打开 AI 助手' }).count(), 0, '访客不可见 AI 助手')
  assert.equal(await page.getByRole('button', { name: '打开设置' }).count(), 0, '访客不可见循势设置')
  authenticatedUser = 'alice'
  await page.goto(`${base}signals?date=2026-09-10`)
  await page.getByText('alice', { exact: true }).waitFor()
  assert.equal(await page.getByRole('button', { name: '打开 AI 助手' }).count(), 0, '普通账号不可见 AI 助手')
  assert.equal(await page.getByRole('button', { name: '打开设置' }).count(), 0, '普通账号不可见循势设置')

  authenticatedUser = 'owner'
  await page.goto(`${base}signals?date=2026-09-10`)
  await page.getByRole('button', { name: '打开设置' }).waitFor()
  await page.getByRole('button', { name: '打开 AI 助手' }).waitFor()
  await page.screenshot({ path: 'results/assistant-real-launcher.png', fullPage: true })
  await page.getByRole('button', { name: '打开 AI 助手' }).click()
  await page.getByRole('dialog', { name: '循势 AI 助手' }).waitFor()
  await page.getByText('尚未绑定 AI 助手', { exact: true }).waitFor()
  assert.equal(await page.getByLabel('输入你的问题').isDisabled(), true, '未绑定时禁止调用')
  assert.equal(await page.getByRole('button', { name: '选择 Agent' }).count(), 0, '聊天窗口顶部无下拉切换入口')
  assert.equal(assistantListCalls, 1, '首次展开拉取 Agent 列表')

  // 通过独立设置弹窗一对一绑定财报分析助手
  await page.getByRole('button', { name: '收起助手' }).click()
  await page.getByRole('button', { name: '打开设置' }).click()
  await page.getByRole('dialog', { name: '循势设置' }).waitFor()
  await page.getByRole('radio', { name: /财报分析助手/ }).check()
  await page.screenshot({ path: 'results/assistant-settings-desktop.png', fullPage: true })
  await page.getByRole('button', { name: '保存绑定' }).click()
  await page.getByRole('dialog', { name: '循势设置' }).waitFor({ state: 'hidden' })
  assert.equal(
    await page.evaluate(() => localStorage.getItem('xunshi.assistant.agent.v1:owner')),
    assistantAgentFixtures[1].id,
    '绑定 Agent 按用户 ID 持久化',
  )

  await page.reload()
  await page.getByRole('button', { name: '打开 AI 助手' }).click()
  await page.locator('.agent-title').filter({ hasText: '财报分析助手' }).waitFor()
  assert.equal(await page.getByLabel('输入你的问题').isDisabled(), false, '恢复有效绑定后可输入')

  // 先成功发送一轮对话，再模拟原 Agent 停用返回 410：绝不自动跳到股票研究助手，原问题回填草稿
  await page.getByLabel('输入你的问题').fill('先看下整体趋势')
  await page.getByRole('button', { name: '发送消息' }).click()
  await page.getByText('920 万股').waitFor()
  assistantMessageStatus = 410
  activeAssistantAgents = [assistantAgentFixtures[0]]
  await page.getByLabel('输入你的问题').fill('这句在停用后发出')
  await page.getByRole('button', { name: '发送消息' }).click()
  await page.getByText('已绑定的 Agent 已停用或不可用', { exact: true }).waitFor()
  assert.equal(await page.locator('.agent-title').textContent(), '循势助手', '停用后绝不自动切换到其他 Agent')
  assert.equal(await page.getByLabel('输入你的问题').inputValue(), '这句在停用后发出', '停用后保留未发出的问题草稿')
  assert.equal(await page.getByLabel('输入你的问题').isDisabled(), true, '停用后禁止继续调用')

  // 打开设置手动更换绑定为股票研究助手，保留草稿
  assistantMessageStatus = 200
  activeAssistantAgents = assistantAgentFixtures
  await page.getByRole('dialog', { name: '循势 AI 助手' }).getByRole('button', { name: '打开设置' }).click()
  await page.getByRole('dialog', { name: '循势设置' }).waitFor()
  await page.getByRole('radio', { name: /股票研究助手/ }).check()
  await page.getByRole('button', { name: '保存绑定' }).click()
  await page.locator('.agent-title').filter({ hasText: '股票研究助手' }).waitFor()
  assert.equal(await page.getByLabel('输入你的问题').inputValue(), '这句在停用后发出', '更换绑定保留输入草稿')
  await page.getByLabel('输入你的问题').fill('')

  // 筛选页勾选单只股票自动关联
  await page.getByLabel('选择 测试甲').click()
  await page.getByRole('heading', { name: '想了解测试甲的哪些数据？' }).waitFor()

  // 切到个股查询页自动关联并发送提问
  const createsBeforeLookup = assistantCreatePayloads.length
  await page.getByRole('button', { name: '测试甲', exact: true }).click()
  await page.getByRole('link', { name: '个股信号 →' }).click()
  await page.waitForURL('**/lookup?code=600519')
  await page.getByText('B 区间已持续 16 天，尚未出现 S', { exact: true }).waitFor()
  await page.getByRole('heading', { name: '想了解测试甲的哪些数据？' }).waitFor()
  await page.getByLabel('输入你的问题').fill('最近两个交易日的量价有什么变化？')
  await page.getByRole('button', { name: '发送消息' }).click()
  await page.getByText('920 万股').waitFor()
  assert.deepEqual(assistantCreatePayloads[createsBeforeLookup], {
    agentId: assistantAgentFixtures[0].id,
    title: '[循势] 测试甲 (600519)',
    context: { kind: 'stock', code: '600519', date: '2026-09-10' },
  }, '创建会话携带 [循势] 标题与严格 stock context')
  assert.match(assistantMessagePayloads.at(-1).content, /600519/, '首条发往后端的消息携带页面股票上下文')
  assert.equal(await page.locator('.md-link').getAttribute('href'), 'https://example.com/report')
  await page.locator('.process-summary').click()
  await page.getByText('已调用 联网搜索', { exact: true }).first().waitFor()
  await page.screenshot({ path: 'results/assistant-real-desktop.png', fullPage: true })

  // 模拟会话被删除（404）但 Agent 仍启用：不误判为 Agent 停用，点击重试开启新会话发送成功
  const createsBeforeMissing = assistantCreatePayloads.length
  assistantMessageStatus = 404
  await page.getByLabel('输入你的问题').fill('会话丢失后重试')
  await page.getByRole('button', { name: '发送消息' }).click()
  await page.getByText('当前会话已不存在，点击重试将开启新会话。').waitFor()
  await page.locator('.agent-title').filter({ hasText: '股票研究助手' }).waitFor()
  assistantMessageStatus = 200
  await page.getByRole('button', { name: '重试' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.assistant-answer').length >= 2)
  assert.equal(assistantCreatePayloads.length, createsBeforeMissing + 1, '会话 404 重试后自动新建会话')

  const sendAssistant = async text => {
    await page.getByLabel('输入你的问题').fill(text)
    await page.getByRole('button', { name: '发送消息' }).click()
  }
  const newAssistantChat = () => page.getByRole('button', { name: '新对话' }).click()
  await newAssistantChat()
  assistantMode = 'disconnect'
  const submittedBeforeReconnect = assistantMessagePayloads.length
  await sendAssistant('首轮中断测试')
  await page.getByText('920 万股').waitFor()
  assert.equal(assistantMessagePayloads.length, submittedBeforeReconnect + 1)
  assert.deepEqual(subscriptionCursors.slice(-2).map(([, cursor]) => cursor), [0, 2])
  assert.equal(await page.locator('.assistant-answer').count(), 1)
  assert.match(assistantMessagePayloads.at(-1).content, /B 信号日：2026-08-26/)
  assistantMode = 'settled'
  await sendAssistant('快速完成的后续问题')
  await page.getByText(/完整回答的最后一行/).waitFor()
  assert.doesNotMatch(assistantMessagePayloads.at(-1).content, /B 信号日/)
  await newAssistantChat()
  assistantMode = 'deleted'
  const beforeDeleted = [assistantMessagePayloads.length, subscriptionCursors.length, assistantCreatePayloads.length]
  await sendAssistant('任务在受理后已被删除')
  await page.getByText(/原任务已无法读取/).waitFor()
  assert.equal(await page.getByLabel('输入你的问题').inputValue(), '任务在受理后已被删除')
  assert.equal(await page.getByRole('button', { name: '重试', exact: true }).count(), 0)
  assert.equal(assistantMessagePayloads.length, beforeDeleted[0] + 1)
  assert.equal(subscriptionCursors.length, beforeDeleted[1] + 1)
  assistantMode = 'archived'
  await sendAssistant('另一个问题')
  await page.getByText(/完整回答的最后一行/).waitFor()
  assert.equal(assistantCreatePayloads.length, beforeDeleted[2] + 2, '已删除的会话不能继续提交')
  assert.equal(assistantMessagePayloads.length, beforeDeleted[0] + 2, '任务消失但历史完整时直接展示历史')
  assert.notEqual(subscriptionCursors.at(-2)[0], subscriptionCursors.at(-1)[0])
  await newAssistantChat()
  assistantMode = 'manual'
  await sendAssistant('有未决操作的请求')
  await page.getByText('已停止自动核对，请核实原操作。').waitFor()
  assert.equal(await page.getByRole('button', { name: '重试', exact: true }).count(), 0, '人工核对时不提供重复提交入口')
  await newAssistantChat()
  assistantMode = 'failed'
  await sendAssistant('首轮失败测试')
  await page.getByText('隔离测试：模型未完成').waitFor()
  await page.getByRole('button', { name: '重试' }).waitFor()
  assistantMode = 'normal'
  await sendAssistant('失败后直接发送的新问题')
  await page.getByText('920 万股').waitFor()
  assert.match(assistantMessagePayloads.at(-1).content, /B 信号日：2026-08-26/, '首轮失败后下一轮仍携带 B 信号日上下文')

  await newAssistantChat()
  assistantMode = 'delay'
  const creating = page.waitForRequest('**/api/agent/v2/tasks')
  await sendAssistant('受理响应迟到')
  await creating
  await page.getByRole('button', { name: '停止生成' }).click()
  releaseTask()
  await page.getByText('已停止生成').waitFor()
  assert.equal(cancellations.length, 1, '受理结果迟到后仍按任务 ID 取消一次')
  assistantMode = 'normal'

  // P2-4：在个股页显式选择自由提问（取消关联），切换绑定 Agent 后仍保持未关联
  await page.getByRole('button', { name: '新对话' }).click()
  await page.getByLabel('关联股票').selectOption('')
  await page.getByLabel('输入你的问题').fill('自由提问一轮')
  await page.getByRole('button', { name: '发送消息' }).click()
  await page.getByText('920 万股').waitFor()
  await page.getByRole('button', { name: '打开设置' }).click()
  await page.getByRole('radio', { name: /财报分析助手/ }).check()
  await page.getByRole('button', { name: '保存绑定' }).click()
  await page.locator('.agent-title').filter({ hasText: '财报分析助手' }).waitFor()
  assert.equal(await page.getByLabel('关联股票').inputValue(), '', '切换 Agent 保留用户主动取消的空关联状态')

  // P2-5：关联股票后输入超长消息应拦截并保留草稿，不得静默截断或发请求
  await page.getByLabel('关联股票').selectOption('600519')
  const messagesBeforeTooLong = assistantMessagePayloads.length
  const overLimitText = '长'.repeat(9960)
  await page.getByLabel('输入你的问题').fill(overLimitText)
  await page.getByRole('button', { name: '发送消息' }).click()
  await page.getByText(/输入内容过长/).waitFor()
  assert.equal(await page.getByLabel('输入你的问题').inputValue(), overLimitText, '超长提示后完整保留草稿')
  assert.equal(assistantMessagePayloads.length, messagesBeforeTooLong, '超长消息不得发往后端')
  await page.getByLabel('输入你的问题').fill('')

  // 收起并通过 SPA 导航跳转观察池：先选股再点「立即检查」更新为 S 已触发，首条消息须带最新状态
  pools.owner = [{ ...one, id: one.code, entrySignalDate: '2026-08-26', status: 'watching', triggeredSignalDate: null, createdAt: '2026-08-26' }]
  await page.getByRole('button', { name: '收起助手' }).click()
  await page.getByRole('link', { name: '我的观察池' }).click()
  await page.waitForURL('**/watchlist')
  await page.getByText('持续观察', { exact: true }).first().waitFor()
  await page.getByRole('button', { name: '打开 AI 助手' }).click()
  await page.getByLabel('关联股票').selectOption('600519')
  await page.getByRole('button', { name: '收起助手' }).click()
  await page.getByRole('button', { name: '立即检查' }).click()
  await page.getByText('S 已触发', { exact: true }).first().waitFor()
  await page.getByRole('button', { name: '打开 AI 助手' }).click()
  await page.getByLabel('输入你的问题').fill('现在状态是什么？')
  await page.getByRole('button', { name: '发送消息' }).click()
  await page.getByText('920 万股').first().waitFor()
  assert.match(assistantMessagePayloads.at(-1).content, /S 已触发/, '首次发送携带观察池最新 S 触发状态')

  // P2-6：横屏 667×375 与 844×390 下欢迎态不得把输入框和发送按钮挤出面板
  await page.getByRole('button', { name: '新对话' }).click()
  for (const viewport of [{ width: 667, height: 375 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport)
    const boxCheck = await page.evaluate(() => {
      const input = document.querySelector('.composer-input')?.getBoundingClientRect()
      const sendBtn = document.querySelector('.send-btn, .stop-btn')?.getBoundingClientRect()
      return { inputBottom: input?.bottom ?? Infinity, btnBottom: sendBtn?.bottom ?? Infinity, vh: window.innerHeight }
    })
    assert.ok(boxCheck.inputBottom <= boxCheck.vh + 1 && boxCheck.btnBottom <= boxCheck.vh + 1, `${viewport.width}×${viewport.height} 横屏输入框与发送按钮完整可见`)
  }
  await page.screenshot({ path: 'results/assistant-landscape.png', fullPage: true })

  // 手机端：顶栏设置入口 + 设置弹窗 + 全屏助手无横向溢出
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: '收起助手' }).click()
  await page.locator('.mobile-settings-btn').waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '390px 含设置入口无横向溢出')
  await page.locator('.mobile-settings-btn').click()
  await page.getByRole('dialog', { name: '循势设置' }).waitFor()
  await page.getByRole('button', { name: '取消' }).click()
  await page.getByRole('button', { name: '打开 AI 助手' }).click()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), '390px AI 助手全屏无横向溢出')
  await page.screenshot({ path: 'results/assistant-real-mobile.png', fullPage: true })
  await page.setViewportSize({ width: 1440, height: 1050 })

  // 收起面板不会取消。主动退出在撤销本地登录身份前取消仍在运行的任务。
  assistantMode = 'hold'
  await sendAssistant('退出时仍在执行')
  await page.getByText('先联网', { exact: true }).waitFor()
  const beforeLogout = cancellations.length
  await page.getByRole('button', { name: '收起助手' }).click()
  assert.equal(cancellations.length, beforeLogout)
  await page.getByRole('button', { name: '退出', exact: true }).click()
  await page.waitForURL('**/signals')
  assert.equal(cancellations.length, beforeLogout + 1)
  assert.equal(await page.getByRole('button', { name: '打开 AI 助手' }).count(), 0, '退出后立即隐藏 AI 助手')
  assert.equal(await page.getByRole('button', { name: '打开设置' }).count(), 0, '退出后立即隐藏循势设置')
  console.log('✓ AI 助手（仅管理员可见、独立设置一对一绑定、停用禁止调用不跳选且保留草稿、区分会话 404 与 Agent 410、SSE 中断与上下文保真、状态同步、空关联保留、长度校验、横屏及手机布局）')

  assert.deepEqual(errors, [])
  console.log('✓ 扫描失败、空态、窄屏筛选页与运行时检查')
  await testIntraday(browser, base)
} catch (error) {
  await mkdir('results', { recursive: true })
  if (page) { await page.screenshot({ path: 'results/failure.png', fullPage: true }); console.error(await page.locator('body').innerText()) }
  throw error
} finally { releaseRemove?.(); releaseSectors?.(); releasePerformance?.(); await browser?.close(); await server.close() }
