// The Mess tab of Campus: today's menu, one meal at a time, from the file the review service publishes.
const $ = id => document.getElementById(id);
const el = (tag, className, text) => Object.assign(document.createElement(tag), className ? { className } : {},
  text === undefined ? {} : { textContent: text });
// The menus ship with the map, so they update with it.
const API = 'data/mess.json';
export const MESS_URL = API;
const MEALS = ['breakfast', 'lunch', 'snacks', 'dinner'];
const NAME = { breakfast: 'Breakfast', lunch: 'Lunch', snacks: 'Snacks', dinner: 'Dinner' };
const IST = 5.5 * 3600e3;
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const dayKey = at => DAYS[new Date(at.getTime() + IST).getUTCDay()];

const minutes = text => { const [h, m] = String(text).split(':').map(Number); return h * 60 + (m || 0); };
const nowMinutes = at => { const d = new Date(at.getTime() + IST); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const label = text => { const m = minutes(text), h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}`.replace(':00', '') + (h < 12 ? ' am' : ' pm'); };
export function range(meal) {
  const a = label(meal.from), b = label(meal.to);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)} to ${b}` : `${a} to ${b}`;
}

// The meal being served now, else the next one today, else tomorrow's first.
export function mealNow(messMeals, at = new Date()) {
  const now = nowMinutes(at);
  const open = MEALS.filter(key => messMeals[key]);
  const live = open.find(key => minutes(messMeals[key].from) <= now && now < minutes(messMeals[key].to));
  const next = open.find(key => minutes(messMeals[key].from) > now) ?? open[0] ?? null;
  return { live: live ?? null, next };
}

const CHEVRON = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>';
const PIN = '<svg width="17" height="17" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M8 14.5s4.5-4 4.5-7.5a4.5 4.5 0 0 0-9 0c0 3.5 4.5 7.5 4.5 7.5z"/><circle cx="8" cy="7" r="1.6"/></svg>';
const DOWN = '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
const CLOCK = '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 4.8V8l2.2 1.6"/></svg>';

export async function loadMess({ fetch = globalThis.fetch, url = MESS_URL, timeout = 3000 } = {}) {
  let timer;
  try {
    const response = await Promise.race([fetch(url, { cache: 'no-cache' }),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timed out')), timeout); })]);
    if (!response.ok) throw new Error('bad response');
    const body = await response.json();
    return Array.isArray(body?.messes) ? body.messes.filter(mess => mess && typeof mess.name === 'string' && mess.meals && typeof mess.meals === 'object') : [];
  } catch { return []; } finally { clearTimeout(timer); }
}

export function initMess({ load = loadMess, onShow }) {
  const pane = $('mess-pane');
  let messes = null;
  let picked = 0;
  let meal = null;
  let at = new Date();

  function render() {
    if (!messes?.length) {
      pane.replaceChildren(el('p', 'campus-empty', messes ? 'Mess menus will appear here once they are added.' : 'Loading the menus'));
      return;
    }
    const mess = messes[Math.min(picked, messes.length - 1)];
    const { live, next } = mealNow(mess.meals, at);
    meal ??= live ?? next;
    const keys = MEALS.filter(key => mess.meals[key]);
    if (!keys.includes(meal)) meal = keys[0];

    const head = el('div', 'mhead');
    const pick = el('span', 'pick');
    if (messes.length > 1) {
      const select = el('select');
      select.setAttribute('aria-label', 'Choose a mess');
      messes.forEach((m, i) => select.append(Object.assign(el('option', '', m.name), { value: String(i), selected: i === picked })));
      select.addEventListener('change', () => { picked = Number(select.value); meal = null; render(); });
      pick.append(select);
    } else pick.append(el('span', '', mess.name));
    pick.insertAdjacentHTML('beforeend', messes.length > 1 ? DOWN : '');
    head.append(pick);
    if (mess.anchor) {
      const pin = el('button', 'pin');
      pin.type = 'button';
      pin.id = 'mess-pin';
      pin.setAttribute('aria-label', `Show ${mess.name} on the map`);
      pin.innerHTML = PIN;
      pin.addEventListener('click', () => onShow?.(mess));
      head.append(pin);
    }

    if (!keys.length) {
      pane.replaceChildren(head, el('p', 'campus-empty', 'The menu for this mess has not been added yet.'));
      return;
    }
    const tabs = el('div', 'mseg');
    tabs.setAttribute('role', 'tablist');
    for (const key of keys) {
      const tab = el('button', '', NAME[key]);
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.dataset.meal = key;
      tab.setAttribute('aria-selected', String(key === meal));
      tab.addEventListener('click', () => { meal = key; render(); });
      tabs.append(tab);
    }

    const data = mess.meals[meal];
    const card = el('div', 'svc');
    const top = el('div', 'top');
    const title = el('span');
    title.append(el('b', '', NAME[meal]), el('small', '', range(data)));
    top.append(title);
    if (meal === live) top.append(el('span', 'serving', 'NOW SERVING'));
    card.append(top);
    // `days` holds the meal that changes with the weekday; `groups` is what is served every day.
    const today = data.days?.[dayKey(at)];
    const groups = [...(today?.length ? [{ name: 'Today', items: today }] : []), ...(data.groups ?? [])];
    for (const group of groups) {
      card.append(el('div', 'grp', group.name));
      const chips = el('div', 'chips');
      chips.append(...(group.items ?? []).map(item => el('div', '', item)));
      card.append(chips);
    }

    const nodes = [head, tabs, card];
    const after = keys[keys.indexOf(meal) + 1] ?? null;
    if (after) {
      const nextBox = el('div', 'next');
      const nh = el('div', 'nh');
      const lead = el('span');
      lead.insertAdjacentHTML('beforeend', CLOCK);
      lead.append('Next meal');
      nh.append(lead, el('span', '', range(mess.meals[after])));
      const nb = el('button', 'nb');
      nb.type = 'button';
      const copy = el('span');
      const items = [...(mess.meals[after].days?.[dayKey(at)] ?? []), ...(mess.meals[after].groups ?? []).flatMap(group => group.items ?? [])].slice(0, 3).join(', ');
      copy.append(el('b', '', NAME[after]), el('small', '', items));
      const chev = el('i');
      chev.innerHTML = CHEVRON;
      nb.append(copy, chev);
      nb.addEventListener('click', () => { meal = after; render(); });
      nextBox.append(nh, nb);
      nodes.push(nextBox);
    }
    pane.replaceChildren(...nodes);
  }

  new MutationObserver(async () => {
    if (pane.hidden) return;
    at = new Date();
    if (!messes) { render(); messes = await load(); }
    meal = null;
    render();
  }).observe(pane, { attributes: true, attributeFilter: ['hidden'] });
  return { render, refresh(now = new Date()) { at = now; if (!pane.hidden) render(); } };
}

// Today's menu for a mess, as a block for a building's details: the meals as tabs, the chosen one below.
export function messMenu(mess, at = new Date()) {
  const keys = MEALS.filter(key => mess.meals[key]);
  const { live, next } = mealNow(mess.meals, at);
  let meal = live ?? next ?? keys[0];
  const wrap = el('div', 'detail-sect mess-menu');
  if (!keys.length) {
    wrap.append(el('div', 'mess-menu-title', `Menu · ${mess.name}`), el('p', 'mess-menu-empty', 'The menu has not been added yet.'));
    return wrap;
  }
  const draw = () => {
    const tabs = el('div', 'mseg');
    tabs.setAttribute('role', 'tablist');
    for (const key of keys) {
      const tab = el('button', '', NAME[key]);
      tab.type = 'button';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(key === meal));
      tab.addEventListener('click', () => { meal = key; draw(); });
      tabs.append(tab);
    }
    const data = mess.meals[meal];
    const card = el('div', 'svc');
    const top = el('div', 'top');
    const title = el('span');
    title.append(el('b', '', NAME[meal]), el('small', '', range(data)));
    top.append(title);
    if (meal === live) top.append(el('span', 'serving', 'NOW SERVING'));
    card.append(top);
    const today = data.days?.[dayKey(at)];
    for (const group of [...(today?.length ? [{ name: 'Today', items: today }] : []), ...(data.groups ?? [])]) {
      card.append(el('div', 'grp', group.name));
      const chips = el('div', 'chips');
      chips.append(...(group.items ?? []).map(item => el('div', '', item)));
      card.append(chips);
    }
    wrap.replaceChildren(el('div', 'mess-menu-title', `Menu · ${mess.name}`), tabs, card);
  };
  draw();
  return wrap;
}
