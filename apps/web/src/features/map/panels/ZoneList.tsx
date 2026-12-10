import { ZONE_CODES, type MapIssues, type PublicIdZoneCode } from '@nitw/shared';
import { ZONES } from '../campus';
import { ZONE_COLOURS } from '../labels';

type Props = {
  selected: PublicIdZoneCode | undefined;
  counts: MapIssues['counts'] | undefined;
  assetsByZone: Record<string, number> | undefined;
  onSelect: (zone: PublicIdZoneCode | undefined) => void;
};

export function ZoneList({ selected, counts, assetsByZone, onSelect }: Props) {
  return (
    <section className="zones" aria-label="Zones">
      <h2>Zones</h2>
      <ul>
        {ZONE_CODES.map((code) => {
          const zone = ZONES.features.find((f) => f.properties.code === code)?.properties;
          const active = counts?.active_by_zone[code] ?? 0;
          const busiest = Math.max(1, ...Object.values(counts?.active_by_zone ?? {}));
          return (
            <li key={code}>
              <button type="button" aria-pressed={selected === code} onClick={() => onSelect(selected === code ? undefined : code)}>
                <i style={{ background: ZONE_COLOURS[code] }} />
                <span>
                  <strong>{zone?.short_label}</strong>
                  <small>
                    {code}
                    {assetsByZone ? `, ${assetsByZone[code] ?? 0} mapped places` : ''}
                  </small>
                </span>
                <b className="mono" aria-label={`${active} active reports`}>{counts ? active : '–'}</b>
                <span className="zone-bar" aria-hidden="true"><span style={{ width: `${(active / busiest) * 100}%`, background: ZONE_COLOURS[code] }} /></span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
