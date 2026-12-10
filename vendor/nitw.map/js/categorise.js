const AMENITY = {
  food_court: 'mess', canteen: 'mess',
  cafe: 'food', fast_food: 'food', restaurant: 'food', ice_cream: 'food', bar: 'food',
  library: 'library',
  clinic: 'medical', hospital: 'medical', doctors: 'medical', pharmacy: 'medical',
  parking: 'parking', bicycle_parking: 'parking', motorcycle_parking: 'parking',
  bank: 'services', atm: 'services', post_office: 'services', police: 'services',
  college: 'academic', university: 'academic', school: 'academic',
  conference_centre: 'admin'
};

const LEISURE = {
  stadium: 'sports', pitch: 'sports', sports_centre: 'sports',
  track: 'sports', swimming_pool: 'sports', fitness_centre: 'sports',
  outdoor_seating: 'food'
};

const BUILDING = {
  dormitory: 'blocks',
  university: 'academic',
  retail: 'services',
  bungalow: 'quarters',
  house: 'quarters',
  residential: 'quarters',
  hospital: 'medical',
  hotel: 'guest'
};

export function deriveCategory(properties = {}) {
  const p = properties;

  if (AMENITY[p.amenity]) return AMENITY[p.amenity];
  if (LEISURE[p.leisure]) return LEISURE[p.leisure];
  if (p.healthcare) return 'medical';
  if (p.shop) return 'services';
  if (p.department || p.faculty) return 'academic';
  if (p.man_made || p.power) return 'utility';
  if (p.office) return 'admin';
  if (BUILDING[p.building]) return BUILDING[p.building];

  return null;
}
