import type { BarSeriesOption, LineSeriesOption } from 'echarts/charts'
import type { GridComponentOption } from 'echarts/components'
import type { ComposeOption } from 'echarts/core'
import type { IntradayQuote } from '../../types'
import { chartData, signed } from '../../lib/intraday'

type Options = ComposeOption<BarSeriesOption | LineSeriesOption | GridComponentOption>
type Dataset = ReturnType<typeof chartData>

export function plotLayout(width: number, height: number, prevClose: number) {
  const small = width < 490
  const left = (small ? 39 : 49) + Math.max(0, Math.floor(Math.log10(prevClose)) - 1) * 6
  const right = small ? 48 : 57
  const top = 12
  const volumeHeight = Math.round(height * 0.2)
  const bottom = 26
  const priceHeight = height - top - volumeHeight - bottom - 13
  return { small, left, right, top, priceHeight, volumeHeight, bottom }
}

export function intradayOptions(quote: IntradayQuote, data: Dataset, layout: ReturnType<typeof plotLayout>): Options {
  const { labels, points, extent } = data
  const { left, right, top, priceHeight, bottom, volumeHeight, small } = layout
  const prev = quote.prevClose
  const axis = { show: false }
  const axisLabel = { color: '#66748a', fontSize: small ? 10 : 11, margin: 6 }
  const times = new Set(small ? ['09:30', '11:30', '15:00'] : ['09:30', '10:30', '11:30', '14:00', '15:00'])
  const timeAxis = {
    type: 'category' as const, data: labels, boundaryGap: false,
    axisLine: axis, axisTick: axis,
    splitLine: {
      show: true, interval: (_: number, time: string) => times.has(time),
      lineStyle: { color: '#e9edf4' },
    },
  }
  const valueAxis = {
    type: 'value' as const, min: prev - extent, max: prev + extent, interval: extent / 2,
    axisTick: axis, axisLine: axis,
    splitLine: { show: true, lineStyle: { color: '#e6ebf2' } },
  }
  const last = quote.points.at(-1)!.time
  const volume = points.map((point, i) => {
    if (!point) return null
    const up = point.price >= (points[i - 1]?.price ?? prev)
    return { value: point.volume, itemStyle: { color: up ? '#d77a79' : '#7d9fdc' } }
  })

  return {
    animation: false,
    grid: [
      { left, right, top, height: priceHeight, outerBoundsMode: 'none' },
      { left, right, bottom, height: volumeHeight, outerBoundsMode: 'none' },
    ],
    xAxis: [
      { ...timeAxis, axisLabel: axis },
      { ...timeAxis, gridIndex: 1, axisLabel: {
        ...axisLabel, margin: 10, interval: (_, time) => times.has(time),
        formatter: (time: string) => time === '11:30' ? '11:30 / 13:00' : time,
      } },
    ],
    yAxis: [
      { ...valueAxis, axisLabel: { ...axisLabel, formatter: (value: number) => value.toFixed(2) } },
      { ...valueAxis, position: 'right', splitLine: axis, axisLabel: {
        ...axisLabel, formatter: (value: number) => signed((value / prev - 1) * 100) + '%',
        color: value => Math.abs(Number(value) - prev) < 0.0001 ? '#66748a' : Number(value) > prev ? '#b43d41' : '#31579e',
      } },
      { type: 'value', gridIndex: 1, min: 0, axisLabel: axis, splitLine: axis, axisLine: axis, axisTick: axis },
    ],
    series: [
      {
        name: '昨收', type: 'line', silent: true, symbol: 'none', data: labels.map(() => prev),
        lineStyle: { color: '#93a2ba', type: 'dashed', width: 1 }, z: 1,
      },
      {
        name: '分时', type: 'line', data: points.map(p => p?.price ?? null), silent: true,
        symbol: 'circle', showAllSymbol: true,
        symbolSize: (_, params) => labels[params.dataIndex] === last ? 5 : 0,
        lineStyle: { color: '#2d61be', width: 1.75 },
        itemStyle: { color: '#2d61be' },
        areaStyle: { origin: 'start', color: {
          type: 'linear', x: 0, y: 0, x2: 0, y2: 1,
          colorStops: [{ offset: 0, color: 'rgba(59,111,212,.20)' }, { offset: 1, color: 'rgba(59,111,212,0)' }],
        } },
      },
      {
        name: '均价', type: 'line', silent: true, symbol: 'none',
        data: points.map(p => p?.average ?? null), lineStyle: { color: '#bd7b1d', width: 1.6 },
      },
      {
        name: '成交量', type: 'bar', silent: true, xAxisIndex: 1, yAxisIndex: 2,
        data: volume, barWidth: '74%', barMinWidth: 0.7,
      },
    ],
  }
}
