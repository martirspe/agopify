import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, afterRenderEffect, inject, input } from '@angular/core';
import { BarChart, LineChart, PieChart, type BarSeriesOption, type LineSeriesOption, type PieSeriesOption } from 'echarts/charts';
import { GridComponent, TooltipComponent, type GridComponentOption, type TooltipComponentOption } from 'echarts/components';
import { init, use, type ComposeOption } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';

use([BarChart, LineChart, PieChart, GridComponent, TooltipComponent, SVGRenderer]);

interface ChartCount {
  label: string;
  count: number;
  color: string;
}

interface DailyCount {
  date: string;
  count: number;
}

type ChartData =
  | { kind: 'distribution'; slices: readonly ChartCount[] }
  | { kind: 'expirations' | 'registrations'; points: readonly DailyCount[] }
  | { kind: 'trend'; points: readonly DailyCount[]; label: string; currency?: string }
  | { kind: 'comparison'; values: readonly ChartCount[] };
type ChartOptions = ComposeOption<PieSeriesOption | BarSeriesOption | LineSeriesOption | GridComponentOption | TooltipComponentOption>;
type ReadToken = (name: string) => string;

@Directive({ selector: '[appMetricsChart]' })
export class MetricsChartDirective {
  readonly data = input.required<ChartData>({ alias: 'appMetricsChart' });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly view = inject(DOCUMENT).defaultView;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const data = this.data();
      const view = this.view;
      if (!view) return;

      const chart = init(this.host, undefined, { renderer: 'svg' });
      const number = new Intl.NumberFormat('es-PE', data.kind === 'trend' && data.currency
        ? { style: 'currency', currency: data.currency }
        : undefined);
      const render = () => {
        const styles = view.getComputedStyle(this.host);
        const token = (name: string) => styles.getPropertyValue(`--ds-${name}`).trim();
        chart.setOption<ChartOptions>({
          animation: false,
          textStyle: { fontFamily: token('font-console') },
          tooltip: {
            trigger: 'points' in data ? 'axis' : 'item',
            renderMode: 'richText',
            confine: true,
            backgroundColor: token('color-text-primary'),
            textStyle: { color: token('color-surface') },
            valueFormatter: (value) => number.format(Number(value)),
          },
          ...this.seriesOptions(data, token),
        });
      };

      render();
      const resize = new ResizeObserver(() => chart.resize());
      resize.observe(this.host);
      view.addEventListener('agopify:appearance-changed', render);
      onCleanup(() => {
        view.removeEventListener('agopify:appearance-changed', render);
        resize.disconnect();
        chart.dispose();
      });
    });
  }

  private seriesOptions(data: ChartData, token: ReadToken): ChartOptions {
    switch (data.kind) {
      case 'distribution':
        return this.distributionOptions(data.slices, token);
      case 'comparison':
        return this.comparisonOptions(data.values, token);
      default:
        return this.dailyOptions(data, token);
    }
  }

  private comparisonOptions(values: readonly ChartCount[], token: ReadToken): ChartOptions {
    const axisColor = token('color-text-secondary');
    const divider = token('color-divider');
    const number = new Intl.NumberFormat('es-PE', { notation: 'compact' });
    return {
      grid: { top: 8, bottom: 8, left: 8, right: 16, outerBoundsMode: 'same' },
      xAxis: {
        type: 'value',
        min: 0,
        minInterval: 1,
        max: (extent) => extent.max === 0 ? 1 : null,
        splitNumber: 3,
        axisLabel: { color: axisColor, formatter: (value: number) => number.format(value) },
        splitLine: { lineStyle: { color: divider } },
      },
      yAxis: {
        type: 'category',
        inverse: true,
        data: values.map(({ label }) => label),
        axisTick: { show: false },
        axisLine: { show: false },
        axisLabel: { color: axisColor },
      },
      series: [{
        type: 'bar',
        barMaxWidth: 20,
        data: values.map(({ count, color }) => ({
          value: count,
          itemStyle: { color: token(`color-${color}`), borderRadius: [0, 4, 4, 0] },
        })),
      }],
    };
  }

  private distributionOptions(slices: readonly ChartCount[], token: ReadToken): ChartOptions {
    return {
      series: [{
        type: 'pie',
        radius: ['74%', '95%'],
        label: { show: false },
        labelLine: { show: false },
        itemStyle: { borderColor: token('color-surface'), borderWidth: 2, borderRadius: 4 },
        emphasis: { scale: false },
        data: slices.filter(({ count }) => count > 0).map(({ label, count, color }) => ({
          name: label,
          value: count,
          itemStyle: { color: token(`color-${color}`) },
        })),
      }],
    };
  }

  private dailyOptions(
    chart: Extract<ChartData, { points: readonly DailyCount[] }>,
    token: ReadToken,
  ): ChartOptions {
    const isExpiration = chart.kind === 'expirations';
    const currency = chart.kind === 'trend' ? chart.currency : undefined;
    const axisNumber = new Intl.NumberFormat('es-PE', {
      notation: 'compact',
      ...(currency ? { style: 'currency', currency, maximumFractionDigits: 1 } : {}),
    });
    const color = token(isExpiration ? 'color-warning-text' : 'color-info-text');
    const axisColor = token('color-text-secondary');
    const divider = token('color-divider');
    const values = chart.points.map(({ count }) => count);
    const series: BarSeriesOption | LineSeriesOption = isExpiration
      ? { type: 'bar', name: 'Por vencer', data: values, barMaxWidth: 24 }
      : {
          type: 'line',
          name: chart.kind === 'trend' ? chart.label : 'Nuevos negocios',
          data: values,
          showSymbol: values.length === 1,
          lineStyle: { width: 2 },
          ...(chart.kind === 'trend' ? { areaStyle: { opacity: 0.09 } } : {}),
        };

    return {
      color: [color],
      grid: { top: 8, bottom: 8, left: 6, right: 12, outerBoundsMode: 'same' },
      xAxis: {
        type: 'category',
        data: chart.points.map(({ date }) => `${date.slice(8, 10)}/${date.slice(5, 7)}`),
        boundaryGap: isExpiration,
        axisTick: { show: false },
        axisLine: { lineStyle: { color: divider } },
        axisLabel: { color: axisColor, hideOverlap: true, showMinLabel: true, showMaxLabel: true },
      },
      yAxis: {
        type: 'value',
        minInterval: currency ? 0.01 : 1,
        min: 0,
        max: (extent) => extent.max === 0 ? 1 : null,
        splitNumber: 3,
        axisLabel: { color: axisColor, formatter: (value: number) => axisNumber.format(value) },
        splitLine: { lineStyle: { color: divider } },
      },
      series: [series],
    };
  }
}
