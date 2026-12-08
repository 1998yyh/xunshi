import type { TableSortOrder, WatchItem, WatchlistReturn } from '../types.ts'

export function sortWatchlistRows(
  items: readonly WatchItem[],
  returns: ReadonlyMap<string, WatchlistReturn>,
  order: TableSortOrder,
): WatchItem[] {
  const rows = items.map(item => {
    const value = returns.get(item.id)
    const percent = value?.returnPercent
    return {
      item,
      waitingForOpen: value?.reason === '待次日开盘',
      percent: typeof percent === 'number' && Number.isFinite(percent) ? percent : null,
    }
  })
  return rows.sort((a, b) => {
    if (a.waitingForOpen !== b.waitingForOpen) return a.waitingForOpen ? 1 : -1
    // 稳定排序保留接口返回的先后顺序，包括多条待开盘记录。
    if (order === 'none' || a.waitingForOpen) return 0
    if (a.percent === null) return b.percent === null ? 0 : 1
    if (b.percent === null) return -1
    return order === 'ascending' ? a.percent - b.percent : b.percent - a.percent
  }).map(row => row.item)
}
