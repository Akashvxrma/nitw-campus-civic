import { Phone, Siren } from 'lucide-react';
import { EMERGENCY_CONTACTS } from './emergency-contacts';

export function EmergencyBanner({ contacts = EMERGENCY_CONTACTS }) {
  const missing = contacts.filter((c) => !c.phone).map((c) => c.label);
  return (
    <aside className="emergency" role="alert">
      <strong><Siren size={20} />Anyone in danger? Call first, report after.</strong>
      <div className="emergency-calls">
        {contacts.map(
          (c) =>
            c.phone && (
              <a key={c.label} href={`tel:${c.phone}`}>
                <Phone size={16} />Call {c.label} {c.phone}
              </a>
            ),
        )}
      </div>
      {missing.length > 0 && <p>{missing.join(' and ')} numbers are not listed here yet. Alert the nearest security post.</p>}
    </aside>
  );
}
