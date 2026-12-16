export type TableSortOrder = 'none' | 'ascending' | 'descending'
export interface Stock { code: string; market: string; name: string }
export type SignalKind = 'B' | 'S' | 'OTHER'
export type StockInterval = 'B' | 'S' | 'OTHER' | 'NONE'
export interface StockSignalEventSummary { date: string; value: string; signal: SignalKind }
export interface StockSignalEvent extends StockSignalEventSummary { spanDays: number | null }
export interface StockSignalStatus {
  stock: Stock
  asOfDate: string
  interval: StockInterval
  currentSignal: SignalKind | null
  currentSignalValue: string | null
  currentSignalDate: string | null
  daysInInterval: number | null
  latestBDate: string | null
  latestSDate: string | null
  previousEvent: StockSignalEventSummary | null
  previousCycleDays: number | null
  firstEventDate: string | null
  totalEvents: number
  recentEvents: StockSignalEvent[]
  source: 'sina'
  fetchedAt: string
}
export interface Sector { code: string; name: string; level?: number }
export interface StockSectors { code: string; industries: Sector[]; concepts: Sector[]; status: 'ready' | 'unavailable'; source: 'eastmoney'; fetchedAt: string | null }
export type QuoteSource = 'eastmoney' | 'tencent' | 'ths'
export interface StockPerformance { code: string; date: string; dayPercent: number | null; sincePercent: number | null; dayReason: string | null; sinceReason: string | null; quoteAsOf: string | null; source: QuoteSource; adjustment: 'qfq'; fetchedAt: string }
export interface Signals { date: string; items: Stock[]; found: number; checked: number; total: number; failedCodes: string[]; scannedAt: string }
export type ScanStatus = 'pending' | 'running' | 'done' | 'failed'
export interface ScanRun { id: string; queryDate: string; status: ScanStatus; total: number; checked: number; found: number; failedCodes: string[] | null; updatedAt: string }
export interface ScanResponse { cached?: boolean; run?: ScanRun; result?: { date: string; items: Stock[]; requested: number; fetchedCount: number; cachedCount: number; failed: string[]; invalid: string[] } }
export interface HistoryDate { date: string; found: number; checked: number; total: number; scannedAt: string }
export interface WatchItem extends Stock { id: string; entrySignalDate: string; status: 'watching' | 'triggered'; triggeredSignalDate: string | null; createdAt: string }
export interface WatchlistReturn {
  id: string
  code: string
  entrySignalDate: string
  entryPriceDate: string | null
  entryOpenPrice: number | null
  exitPriceDate: string | null
  exitClosePrice: number | null
  exitKind: 's_close' | 'latest_close' | null
  returnPercent: number | null
  reason: string | null
  source: QuoteSource
  adjustment: 'qfq'
  fetchedAt: string
}
export interface AddResponse { items: WatchItem[]; added: string[]; invalid: string[]; duplicated: string[]; overflow: string[]; checkFailed?: string[] }
export interface WatchlistCheckResponse { checked: number; triggered: number; failed?: string[]; items: WatchItem[] }
export interface User { id: string; username: string; email: string; role: 'admin' | 'user' }
export interface Tokens { accessToken: string; refreshToken: string }
