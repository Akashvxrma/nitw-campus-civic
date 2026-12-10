# Security Policy

## Reporting a vulnerability

Report privately through **Security → Report a vulnerability** on the GitHub repository.
Do not open a public issue for a suspected vulnerability, and do not include real personal
data in a report. Please say what you found, how to reproduce it and what it exposes.
This is a volunteer project: there is no bounty and no guaranteed response time.

Test only against your own local copy.

## Design summary

- **Domain-locked sign-in.** Google ID tokens are verified server-side (RS256, audience,
  verified email, hosted domain). Only `@student.nitw.ac.in` and `@nitw.ac.in` are accepted.
  The access token lives in memory; the refresh token is an httpOnly cookie, rotated on use.
- **Pseudonymous reporting.** Pseudonymous rows carry no user foreign key. Votes, flags and
  uploads use HMACs scoped per issue or per object. Email addresses are stored only as keyed hashes.
- **Identity escrow.** The reporter's id is sealed with AES-256-GCM. The application exposes no
  unmasking route. The SRS requires dual-custody sign-off before any unmasking; that process is
  a governance rule still to be agreed and built.
- **Client-side redaction.** Photos are re-encoded in the browser (which drops EXIF), faces are
  pixelated where on-device detection succeeds, and the reporter can blur by hand and must confirm.
  Video cannot be blurred. Automatic detection can miss faces.

## Known limits

No independent security review or load test has been done. See [`audit.md`](audit.md) for the
risk register and open items. The development role switcher works only with
`ENVIRONMENT=development` and `DEV_AUTH_BYPASS=true`; staging and production configuration reject it.
