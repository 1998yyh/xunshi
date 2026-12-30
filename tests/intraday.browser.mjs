import assert from 'node:assert/strict'

const stocks = [
  { code: '600519', name: '示例科技', market: 'sh' },
  { code: '000001', name: '示例银行', market: 'sz' },
  { code: '600000', name: '示例电气', market: 'sh' },
]
const pool = stocks.slice(0, 2).map((stock, i) => ({
  ...stock,
  id: stock.code,
  entrySignalDate: '2026-08-26',
  triggeredSignalDate: i ? '2026-09-08' : null,
  status: i ? 'triggered' : 'watching',
}))

function makeQuote(code, seq) {
  const id = stocks.findIndex(stock => stock.code === code)
  const prevClose = [1532, 18.7, 52.8][id]
  let amount = 0,
    cumulativeVolume = 0
  const points = Array.from({ length: 214 }, (_, i) => {
    const minute = 570 + i + (i > 120 ? 90 : 0)
    const time = String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0')
    const move = (0.017 * i) / 213 + Math.sin(i / 22) * 0.0037 + Math.sin(i / 7) * 0.001 + Math.sin(i * 0.9) * 0.0008
    const price = Number((prevClose * (1 + (id === 1 ? -move : move)) + (i === 213 ? seq * 0.01 : 0)).toFixed(2))
    const volume = Math.round((90 + 75 * Math.cos(i * 1.88)) * (1 + Math.exp(-i / 23) * 3))
    amount += price * volume
    cumulativeVolume += volume
    return { time, price, average: amount / cumulativeVolume, volume }
  })
  const price = points.at(-1).price
  return {
    source: 'eastmoney-trends',
    date: '2026-09-10',
    asOf: '2026-09-10T06:32:09Z',
    fetchedAt: '2026-09-10T06:32:10Z',
    prevClose,
    price,
    open: points[0].price,
    high: Math.max(...points.map(p => p.price)),
    low: Math.min(...points.map(p => p.price)),
    change: price - prevClose,
    changePercent: (price / prevClose - 1) * 100,
    points,
  }
}

export async function testIntraday(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 900 },
    timezoneId: 'America/New_York',
    hasTouch: true,
  })
  page.setDefaultTimeout(8000)
  let user = 'investor',
    issue = null,
    waitForResponse = null
  const calls = [],
    errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', msg => {
    if (msg.type() === 'error' && !msg.text().includes('401')) errors.push(msg.text())
  })
  const modal = page.locator('dialog.intraday-dialog')
  const frequency = modal.getByLabel('分时图刷新间隔')
  const chart = modal.locator('canvas')
  const clickStock = name => page.getByRole('button', { name, exact: true }).click()
  const button = name => modal.getByRole('button', { name, exact: true })
  const hidden = async value =>
    page.evaluate(flag => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: flag })
      document.dispatchEvent(new Event('visibilitychange'))
    }, value)
  const expectCalls = async n => {
    await page.waitForFunction(expected => window.received === expected, n, { polling: 20 })
    assert.equal(calls.length, n)
  }
  const advance = ms => page.clock.fastForward(ms)
  try {
    await page.clock.install({ time: new Date('2026-09-10T06:31:00Z') })
    await page.clock.pauseAt(new Date('2026-09-10T06:32:12Z'))
    await page.addInitScript(() => {
      const original = Response.prototype.json
      Response.prototype.json = async function () {
        const result = await original.call(this)
        if (this.url.includes('/stock-market/intraday')) window.received = Number(this.headers.get('X-Test-Count'))
        return result
      }
    })
    await page.route('**/api/**', async route => {
      const url = new URL(route.request().url())
      const path = url.pathname.replace(/^\/(?:xunshi\/)?api/, '')
      const reply = data => route.fulfill({ json: data })
      if (route.request().method() !== 'GET') {
        errors.push('意外写请求 ' + path)
        return route.abort()
      }
      if (path === '/auth/session')
        return user
          ? reply({
              user: { id: user, username: user, role: 'user' },
              apps: ['xunshi'],
              csrfToken: 'test-only',
              expiresAt: '2030-01-01',
            })
          : route.fulfill({ status: 401, json: {} })
      if (path === '/stock-signals/dates') return reply([{ date: '2026-09-09', found: 3 }])
      if (path === '/stock-signals')
        return reply({
          items: stocks,
          found: 3,
          checked: 3,
          total: 3,
          failedCodes: [],
          date: url.searchParams.get('date'),
          scannedAt: '2026-09-09T07:00:00Z',
        })
      if (path === '/stock-signals/performance')
        return reply({
          items: stocks.map((s, id) => ({
            ...s,
            date: '2026-09-09',
            dayPercent: [1, 3, 2][id],
            sincePercent: id,
            source: 'eastmoney',
          })),
        })
      if (path === '/stock-signals/sectors' || path === '/stock-watchlist/returns') return reply({ items: [] })
      if (path === '/stock-watchlist') return reply({ items: pool })
      if (path === '/stock-market/intraday') {
        const code = url.searchParams.get('code')
        const seq = calls.push({ code, interval: Number(url.searchParams.get('interval')) })
        const quote = issue ? null : makeQuote(code, seq)
        const data = {
          code,
          quote,
          issue,
          retryAfterSeconds: issue === 'blocked' ? null : issue === 'busy' ? 1 : issue ? 20 : 0,
        }
        if (waitForResponse) await waitForResponse
        return route.fulfill({ json: data, headers: { 'X-Test-Count': String(seq) } }).catch(() => {})
      }
      errors.push('未知请求 ' + path)
      await route.abort()
    })
    const signals = base + 'signals?date=2026-09-09'
    await page.goto(signals)
    await page.getByText('+3.00%', { exact: true }).waitFor()
    await page.getByRole('button', { name: '当日涨幅排序' }).click()
    const selected = page.getByLabel('选择 示例电气')
    await selected.click()
    assert.equal(await selected.getAttribute('aria-checked'), 'true')
    const sorted = await page.locator('.signals-scroll .stock-name').allTextContents()
    assert.deepEqual(sorted, ['示例银行', '示例电气', '示例科技'])
    const scrollY = await page.evaluate(() => {
      window.scrollTo(0, 240)
      return window.scrollY
    })
    assert.equal(calls.length, 0, '未打开弹窗不加载分时')
    await clickStock('示例科技')
    await chart.waitFor()
    await expectCalls(1)
    assert.equal(page.url(), signals)
    assert.equal(await frequency.inputValue(), '10')
    assert.deepEqual(await frequency.locator('option').allTextContents(), ['5 秒', '10 秒', '30 秒'])
    assert.deepEqual(calls[0], { code: '600519', interval: 10 })
    assert.match(await modal.innerText(), /B 信号 · 2026-09-09/)
    assert.match(await modal.innerText(), /2026-09-10/)
    assert.equal(await button('下一只').isDisabled(), true)
    await page.screenshot({ path: 'results/intraday-desktop.png' })
    const slider = modal.getByRole('slider')
    await slider.press('Home')
    assert.match(await slider.getAttribute('aria-valuetext'), /09:30/)
    await slider.press('ArrowRight')
    assert.match(await slider.getAttribute('aria-valuetext'), /09:31/)
    await slider.press('End')
    assert.match(await slider.getAttribute('aria-valuetext'), /14:32:09/)
    const plot = await slider.boundingBox()
    await page.mouse.move(plot.x + plot.width / 2, plot.y + 50)
    await modal.locator('.pin').waitFor()
    assert.match(await slider.getAttribute('aria-valuetext'), /11:|13:/)
    await page.mouse.move(0, 0)
    await advance(9999)
    assert.equal(calls.length, 1)
    await advance(1)
    await expectCalls(2)
    for (const seconds of [5, 30]) {
      await frequency.selectOption(String(seconds))
      const n = calls.length
      await advance(seconds * 1000 - 1)
      assert.equal(calls.length, n, '切换刷新间隔不额外发请求')
      await advance(1)
      await expectCalls(n + 1)
      assert.equal(calls.at(-1).interval, seconds)
    }
    await button('上一只').click()
    await expectCalls(5)
    assert.equal(calls.at(-1).code, '600000', '切股遵循当前排序')
    await button('返回列表').click()
    await modal.waitFor({ state: 'detached' })
    assert.equal(await page.evaluate(() => window.scrollY), scrollY)
    assert.deepEqual(await page.locator('.signals-scroll .stock-name').allTextContents(), sorted)
    assert.equal(await selected.getAttribute('aria-checked'), 'true')
    await advance(60000)
    assert.equal(calls.length, 5, '关闭弹窗停止刷新')

    await page.goto(base + 'watchlist')
    await clickStock('示例银行')
    await chart.waitFor()
    await expectCalls(6)
    assert.match(await modal.innerText(), /S 信号 · 2026-09-08/)
    assert.equal(await frequency.inputValue(), '30', '重新加载后记住同账号设置')
    for (const [width, height] of [
      [320, 640],
      [390, 844],
      [667, 375],
    ]) {
      await page.setViewportSize({ width, height })
      // ResizeObserver 由真实浏览器布局触发，不能以假时钟的固定等待判断图表已缩放。
      await page.waitForFunction(
        () => {
          const surface = document.querySelector('.intraday-dialog .surface')
          const canvas = surface?.querySelector('canvas')
          return canvas && Math.abs(surface.clientWidth - canvas.clientWidth) <= 1
        },
        undefined,
        { polling: 20 },
      )
      const fit = await modal.evaluate(d => ({
        overflow: d.scrollWidth - d.clientWidth,
        inside: d.getBoundingClientRect().top >= 0 && d.getBoundingClientRect().bottom <= innerHeight + 1,
        chart: d.querySelector('canvas').getBoundingClientRect().width,
      }))
      assert.ok(fit.overflow <= 1 && fit.inside && fit.chart > 200, JSON.stringify(fit))
      if (width === 390) {
        await page.screenshot({ path: 'results/intraday-mobile.png' })
        await slider.tap()
        await modal.locator('.pin').waitFor()
        assert.match(await slider.getAttribute('aria-valuetext'), /11:|13:/)
        await modal.locator('h2').tap()
        await modal.locator('.pin').waitFor({ state: 'hidden' })
      }
    }
    await page.setViewportSize({ width: 1200, height: 900 })
    await hidden(true)
    await advance(90000)
    assert.equal(calls.length, 6, '后台停止刷新')
    await hidden(false)
    await expectCalls(7)
    await frequency.selectOption('5')
    issue = 'rate-limited'
    await advance(5000)
    await expectCalls(8)
    await modal.getByText(/行情更新延迟/).waitFor()
    assert.equal(await chart.count(), 1, '失联后保留当前股票历史数据')
    await advance(19999)
    assert.equal(calls.length, 8)
    issue = null
    await advance(1)
    await expectCalls(9)
    await modal.getByText(/行情更新延迟/).waitFor({ state: 'hidden' })
    await modal.getByText(/已超过 2 分钟/).waitFor()

    // 切股前的迟到响应、切换身份和取消操作不能恢复旧会话数据。
    let release
    waitForResponse = new Promise(resolve => {
      release = resolve
    })
    const pending = page.waitForRequest('**/stock-market/intraday?**')
    await advance(5000)
    await pending
    waitForResponse = null
    await button('上一只').click()
    await expectCalls(11)
    release()
    await chart.waitFor()
    assert.equal(await modal.locator('h2').textContent(), '示例科技')
    assert.equal(await modal.locator('.price strong').textContent(), makeQuote('600519', 11).price.toFixed(2))
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })
    await clickStock('示例银行')
    await expectCalls(12)
    user = 'investor-2'
    await page.evaluate(() => window.dispatchEvent(new Event('focus')))
    await modal.waitFor({ state: 'hidden' })
    await clickStock('示例银行')
    await expectCalls(13)
    assert.equal(await frequency.inputValue(), '10', '另一账号使用默认间隔')
    issue = 'blocked'
    await advance(10000)
    await expectCalls(14)
    await modal.getByText(/自动刷新已停止/).waitFor()
    await advance(120000)
    assert.equal(calls.length, 14)
    await button('关闭行情').click()

    issue = 'unavailable'
    await page.clock.setSystemTime(new Date('2026-09-11T04:00:00Z'))
    await clickStock('示例科技')
    await expectCalls(15)
    await modal.getByText('暂无可展示的分时数据').waitFor()
    assert.equal(await chart.count(), 0)
    assert.equal(await button('稍后重试').isDisabled(), true)
    await advance(20000)
    assert.equal(await button('重试').isEnabled(), true)
    await advance(580000)
    assert.equal(calls.length, 15, '午休期间不反复请求')
    issue = null
    await advance(50 * 60000)
    await expectCalls(16)
    await chart.waitFor()
    await modal.getByText(/尚无今日行情/).waitFor()
    await page.clock.setSystemTime(new Date('2026-09-11T06:59:58Z'))
    await advance(15000)
    await advance(60000)
    assert.equal(calls.length, 16, '收盘停止刷新')
    await button('关闭行情').click()

    issue = 'busy'
    await page.clock.setSystemTime(new Date('2026-09-14T02:00:00Z'))
    await clickStock('示例科技')
    await expectCalls(17)
    await advance(1000)
    await expectCalls(18)
    await advance(9999)
    assert.equal(calls.length, 18, '首次无数据且服务繁忙时只补试一次')
    issue = null
    await advance(1)
    await expectCalls(19)
    await chart.waitFor()
    await button('关闭行情').click()

    user = null
    await page.goto(signals)
    await clickStock('示例银行')
    await modal.getByRole('link', { name: '登录查看行情' }).waitFor()
    await modal.getByRole('link', { name: '个股信号 →' }).waitFor()
    assert.equal(calls.length, 19, '访客保留公开信号入口且不访问登录行情')
    assert.deepEqual(errors, [])
    console.log('✓ 分时弹窗、B/S 日期、排序切股、三档定时、缓存延迟、异常退避、切换身份、盘中唤醒与手机布局')
  } catch (error) {
    await page.screenshot({ path: 'results/intraday-failure.png' })
    console.error(
      '分时测试',
      calls,
      errors,
      await modal
        .first()
        .textContent({ timeout: 300 })
        .catch(() => null),
    )
    throw error
  } finally {
    await page.goto('about:blank')
    await page.close()
  }
}
