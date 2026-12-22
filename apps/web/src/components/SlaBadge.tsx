import type { SlaProgress } from '@nitw/shared';
import { Pause, Timer } from 'lucide-react';

const day = (t: number) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const span = (hours: number) => (hours >= 48 ? `${Math.floor(hours / 24)}d` : `${hours}h`);

export function slaText(sla: SlaProgress): string {
  if (sla.closed) return sla.state === 'OVERDUE' ? 'Closed after deadline' : 'Closed within deadline';
  if (sla.pausedUntil) return `Paused until ${day(sla.pausedUntil)}`;
  if (sla.state === 'OVERDUE') return `${span(-sla.remainingHours)} overdue`;
  return `${sla.state === 'DUE_SOON' ? 'Due soon' : 'On track'} · ${span(sla.remainingHours)} left`;
}

/** The same clock as one figure and its unit, for a milestone face. */
export function deadlineFigure(sla: SlaProgress): { figure: string; unit: string } {
  if (sla.closed) return { figure: span(Math.round(sla.elapsedHours)), unit: 'from report to close' };
  if (sla.remainingHours < 0) return { figure: span(-sla.remainingHours), unit: 'past the deadline' };
  return { figure: span(sla.remainingHours), unit: 'to the deadline' };
}

const tone = (sla: SlaProgress) =>
  sla.pausedUntil || sla.state === 'DUE_SOON' ? 'flag-warn' : sla.state === 'OVERDUE' ? 'flag-bad' : 'flag-ok';

/** NFR-05: icon and words carry the state, colour only repeats it. */
export function SlaBadge({ sla }: { sla: SlaProgress | null }) {
  if (!sla) return null;
  return (
    <span className={`badge ${tone(sla)}`}>
      {sla.pausedUntil ? <Pause size={14} /> : <Timer size={14} />} {slaText(sla).toUpperCase()}
    </span>
  );
}
