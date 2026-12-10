// Form state and the rules for leaving each step. No React, no DOM.
import { OTHER_DETAILS_MIN, PHOTO_OPTIONAL_CATEGORIES, type Category, type Severity } from '@nitw/shared';
import type { Position, ResolveResult } from '@nitw/shared/spatial';

export type Form = {
  point: Position | null;
  floorLevel: number | null;
  roomLabel: string;
  landmarkNote: string;
  category: Category | null;
  title: string;
  description: string;
  severity: Severity;
  isPseudonymous: boolean;
  /** FR-17: set when a suggestion pre-filled this draft. */
  aiAnalysisId: string | null;
};

export const EMPTY_FORM: Form = {
  point: null, floorLevel: null, roomLabel: '', landmarkNote: '',
  category: null, title: '', description: '', severity: 'medium', isPseudonymous: false, aiAnalysisId: null,
};

const inBuilding = (spot: ResolveResult) => spot.snap_type === 'INSIDE_BUILDING' || spot.snap_type === 'NEAR_BUILDING';

export const isUnnamed = (spot: ResolveResult) => inBuilding(spot) && !!spot.name?.startsWith('Unnamed ');
export const floorsOf = (spot: ResolveResult) => (inBuilding(spot) ? (spot.building_levels ?? 0) : 0);
/** A readable place for the audit strip and the readout. */
export const placeName = (spot: ResolveResult) =>
  isUnnamed(spot) ? `Unnamed Structure (${spot.zone_code} · ${spot.osm_anchor})` : (spot.name ?? 'Open area');

export function locationProblem(form: Form, spot: ResolveResult | null): string | null {
  if (!form.point || !spot) return 'Tap the map, pick a building or use your location.';
  if (!spot.inside_campus) return 'That spot is outside the NITW campus boundary. Move the pin inside the campus.';
  if (isUnnamed(spot) && !form.landmarkNote.trim()) return 'Add a short landmark so crews can find this unnamed structure.';
  return null;
}

export function detailsProblem(form: Form, hasMedia: boolean): string | null {
  if (!form.category) return 'Choose a category.';
  if (!hasMedia && !PHOTO_OPTIONAL_CATEGORIES.includes(form.category)) return 'This category needs a photo. Go back to add one.';
  if (form.title.trim().length < 3) return 'Add a title of at least 3 characters.';
  if (form.category === 'OTHER' && form.description.trim().length < OTHER_DETAILS_MIN) {
    return `For “Other”, describe the problem in at least ${OTHER_DETAILS_MIN} characters.`;
  }
  return null;
}
