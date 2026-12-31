/** 由 Agent 仓库 v2-chat.e2e.ts 提供独立会话和本机 HTTP/SSE 测试进程。 */
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'vite'

const { TEST_XS_USER: userId, TEST_XS_AGENT: id, TEST_XS_SESSION: session, TEST_XS_CSRF: csrfToken } = process.env
for (const value of [userId, id, session, csrfToken]) {
  assert.match(value ?? '', /^[a-f0-9-]{36}$/, '需通过 v2-chat.e2e.ts 启动')
}
process.env.AGENT_API_PROXY_TARGET = 'http://127.0.0.1:5210'
process.env.API_PROXY_TARGET = 'http://127.0.0.1:1'
process.env.VITE_BASE_PATH = '/'
const server = await createServer({
  mode: 'test', server: { host: '127.0.0.1', port: 0, strictPort: false },
  plugins: [{
    name: 'only-local-agent-api',
    configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/') || /^\/api\/(?:agent\/v2\/tasks|stock-research\/conversations|conversations)(?:[/?]|$)/.test(req.url)) return next()
        res.writeHead(404, { 'Content-Type': 'application/json' })
        res.end('{}')
      })
    },
  }],
})

let browser
let page
try {
  await server.listen()
  const base = server.resolvedUrls.local[0]
  browser = await chromium.launch({ headless: true, channel: process.env.PLAYWRIGHT_CHANNEL })
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await context.addCookies([{ name: 'xs_session', value: session, url: base, httpOnly: true }])
  page = await context.newPage()
  page.setDefaultTimeout(10000)
  let dropped = false
  let subscriptions = 0
  let turns = 0
  let cancels = 0
  await page.route('**/*', async route => {
    const req = route.request()
    const { pathname: path, origin } = new URL(req.url())
    if (origin !== new URL(base).origin) return route.abort()
    if (!path.startsWith('/api/')) return route.continue()
    if (path === '/api/auth/session') return route.fulfill({ json: {
      user: { id: userId, username: 'owner', email: 'owner@test.invalid', role: 'admin' },
      apps: ['xunshi', 'admin'], csrfToken, expiresAt: '2030-01-01T00:00:00Z',
    } })
    if (path === '/api/agents') return route.fulfill({ json: {
      items: [{ id, name: '测试主力助手', isActive: true, modelName: 'gpt-4o' }],
      total: 1, page: 1, limit: 100, totalPages: 1,
    } })
    if (path === '/api/agent/v2/tasks' && req.method() === 'POST') turns++
    if (path.endsWith('/events')) {
      subscriptions++
      if (!dropped) { dropped = true; return route.abort('connectionreset') }
    }
    if (path.endsWith('/cancel')) cancels++
    if (/^\/api\/(?:agent\/v2\/tasks|stock-research\/conversations|conversations)(?:\/|$)/.test(path)) return route.continue()
    return route.fulfill({ json: { items: [], total: 0, totalPages: 1 } })
  })
  await page.addInitScript(({ userId, id }) => localStorage.setItem('xunshi.assistant.agent.v1:' + userId, id), { userId, id })
  await page.goto(base + 'lookup')
  await page.getByRole('button', { name: '打开 AI 助手' }).click()
  const send = async text => {
    await page.getByLabel('输入你的问题').fill(text)
    await page.getByRole('button', { name: '发送消息' }).click()
  }
  await send('复盘本周消息')
  await page.getByText(/真实会话与 DTO 联调成功/).first().waitFor()
  assert.equal(turns, 1)
  assert.ok(subscriptions >= 2, '首次断开后应补订阅')
  const subscribed = page.waitForResponse(r => r.url().endsWith('/events') && r.status() === 200)
  await send('slow-取消复盘追问')
  await subscribed
  const stopped = page.waitForResponse(r => r.url().endsWith('/cancel') && r.ok())
  await page.getByRole('button', { name: '停止生成' }).click()
  await stopped
  await page.getByText('已停止生成').waitFor()
  assert.equal(cancels, 1)
  assert.equal(turns, 2)
  // 真实任务先受理，丢掉第一个响应，再让第二次返回 408。手动重试须取回同一任务。
  const attempts = []
  let acceptedId
  await page.route('**/api/agent/v2/tasks', async route => {
    attempts.push([route.request().headers()['idempotency-key'], route.request().postData()])
    if (attempts.length === 1) {
      const response = await route.fetch()
      assert.equal(response.status(), 202)
      acceptedId = (await response.json()).taskId
      return route.abort('connectionreset')
    }
    if (attempts.length === 2) return route.fulfill({ status: 408, json: { message: '受理超时' } })
    return route.continue()
  })
  await send('原键重试')
  const retry = page.getByRole('button', { name: '重试', exact: true })
  await retry.waitFor()
  const replay = page.waitForResponse(r => r.url().endsWith('/agent/v2/tasks') && r.request().method() === 'POST')
  await retry.click()
  const response = await replay
  assert.equal(response.status(), 200)
  assert.equal((await response.json()).taskId, acceptedId)
  assert.deepEqual(attempts, [attempts[0], attempts[0], attempts[0]])
  await page.getByText(/真实会话与 DTO 联调成功/).nth(1).waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  console.log('PASS 循势 Agent V2 复盘与停止')
} catch (error) {
  if (page) console.error((await page.locator('body').innerText()).slice(-450))
  throw error
} finally {
  await browser?.close()
  await server.close()
}
