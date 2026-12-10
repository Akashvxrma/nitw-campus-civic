// The Campus page: everything that is about campus life rather than the map. It has no map behind it.
const $ = id => document.getElementById(id);
// The name is not settled, so it lives in one place.
export const CAMPUS_LABEL = 'Campus';

export function initCampus({ closeSheets }) {
  const root = $('campus');
  const tabs = [...root.querySelectorAll('.seg [data-pane]')];
  const mapTab = $('tab-map'), campusTab = $('tab-campus');
  campusTab.textContent = CAMPUS_LABEL;
  $('campus-title').textContent = CAMPUS_LABEL;
  root.setAttribute('aria-label', CAMPUS_LABEL);

  const select = pane => {
    for (const tab of tabs) tab.setAttribute('aria-selected', String(tab.dataset.pane === pane));
    for (const tab of tabs) $(tab.dataset.pane).hidden = tab.dataset.pane !== pane;
  };
  const show = (open, pane) => {
    if (open) select(pane);
    else for (const tab of tabs) $(tab.dataset.pane).hidden = true;
    root.hidden = !open;
    document.body.classList.toggle('campus-open', open);
    for (const [tab, here] of [[mapTab, !open], [campusTab, open]]) {
      if (here) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
  };

  const open = (pane = 'events-sheet') => {
    if (root.hidden) {
      closeSheets();
      show(true, pane);
      history.pushState({ campus: true }, '');
    } else select(pane);
  };
  // Closing from a tab goes back one step so the phone's back button and the Map tab agree.
  const close = () => {
    if (root.hidden) return;
    if (history.state?.campus) history.back();
    else show(false);
  };

  // On a phone the bar folds into one small button while the map is in use, so it takes no room from it.
  const dock = $('dock'), fab = $('dock-fab');
  const phone = matchMedia('(max-width: 899px)');
  let folding = null;
  const fold = (mini = true) => {
    clearTimeout(folding);
    if (mini && !root.hidden) return;
    dock.classList.toggle('mini', mini);
    fab.setAttribute('aria-expanded', String(!mini));
  };
  const lingerOpen = () => { clearTimeout(folding); folding = setTimeout(() => fold(true), 5000); };
  fab.addEventListener('click', () => { fold(false); lingerOpen(); });
  dock.addEventListener('pointerdown', () => { if (!dock.classList.contains('mini')) lingerOpen(); });
  document.addEventListener('map-moved', () => fold(true));
  new MutationObserver(() => { if (!root.hidden) fold(false); else if (phone.matches) fold(true); })
    .observe(root, { attributes: true, attributeFilter: ['hidden'] });

  campusTab.addEventListener('click', () => open());
  mapTab.addEventListener('click', () => { if (root.hidden) { closeSheets(); fold(true); } else close(); });
  for (const tab of tabs) tab.addEventListener('click', () => select(tab.dataset.pane));
  addEventListener('popstate', () => { if (!root.hidden && !history.state?.campus) show(false); });
  // Anything that opens a map panel (directions, a place) takes you back to the map; an event page stays over Campus.
  document.addEventListener('sheet-open', e => { if (e.detail !== 'event-sheet' && !root.hidden) close(); });
  document.addEventListener('open-campus', e => open(e.detail?.pane));
  addEventListener('keydown', e => { if (e.key === 'Escape' && !root.hidden && $('event-sheet').hidden) close(); });
  return { open, close, isOpen: () => !root.hidden };
}
