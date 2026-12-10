// The hand-authored part of zones.json. Anchors follow SRS §4.2.
export const ZONE_DEFINITIONS = [
  { code: 'ACAD', name: 'Academic & Research Core', short_label: 'Academic', display_order: 1 },
  { code: 'CENT', name: 'Central Admin & Student Commons', short_label: 'Central', display_order: 2 },
  { code: 'MHOST', name: 'Mega & High-Rise Hostels', short_label: 'Mega hostels', display_order: 3 },
  { code: 'OHOSP', name: 'Old Hostel Blocks (1–14)', short_label: 'Old hostels', display_order: 4 },
  { code: 'LHOST', name: 'Ladies & International Hostels', short_label: 'Ladies & intl', display_order: 5 },
  { code: 'SPRT', name: 'Sports, Stadium & Recreation', short_label: 'Sports', display_order: 6 },
  { code: 'UTIL', name: 'Perimeter Roads, Gates & Quarters', short_label: 'Gates & quarters', display_order: 7 },
];

/** [zone, x0, y0, x1, y1]. Order matters: a later rectangle paints over an earlier one. */
export const ZONE_RECTS = [
  ['UTIL', 0, 0, 1300, 1300],
  // Large regions.
  ['LHOST', 520, 215, 650, 465],
  ['ACAD', 650, 190, 930, 540],
  ['ACAD', 570, 465, 810, 545],
  ['ACAD', 402, 545, 810, 775],
  ['ACAD', 340, 455, 415, 515],
  ['CENT', 440, 405, 570, 545],
  ['CENT', 315, 515, 445, 545],
  ['CENT', 315, 545, 402, 600],
  ['CENT', 488, 545, 582, 595],
  ['MHOST', 915, 300, 1030, 525],
  ['MHOST', 810, 525, 1230, 760],
  ['OHOSP', 250, 785, 565, 1200],
  ['OHOSP', 565, 945, 770, 1200],
  ['OHOSP', 845, 880, 935, 1000],
  ['SPRT', 565, 775, 660, 945],
  ['SPRT', 625, 755, 850, 985],
  ['SPRT', 960, 760, 1100, 835],
  // Pockets: single assets whose owner differs from the surrounding region.
  ['CENT', 415, 155, 445, 185], // State Bank of India
  ['CENT', 613, 155, 643, 185], // Post office
  ['CENT', 625, 245, 700, 292], // Visitor's Block
  ['UTIL', 578, 258, 618, 282], // Old Guest House
  ['CENT', 705, 515, 810, 540], // Food Street
  ['CENT', 825, 535, 925, 612], // Institute food court (IFC-A, IFC-B)
  ['CENT', 410, 830, 452, 875], // Dispensary
  ['CENT', 545, 990, 622, 1036], // IFC-C mess
  ['CENT', 310, 900, 358, 932], // IFC-D mess
  ['MHOST', 464, 945, 494, 980], // Hostel Office
  ['UTIL', 928, 585, 950, 605], // Pump station
  ['UTIL', 1046, 538, 1068, 560], // Storage tank
  ['UTIL', 518, 872, 542, 896], // Water tower
  ['SPRT', 440, 782, 497, 818], // Tennis and pickleball courts
  ['SPRT', 515, 500, 540, 528], // NITW Fountain
  ['SPRT', 805, 422, 880, 438], // MME lawn
  ['SPRT', 935, 420, 1012, 520], // DASA lawn
];
