import { describe, expect, it } from 'vitest';
import categories from '../../../../../vendor/nitw.map/data/categories.json';
import construction from '../../../../../vendor/nitw.map/data/curated/construction.json';
import features from '../../../../../vendor/nitw.map/data/curated/features.json';
import paths from '../../../../../vendor/nitw.map/data/curated/paths.json';
import places from '../../../../../vendor/nitw.map/data/curated/places.json';
import rooms from '../../../../../vendor/nitw.map/data/curated/rooms.json';
import tags from '../../../../../vendor/nitw.map/data/curated/tags.json';
import amenities from '../../../../../vendor/nitw.map/data/raw/amenities.json';
import buildings from '../../../../../vendor/nitw.map/data/raw/buildings.json';
import entrances from '../../../../../vendor/nitw.map/data/raw/entrances.json';
import roads from '../../../../../vendor/nitw.map/data/raw/roads.json';
import { buildGraph } from '../../vendor/graph.js';
import { findRoute } from '../../vendor/route.js';
import { search } from '../../vendor/search.js';
import type { CampusFiles } from '../../vendor/data.js';
import { buildCampus, describeBuilding } from './campus';
import { buildFloors } from './panels/floors';
import { planRoute } from './plan-route';

const campus = buildCampus({
  categories, construction, features, paths, places, rooms, tags, amenities, buildings, entrances, roads,
} as unknown as CampusFiles);

describe('campus search', () => {
  it.each([
    ['NAB', 'way/360995818'],
    ['ALC', 'way/1454581920'],
    ['CRIF', 'way/360991757'],
    ['1.8k', 'relation/3169451'],
    ['ramaapa', 'relation/3169451'],
  ])('finds %s', (query, anchor) => {
    expect(search(campus.index, query).map((hit) => hit.anchor)).toContain(anchor);
  });
});

describe('building details', () => {
  it('uses the corrected name and carries the notice', () => {
    expect(describeBuilding(campus, 'way/412719027')?.name).toBe("Director's Bungalow");
    expect(describeBuilding(campus, 'way/360991753')?.notice).toContain('abandoned');
    expect(describeBuilding(campus, 'way/missing')).toBeNull();
  });

  it('lists Ramaapa from floor 9 down to Ground', () => {
    const ramaapa = describeBuilding(campus, 'relation/3169451');
    expect(buildFloors(ramaapa?.levels ?? null, [], []).map((f) => f.floor)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
  });
});

describe.each(['walk', 'cycle'] as const)('%s directions from the Main Gate', (profile) => {
  it.each(['relation/3169451', 'relation/3546876', 'way/360985070'])('reach %s', (anchor) => {
    const graph = buildGraph([campus.data.roads, campus.data.paths], { profile });
    const building = describeBuilding(campus, anchor);
    if (!campus.mainGate || !building) throw new Error('fixture missing');
    const route = planRoute(campus, graph, campus.mainGate, { label: 'x', point: building.centroid, anchor }, profile, findRoute);
    expect(route?.distance).toBeGreaterThan(100);
    expect(route?.coordinates.length).toBeGreaterThan(2);
  });
});
