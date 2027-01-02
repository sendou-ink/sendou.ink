## General

- **IMPORTANT:** we are the full owners of this codebase, no part of it is off limits. When the cause of an issue is in the existing structure, prefer refactoring it over patching around it with a hack, as long as the result is simpler
- only rarely use comments, prefer descriptive variable and function names (leave existing comments as is).
- if you encounter an existing TODO or xxx comment assume it is there for a reason and do not remove it unless you specifically addressed what the comment is about
- when a comment is needed, brevity is the key, less is more
- a comment (JSDoc included) says only what the name, types and body don't: a unit, what `null` means, a side effect, scoping, outside behaviour, why the obvious way is wrong. One that restates the code is left out
- task is not considered completely until `pnpm run checks` passes
- the browser tests and the docs site build are left out of `checks` and run before a push (`pnpm run checks:push`): when a change touches a component with a `*.browser.test.tsx` run that file (`pnpm run test:browser <file>`), and when it touches the docs site or what the living docs read from the code run `pnpm run checks:push`
- normal file structure has constants at the top immediately followed by the main function body of the file. Helpers are used to structure the code and they are at the bottom of the file (main implementation first, at the top of the file)
- note: any formatting issue (such as tabs vs. spaces) can be resolved by running the `pnpm run biome:fix` command
- typical way to structure pure logic is into Modules divided by logical domains which are imported with the "* as Module" import and then used like so "Module.foo()". A module file starts with a JSDoc block above its imports explaining what the module is about as a whole (see `app/features/scrims/core/Scrim.ts`). Its functions get JSDoc only when there is something to say by the rule above, exported or not.
- more topic docs live in `docs/site/src/content/docs/dev/` — notably [architecture.mdx](./docs/site/src/content/docs/dev/architecture.mdx) (feature folder layout), [request-flow.mdx](./docs/site/src/content/docs/dev/request-flow.mdx) (one request followed through every layer), [permissions.mdx](./docs/site/src/content/docs/dev/permissions.mdx) (authorization: global roles via `requireRole()`/`useHasRole()`, per-object `permissions` computed in repositories), [overlays.mdx](./docs/site/src/content/docs/dev/overlays.mdx) (popovers, menus, selects and dialogs: the floating layer, scroll lock and mobile keyboard handling) and [solid.mdx](./docs/site/src/content/docs/dev/solid.mdx) (Solid rules for this codebase, loading and changing data with queries and mutations)

## Commands

- `pnpm run checks` ([scripts/checks.ts](./scripts/checks.ts)) first runs the steps that write files (biome:fix without the GritQL plugins, translation json format), then in parallel: unit tests, typecheck (app and scripts, started already next to the writing steps), knip, the Biome GritQL plugins (only over the files that changed since they last passed, [scripts/check-biome-plugins.ts](./scripts/check-biome-plugins.ts)), the translation checks (plural collapse, sync with English, unused keys), the CSS checks (custom properties, [scripts/check-css-rules.ts](./scripts/check-css-rules.ts), class names missing from the global stylesheets). `pnpm run checks:push` runs the slow ones it leaves out, the full Biome lint (which also reports suppression comments without an effect), the browser tests, the docs site build (with its internal link check) and type check and [scripts/check-falsy-zero-ids.ts](./scripts/check-falsy-zero-ids.ts) (weapon and stage ids can be 0, so no truthiness tests of them) and [scripts/check-temporal-comparisons.ts](./scripts/check-temporal-comparisons.ts) (`<`, `===`, sorts and `Map`/`Set` keys that don't go by the time of a Temporal value), and writes no tracked file; `pnpm run checks:all` runs both sets, which is what CI covers. Only a failing check's output is printed — knip means unused exports fail checks, so remove exports nothing imports. It also runs in production mode (`knip --production`, test code left out): an export only tests use is reported too, so delete it if production code doesn't need it, or tag it `@internal` in its JSDoc if it is a helper exported for testing (on a line of its own: `/** @internal */`, or ` * @internal` as the last line of a multi-line block)
- `pnpm run dev:docs` serves the docs site (`docs/site/`, Astro Starlight, live at https://docs.sendou.ink): the MDX docs of `docs/site/src/content/docs/` plus the living docs generated from the core modules, e2e specs and routes; `pnpm run docs:capture` refreshes its route coverage and screenshots from an e2e run, see [living-docs.mdx](./docs/site/src/content/docs/dev/living-docs.mdx)
- `pnpm run typecheck` runs TypeScript type checking, `*.module.css` files included (`css-modules-content-mapper` in `tsconfig.json`)
- `pnpm run biome:fix` runs Biome code formatter and linter
- `pnpm run test:unit:browser` runs all unit tests and browser tests, `pnpm run test:unit` and `pnpm run test:browser` one of the two (a file path after either runs just that file)
- `pnpm run test:heavy` runs what is too slow for `checks` and CI and is only run by hand: the scanner's fixture suite and every `*.heavy.test.ts` file
- `pnpm mutate <source file> [test files...]` is on-demand mutation testing for the pure rule modules (`pnpm mutate --list`): it breaks the source one small step at a time and lists the breakages no unit test notices, see [mutation-testing.mdx](./docs/site/src/content/docs/dev/mutation-testing.mdx). Not part of `checks`
- `pnpm run test:e2e` runs all e2e tests
- `pnpm run test:e2e:flaky-detect` runs all e2e tests and repeats each 10 times
- `pnpm run test:e2e:diagnostics` runs the e2e tests (all, or the spec files given) on a build with Solid's development builds, where a Solid diagnostic or hydration warning in the browser fails the test it showed in ([e2e/helpers/solid-diagnostics.ts](./e2e/helpers/solid-diagnostics.ts)). Not part of `checks` or CI and about a minute slower than a normal run: consider running the specs of the feature after a change to how a page reads or writes state (signals, memos, effects, queries, mutations, native inputs, what is rendered on the server and hydrated), and all of them after a Solid upgrade or a change to shared components
- `pnpm run i18n:sync` syncs translation jsons with English
- `pnpm run dev` starts the dev server (also runs migrations and setup first); `pnpm run seed` rebuilds the dev dataset. The dev admin user ("Sendou") has id 274 (`ADMIN_ID`)
- `pnpm run replay:brackets` ([scripts/replay-brackets.ts](./scripts/replay-brackets.ts)) replays every finalized tournament of `db-sandbox.sqlite3` through the bracket engine and reports where the replay and the stored data disagree, grouped by class with a verdict each (`scripts/replay-brackets/triage.ts`); `--id=<tournament id>` for one tournament, `--sample=<n>`, `--fresh` to start over. The same rebuild is an invariant of the random sequence suite `app/features/tournament-bracket/core/engine/fuzz.test.ts` (`FUZZ_SEEDS=2000` widens it, `FUZZ_SEED=<seed>` replays one)
- `pnpm run backtest:etas` ([scripts/backtest-etas.ts](./scripts/backtest-etas.ts)) replays finalized online tournaments of `db-sandbox.sqlite3` at points in time and prints how far the online ETA simulation's predictions were from the actual match starts, by how far out they were; `--<constant>=a,b` grids an `OnlineConstants` field to tune it
- `pnpm run dev:tools` talks to a running dev server: `scenario <id> [--param=value]` builds a ready state (e.g. a tournament match to play) and prints a link that logs in as its user, `requests` lists recent requests with their SQL queries, `routine`/`switch` control the server, see [dev-tools.md](./docs/dev/dev-tools.md)

## Typescript

- always use named exports
- Remeda is the utility library of choice, except for `isDeepEqual`, which comes from `~/utils/deep-equal` (Remeda's says any two Temporal objects are equal; enforced by the `no-remeda-is-deep-equal` Biome plugin)
- dates and times are Temporal objects (`Temporal.Instant` for a point in time, `Temporal.PlainDate` for a calendar date), never `Date` (enforced by the `no-date` Biome plugin; a library or browser API that needs one is suppressed with the reason). Common calculations are in `~/utils/dates`
- Temporal objects are compared with `Temporal.Instant.compare(a, b)` and `a.equals(b)`, never `<`, `===` or as a `Map`/`Set` key, which all type check. `Instant.add` takes hours at most: for days and months `timeAgo`/`timeFromNow`, or a `ZonedDateTime` with an explicit zone
- elapsed time is measured with `performance.now()`, not with points in time (except a wait in the browser that can span the device sleeping)
- do not use `forEach`, prefer `for...of`

## Solid

- the UI is Solid 2.0 (`solid-js`, `@solidjs/web`, `@solidjs/router`), which is neither React nor Solid 1.x: read `node_modules/solid-js/CHEATSHEET.md` and `node_modules/solid-js/skills/solid-2.0/SKILL.md` before writing Solid code. The official docs are indexed for LLMs at https://docs.solidjs.com/llms.txt. The rules for this codebase are in [solid.mdx](./docs/site/src/content/docs/dev/solid.mdx)
- a `[CODE]` diagnostic or hydration warning in the console is a bug: fix its cause (`node_modules/solid-js/skills/reactivity-diagnostics/SKILL.md`), never silence it with `untrack`. `pnpm run test:e2e:diagnostics <spec files>` finds the ones the e2e tests reach
- never destructure props: `function C(props: Props)`, read `props.x` where it is used. Defaults where read (`props.size ?? "medium"`), the rest with `omit(props, "class")`
- a component body runs once: no reactive reads at its top (`const label = () => props.a + 1`), and no early returns that depend on props, state or data; use `<Show>`, `<Switch>`/`<Match>` or a ternary in the JSX
- state is `createSignal`, `createStore` (written through its draft) and context (holding accessors or stores, not snapshots). State seeded from a prop and edited locally is `createSeededSignal(() => props.x)` (`~/hooks/seeded-signal`), never `createSignal(() => props.x)`, which drops local writes whenever the prop changes
- avoid effects: derive the value or do the work in the event handler. When one is needed it is `createEffect(compute, apply)` with two functions, or `onSettled(() => { …; return cleanup; })` for setup once mounted. Never write a signal in a component body, a memo or an effect's compute
- `createMemo` only when a derivation is expensive or shared, a plain function otherwise
- lists that can change render with `<For>`; a list rebuilt from fresh objects (a mapped or translated array) needs `<For keyed={(item) => item.id}>`
- an inline conditional passed as a component prop creates a memo on every read when one of its branches is itself dynamic (`team={isAlpha() ? props.alpha : props.bravo}`, a `t()` call or JSX in a branch, `a() && b()`): in hot lists hoist it into a function and pass `team={team()}`. Literal or plain-variable branches (`size={big() ? "lg" : "sm"}`) create none
- read a JSX-valued prop once, through `children(() => props.icon)`
- lazy load a named export with `lazy(() => import("./X"), { export: "X" })`
- JSX uses HTML names: `class` (our own components' props too, never `className`), `for`, `tabindex`, kebab-case `style` keys with units. Conditional classes go in an array or object (`class={[styles.row, active() && styles.active]}`), and `aria-*` values are `"true"`/`"false"` strings
- text inputs listen to `onInput`; an event binding is not reactive, decide inside one handler instead of `onClick={cond() ? a : b}`
- everything renders on the server first: no `window`/`document`/storage at module scope or in a component body, no module-scope signals for request-dependent state. Browser-only values start as the server rendered them and switch once hydrated (`useHydrated`, `useMediaQuery`, `usePersistedState`)
- shared hooks take accessors for arguments that can change (`useThing(() => props.id)`) and return accessors
- links are plain `<a href>` with an absolute path from a URL builder; `rel="external"` forces a document load
- all texts should be provided translations via the `t` function of `useTranslation` (`~/modules/i18n/useTranslation`), called in JSX or a memo
- instead of `&&` operator for conditional rendering, use the ternary operator; enforced by the `no-and-conditional-rendering` Biome plugin
- for localized user-readable time strings use `<LocaleTime />`, `<LocaleTimeRange>` or `useFormatDistanceToNow`, which take Temporal objects only. If needed use `useDateTimeFormat` directly. NEVER use e.g. `toLocaleString` directly as it does not include users' language selection.

## Showing a user

- wrap a user in `<UserCard>` (`~/features/user-card/components/UserCard`, the page asks for the cards it shows with `useUserCards(ids)`) when the viewer is sizing them up: people they might play with or against (SendouQ, lobbies, scrims, LFG, match and tournament rosters), people they judge (plus voting/suggestions, seeding) and pages about people (team members, streams, profile). Give its `<Avatar>` the private note `sentiment` so it shows, and `withStatus` for their live status dot only where the existing usages have it
- link straight to the user page (`<UserLink>` or `userPage()`) when the name is a credit (author, organizer, creator, reporter), part of a record (results tables, leaderboards, season history, audit logs), navigation (own account, sidebar, search) or on admin/dev pages
- `withMutualFriends` only where the existing usages have it

## Forms

- forms are built with the `SendouForm` schema-based system: a valibot schema using field builders from `~/form/fields` generates both the UI and server-side validation, see [forms.mdx](./docs/site/src/content/docs/dev/forms.mdx)
- form label/help translations go in `locales/en/forms.json`
- a form calls a mutation: `<SendouForm schema={xSchema} mutation={mutations.x}>`, defined with `defineFormMutation(schema, handler)` (`~/form/mutation.server`) in the feature's `api/*-mutations.ts`, which parses the values and answers invalid ones with the field errors the form shows, see [forms.mdx](./docs/site/src/content/docs/dev/forms.mdx)
- a write without a form is a `defineMutation`, called with `useMutation(mutations.x)` from a button's `onClick` (`isPending={x.pending()}`) or the `onConfirm` of a `<FormWithConfirm>`
- a resource route's `POST`/`PUT`/`PATCH`/`DELETE` handler is defined with `defineHandler` (`~/modules/resource-routes/resource-route-handler.server`), which parses the params and body; enforced by the `no-raw-handlers` Biome plugin

## Routing

- routing is file based: a file in `app/features/<feature>/routes/` is a route and its name the URL, see "Route files" in [architecture.mdx](./docs/site/src/content/docs/dev/architecture.mdx). `.` separates segments, `$id` is a param, `($id)` an optional one, `_index` the page a layout shows at its own URL, a leading `_` a layout without a segment, `[.]` a dot. `x.$id.tsx` renders inside `x.tsx`; when `x.tsx` is not a layout name it `x_.$id.tsx`. A name ending with `.dev` or starting with `dev.` is left out of production
- a page's file default exports the page (rendering `props.children` where child routes go) and may export `route` (`defineFileRoute("/x/:id", { preload, info })` of `@solidjs/router/fs`, `info` taking `chatRooms`, `customTheme`, `standalone`, `bare`, `showScanner` and `preloadGameNames`), `breadcrumb`, `ErrorBoundary` and `middleware` (server only, also runs for the pages below). What `route` uses is loaded on every page: only queries and search params, never a component
- a page reads its data through `query()` functions of the feature's `api/x-queries.ts`: the `preload` of its `route` export starts them and the component reads them with `createMemo(() => queries.x(props.params.id))`. Writes are the mutations of `api/x-mutations.ts`, each naming the queries it changed in `reload({ revalidate })` or `redirect(url, { revalidate })`
- anyone can call a query or mutation with anything: it checks its arguments and authorizes itself, whatever the page calling it did
- title and preview tags are set with `useMetaTags(() => ({ … }))` (`~/hooks/useMetaTags`) in the page
- a page kept live names its queries with `useLiveQueries([queries.x.key])` (`~/features/chat/chat-hooks`) and subscribes to its topic with `useEventsTopic` (`~/features/events/events-hooks`)
- server code takes `redirect` and the middleware types from `~/utils/http`, never from a router package
- resource routes (modules exporting a handler per HTTP method, `GET`, `POST`…: the public API, `/sse`, auth callbacks…) are `.ts` files of the same `routes/` folders, exporting `middleware` too if they need any (public API routes `publicApiMiddleware`). `resourceRoutesMiddleware` (`app/modules/resource-routes/`) serves them, tests call their handlers with `callHandler` (`~/utils/Test`)
- don't reimplement what Solid's router or server functions provide natively (single-flight mutations, query caching, preloading, revalidation keys), see "Data and mutations" in [solid.mdx](./docs/site/src/content/docs/dev/solid.mdx)

## Search params

- all URL search param handling goes through `app/modules/search-params/`, see [search-params.mdx](./docs/site/src/content/docs/dev/search-params.mdx) for the conventions
- never use raw `useSearchParams` or `searchParams.get()`; declare params once per feature in a `<feature>-search-params.ts` definition (every param has a default, decode never fails). Enforced by the `no-raw-search-params` Biome plugin
- every definition gets a round-trip test via `assertRoundTrips`

## Web storage

- all `localStorage` / `sessionStorage` access goes through `app/modules/persisted-state/`: declare the value once with `PersistedState.define` (or `defineMap` for a keyed family), typically in a `<feature>-persisted.ts` file (a time in its schema is `v.instance(Temporal.Instant)`), and use `usePersistedState` / `PersistedState.read` / `write`. Enforced by the `no-raw-web-storage` Biome plugin
- every definition gets a round-trip test via `assertRoundTrips` from `persisted-state-test-utils.ts`

## Styling

- use CSS modules. Their classes are typed: one that is not in the file fails the type check, one without a use fails knip. Look a class up by a computed name only when its type is a union of existing classes (`styles[props.tone]`), otherwise list them (`[styles.series0, styles.series1]`)
- one file containing JSX should have a matching CSS module file e.g. `Component.tsx` should have a file with the same root name i.e. `Component.module.css`
- prefer using [CSS variables](./app/styles/vars.css) for theming
- for any CSS variable used, make sure it is defined either locally or in the `vars.css` file
- for simple styling, prefer [utility classes](./app/styles/utils.css) over creating a new class
- use CSS nesting with the `&` selector to group related selectors (pseudo-classes, pseudo-elements, child selectors, attribute selectors) under their parent instead of repeating the parent selector
- prefer container queries over media queries
- every CSS module is wrapped in a cascade layer by its path (`vite-css-plugins.ts`): `app/components/elements/**` → `elements`, `app/components/*.module.css` → `components`, everything else → `features`. A higher layer always beats a lower one, so a feature can override a shared component's class no matter what order the chunks load in — never reach for `!important` or a specificity hack to win that fight. Two modules in the *same* layer fall back to load order, so a variant of a component's own class (e.g. a divider row of a table) belongs in that component's module, not the caller's.

## SQL

- database is Sqlite3, driven by Node's built-in `node:sqlite` through a custom Kysely dialect (`app/db/node-sqlite-dialect.ts`)
- database code should only be written in Repository files, see [repositories.mdx](./docs/site/src/content/docs/dev/repositories.mdx) for their conventions
- import `jsonArrayFrom`/`jsonObjectFrom`/`jsonBuildObject` from `~/utils/kysely.server`, never from `kysely/helpers/sqlite` (enforced by the `no-kysely-sqlite-helpers` Biome plugin); JSON columns are registered in `app/db/json-columns.ts`
- migrations are Kysely migrations in `/migrations`, scaffolded with `pnpm run migrate:new "description"` and applied with `pnpm run migrate up`, see [how-to.mdx](./docs/site/src/content/docs/dev/how-to.mdx)
- down migrations are not needed, only up migrations
- if we are working on a branch by default we should add to the migration this branch added instead of creating a brand new one
- `/app/db/tables.ts` contains all tables and columns available, see [database-schemas.mdx](./docs/site/src/content/docs/dev/database-schemas.mdx) for how columns should be typed (booleans, timestamps, JSON, enums, SQLite migration quirks)
- don't wrap queries in `Promise.all`: `node:sqlite` is synchronous, so they can't run in parallel and it only adds noise; await them one after another (enforced by the `no-promise-all-queries` Biome plugin; the other Kysely rules are listed in [repositories.mdx](./docs/site/src/content/docs/dev/repositories.mdx))
- `db.sqlite3` is development database
- `db-test.sqlite3` is the unit test database (blank sans migrations; gitignored and created/migrated automatically when unit tests run)
- `db-sandbox.sqlite3` is a local, disposable copy of production data. Read, write, migrate, run servers against it or delete it freely — it is not connected to production in any way. `pnpm run sandbox:reset` restores it
- `db-snapshot.sqlite3` is the pristine source `db-sandbox.sqlite3` is reset from, never modify it

## Unit testing

- library used for unit testing is Vitest
- Vitest browser mode can be used to write tests for components: `*.browser.test.tsx` files mount with `render(() => <C />, { user, path, wrapper })` (or `renderRoutes` for a route tree) from `~/utils/test-render` and query through the Vitest locators it returns. Reads lag writes, so `flush()` after a synchronous interaction before asserting. A Solid diagnostic printed during a test fails it
- name a test after the behaviour it establishes, with no `"should "` prefix (`test("returns null for an unknown id")`)
- `describe` takes the bare function name, except for files consumed through a `* as Module` import, where it takes `Module.fn` — the way callers write it
- when a test is `input -> expected output` with no setup, make it a `test.each` table rather than a run of near-identical `test` blocks; give every row a short label (`$why`, `%s`) so a failure names the case
- test and dev-seed setup writes go through factories, never raw repository/db calls (enforced by the `no-raw-db-writes-in-tests` and `no-raw-db-writes-in-dev-seed` Biome plugins). Factories are setup only: the operation under test is called through its repository directly, never through a factory
- users come from `UserFactory.pool()` declared at module scope and filled in `beforeEach` — never a module-level `let` reassigned per test. Where positions carry meaning, name them with accessors next to the pool (`const actorId = () => users.id(1)`)
- a test file that needs seconds of real computation is named `*.heavy.test.ts`, which moves it from the unit project to `pnpm run test:heavy`
- fixture builders shared by more than one test file live in a `tests/` folder of the feature they belong to (`app/features/<feature>/**/tests/fixtures.ts`); don't copy a builder into a second file

## i18n

- by default everything should be translated via i18next
- some a11y labels or text that should not normally be encountered by user (example given, error message by server) can be english
- before adding a new translation, check that one doesn't already exist you can reuse (particularly in the common.json)
- add only English translation, other languages fall back to English until translated (never add empty strings); run `pnpm run i18n:sync` after removing or renaming keys
- a namespace only needs naming where it is used e.g. `const { t } = useTranslation(["settings"]);`, its texts are compiled into the page. The exception is the in-game names of "gear" and "game-badges": a page showing them has them preloaded with `info: { preloadGameNames: ["gear"] }` in its `route` export ("weapons" and "game-misc" are always preloaded)
- if changing translation key names make sure to port over any already translated values for non-english languages if the english language is unchanged

## Changelog

- every user facing change needs a changelog entry, added in the same commit as the change itself. One file per change, a commit can add several. Purely internal work (refactors, dependency bumps, dev tooling, tests) gets none
- entries live at `changelog/YYYY-MM-DD-<slug>.md` and are never deleted, they are the update history
- frontmatter is `type` (`feature` or `bug`) and optionally `navItem`, which picks the icon(s) shown next to the entry: one of `NAV_ICONS` (`app/utils/urls.ts`), or a list of them (`navItem: [calendar, scrims]`) when the change spans several pages. Omitted = the sendou.ink logo. Pick the icon of the page or feature the change is about (`medal` for tournaments, `t` for teams, `u` for user pages). A change to a page with no icon of its own is filed under the closest existing one
- the body is either short (a one line headline) or long (headline followed by a markdown bullet list, for a big feature release)
- write them for users and not developers: what changed for them, not how it was implemented
- don't start the headline with the feature's name (`Map planner: …`): the `navItem` icon already says where the change is

```md
---
navItem: plans
type: feature
---
Map planner improvements

- Plans are saved and restored when you come back to the page
- Undo & redo are back, now in the toolbar
```

- on update day these become the image posted on social media, see [how-to.mdx](./docs/site/src/content/docs/dev/how-to.mdx)

## Scanner feature (app/features/scanner)

- computer-vision match-event detection; full docs in `docs/site/src/content/feature-readmes/scanner.mdx` — read it before touching detector/recognition code
- images are plain typed arrays (`core/image.ts`, no OpenCV): image operations reproduce OpenCV's 8-bit output bit for bit, so fixtures and thresholds stay valid — a new one gets a case pinned to OpenCV's output in `tests/image-kernel-cases.ts`
- fixture workflow: every live misread becomes a fixture under `app/features/scanner/tests/fixtures/`; ground-truth labels are hand-corrected by the maintainer and definitive over any matcher output
- test with `pnpm test:heavy`; accuracy report with `pnpm scanner:report`; atlas regen commands and the assets-repo/CDN flow are in the README
- events, snap tables, and fixtures speak sendou ids (`ModeShort`/`StageId`/weapon ids/`Ability`) — never reintroduce English game-name literals outside the generated localized snap tables
