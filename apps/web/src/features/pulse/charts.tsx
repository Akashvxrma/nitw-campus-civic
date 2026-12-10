// Recharts lives only in the /pulse chunk.
import type { PublicIdZoneCode, WeekPoint, ZoneScore } from '@nitw/shared';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export const weekLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' });
// Recharts paints tick text with the axis `stroke`, so line and label colours are set separately.
const tick = { fill: 'var(--dim)', fontSize: 12 };
const axisLine = { stroke: 'var(--line)' };
const tip = { contentStyle: { background: 'var(--raised)', border: '1px solid var(--line)', borderRadius: 6 }, itemStyle: { color: 'var(--ink)' }, cursor: { fill: 'var(--line)', opacity: 0.35 } };

export function WeeklyChart({ weekly, onSelect }: { weekly: WeekPoint[]; onSelect: () => void }) {
  return (
    <div className="chart" role="img" aria-label="Issues opened and resolved each week; the table below has the figures">
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={weekly} barGap={2} margin={{ top: 4, right: 4, bottom: 0, left: -24 }}>
          <CartesianGrid vertical={false} stroke="var(--line)" strokeOpacity={0.6} />
          <XAxis dataKey="weekStart" tickFormatter={weekLabel} tick={tick} tickLine={false} axisLine={axisLine} minTickGap={16} />
          <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} />
          <Tooltip {...tip} labelFormatter={(v) => `Week of ${weekLabel(String(v))}`} />
          <Legend />
          <Bar dataKey="opened" name="Opened" fill="var(--series-opened)" radius={[4, 4, 0, 0]} cursor="pointer" onClick={onSelect} isAnimationActive={false} />
          <Bar dataKey="resolved" name="Resolved" fill="var(--series-resolved)" radius={[4, 4, 0, 0]} cursor="pointer" onClick={onSelect} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Highest backlog first; a bar (or its row in the leaderboard) opens that zone. */
export function BacklogChart({ zones, onSelect }: { zones: ZoneScore[]; onSelect: (zone: PublicIdZoneCode) => void }) {
  const data = [...zones].sort((a, b) => b.open - a.open);
  return (
    <div className="chart" role="img" aria-label="Open issues by zone; the leaderboard table has the figures">
      <ResponsiveContainer width="100%" height={data.length * 34 + 30}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 0 }}>
          <XAxis type="number" allowDecimals={false} tick={tick} tickLine={false} axisLine={false} />
          <YAxis type="category" dataKey="zoneCode" width={56} tick={tick} tickLine={false} axisLine={axisLine} />
          <Tooltip {...tip} />
          <Bar dataKey="open" name="Open issues" fill="var(--series-opened)" radius={[0, 4, 4, 0]} maxBarSize={18} cursor="pointer"
            onClick={(_bar, index) => data[index] && onSelect(data[index].zoneCode)} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
