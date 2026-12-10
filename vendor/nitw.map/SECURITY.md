# Security

The campus map is a static site. It has no database, no accounts and no server
code, so the ways it can be attacked are limited. We still want to hear about
anything you find.

## Reporting a vulnerability

Please report privately through GitHub, not in a public issue:

**Security tab → Report a vulnerability**

That opens a private advisory only the maintainers can see. Tell us what you
found, how to reproduce it, and what an attacker could do with it. We will reply
within a week.

The map is hosted on Cloudflare Pages at `map.sdcnitw.in`. Please do not run
scans against it or against `nitw.ac.in`, which is the institute's server, not
ours.

## In scope

- Anything in this repository: the page, the JavaScript, the map style, the data
  files and the Python tools
- A way to make the published map run code from someone else, or show content
  that looks official but is not

## Not in scope

- **Wrong or missing map data.** That is a correction, not a vulnerability.
  Fix it in OpenStreetMap or open an ordinary issue.
- The institute's own websites. Report those to NITW IT.
- Anything needing physical access to a visitor's unlocked device.

## What we do with your data

Nothing leaves the visitor's browser. There are no accounts, no cookies, no
analytics and no tracking. If you press the locate button, your position is used
to draw your dot and work out a route, and it is never sent anywhere.
