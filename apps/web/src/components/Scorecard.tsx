import { MIN_SAMPLE, type Scorecard as Score } from '@nitw/shared';

export const percent = (value: number | null) => (value === null ? '—' : `${value}%`);
export const hoursText = (value: number | null, sample: number) =>
  value !== null ? `${value} h` : sample < MIN_SAMPLE ? 'Insufficient sample' : '—';

/** The SLA scorecard shared by /pulse, zone and block profiles: three headline figures, then four supporting. */
export function Scorecard({ score }: { score: Score }) {
  const tiles: [label: string, value: string, note?: string][] = [
    ['Open now', String(score.open)],
    ['Overdue SLA', percent(score.overduePct), `${score.overdue} of ${score.open} open`],
    ['Median to resolve', hoursText(score.medianResolveHours, score.closedSample), `${score.closedSample} closed`],
    ['Total issues', String(score.total)],
    ['Median to acknowledge', hoursText(score.medianAckHours, score.closedSample), `${score.closedSample} closed`],
    ['Community verified', percent(score.verifiedPct), 'of closed issues'],
    ['Reopen rate', percent(score.reopenPct), 'of resolved issues'],
  ];
  return (
    <dl className="kpis">
      {tiles.map(([label, value, note], i) => (
        <div key={label} data-rank={i < 3 ? 'hero' : undefined}>
          <dt>{label}</dt>
          <dd data-small={value.length > 8}>{value}</dd>
          {note && <span className="hint">{note}</span>}
        </div>
      ))}
    </dl>
  );
}
