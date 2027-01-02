---
name: e2e
description: Run, debug, and manage Playwright e2e tests. Use when running e2e tests, debugging test failures, writing new specs, or investigating test infrastructure issues.
---

# E2E Test Runner

## Architecture overview

- Tests live in `e2e/*.spec.ts`, config in `playwright.config.ts`
- Page objects live in `e2e/pages/<feature>/` — every spec uses them. One class per page (e.g. `e2e/pages/builds/builds-page.ts`): a `goto()` wrapping `navigate()`, locator methods, and action methods named after what the user does (the names become the living docs' step names, see `docs/site/src/content/docs/dev/living-docs.mdx`)
- Global setup (`e2e/global-setup.ts`) builds the app (skipped when no build input changed since the last e2e build — tracked via `.e2e-build-marker`), creates/migrates per-worker databases (via `scripts/ensure-test-db.ts`: pending migrations are applied, drifted databases are rebuilt), and starts one server per worker
- Port calculation: `E2E_BASE_PORT = PORT (from .env) + 500`. Worker N uses port base+N, except ports on the WHATWG fetch bad port list (e.g. 6679) are skipped — see `e2eWorkerPort` in `e2e/helpers/playwright.ts`
- Worker count: `E2E_WORKERS` env, defaulting to `min(8, max(4, cores - 2))`
- Worker databases: `db-test-e2e-<N>.sqlite3` in the project root; every test starts from a wiped database holding only the admin (Sendou) and N-ZAP users, and builds its own data with the `factories` fixture
- SeaweedFS (S3-compatible storage) is started via Docker Compose if not already running

## Pre-flight checks (run before every test execution)

Before running tests, check for these common issues:

1. **Port conflicts** — Check if anything is already listening on the e2e ports (base port + worker index):
   ```
   lsof -i :4501-4508 2>/dev/null
   ```
   If ports are occupied by leftover e2e servers, kill them. If occupied by something else, warn the user.

2. **Docker running** — SeaweedFS requires Docker. Check with `docker info` if there are storage-related failures.

Stale worker databases (`db-test-e2e-*.sqlite3`) are handled automatically: global setup applies pending migrations and rebuilds databases whose migration history has drifted.

## Running tests

### Run all tests
```bash
pnpm run test:e2e
```

### Run a specific test file
```bash
pnpm exec playwright test e2e/<name>.spec.ts
```
Batch multiple files into one invocation — every invocation pays global setup.

### Flaky detection (repeats each test 10 times, stops on first failure)
```bash
pnpm run test:e2e:flaky-detect
```

### With Solid's diagnostics (a build with Solid's development builds)
```bash
pnpm run test:e2e:diagnostics            # or with spec files after it
```
A Solid diagnostic (`[CODE] …`) or hydration warning on the browser's console fails the test it showed in, with the page it was on; so does one in the server's output, except the contained render errors (`SSR_RENDER_ERROR_CONTAINED`, `HEAD_TAG_INVALID`), which every redirect of a page causes and which are counted by source location into `test-results/solid-diagnostics/summary.md`. The repair of each code is in `node_modules/solid-js/skills/reactivity-diagnostics/SKILL.md`. The performance heuristics (`UNSTABLE_MEMO_OUTPUT`, `SILENT_HOLD`…) are not reported in this mode, they need the dev server's `/__solid/diagnostics` endpoint. Switching between this and a normal run rebuilds the app each way. See `e2e/helpers/solid-diagnostics.ts`.

### Force a rebuild of the app
```bash
E2E_FORCE_BUILD=true pnpm run test:e2e
```
Global setup reuses the previous build when no build input changed (`BUILD_INPUTS` in `e2e/global-setup.ts`: `app/`, `public/`, `locales/`, `package.json`, the lockfile, `tsconfig.json` and the Vite config files). Use this override if you suspect a stale build (e.g. after changing env-dependent build behavior).

## Debugging failures

Follow this funnel when tests fail:

### Step 1: Read the error output
- Look for the actual assertion or timeout that failed
- Check if it's an infrastructure error (server didn't start, migration failed) vs. a test logic error

### Step 2: Check infrastructure issues
Common infrastructure errors and fixes:
- **"table already exists"** → Should not happen anymore (global setup rebuilds drifted worker DBs); if it does, `rm -f db-test-e2e-*.sqlite3` and investigate `scripts/ensure-test-db.ts`
- **"Server on port X did not start within timeout"** → Port conflict or app build error. Check ports with `lsof -i :<port>` and check for build errors
- **"SeaweedFS failed to start"** → Docker not running or compose issue. Check `docker info`
- **"Test ended with database writes the server never saw"** → A factory call was not followed by a helper that talks to the server; add a `navigate`/`impersonate` after the writes

### Step 3: Read the server's log
Every worker's server writes its stdout/stderr to `test-results/server-logs/worker-<N>.log`, and a failed test attaches the part written while it ran as `server.log` in its `test-results/<test-folder>/` (listed under the failure as `attachment: server-log`). A query or mutation that threw has its stack there. CI uploads the whole `test-results/` folder of a failed run.

To watch the server live instead, re-run with a single worker and its output echoed:
```bash
E2E_DEBUG=true E2E_WORKERS=1 pnpm exec playwright test e2e/<failing-test>.spec.ts
```

### Step 4: Examine trace artifacts
Playwright is configured with `trace: { mode: "retain-on-failure", snapshots: false }` — failure traces carry screenshots, network and action logs but no DOM snapshots (recording those cost ~17% of total suite time). After a failure, check `test-results/<test-folder>/error-context.md` for the page's accessibility snapshot at failure time, or view the trace:
```bash
pnpm exec playwright show-trace test-results/<test-folder>/trace.zip
```
When a failure needs full DOM snapshots to understand, re-run just that test with `--trace retain-on-failure` (the CLI flag records complete traces).

### Re-render races
Live events run on an in-process event bus per worker server (SSE, see `app/features/events`), so cross-worker crosstalk cannot cause flakes. Google Fonts are also blocked (DNS level, `--host-resolver-rules` in `playwright.config.ts`) so font swaps never reflow the page mid-test.

Other known sources, each handled once in the helpers or page objects:
- YouTube is stubbed (a fake `window.YT` init script, its hosts cut off at DNS): the real player loads from the internet at its own pace and, arriving mid-test, closed an open select on the VoD form
- Never block or stub with a context-wide `context.route`: any route turns off the browser's HTTP cache, so every navigation refetches every script chunk and hydration crawls under load. Keep routes to the page and test that needs them
- the drag and drop (`app/components/DragAndDrop.tsx`) stops every click in the document for 50ms after a drop; drag helpers end with `waitForDropToSettle` so the next click lands
- A tab or link clicked before hydration (after a raw `page.reload()`, say) loads the target as a new document and the click after it is lost; reload through the page object's `reload()` which waits for hydration
- Popovers close on navigation in a passive effect, so for a frame the old panel and the new page both show the same names; scope locators to `main` where a name can appear in both
- A revalidation landing mid-submission could drop the submission's redirect, and broadcast revalidations are jittered up to 1.5s after a live event, so one could land mid-submission and the mutation silently did nothing. `useHoldRevalidationsDuringSubmissions` (mounted in `ChatProvider`) defers them while a mutation is

## Test pattern reference

Every test builds its own data with factories and drives the UI through page objects:

```typescript
import { NZAP_TEST_ID } from "~/db/seed/constants";
import { expect, impersonate, test } from "./helpers/playwright";
import { BuildsPage } from "./pages/builds/builds-page";

test.describe("Feature", () => {
	test("does something", async ({ page, factories }) => {
		await factories.BuildFactory.create({ ownerId: NZAP_TEST_ID });

		await impersonate(page, NZAP_TEST_ID);
		const builds = new BuildsPage(page);
		await builds.goto();
		// ... interact via page object methods, assert in the spec ...
	});
});
```

Key rules:
- The database starts each test holding only the admin and N-ZAP; the `factories` worker fixture (see `e2e/helpers/factories.ts` for the registry) creates everything else
- Locators live in page objects under `e2e/pages/` — specs contain no raw `getByTestId`/`getByRole`/`getByText`/`locator` calls (enforced by the `no-raw-locators-in-specs` Biome plugin)
- Use `navigate()` instead of `page.goto()` — it waits for hydration (page objects' `goto()` methods wrap it)
- Use `submit()` instead of clicking submit buttons directly — it waits for the POST response. The form helper's `form.submit()` (`createFormHelpers`) does the same
- A second logged in browser (live updates between two users) comes from the `secondUser` fixture: `const other = await secondUser(userId)` gives `other.page`, closed when the test ends. A context with no session and its own options (another locale, an OBS browser source) comes from the `openContext` fixture. Never `browser.newContext()` directly: the fixtures close the context when the test fails and check it like the test's own
- Besides its own assertions a test fails on a hydration error, an uncaught error in the page and a request the server answered with a 5xx, in any of its contexts
- A lobby in a started or played state comes from `progressLobby` (`e2e/helpers/lobby.ts`), which has the server run the progression; clicking a lobby forward is for the tests that are about those clicks
- No calendar dates in specs (`Temporal.PlainDate.from("2027-…")` turns into the past): build times relative to now (`inHours`, `inDays`, `upcomingTournamentTimes`), and open the calendar on the event's own day (`calendarSlot` in `e2e/helpers/calendar-slot.ts` with `CalendarPage.goto(day)`), as `/calendar` shows only the current Mon–Sun week
- An assertion that something is absent needs one before it proving the page or section had rendered, and a URL assertion needs one on what the target page shows: the URL changes a commit before the page does
- Switches are set with `setSwitch(locator, checked)`, which fails if the switch does not take the state — never `click({ force: true })`
- Use `impersonate(page, userId?)` to authenticate. Default is admin (ADMIN_ID); prefer N-ZAP (`NZAP_TEST_ID`) when the flow doesn't need admin rights
- Tests run with reduced motion (`playwright.config.ts`), as a click waits out the animation of what it lands on. A test about something only shown with motion turns it back on with `page.emulateMedia({ reducedMotion: "no-preference" })` before opening the page
- Avoid `page.waitForTimeout` — use assertions or `waitFor` patterns instead (the one exception is `waitForDropToSettle`, the post-drop click suppression has nothing observable to wait on)
- Import `test` from `./helpers/playwright` (not from `@playwright/test`) — it includes worker port fixtures and the database reset
- Factory writes must be followed by a helper that talks to the server (`navigate`, `impersonate`, `submit`) or the test fails with "writes the server never saw"

## CI

`.github/workflows/e2e-tests.yml` runs the suite on 4 workers, on pull requests split over three jobs (`--shard`), on `main` in one that also captures the living docs. There a failed test is retried once (`retries` in `playwright.config.ts`) and the run fails either way (`failOnFlakyTests`): the summary lists it under "flaky" when the retry passed and under "failed" when it did not, which tells a race from a break. Locally nothing is retried.

## Environment variables

| Variable | Purpose | Default |
|----------|---------|---------|
| `E2E_WORKERS` | Number of parallel workers | min(8, max(4, cores − 2)) |
| `E2E_DEBUG` | Show server stdout/stderr when "true" | unset |
| `E2E_FORCE_BUILD` | Rebuild the app even when inputs look unchanged | unset |
| `E2E_DIAGNOSTICS` | Build with Solid's development builds and fail tests on their diagnostics when "true" (`pnpm run test:e2e:diagnostics`) | unset |
| `PORT` | Base port for dev server (e2e adds 500) | 5173 |
