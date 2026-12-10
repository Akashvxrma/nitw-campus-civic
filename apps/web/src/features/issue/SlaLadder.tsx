// FR-24: the deadline, the four-tier ladder and the "Know Your Zone" card for whoever holds it now.
import { SLA, type IssueDetail, type LadderContact } from '@nitw/shared';
import { useMutation } from '@tanstack/react-query';
import { SlaBadge } from '../../components/SlaBadge';
import { api } from '../../lib/api-client';
import { toApiError, userMessage } from '../../lib/errors';
import { useSession } from '../../lib/session';

const when = (t: number) => new Date(t).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

function ContactCard({ contact, zone }: { contact: LadderContact; zone: string }) {
  return (
    <div className="zone-card">
      <h3>Know your zone · {zone}</h3>
      <p><strong>{contact.roleTitle}</strong>{contact.officerName ? ` · ${contact.officerName}` : ''}</p>
      <p>{contact.officeName}</p>
      {/* An unconfirmed address is shown as text, never as a one-tap link. */}
      {contact.email && <p className="zone-line">{contact.verified ? <a href={`mailto:${contact.email}`}>{contact.email}</a> : contact.email}</p>}
      {contact.phone && <p className="zone-line">{contact.verified ? <a href={`tel:${contact.phone}`}>{contact.phone}</a> : contact.phone}</p>}
      {!contact.verified && <p className="hint">⚠ Placeholder: the institute has not confirmed this contact.</p>}
    </div>
  );
}

export function SlaLadder({ issue }: { issue: IssueDetail }) {
  const { user } = useSession();
  const current = issue.ladder.find((c) => c.tier === issue.escalationTier) ?? issue.ladder[0];
  const open = issue.status !== 'Resolved' && issue.status !== 'Archived';
  const tap = useMutation({
    mutationFn: async () => {
      const res = await api.api.issues[':publicId'].escalate.$post({ param: { publicId: issue.publicId }, json: { channel: 'EMAIL' } });
      if (!res.ok) throw await toApiError(res);
    },
  });

  return (
    <section className="side-card ladder" aria-label="Service deadline and escalation">
      <h2>Deadline and escalation</h2>
      {issue.sla ? (
        <p className="ladder-sla"><SlaBadge sla={issue.sla} /> <span className="hint">Due {when(issue.sla.dueAt)}</span></p>
      ) : (
        <p className="hint">No deadline is recorded for this issue.</p>
      )}
      {issue.waitingPartsEta && <p className="hint">Waiting for parts, expected {when(issue.waitingPartsEta)}.</p>}
      {issue.externalTicketRef && <p className="hint">Department ticket {issue.externalTicketRef}</p>}
      <ol className="rungs" aria-label="Escalation tiers">
        {issue.ladder.map((c) => (
          <li key={c.tier} data-reached={c.tier <= issue.escalationTier} aria-current={c.tier === issue.escalationTier ? 'step' : undefined}>
            <b>Tier {c.tier}</b> {c.roleTitle}
          </li>
        ))}
      </ol>
      <p className="hint">Tier 2 is alerted at {SLA.escalateAt[2] * 100}% of the deadline, Tier 3 at {SLA.escalateAt[3] * 100}%.</p>
      {current && <ContactCard contact={current} zone={issue.zoneCode} />}
      {user && open && current && (
        <button type="button" disabled={tap.isPending || tap.isSuccess} onClick={() => tap.mutate()}>
          {tap.isSuccess ? 'Escalation recorded' : 'Record that I escalated this'}
        </button>
      )}
      {tap.error && <p className="problem" role="alert">{userMessage(tap.error)}</p>}
    </section>
  );
}
