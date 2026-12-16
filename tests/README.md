# Tests

Browser tests for the app, run with [Playwright](https://playwright.dev) in headless Chromium.
They don't touch the real Supabase project.

- `local.test.js`: the board in "this device only" mode. Points, treats, History, targets and
  late tiles, delays, Rest mode, the goal bar, week start, minimising days, the look, and Gradients.
- `cloud.test.js`: accounts and sync across simulated devices. Sign-up and confirmation, signing in,
  edits and removals reaching other devices, offline edits, purchases, settings,
  Gradients day colours (with and without the `marks` table), signing out.
  Supabase is replaced by `mock-supabase.js` and an in-memory database that keeps the real
  database's rules (newest edit wins, rows are private to each person, no empty columns).

Every test runs on a fixed date, Wednesday 21 October 2026, so results don't depend on the day of
the week.

## Running

```sh
npm install --no-save playwright
npx playwright install chromium
node tests/run.js                # everything; exits 1 if any step fails
node tests/local.test.js         # or one file
node tests/shot.js shot.png      # a screenshot, for checking designs
```

In Claude Code's cloud containers Playwright and Chromium are already installed and found
automatically, so `node tests/run.js` works with no setup. Elsewhere, install as above, or point to
an existing copy with `PLAYWRIGHT_PATH=/path/to/playwright` and to a Chromium binary with `CHROMIUM_PATH`.
