// Faculty cabin clusters: one hall with cabins along its walls, seen from the door.
// Left and right walls count from the door inwards; front and back walls count from the left.

export const WALLS = ['left', 'front', 'right', 'back'];

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const suffix = n => (n % 100 >= 11 && n % 100 <= 13) ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
const ordinal = n => ORDINALS[n - 1] ?? `${n}${suffix(n)}`;
const capital = s => s[0].toUpperCase() + s.slice(1);

export function byWall(cluster) {
  const walls = Object.fromEntries(WALLS.map(w => [w, []]));
  (cluster.cabins ?? []).forEach((cabin, index) => walls[cabin.wall]?.push({ cabin, index }));
  return walls;
}

function place(cluster, index) {
  const wall = cluster.cabins[index].wall;
  const row = byWall(cluster)[wall];
  return { wall, position: row.findIndex(x => x.index === index) + 1, count: row.length };
}

export function direction(cluster, index) {
  const { wall, position, count } = place(cluster, index);
  if (wall === 'front') return count === 1 ? 'Facing you as you walk in' : `Far wall, ${ordinal(position)} from the left`;
  if (wall === 'back') return `Beside the door, ${ordinal(position)} from the left`;
  return `${capital(ordinal(position))} cabin on your ${wall} as you walk in`;
}

const TITLES = new Set(['dr', 'prof', 'mr', 'ms', 'mrs']);

export const plainName = name => (name ?? '').toLowerCase().replace(/\./g, ' ')
  .split(/\s+/).filter(w => w && !TITLES.has(w)).join(' ');

export const cabinLabel = cabin => [cabin.room, cabin.teacher].filter(Boolean).join(' · ');

function spoken(cluster, index) {
  const cabin = cluster.cabins[index];
  const { wall, position } = place(cluster, index);
  const from = wall === 'left' || wall === 'right' ? 'from the door' : 'from the left';
  return [cabin.room, cabin.teacher, `${wall} wall`, `${ordinal(position)} ${from}`].filter(Boolean).join(', ');
}

// Text only, so names typed by surveyors can't become markup.
export function floorPlan(cluster, { highlight = null, doc = document } = {}) {
  const el = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const box = ({ cabin, index }) => {
    const node = el('div', index === highlight ? 'fp-cabin cabin-on' : 'fp-cabin');
    if (cabin.room) node.append(el('b', '', cabin.room));
    if (cabin.teacher) node.append(el('span', '', cabin.teacher));
    return node;
  };

  const walls = byWall(cluster);
  const hall = el('div', 'fp-hall');
  hall.setAttribute('aria-hidden', 'true');
  for (const wall of ['left', 'front', 'right']) {
    const side = el('div', `fp-wall fp-wall-${wall}`);
    side.append(...walls[wall].map(box));
    hall.append(side);
  }
  const back = el('div', 'fp-wall fp-wall-back');
  const half = Math.ceil(walls.back.length / 2);
  back.append(...walls.back.slice(0, half).map(box), el('div', 'fp-door', 'Door'), ...walls.back.slice(half).map(box));
  hall.append(el('div', 'fp-floor'), back);

  const list = el('ol', 'floor-plan-list');
  for (const wall of WALLS) for (const { index } of walls[wall]) list.append(el('li', '', spoken(cluster, index)));

  const plan = el('div', 'floor-plan');
  plan.append(hall, list);
  return plan;
}
