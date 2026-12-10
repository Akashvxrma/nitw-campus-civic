import { canTransition, type TriageItem } from '@nitw/shared';
import { Link } from '@tanstack/react-router';
import { Check, Play, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { SlaBadge } from '../../components/SlaBadge';
import { userMessage } from '../../lib/errors';
import { fromNow, statusSlug } from '../issue/StatusStrip';
import { CATEGORY_LABELS, floorName } from '../map/labels';
import { PartsForm, ReassignForm, ResolveForm, type Run } from './CardForms';

const PANELS = [['parts', 'Waiting parts', PartsForm], ['reassign', 'Reassign', ReassignForm], ['resolve', 'Mark resolved', ResolveForm]] as const;
type Panel = (typeof PANELS)[number][0];
type Props = { item: TriageItem; selected: boolean; onSelect: (on: boolean) => void; run: Run };

export function TriageCard({ item, selected, onSelect, run }: Props) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const closed = item.status === 'Resolved' || item.status === 'Archived';
  const quick = (action: Parameters<Run>[0]) => {
    setProblem(null);
    run(action).catch((error: unknown) => setProblem(userMessage(error)));
  };
  const open = PANELS.find(([key]) => key === panel);
  const Form = open?.[2];
  // How much of the repair window is spent; the SLA badge says the same in words.
  const used = item.sla ? Math.min(1, Math.max(0, item.sla.elapsedHours / Math.max(1, item.sla.elapsedHours + item.sla.remainingHours))) : null;
  const urgency = item.sla?.state === 'OVERDUE' ? 'flag-bad' : item.sla?.state === 'DUE_SOON' || item.sla?.pausedUntil ? 'flag-warn' : 'flag-ok';
  const place = [item.locationName, item.floorLevel !== null ? floorName(item.floorLevel) : null, item.roomLabel].filter(Boolean).join(' · ');

  return (
    <li className={`triage-card sev-${item.severity}`}>
      <div className="triage-rail">
        <b aria-label={`Priority score ${item.priorityScore}`}>{Math.round(item.priorityScore)}</b>
        <span aria-hidden="true">priority</span>
        {item.status === 'Open' && (
          <label className="check">
            <input type="checkbox" checked={selected} onChange={(e) => onSelect(e.target.checked)} aria-label={`Select ${item.publicId}`} />
          </label>
        )}
      </div>
      <div className="triage-body">
        {used !== null && <span className={`sla-meter ${urgency}`} aria-hidden="true"><span style={{ width: `${used * 100}%` }} /></span>}
        <Link className="triage-id" to="/i/$issueId" params={{ issueId: item.publicId }}>{item.publicId}</Link>
        <h2>{item.title}</h2>
        <p className="hint">{place || 'Open area'} · {item.zoneCode} · {CATEGORY_LABELS[item.category]} · filed {fromNow(item.createdAt)}</p>
        <p className="strip">
          <span className={`badge status-${statusSlug(item.status)}`}>{item.status.toUpperCase()}</span>
          <span className={`badge sev-${item.severity}`}>{item.severity.toUpperCase()}</span>
          <SlaBadge sla={item.sla} />
          {item.escalationTier > 1 && <span className="badge flag-bad">TIER {item.escalationTier}</span>}
          {item.observationCount > 1 && <span className="badge">{item.observationCount} SAW IT</span>}
          {item.chronicReopen && <span className="badge flag-bad"><RotateCcw size={14} /> CHRONIC</span>}
          {item.externalTicketRef && <span className="badge">#{item.externalTicketRef}</span>}
        </p>
        {!closed && (
          <div className="triage-actions">
            {item.status === 'Open' && <button type="button" className="primary" onClick={() => quick({ kind: 'acknowledge', publicIds: [item.publicId] })}><Check size={16} />Acknowledge</button>}
            {canTransition(item.status, 'In progress') && (
              <button type="button" onClick={() => quick({ kind: 'status', publicId: item.publicId, input: { to: 'In progress', note: '', instantFix: false, afterMedia: [], emergencyOverride: false } })}>
                <Play size={16} />In progress
              </button>
            )}
            {PANELS.map(([key, label]) => (
              <button key={key} type="button" aria-expanded={panel === key} onClick={() => setPanel(panel === key ? null : key)}>{label}</button>
            ))}
          </div>
        )}
        {problem && <p className="problem" role="alert">{problem}</p>}
        {/* A card that changes closes its form: the key resets its fields. */}
        {Form && !closed && <Form key={item.status} item={item} run={async (action) => { await run(action); setPanel(null); }} />}
      </div>
    </li>
  );
}
