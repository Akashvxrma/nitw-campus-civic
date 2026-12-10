// Campus numbers are deliberately empty until confirmed with NITW: a wrong emergency number is worse than none.
export const EMERGENCY_CONTACTS: { label: string; phone: string | null }[] = [
  { label: 'NITW Security', phone: null },
  { label: 'NITW Dispensary', phone: null },
  { label: 'Emergency', phone: '112' },
  { label: 'Ambulance', phone: '108' },
];
