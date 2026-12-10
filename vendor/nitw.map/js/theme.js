// Two palettes for one map. Dark is the Kakatiya graphite the project was built
// around; light is the same stone seen in daylight, on warm paper rather than
// white, so the campus keeps its character instead of turning into a diagram.
//
// The accent changes outright between modes. Amber carries on dark, but as a
// route line or as text on paper it falls below readable contrast, and every
// darker amber muddies into the category palette. Light uses a deep indigo:
// far darker than any of the 15 category colours, so it reads as "act on this"
// no matter which category it sits beside.
export const PALETTES = {
  dark: {
    // Same three families as light, inverted: cool near-black off-campus, a
    // lifted campus plate, blue-grey buildings and planting that is actually
    // green rather than another grey.
    ground: '#0A0D0F', campus: '#14181B',
    site: '#191E22', siteParking: '#1E242A',
    green: '#16231A', greenSeating: '#1F211D',
    wall: '#39424A',
    roadCase: '#0C1012', road: '#454E57', path: '#343C44', steps: '#414A53',
    curated: '#3E4750', curatedRestricted: '#2A3036',
    building: '#333B44', buildingUnnamed: '#262D35', buildingEdge: '#4A545E',
    amenityStroke: '#0C0F11', feature: '#A9A398',
    label: '#D3D8DE', labelHalo: '#0B0E10', labelDim: '#98A0A8',
    labelGreen: '#7B8F78', labelParking: '#8E969E',
    accent: '#F2C14E', accentInk: '#0B0C0D', highlight: '#8A6A28',
    route: '#FF4FA3', pinFrom: '#E8ECF2', pinTo: '#FF4FA3', pinInk: '#0B0E12'
  },
  light: {
    // Three hue families rather than one, which is what stops a light basemap
    // reading as a single beige wash: warm ground, cooler stone buildings,
    // olive planting. Off-campus stays darker so the site reads as a place.
    ground: '#D3CCBC', campus: '#EBE7DA',
    site: '#DFDACB', siteParking: '#D2CCBD',
    green: '#BFC99C', greenSeating: '#DCD5C2',
    wall: '#A39985',
    roadCase: '#BEB4A0', road: '#FFFFFF', path: '#9E9583', steps: '#8A8170',
    curated: '#8F8674', curatedRestricted: '#C4BDAB',
    building: '#C2C1B6', buildingUnnamed: '#D3D2C8', buildingEdge: '#9C9B8F',
    amenityStroke: '#FFFFFF', feature: '#7A7468',
    label: '#23262A', labelHalo: '#FFFFFF', labelDim: '#5A5E64',
    labelGreen: '#4C5B3F', labelParking: '#64696F',
    accent: '#2B3A75', accentInk: '#FFFFFF', highlight: '#9FACDB',
    route: '#C81E6E', pinFrom: '#FFFFFF', pinTo: '#C81E6E', pinInk: '#3A0F24'
  }
};

// A surveyed area takes its category's colour, or the neutral stone when it has none.
export const featureColour = palette => ['coalesce', ['get', 'colour'], palette.feature];

// layer id -> paint property -> how to build the value from a palette
const PAINT = {
  ground: { 'background-color': p => p.ground },
  campus: { 'fill-color': p => p.campus },
  green: { 'fill-color': p =>
    ['case', ['==', ['get', 'leisure'], 'outdoor_seating'], p.greenSeating, p.green] },
  site: { 'fill-color': p =>
    ['case', ['==', ['get', 'amenity'], 'parking'], p.siteParking, p.site] },
  'campus-wall': { 'line-color': p => p.wall },
  'road-case': { 'line-color': p => p.roadCase },
  road: { 'line-color': p => p.road },
  path: { 'line-color': p => p.path },
  steps: { 'line-color': p => p.steps },
  'curated-paths': { 'line-color': p =>
    ['case', ['==', ['get', 'access'], 'restricted'], p.curatedRestricted, p.curated] },
  'buildings-edge': { 'line-color': p => p.buildingEdge },
  'amenities-circle': { 'circle-stroke-color': p => p.amenityStroke },
  'feature-fill': { 'fill-color': p => featureColour(p) },
  'feature-edge': { 'line-color': p => featureColour(p) },
  'feature-stall-3d': { 'fill-extrusion-color': p => ['case', ['==', ['get', 'hasEvent'], true], '#C77DDB', p.building] },
  'feature-circle': { 'circle-stroke-color': p => p.amenityStroke },
  'feature-point-labels': { 'text-color': p => p.labelDim, 'text-halo-color': p => p.labelHalo },
  'feature-area-labels': { 'text-color': p => p.label, 'text-halo-color': p => p.labelHalo },
  'selected-edge': { 'line-color': p => p.accent },
  'building-labels': { 'text-color': p => p.label, 'text-halo-color': p => p.labelHalo },
  'amenity-labels': { 'text-color': p => p.labelDim, 'text-halo-color': p => p.labelHalo },
  'green-labels': { 'text-color': p => p.labelGreen, 'text-halo-color': p => p.labelHalo },
  'parking-labels': { 'text-color': p => p.labelParking, 'text-halo-color': p => p.labelHalo },
  route: { 'line-color': p => p.route },
  'route-walk': { 'line-color': p => p.route },
  'route-approach': { 'line-color': p => p.route },
  'room-points': { 'fill-extrusion-color': p => p.accent },
  'room-labels': { 'text-color': p => p.accent, 'text-halo-color': p => p.labelHalo }
};

export const paletteFor = name => PALETTES[name] ?? PALETTES.dark;

// Buildings are painted by categories.js, which owns the category tints, so it
// is told to repaint rather than having its layers overwritten here.
export function applyTheme(map, name) {
  const palette = paletteFor(name);
  for (const [layer, props] of Object.entries(PAINT)) {
    if (!map.getLayer(layer)) continue;
    for (const [key, build] of Object.entries(props)) {
      map.setPaintProperty(layer, key, build(palette));
    }
  }
  return palette;
}
