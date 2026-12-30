import { request } from './http'
import type { IntradayInterval, IntradayResponse } from '../types'
import type { AddResponse, HistoryDate, ScanResponse, ScanRun, Signals, Stock, StockSectors, StockPerformance, StockSignalStatus, WatchItem, WatchlistCheckResponse, WatchlistReturn } from '../types'
export const stockApi = {
  intraday: (code: string, interval: IntradayInterval, signal?: AbortSignal) => request<IntradayResponse>(`/stock-market/intraday?code=${encodeURIComponent(code)}&interval=${interval}`, { signal }),
  searchStocks: (q: string, limit = 15, signal?: AbortSignal) => request<{ items: Stock[] }>(`/stock-signals/stocks?q=${encodeURIComponent(q)}&limit=${limit}`, { signal }),
  stockStatus: (query: string, refresh = false, signal?: AbortSignal) => request<StockSignalStatus>(`/stock-signals/status?query=${encodeURIComponent(query)}${refresh ? '&refresh=true' : ''}`, { signal }),
  performance: (date: string, codes: string[], signal?: AbortSignal) => request<{ items: StockPerformance[] }>(`/stock-signals/performance?date=${encodeURIComponent(date)}&codes=${encodeURIComponent(codes.join(','))}`, { signal }),
  sectors: (codes: string[], signal?: AbortSignal) => request<{ items: StockSectors[] }>(`/stock-signals/sectors?codes=${encodeURIComponent(codes.join(','))}`, { signal }),
  history: (signal?: AbortSignal) => request<HistoryDate[]>('/stock-signals/dates', { signal }),
  results: (date: string, signal?: AbortSignal) => request<Signals>(`/stock-signals?date=${encodeURIComponent(date)}`, { signal }),
  scan: (body: { date: string; codes?: string[]; refresh: boolean }, signal?: AbortSignal) => request<ScanResponse>('/stock-signals/scans', { method: 'POST', body, signal }),
  run: (id: string, signal?: AbortSignal) => request<{ run: ScanRun; items?: Stock[] }>(`/stock-signals/scans/${encodeURIComponent(id)}`, { signal }),
  watchlist: (signal?: AbortSignal) => request<{ items: WatchItem[] }>('/stock-watchlist', { signal }),
  watchlistReturns: (ids: string[], signal?: AbortSignal) => request<{ items: WatchlistReturn[] }>(`/stock-watchlist/returns?ids=${encodeURIComponent(ids.join(','))}`, { signal }),
  add: (items: (Stock & { entrySignalDate: string })[]) => request<AddResponse>('/stock-watchlist', { method: 'POST', body: { items } }),
  remove: (id: string) => request<void>(`/stock-watchlist/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  check: () => request<WatchlistCheckResponse>('/stock-watchlist/check', { method: 'POST' }),
}
