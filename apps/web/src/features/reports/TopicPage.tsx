import { anchorSlug, REPORT_TOPIC_IDS, topicOf, type ReportTopic, type TopicReport } from '@nitw/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { ArrowLeft, Download } from 'lucide-react';
import type { ReactNode } from 'react';
import { QueryState } from '../../components/QueryState';
import { api, apiBaseUrl, authFetch } from '../../lib/api-client';
import { toApiError, unwrap, userMessage } from '../../lib/errors';
import '../../styles/insights.css';

const route = getRouteApi('/reports/$topic');

/** Fetched with the session (private mode needs it), then handed to the browser as a file. */
async function downloadCsv(topic: ReportTopic) {
  const res = await authFetch(new URL(`/api/reports/${topic}/export.csv`, apiBaseUrl));
  if (!res.ok) throw await toApiError(res);
  const url = URL.createObjectURL(await res.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: `nitw-${topic}.csv` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Bars({ rows }: { rows: { key: string; label: ReactNode; open: number; total: number }[] }) {
  const max = Math.max(...rows.map((r) => r.total), 1);
  return (
    <ul className="bars">
      {rows.map((r) => (
        <li key={r.key}>
          <span>{r.label}</span>
          <span className="track" aria-hidden="true"><span className="fill" style={{ width: `${(r.total / max) * 100}%` }} /></span>
          <b>{r.total} <span className="hint">({r.open} open)</span></b>
        </li>
      ))}
    </ul>
  );
}

function Topic({ topic }: { topic: ReportTopic }) {
  const report = useQuery({ queryKey: ['report', topic], queryFn: () => unwrap<TopicReport>(api.api.reports[':topic'].$get({ param: { topic } })) });
  const download = useMutation({ mutationFn: () => downloadCsv(topic) });
  if (!report.data) return <QueryState error={report.error} retry={() => void report.refetch()} />;
  const { total, open, resolved, byZone, byBlock } = report.data;
  return (
    <section className="insights" aria-labelledby="topic-title">
      <header>
        <p><Link to="/reports" className="crumb"><ArrowLeft size={16} />All reports</Link></p>
        <h1 id="topic-title">{topicOf(topic).title}</h1>
        <p className="hint">{topicOf(topic).summary}</p>
      </header>
      <dl className="kpis">
        <div data-rank="hero"><dt>Total</dt><dd>{total}</dd></div>
        <div data-rank="hero"><dt>Open</dt><dd>{open}</dd></div>
        <div data-rank="hero"><dt>Solved</dt><dd>{resolved}</dd></div>
      </dl>
      <div className="actions">
        <button type="button" className="primary" disabled={download.isPending} onClick={() => download.mutate()}>
          <Download size={18} />{download.isPending ? 'Preparing…' : 'Export CSV'}
        </button>
        {download.error && <p className="problem" role="alert">{userMessage(download.error)}</p>}
      </div>
      {!total && <p className="empty">Nothing has been reported under this topic yet.</p>}
      {byZone.length > 0 && (
        <div className="panel">
          <h2>By zone</h2>
          <Bars rows={byZone.map((z) => ({ ...z, key: z.zoneCode, label: <Link to="/zones/$zoneId" params={{ zoneId: z.zoneCode }}>{z.zoneCode}</Link> }))} />
        </div>
      )}
      {byBlock.length > 0 && (
        <div className="panel">
          <h2>By building</h2>
          <Bars rows={byBlock.map((b) => ({ ...b, key: b.osmAnchor, label: <Link to="/blocks/$anchorId" params={{ anchorId: anchorSlug(b.osmAnchor) }}>{b.name}</Link> }))} />
        </div>
      )}
    </section>
  );
}

export function TopicPage() {
  const { topic } = route.useParams();
  const known = REPORT_TOPIC_IDS.find((t) => t === topic);
  return known ? <Topic topic={known} /> : <div className="page-state"><h1>No such report</h1><Link to="/reports" className="button primary">All reports</Link></div>;
}
