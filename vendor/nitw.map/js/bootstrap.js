const status = document.getElementById('startup');
const message = document.getElementById('startup-message');
const retry = document.getElementById('startup-retry');
retry.addEventListener('click', () => location.reload());

// The status UI has no dependency on MapLibre or the data that may fail to load.
const timeout = setTimeout(() => {
  message.textContent = 'The map is taking longer than expected. Check your connection or try again.';
  status.dataset.state = 'error';
  retry.hidden = false;
}, 20000);
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

// The turn is a CSS loop, so leaving smoothly means taking it over and
// finishing on whichever emblem is closest to facing the viewer.
function restOnFace(faces) {
  const now = new DOMMatrixReadOnly(getComputedStyle(faces[0]).transform);
  const angle = Math.atan2(-now.m13, now.m11) * 180 / Math.PI;
  const target = Math.round(angle / 180) * 180;
  faces.forEach((face, i) => {
    const side = i * 180;
    face.style.animation = 'none';
    face.style.transform = `rotateY(${angle + side}deg)`;
    face.getBoundingClientRect();
    face.style.transition = 'transform .28s ease-out';
    face.style.transform = `rotateY(${target + side}deg)`;
  });
  return Math.abs(target - angle) > 1 ? 280 : 0;
}

async function settle() {
  const faces = [...document.querySelectorAll('.startup-logo img')];
  if (faces.length && faces[0].getAnimations?.().length) await wait(restOnFace(faces));
  status.classList.add('leaving');
  await wait(340);
  status.hidden = true;
}

try {
  await import('./main.js');
  await settle();
} catch (error) {
  console.error('Campus map startup failed', error);
  message.textContent = 'Could not load the campus map. Check your connection and try again.';
  status.dataset.state = 'error';
  retry.hidden = false;
} finally {
  clearTimeout(timeout);
}

// Tests answer the map's requests themselves, so the worker only runs on the real site (or when asked with ?sw).
if ('serviceWorker' in navigator && (location.protocol === 'https:' || new URLSearchParams(location.search).has('sw'))) {
  navigator.serviceWorker.register('sw.js').catch(error => console.warn('Offline copy not set up', error));
}
