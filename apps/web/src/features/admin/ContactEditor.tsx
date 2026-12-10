import type { AdminContact } from '@nitw/shared';
import { PencilLine } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { userMessage } from '../../lib/errors';
import { useSaveContact } from './queries';

const day = (t: number) => new Date(t).toLocaleDateString('en-IN', { dateStyle: 'medium' });

/** FR-28 / audit R13: correct an escalation contact and stamp it verified. */
export function ContactEditor({ contact }: { contact: AdminContact }) {
  const save = useSaveContact(contact.id);
  const [open, setOpen] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    save.mutate(
      {
        officeName: text('officeName'), roleTitle: text('roleTitle'), officerName: text('officerName') || null,
        email: text('email') || null, phone: text('phone') || null,
        slaAckHours: Number(text('slaAckHours')), slaResolveHours: Number(text('slaResolveHours')), verified: true,
      },
      { onSuccess: () => setOpen(false) },
    );
  };
  const field = (name: keyof AdminContact, label: string, type = 'text', required = false) => (
    <label>{label}<input name={name} type={type} defaultValue={String(contact[name] ?? '')} required={required} min={type === 'number' ? 1 : undefined} /></label>
  );

  return (
    <li className="notice" data-unread={contact.openReports > 0}>
      <p><strong>{contact.officeName}</strong> · {contact.roleTitle}</p>
      <p className="hint">
        {[contact.zoneCode ?? contact.category ?? 'Campus', contact.tier ? `Tier ${contact.tier}` : 'Service', contact.verifiedAt ? `Verified ${day(contact.verifiedAt)}` : 'Unverified'].join(' · ')}
      </p>
      {contact.openReports > 0 && <p className="problem">{contact.openReports} “wrong info” report(s){contact.reportNotes.length ? `: ${contact.reportNotes.join('; ')}` : ''}</p>}
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><PencilLine size={16} />Edit and verify</button>
      {open && (
        <form className="stack" onSubmit={submit}>
          {field('officeName', 'Office', 'text', true)}
          {field('roleTitle', 'Role', 'text', true)}
          {field('officerName', 'Officer')}
          {field('email', 'Email', 'email')}
          {field('phone', 'Phone', 'tel')}
          {field('slaAckHours', 'Acknowledge within (hours)', 'number', true)}
          {field('slaResolveHours', 'Resolve within (hours)', 'number', true)}
          <button type="submit" className="primary" disabled={save.isPending}>Save and mark verified</button>
        </form>
      )}
      {save.error && <p className="problem" role="alert">{userMessage(save.error)}</p>}
    </li>
  );
}
