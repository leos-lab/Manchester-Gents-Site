# End-to-end tests

These check what the MCR Gents app does, against a running website and chat server: dev by default, never prod. Two test members, A and B, go through:

- signing in
- events
- RSVPs
- live event chat (typing, no duplicates on retry, delete)
- members
- DMs with block and unblock
- push tokens
- cancelling an RSVP, which takes you out of the chat

They are plain `node:test` files with no extra packages (Node 22+).

## Settings

The tests read their settings from `/Volumes/claude/tests/mg-dev-e2e.env`. That file isn't in git; set `E2E_ENV_FILE` to use another one.

| Name | What |
|---|---|
| `E2E_BASE_URL` | Site to test. Default `https://dev.manchestergents.com`. `http://localhost:3000` also works, but then `next dev` needs the dev `CHAT_TOKEN_SECRET` and `CHAT_SERVER_URL`. |
| `E2E_EVENT_SLUG` | Test event. Default `e2e-test-event`. |
| `E2E_A_EMAIL`, `E2E_A_HANDLE`, `E2E_A_PASSWORD` | Test member A. |
| `E2E_B_EMAIL`, `E2E_B_HANDLE`, `E2E_B_PASSWORD` | Test member B. |

## First time, and after a database copy

```bash
node e2e/setup.mjs
```

This creates (or resets) the two members, approved for the beta, and a published test event on 1 January 2030, in the database `DATABASE_URL` points at. It refuses any database that doesn't end in `_dev` or `_uat`.

## Run

```bash
npm run test:e2e
```

If the settings file is missing, every test is skipped.

## What it touches

- The tests only RSVP to the test event and chat in its room and in the A–B DM.
- RSVPs send the usual "RSVP" push alert to admins' phones on that site.
- No emails are sent.
