// One look for every Recharts surface: all colours are CSS variables, so both themes follow for free.
// Recharts paints tick text with the axis `stroke`, so line and label colours are set separately.
export const tick = { fill: 'var(--dim)', fontSize: 13, fontFamily: 'var(--font-display)' };
export const axisLine = { stroke: 'var(--border-strong)' };
export const grid = 'var(--border-subtle)';
export const tooltip = {
  contentStyle: { background: 'var(--bg-elevated)', border: '1px solid var(--border-strong)', borderRadius: 8, boxShadow: 'var(--shadow-2)' },
  labelStyle: { color: 'var(--ink)', fontWeight: 600 },
  itemStyle: { color: 'var(--ink)' },
  cursor: { fill: 'var(--border-strong)', opacity: 0.2 },
};
