import type { Category, Severity } from '@nitw/shared';

export const CATEGORY_LABELS: Record<Category, string> = {
  WATER_SUPPLY: 'Water',
  WASHROOM_SANITATION: 'Washrooms',
  ELECTRICAL_LIGHTING: 'Power and lights',
  WIFI_NETWORK: 'Wi-Fi',
  HOSTEL_MAINTENANCE: 'Hostel upkeep',
  MESS_HYGIENE: 'Mess hygiene',
  ROAD_PATHWAY: 'Roads and paths',
  DRAINAGE_WATERLOGGING: 'Drainage',
  GARBAGE_WASTE: 'Garbage',
  CLASSROOM_LAB_AV: 'Classrooms and labs',
  SAFETY_HAZARD: 'Safety hazard',
  TREE_GROUNDS: 'Trees and grounds',
  OTHER: 'Other',
};

export const SEVERITY_COLOURS: Record<Severity, string> = { low: '#7E9A5C', medium: '#E7822B', high: '#E0484A' };

/** NFR-05: the live route is always this blue, in both themes. */
export const ROUTE_COLOUR = '#5BC8FF';

export const ZONE_COLOURS: Record<string, string> = {
  ACAD: '#4C78A8',
  CENT: '#C9862B',
  MHOST: '#4F9A55',
  OHOSP: '#9C6B98',
  LHOST: '#C65A5C',
  SPRT: '#3F9C96',
  UTIL: '#8C8579',
};

/** Ground is 0, as the floor_level column counts. */
export const floorName = (floor: number) => (floor === 0 ? 'Ground' : floor < 0 ? `Basement ${-floor}` : `Floor ${floor}`);
