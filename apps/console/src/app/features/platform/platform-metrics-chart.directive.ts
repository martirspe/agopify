import { DOCUMENT } from '@angular/common';
import { Directive, ElementRef, afterRenderEffect, inject, input } from '@angular/core';
import { BarChart, LineChart, PieChart, type BarSeriesOption, type LineSeriesOption, type PieSeriesOption } from 'echarts/charts';
import { GridComponent, TooltipComponent, type GridComponentOption, type TooltipComponentOption } from 'echarts/components';
import { init, use, type ComposeOption } from 'echarts/core';
import { SVGRenderer } from 'echarts/renderers';
import type { PlatformDailyCount } from '../../core/api/platform-api.service';

use([BarChart, LineChart, PieChart, GridComponent, TooltipComponent, SVGRenderer]);

interface StatusSlice {
  label: string;
  count: number;
  color: string;
}

type ChartData =
  | { kind: 'distribution'; slices: readonly StatusSlice[] }
  | { kind: 'expirations' | 'registrations'; points: readonly PlatformDailyCount[] };
type ChartOptions = ComposeOption<PieSeriesOption | BarSeriesOption | LineSeriesOption | GridComponentOption | TooltipComponentOption>;
type ReadToken = (name: string) => string;

@Directive({ selector: '[appPlatformMetricsChart]' })
export class PlatformMetricsChartDirective {
  readonly data = input.required<ChartData>({ alias: 'appPlatformMetricsChart' });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly view = inject(DOCUMENT).defaultView;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const data = this.data();
      const view = this.view;
      if (!view) return;

      const chart = init(this.host, undefined, { renderer: 'svg' });
      const number = new Intl.NumberFormat('es-PE');
      const render = () => {
        const styles = view.getComputedStyle(this.host);
        const token = (name: string) => styles.getPropertyValue(`--ds-${name}`).trim();
        chart.setOption<ChartOptions>({
          animation: false,
          textStyle: { fontFamily: token('font-console') },
          tooltip: {
            trigger: data.kind === 'distribution' ? 'item' : 'axis',
            renderMode: 'richText',
            confine: true,
            backgroundColor: token('color-text-primary'),
            textStyle: { color: token('color-surface') },
            valueFormatter: (value) => number.format(Number(value)),
          },
          ...(data.kind === 'distribution'
            ? this.distributionOptions(data.slices, token)
            : this.dailyOptions(data, token)),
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

  private distributionOptions(slices: readonly StatusSlice[], token: ReadToken): ChartOptions {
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
    chart: Extract<ChartData, { points: readonly PlatformDailyCount[] }>,
    token: ReadToken,
  ): ChartOptions {
    const isExpiration = chart.kind === 'expirations';
    const color = token(isExpiration ? 'color-warning-text' : 'color-info-text');
    const axisColor = token('color-text-secondary');
    const divider = token('color-divider');
    const values = chart.points.map(({ count }) => count);
    const series: BarSeriesOption | LineSeriesOption = isExpiration
      ? { type: 'bar', name: 'Por vencer', data: values, barMaxWidth: 24 }
      : { type: 'line', name: 'Nuevos negocios', data: values, showSymbol: false, lineStyle: { width: 2 } };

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
        minInterval: 1,
        min: 0,
        max: (extent) => extent.max === 0 ? 1 : null,
        splitNumber: 3,
        axisLabel: { color: axisColor },
        splitLine: { lineStyle: { color: divider } },
      },
      series: [series],
    };
  }
}
