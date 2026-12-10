const MARK = '#D8D2C4';
const DASH = [2, 2];

const flag = (collection, byAnchor) => ({
  ...collection,
  features: collection.features.map(f =>
    byAnchor.has(f.properties['@id'])
      ? { ...f, properties: { ...f.properties, construction: true } }
      : f)
});

export function showConstruction(map, data, mergedBuildings) {
  map.getSource('buildings').setData(flag(mergedBuildings, data.construction));
  map.getSource('roads').setData(flag(data.roads, data.construction));
  const sites = data.constructionSites ?? [];
  map.getSource('construction').setData({
    type: 'FeatureCollection',
    features: sites.map(c => ({ type: 'Feature', geometry: c.geometry, properties: { id: c.id } }))
  });
}

export function initConstruction(map, data, mergedBuildings) {
  showConstruction(map, data, mergedBuildings);

  const dashed = (id, source) => ({
    id, type: 'line', source,
    filter: ['==', ['get', 'construction'], true],
    paint: { 'line-color': MARK, 'line-width': 1.6, 'line-dasharray': DASH, 'line-opacity': 0.9 }
  });

  map.addLayer(dashed('construction-building', 'buildings'), 'building-labels');
  map.addLayer(dashed('construction-way', 'roads'), 'building-labels');
  map.addLayer({
    id: 'construction-site', type: 'line', source: 'construction',
    paint: { 'line-color': MARK, 'line-width': 1.6, 'line-dasharray': DASH, 'line-opacity': 0.9 }
  }, 'building-labels');
}
