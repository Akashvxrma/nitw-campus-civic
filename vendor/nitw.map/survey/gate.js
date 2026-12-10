// The survey opens only for accounts the API accepts. Until then there is no map and no tool on the page.
import { call, forget, onSignIn, signInButton, takeRedirect } from './auth.js';

const $ = id => document.getElementById(id);
const say = text => { $('gate-status').textContent = text; };
let open = false;

async function openTool() {
  open = true;
  $('gate').remove();
  document.body.append($('tool').content.cloneNode(true));
  await import('./survey.js');
}

onSignIn(async () => {
  if (open) return;
  say('Checking your account…');
  let reply;
  try {
    reply = await call('/me');
  } catch {
    return say("Couldn't reach the survey server. Try again in a minute.");
  }
  if (reply.status === 200) return openTool();
  forget();
  if (reply.status === 403) {
    $('gsi').hidden = true;
    $('other-account').hidden = false;
    return say("This Google account can't use the survey. Ask your survey lead to add you.");
  }
  if (reply.status === 404) return say('Online surveys are not open right now.');
  if (reply.status === 401) return say("That sign-in didn't work. Try again.");
  say(reply.errors[0] ? `${reply.errors[0][0].toUpperCase()}${reply.errors[0].slice(1)}.`
    : `The survey server could not check your account (${reply.status}). Try again later.`);
});

$('other-account').addEventListener('click', () => {
  $('other-account').hidden = true;
  $('gsi').hidden = false;
  say('');
});

if (!takeRedirect()) say("That sign-in didn't work. Try again.");
signInButton($('gsi')).catch(() => say("Couldn't load Google sign-in. Check your connection and reload."));
