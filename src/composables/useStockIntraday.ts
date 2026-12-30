import { computed, shallowRef, watch, type Ref } from 'vue'
import { stockApi } from '../lib/api'
import { ApiError } from '../lib/http'
import { intervalFromStorage, marketWindow, tradingNotice } from '../lib/intraday'
import type { IntradayInterval, IntradayQuote, IntradayResponse } from '../types'

const messages = {
  busy: '行情请求较多，请稍后再试',
  blocked: '行情源已暂停服务，自动刷新已停止',
  'rate-limited': '行情源限流，已暂缓刷新',
  unavailable: '行情暂不可用',
}

export function useStockIntraday(code: Ref<string>, userId?: string) {
  const key = `xunshi.intraday.interval.v1.${userId}`
  const interval = shallowRef<IntradayInterval>(10)
  const quote = shallowRef<IntradayQuote | null>(null)
  const loading = shallowRef(false)
  const issue = shallowRef<IntradayResponse['issue']>(null)
  const checkedAt = shallowRef(Date.now())
  const session = computed(() => marketWindow(checkedAt.value))
  const phase = computed(() => session.value.phase)
  const retryAt = shallowRef(0)
  const canRetry = computed(() => checkedAt.value >= retryAt.value)
  const message = computed(() => {
    if (!issue.value) return quote.value && phase.value === '交易中' ? tradingNotice(quote.value, checkedAt.value) : ''
    const reason = messages[issue.value]
    return quote.value ? `行情更新延迟，保留上次数据。${reason}` : reason
  })
  if (userId) {
    try { interval.value = intervalFromStorage(localStorage.getItem(key)) }
    catch { /* 禁用本地存储时只保留弹窗内的设置。 */ }
  }

  let plan: (() => void) | undefined
  let retry: (() => void) | undefined
  watch(interval, (seconds) => {
    if (!userId) return
    try { localStorage.setItem(key, String(seconds)) } catch { /* 浏览器禁用存储。 */ }
    plan?.()
  })

  watch(code, (symbol, _, onCleanup) => {
    quote.value = null
    loading.value = false
    issue.value = null
    retryAt.value = 0
    if (!userId || !symbol) return

    let active: AbortController | null = null
    let timer: number | undefined
    let disposed = false
    let lastFinished = 0
    let networkFailures = 0
    let retryBusyOnce = false

    function schedule() {
      window.clearTimeout(timer)
      if (disposed || active || document.hidden) return
      const now = Date.now()
      checkedAt.value = now
      const next = session.value.next
      // 打开时即使休市也取一次快照。其后只在交易时段拉取，午休和收盘自动休眠。
      if (retryAt.value === Infinity || (lastFinished && phase.value !== '交易中')) {
        const wakeAt = canRetry.value ? next : Math.min(retryAt.value, next)
        timer = window.setTimeout(schedule, wakeAt - now)
        return
      }
      // 快速切股遇到服务繁忙且还没有任何行情时，按服务端给出的时间补试一次。
      const due = Math.max(lastFinished + (retryBusyOnce ? 1000 : interval.value * 1000), retryAt.value)
      if (due <= now) void refresh()
      else timer = window.setTimeout(schedule, Math.min(due, next) - now)
    }

    async function refresh() {
      const controller = new AbortController()
      active = controller
      loading.value = true
      const timeout = window.setTimeout(() => controller.abort(), 12_000)
      try {
        const result = await stockApi.intraday(symbol, interval.value, controller.signal)
        if (disposed || controller !== active) return
        const delay = result.retryAfterSeconds
        if (result.code !== symbol || (result.issue !== null && !Object.hasOwn(messages, result.issue))
          || (result.quote ? !result.quote.points?.length : !result.issue)
          || (delay !== null && (!Number.isSafeInteger(delay) || delay < 0))) {
          throw new Error('分时数据无效或与当前股票不匹配')
        }
        if (result.quote) quote.value = result.quote
        retryBusyOnce = !lastFinished && !quote.value && result.issue === 'busy'
        issue.value = result.issue
        networkFailures = 0
        retryAt.value = delay === null ? Infinity : Date.now() + delay * 1000
      } catch (error) {
        if (disposed || controller !== active) return
        const denied = error instanceof ApiError && (error.status === 401 || error.status === 403)
        issue.value = denied ? 'blocked' : 'unavailable'
        retryBusyOnce = false
        retryAt.value = denied ? Infinity : Date.now() + Math.min(300_000, 10_000 * 2 ** networkFailures)
        networkFailures = Math.min(networkFailures + 1, 5)
      } finally {
        window.clearTimeout(timeout)
        if (controller === active && !disposed) {
          lastFinished = Date.now()
          loading.value = false
          active = null
          schedule()
        }
      }
    }

    function pause() {
      window.clearTimeout(timer)
      active?.abort()
      active = null
      loading.value = false
    }
    function visibility() {
      if (document.hidden) pause()
      else schedule()
    }
    plan = schedule
    retry = () => {
      if (active || document.hidden || disposed || !canRetry.value) return
      lastFinished = 0
      schedule()
    }
    document.addEventListener('visibilitychange', visibility)
    onCleanup(() => {
      disposed = true
      pause()
      document.removeEventListener('visibilitychange', visibility)
      plan = undefined
      retry = undefined
    })
    schedule()
  }, { immediate: true, flush: 'sync' })

  return { interval, quote, loading, issue, phase, message, canRetry, retry: () => retry?.() }
}
