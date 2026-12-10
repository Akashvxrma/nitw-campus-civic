# nitw-map API

FastAPI backend for event submissions, online surveys and review. It runs as a Cloudflare Python Worker now,
and the same app runs under uvicorn on a server later.

- `POST /v1/events` takes a submission (Turnstile checked, rate limited, stored as pending).
- `/v1/events/manage` lets the organiser view, edit or cancel with their edit token.
- `POST /v1/survey` takes drafts from map.sdcnitw.in/survey/ as a change list, with the surveyor's
  Google ID token as `Authorization: Bearer`. `GET /v1/survey/me` answers whether that account may
  survey; the page shows nothing but a sign-in screen until it says yes. Allowed: a verified
  `@nitw.ac.in` or `@student.nitw.ac.in` account listed in `SURVEYOR_EMAILS`, or any `ADMIN_EMAILS`
  reviewer. Each surveyor can send 30 times a day.
- `/admin/` is the review page. Reviewers sign in with Google; only `ADMIN_EMAILS` get in.
  Its Survey tab approves surveys straight into one commit on `main` (see below).
- `/files/events.json` and `/files/posters/...` serve what was approved.

## Test

    cd backend && uv run pytest                        # unit and API tests (SQLite, in-memory files)
    node --test backend/tests/browser/admin.test.js    # review page, from the repo root
    python3 backend/sync_shared.py                     # after changing tools/schema.py or data/raw

## Run the review page locally

    uv run --project backend python backend/dev.py --port 8790 --seed
    # open http://localhost:8790/admin/  (signed in as dev@localhost)

Locally the survey API takes `Bearer dev-surveyor` (or `dev-ravi`) in place of a Google token, and
approving commits to an in-memory copy of this checkout's data, never to GitHub (`/dev/commits` lists those commits). Setting `GITHUB_TOKEN` in your shell makes
it commit for real.

## One-time Cloudflare setup

Everything lives in the club's Cloudflare account, the one that holds sdcnitw.in.

1. `cd backend && npm install && npx wrangler login`
2. `npx wrangler d1 create nitw-map`, then put the id in `wrangler.jsonc`.
3. `npx wrangler d1 migrations apply nitw-map --remote`
4. `npx wrangler kv namespace create nitw-map-public` and `npx wrangler kv namespace create nitw-map-private`,
   then put both ids in `wrangler.jsonc` (PUBLIC and PRIVATE).
5. Turnstile → add a widget for `map.sdcnitw.in`. The site key goes in the form pages; the secret is next.
6. Secrets: `cp .secrets.env.example .secrets.env`, fill it in (git ignores it), then
   `npx wrangler secret bulk .secrets.env`. They're stored encrypted in Cloudflare; the file stays on
   your laptop only.
7. `uv run pywrangler deploy`. `wrangler.jsonc` attaches the custom domain `map-api.sdcnitw.in`
   (DNS record and certificate are made for you). The workers.dev address is switched off on purpose.
8. Google sign-in (free, no card): console.cloud.google.com → new project → Google Auth Platform →
   get started (External, audience Testing, add the reviewers as test users) → Clients → create a
   Web application client with authorised JavaScript origin `https://map-api.sdcnitw.in`. Put its
   client ID in `GOOGLE_CLIENT_ID` in `wrangler.jsonc` and deploy again.
9. Security → WAF → Rate limiting rules: hostname `map-api.sdcnitw.in`, path starts with `/v1/`,
   method not GET, 20 requests per 10 seconds per IP → block for 10 seconds.

## Online survey setup

Until both secrets exist the survey answers "not open" and the Survey tab can't approve; events keep
working either way.

1. Surveyors: list their college Google accounts in `.secrets.env` as `SURVEYOR_EMAILS`, comma-separated
   (only `@nitw.ac.in` and `@student.nitw.ac.in` count; reviewers in `ADMIN_EMAILS` always may). To change
   the list later: `npx wrangler secret put SURVEYOR_EMAILS`.
   Google sign-in uses the review page's OAuth client (`GOOGLE_CLIENT_ID`): console.cloud.google.com →
   Google Auth Platform → Clients → that Web client → Authorized JavaScript origins → add
   `https://map.sdcnitw.in` (and `http://localhost:8765` if you try the page locally). If the consent
   screen is in Testing, the surveyors must be added as test users too (or publish the app; it only asks
   for the email, so Google needs no review).
2. GitHub token: github.com → your avatar → Settings → Developer settings → Personal access tokens →
   Fine-grained tokens → Generate new token.
   - Resource owner: `sdc-nitw` (an org owner may have to approve the request).
   - Expiration: the longest the org allows; note the date, approvals fail with a GitHub error after it.
   - Repository access: Only select repositories → `sdc-nitw/nitw.map`.
   - Permissions → Repository permissions → Contents: Read and write. Nothing else (Metadata read-only
     is added for you).
   Put it in `.secrets.env` as `GITHUB_TOKEN`, then `npx wrangler secret bulk .secrets.env`.
3. If `main` has branch protection or a ruleset that requires pull requests, the token's direct commit
   is refused. Allow the token's owner to bypass it, or approvals will fail with a GitHub error.
4. The repo and branch are `GITHUB_REPO` and `GITHUB_BRANCH` in `wrangler.jsonc`.

How approval works: the Worker reads `data/` at the tip of `main`, applies the selected surveys in order
(an edit matches the existing record by anchor, room or id and keeps fields the form doesn't know), runs
the same checks as CI, then makes one commit as `nitw-map bot` and moves `main` only if nobody pushed in
between (it re-reads and retries up to 3 times). If the checks fail, nothing is committed and the errors
show under the survey that caused them. Removing a record is still done by hand in git.

The site build (`python3 -m tools.package`) runs the same checks and fails on any problem, so a bad
commit leaves the previous deployment live.

## Deploy

    cd backend && uv run pytest && uv run pywrangler deploy
    npx wrangler d1 migrations apply nitw-map --remote   # only when migrations/ changed

## Keep an eye on

- Workers → nitw-map-api → Metrics: "Exceeded CPU" errors. A few are fine on the free plan;
  if they become common, move to the server.
- KV writes: the free plan allows 1,000 a day. Each submission, approval and nightly job uses a few.
