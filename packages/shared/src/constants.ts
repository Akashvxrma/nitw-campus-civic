export const CATEGORIES = [
  'WATER_SUPPLY',
  'WASHROOM_SANITATION',
  'ELECTRICAL_LIGHTING',
  'WIFI_NETWORK',
  'HOSTEL_MAINTENANCE',
  'MESS_HYGIENE',
  'ROAD_PATHWAY',
  'DRAINAGE_WATERLOGGING',
  'GARBAGE_WASTE',
  'CLASSROOM_LAB_AV',
  'SAFETY_HAZARD',
  'TREE_GROUNDS',
  'OTHER',
] as const;

/** How a category reads in the UI and in server-written summaries. */
export const CATEGORY_LABELS: Record<(typeof CATEGORIES)[number], string> = {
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

export const ISSUE_STATUSES = [
  'Open',
  'Acknowledged',
  'Under review',
  'In progress',
  'Resolved',
  'Reopened',
  'Archived',
] as const;

export const ZONE_CODES = ['ACAD', 'CENT', 'MHOST', 'OHOSP', 'LHOST', 'SPRT', 'UTIL'] as const;

/** SRS L253: public IDs may also use CAMP, which is not one of the 7 sector zones. */
export const PUBLIC_ID_ZONE_CODES = [...ZONE_CODES, 'CAMP'] as const;

export const USER_ROLES = ['STUDENT', 'FACULTY_STAFF', 'RESOLVER', 'MODERATOR_ADMIN'] as const;

export const SEVERITIES = ['low', 'medium', 'high'] as const;

export const SNAP_TYPES = ['INSIDE_BUILDING', 'NEAR_BUILDING', 'ROAD', 'AMENITY', 'OPEN_ZONE'] as const;

export const REPORT_KINDS = ['initial_report', 'observation', 'resolution_note', 'dispute_note'] as const;

/** status_history.event_type. OBSERVED is the FR-12 "I saw it too" audit entry. */
export const STATUS_EVENTS = ['CREATED', 'STATUS_CHANGE', 'MERGED', 'ESCALATED', 'TICKET_LINKED', 'REOPENED', 'VERIFIED', 'OBSERVED', 'REASSIGNED', 'MODERATED'] as const;

/** Metres per storey, as nitw.map draws it (its geo.js does not export the value). */
export const LEVEL_M = 3.2;

export type SnapType = (typeof SNAP_TYPES)[number];
export type Category = (typeof CATEGORIES)[number];
export type IssueStatus = (typeof ISSUE_STATUSES)[number];
export type ZoneCode = (typeof ZONE_CODES)[number];
export type PublicIdZoneCode = (typeof PUBLIC_ID_ZONE_CODES)[number];
export type UserRole = (typeof USER_ROLES)[number];
export type Severity = (typeof SEVERITIES)[number];
