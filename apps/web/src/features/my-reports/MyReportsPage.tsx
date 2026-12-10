import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { userMessage } from '../../lib/errors';
import { useSession } from '../../lib/session';
import '../../styles/triage.css';
import { DeviceTab } from './DeviceTab';
import { Inbox } from './Inbox';
import { IssueList } from './IssueList';
import { useInbox, useMyReports } from './queries';

const TABS = { reported: 'Reported', watching: 'Watching', device: 'This device', notifications: 'Notifications' } as const;
type Tab = keyof typeof TABS;

export function MyReportsPage() {
  const { user, ready } = useSession();
  const [tab, setTab] = useState<Tab>('reported');
  const reports = useMyReports();
  const unread = useInbox().data?.unread ?? 0;

  const content = () => {
    if (tab === 'device') return <DeviceTab />;
    if (!ready) return <p role="status">Loading…</p>;
    if (!user) return <p className="queue-empty"><Link to="/auth" search={{ redirect: '/my-reports' }}>Sign in</Link> to see your reports and notifications.</p>;
    if (tab === 'notifications') return <Inbox />;
    if (reports.error) return <p className="problem" role="alert">{userMessage(reports.error)}</p>;
    if (!reports.data) return <p role="status">Loading…</p>;
    return tab === 'reported' ? (
      <IssueList issues={reports.data.reported} empty="You have not filed a named report yet. Anonymous ones are under This device." />
    ) : (
      <IssueList issues={reports.data.watching} empty="Tap “I saw it too” on an issue to follow it here." />
    );
  };

  return (
    <section className="queue-page" aria-labelledby="mine-title">
      <h1 id="mine-title">My reports</h1>
      <div className="segmented mine-tabs" role="tablist" aria-label="My reports">
        {(Object.keys(TABS) as Tab[]).map((key) => (
          <button key={key} type="button" role="tab" id={`mine-${key}`} aria-controls="mine-panel" aria-selected={tab === key} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {TABS[key]}{key === 'notifications' && unread > 0 ? ` (${unread})` : ''}
          </button>
        ))}
      </div>
      <div id="mine-panel" role="tabpanel" aria-labelledby={`mine-${tab}`}>{content()}</div>
    </section>
  );
}
