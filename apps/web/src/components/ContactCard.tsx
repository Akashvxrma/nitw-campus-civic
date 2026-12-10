import type { LadderContact } from '@nitw/shared';
import { BadgeCheck, TriangleAlert } from 'lucide-react';

/** "Know your zone": one rung of the ladder. An unconfirmed address is shown as text, never as a one-tap link. */
export function ContactCard({ contact, heading }: { contact: LadderContact; heading: string }) {
  return (
    <div className="zone-card">
      <h3>{heading}</h3>
      <p><strong>{contact.roleTitle}</strong>{contact.officerName ? ` · ${contact.officerName}` : ''}</p>
      <p>{contact.officeName}</p>
      {contact.email && <p className="zone-line">{contact.verified ? <a href={`mailto:${contact.email}`}>{contact.email}</a> : contact.email}</p>}
      {contact.phone && <p className="zone-line">{contact.verified ? <a href={`tel:${contact.phone}`}>{contact.phone}</a> : contact.phone}</p>}
      {contact.verified ? (
        <p className="badge flag-ok"><BadgeCheck size={14} /> VERIFIED</p>
      ) : (
        <p className="hint contact-warn"><TriangleAlert size={14} /> Placeholder: the institute has not confirmed this contact.</p>
      )}
    </div>
  );
}
