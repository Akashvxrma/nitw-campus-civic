import { ICONS, posterOf, eventVenue } from './events.js';
import { groupEvents, laterDay, shortVenue, shownEvents, stripStatus } from './event-list.js';

const $ = id => document.getElementById(id);
const el = (tag, className, text) => Object.assign(document.createElement(tag), className ? { className } : {},
  text === undefined ? {} : { textContent: text });
const CHEVRON = '<svg class="chev" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>';
const PLUS = '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

const poster = (node, event) => {
  const url = posterOf(event);
  if (url) node.style.backgroundImage = `url("${url.replaceAll('"', '%22')}")`;
  else node.insertAdjacentHTML('beforeend', `<svg class="no-poster" width="34" height="34" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[event.category] ?? ICONS.other}</svg>`);
};

// The Events tab of Campus: what is on now as poster cards, everything else after it as a list.
export function initEventSheet({ data, eventLayer, navigation, ui }) {
  const body = $('events-body');
  let at = new Date();
  let showAll = false;

  const venueOf = event => {
    const venue = eventVenue(event, data, at);
    return venue ? shortVenue(venue.feature.properties?.name || 'Venue') : '';
  };

  function card(event) {
    const button = el('button', 'pcard');
    button.type = 'button';
    button.dataset.id = event.id;
    const p = el('span', 'p');
    poster(p, event);
    p.append(el('span', 'live', 'LIVE'));
    const until = stripStatus(event, at).text.replace(/^Live · /, '');
    button.append(p, el('b', '', event.title), el('small', '', [venueOf(event), until].filter(Boolean).join(', ')));
    button.addEventListener('click', () => ui.showEvent(event));
    return button;
  }

  function row(event) {
    const button = el('button', 'item');
    button.type = 'button';
    button.dataset.id = event.id;
    const thumb = el('span', 'lth');
    poster(thumb, event);
    const main = el('span', 'main');
    main.append(el('b', '', event.title), el('small', '', [venueOf(event), laterDay(event, at)].filter(Boolean).join(', ')));
    button.append(thumb, main);
    button.insertAdjacentHTML('beforeend', CHEVRON);
    button.addEventListener('click', () => ui.showEvent(event));
    return button;
  }

  function render() {
    const here = navigation.here?.() ?? null;
    const groups = groupEvents(shownEvents(data.events, data, at), at, here ? { here, data } : {});
    const live = groups.find(group => group.key === 'live')?.events ?? [];
    const later = groups.filter(group => group.key !== 'live').flatMap(group => group.events);
    const nodes = [];
    if (live.length) {
      const head = el('div', 'head');
      const title = el('h2', '', 'Live now');
      title.append(el('small', '', String(live.length)));
      head.append(title);
      const shelf = el('div', `shelf${showAll ? ' all' : ''}`);
      shelf.id = 'events-shelf';
      shelf.append(...live.map(card));
      if (live.length > 2) {
        const toggle = el('button', '', showAll ? 'Show less' : 'See all');
        toggle.type = 'button';
        toggle.id = 'events-all';
        toggle.addEventListener('click', () => { showAll = !showAll; render(); });
        head.append(toggle);
      }
      nodes.push(head, shelf);
    }
    if (later.length) {
      const head = el('div', 'head');
      head.append(el('h2', '', 'Later'));
      const group = Object.assign(el('div', 'group'), { id: 'events-later' });
      group.append(...later.map(row));
      nodes.push(head, group);
    }
    if (!live.length && !later.length) nodes.push(Object.assign(el('p', 'campus-empty', 'No events right now'), { id: 'events-empty' }));
    const add = Object.assign(el('a', 'link'), { id: 'campus-add', href: 'events/new/' });
    add.insertAdjacentHTML('beforeend', PLUS);
    add.append("Add your club's event");
    const posters = Object.assign(el('input'), { id: 'events-posters', type: 'checkbox', checked: eventLayer.visible() });
    posters.addEventListener('change', () => eventLayer.setVisible(posters.checked));
    const switcher = el('label', 'events-switch');
    switcher.append(posters, ' Show posters on the map');
    nodes.push(add, switcher);
    body.replaceChildren(...nodes);
  }

  new MutationObserver(() => { if (!$('events-sheet').hidden) render(); })
    .observe($('events-sheet'), { attributes: true, attributeFilter: ['hidden'] });
  navigation.onHere?.(() => { if (!$('events-sheet').hidden) render(); });

  return {
    refresh(now = new Date()) {
      at = now;
      if (!$('events-sheet').hidden) render();
    }
  };
}
