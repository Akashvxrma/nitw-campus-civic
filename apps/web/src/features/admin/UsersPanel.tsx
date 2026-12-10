import { CATEGORIES, CATEGORY_LABELS, PUBLIC_ID_ZONE_CODES, USER_ROLES, type AdminUser, type UserRole } from '@nitw/shared';
import { UserCog, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { userMessage } from '../../lib/errors';
import { roleLabel } from '../auth/roles';
import { useAssignRole, useUserSearch } from './queries';

const scopeText = (u: AdminUser) =>
  u.role === 'RESOLVER' ? `${u.assignedZoneIds.join(', ')} · ${u.assignedCategories.map((c) => CATEGORY_LABELS[c as keyof typeof CATEGORY_LABELS] ?? c).join(', ')}` : '';

function Checks({ name, legend, options, checked, label }: { name: string; legend: string; options: readonly string[]; checked: string[]; label: (v: string) => string }) {
  return (
    <fieldset className="chips">
      <legend>{legend}</legend>
      {options.map((v) => (
        <label key={v}><input type="checkbox" name={name} value={v} defaultChecked={checked.includes(v)} /> {label(v)}</label>
      ))}
    </fieldset>
  );
}

function UserRow({ user }: { user: AdminUser }) {
  const assign = useAssignRole(user.id);
  const [role, setRole] = useState<UserRole>(user.role);
  const [open, setOpen] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const values = (name: string) => (role === 'RESOLVER' ? form.getAll(name).map(String) : []);
    assign.mutate(
      { role, assignedZoneIds: values('zone') as never, assignedCategories: values('category') as never, note: String(form.get('note') ?? '') },
      { onSuccess: () => setOpen(false) },
    );
  };
  return (
    <li className="notice">
      <p><strong>{user.displayName}</strong> · {roleLabel(user.role)} · @{user.emailDomain}{user.suspended ? ' · Suspended' : ''}</p>
      {scopeText(user) && <p className="hint">{scopeText(user)}</p>}
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}><UserCog size={16} />Change role</button>
      {open && (
        <form className="stack" onSubmit={submit}>
          <label>Role
            <select value={role} onChange={(e) => setRole(e.target.value as UserRole)}>
              {USER_ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
            </select>
          </label>
          {role === 'RESOLVER' && (
            <>
              <Checks name="zone" legend="Zones" options={PUBLIC_ID_ZONE_CODES} checked={user.assignedZoneIds} label={(v) => v} />
              <Checks name="category" legend="Categories" options={CATEGORIES} checked={user.assignedCategories} label={(v) => CATEGORY_LABELS[v as keyof typeof CATEGORY_LABELS]} />
            </>
          )}
          <label>Reason (kept in the audit log)<input name="note" maxLength={500} /></label>
          <button type="submit" className="primary" disabled={assign.isPending}>Save role</button>
        </form>
      )}
      {assign.error && <p className="problem" role="alert">{userMessage(assign.error)}</p>}
    </li>
  );
}

/** Blocker 5: assign roles and resolver scopes. Takes effect at the member's next sign-in refresh (within 15 min). */
export function UsersPanel() {
  const [q, setQ] = useState('');
  const search = useUserSearch(q);
  const users = search.data?.users ?? [];
  return (
    <section className="stack" aria-labelledby="users-title">
      <h2 id="users-title" className="section-title"><Users size={18} />Roles and resolver scope</h2>
      <label>Find a member (name, or full NITW address)
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Rao or ee.office@nitw.ac.in" autoComplete="off" />
      </label>
      {search.error && <p className="problem" role="alert">{userMessage(search.error)}</p>}
      {q.trim().length >= 2 && search.isSuccess && !users.length && <p className="queue-empty">No member found. They need to sign in once first.</p>}
      <ul className="queue-list">{users.map((u) => <UserRow key={u.id} user={u} />)}</ul>
    </section>
  );
}
