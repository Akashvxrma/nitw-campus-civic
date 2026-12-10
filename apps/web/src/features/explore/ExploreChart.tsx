// Recharts for /explore. Zone comparisons run sideways so long names read; weeks run across.
import type { ExploreAnswer } from '@nitw/shared';
import { ChevronDown, Table2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisLine, grid, tick, tooltip } from '../pulse/chart-theme';
import { weekLabel } from '../pulse/charts';

type Chart = Extract<ExploreAnswer, { kind: 'answer' }>['chart'];

const COLOURS = ['var(--series-opened)', 'var(--series-resolved)'];

export function ExploreChart({ chart, weekly }: { chart: Chart; weekly: boolean }) {
  const label = (v: unknown) => (weekly ? weekLabel(String(v)) : String(v));
  return (
    <>
      <div className="chart" role="img" aria-label={`${chart.title}; the figures table below lists the values`}>
        <ResponsiveContainer width="100%" height={weekly ? 240 : chart.data.length * 36 + 40}>
          <BarChart data={chart.data} layout={weekly ? 'horizontal' : 'vertical'} barGap={2} margin={{ top: 4, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid horizontal={weekly} vertical={!weekly} stroke={grid} />
            {weekly ? (
              <>
                <XAxis dataKey="label" tickFormatter={label} tick={tick} tickLine={false} axisLine={axisLine} minTickGap={16} />
                <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} width={32} />
              </>
            ) : (
              <>
                <XAxis type="number" tick={tick} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="label" width={112} tick={tick} tickLine={false} axisLine={axisLine} />
              </>
            )}
            <Tooltip {...tooltip} labelFormatter={label} />
            {chart.series.length > 1 && <Legend />}
            {chart.series.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={COLOURS[i]} radius={weekly ? [4, 4, 0, 0] : [0, 4, 4, 0]} maxBarSize={18} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="figures">
        <summary><Table2 size={16} />Figures<ChevronDown size={16} /></summary>
        <table>
          <thead>
            <tr><th scope="col">{weekly ? 'Week of' : 'Group'}</th>{chart.series.map((s) => <th key={s.key} scope="col">{s.label}</th>)}</tr>
          </thead>
          <tbody>
            {chart.data.map((row) => (
              <tr key={row.label}><td>{label(row.label)}</td>{chart.series.map((s) => <td key={s.key}>{row[s.key]}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
