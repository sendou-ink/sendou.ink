# Porting a React file to Solid 2.0 (sendou.ink migration)

The app is being moved from React 19 + React Router 8 to Solid 2.0 + `@solidjs/router` 2. Both builds run
from the same tree: a Solid twin `X.solid.tsx` sits next to the React `X.tsx`, and the Solid build
(`vite.solid.config.ts`, `tsconfig.solid.json`) resolves `.solid.*` first. **Never edit the React original**,
never edit a `.module.css` (twins share it), never fork constants/types/core modules: import them.

Read first, they are short and authoritative for Solid 2.0 (it is NOT Solid 1.x and NOT React):
- `node_modules/solid-js/CHEATSHEET.md` (whole file, especially "What changed from 1.x")
- `node_modules/solid-js/skills/solid-2.0/SKILL.md`

## The goal: identical DOM

The Solid page must render the **same DOM** as the React page: same elements, nesting, attributes and
values, classes (same order where practical), `data-testid`s, ARIA, text. E2E tests and a DOM/screenshot
parity sweep compare the two builds. When in doubt, reproduce what React would output.

DOM differences to handle by hand:
- **Booleans in `aria-*` / `data-*`**: React renders `aria-expanded={false}` as `aria-expanded="false"`;
  Solid removes an attribute whose value is `false` and renders `true` as an empty attribute. Write
  `aria-expanded={open() ? "true" : "false"}` wherever React received a boolean (`aria-*` types only take `"true"`/`"false"`; `String()` is fine for `data-*`).
  `undefined`/`null` drop the attribute in both. Real boolean HTML attributes (`disabled`, `hidden`,
  `checked`, `required`, `readonly`, `open`, `multiple`, `selected`) pass booleans as before.
- **Attribute names are lowercase HTML names**: `class`, `for`, `tabindex`, `autocomplete`, `autofocus`,
  `readonly`, `maxlength`, `minlength`, `spellcheck`, `inputmode`, `enterkeyhint`, `colspan`, `rowspan`,
  `crossorigin`, `srcset`, `fetchpriority`, `referrerpolicy`, `popovertarget`, `popovertargetaction`,
  `commandfor`, `command`, `datetime`, `contenteditable`, `draggable`… SVG: `stroke-width`,
  `stroke-linecap`, `stroke-linejoin`, `fill-rule`, `clip-rule`, `clip-path`, `stop-color`, `text-anchor`,
  `dominant-baseline`, `font-size`, `xlink:href`… (`viewBox` keeps its case).
- **`style`**: kebab-case keys and explicit units: `style={{ "background-color": c, width: "10px" }}`.
  React appended `px` to plain numbers except unitless properties (`opacity`, `z-index`, `flex`,
  `flex-grow`, `line-height`, `font-weight`, `order`…). CSS custom properties (`"--x": v`) are unchanged.
- **`dangerouslySetInnerHTML={{ __html: x }}`** → `innerHTML={x}`.
- **Form controls**: React SSR writes `value`/`defaultValue` as the `value` attribute, `checked`/
  `defaultChecked` as `checked`, a `<select value>` as `selected` on the matching `<option>`, and a
  `<textarea value>` as its text. Make sure the Solid output matches (e.g. put `selected` on the option
  yourself when porting a controlled select).
- `useId()` → `createUniqueId()` (ids differ in format, that is accepted).
- No `key`. Lists that can change are `<For each={…}>`; constant arrays may keep `.map`.
- React Router's `<Link to>` / `<NavLink>` render a plain `<a href>`: write `<a href={…}>`. A relative
  `to` must become an absolute `href` (React resolved it against the route). `reloadDocument` →
  `rel="external"`. `prefetch` props are dropped (the router preloads on intent for every link);
  `prefetch="none"` → the attribute `preload="false"` (a DOM difference the parity sweep accepts). `state` → `state` on
  `navigate()`; on a link, drop it unless the target reads it (then ask in your report).
  `NavLink`'s `aria-current="page"`/active class: the Solid router sets `aria-current="page"` on
  matching anchors itself; reproduce any active *class* with `useLocation()`.

## Mechanics

- `className` → `class` everywhere, **including our own components' props**: every component that
  took `className` now takes `class` (type `string | undefined`).
- Drop `clsx`: Solid's `class` takes arrays and objects itself (`JSX.ClassValue`), so
  `clsx(styles.a, cond && styles.b, { [styles.c]: flag })` → `class={[styles.a, cond() && styles.b, { [styles.c]: flag() }]}`.
  A component prop typed `string` (`popoverClassName`, …) gets a plain string or template literal. One catch:
  when every entry is falsy, the server renders `class=""` but the client none, so give such an element a
  base class.
- `htmlFor` → `for`; `onDoubleClick` → `onDblClick`; `ref={useRef}` → `let el!: HTMLDivElement` +
  `ref={el}` or `ref={(el) => …}`; `forwardRef` → a `ref` prop typed `(el: T) => void` or the element type.
- `<Ctx.Provider value={v}>` → `<Ctx value={v}>`; `createContext<T>()` without a default throws when no
  provider is mounted: use `createContext<T | null>(null)` when optional.
- `React.lazy` → `lazy` (for a named export use `lazy(() => import(…), { export: "Name" })`: the
  `.then((m) => ({ default: m.Name }))` form breaks hydration of a server-rendered lazy component); `<Suspense>` → `<Loading>`; `react-error-boundary` → `<Errored>`;
  `createPortal(x, el)` → `<Portal mount={el}>` — `Portal` throws on the server, render it only after
  hydration (`<Show when={hydrated()}>`) or from client-only state.
- `memo`, `useMemo`, `useCallback` disappear (`createMemo` only when a derivation is expensive or shared).
- Event handlers get native events (`e.currentTarget`, no `e.nativeEvent`). React's `onFocus`/`onBlur`
  bubble, Solid's don't: on a container use `onFocusIn`/`onFocusOut`. React `onChange` on a text
  input/textarea is `onInput`; checkboxes, radios and selects keep `onChange`. An event handler binding is
  not reactive: `onClick={cond() ? a : b}` is bound once, decide inside one handler instead.
- Types: `import type { JSX } from "@solidjs/web"` (`JSX.Element`, `JSX.HTMLAttributes<HTMLDivElement>`,
  `JSX.CSSProperties`). `ParentProps`, `Component`, `ParentComponent`, `Accessor` from `solid-js`.

## Reactivity (the part that needs thought, every file)

- **Never destructure props.** `function C(props: Props)`, read `props.x` where used. Defaults:
  `props.size ?? "medium"` where read; rest: `const rest = omit(props, "class", "children")`. Avoid
  `merge({ size: "medium" }, props)` for defaults: a caller passing `size={undefined}` overrides the default
  there, while React's default parameters applied it.
- **A component body runs once.** No reactive reads at its top: `const x = props.a + 1` becomes
  `const x = () => props.a + 1`. Read accessors/props/stores in JSX, memos, effect computes or handlers.
- **Early returns that depend on props/state/data become `<Show>`/`<Switch>`/ternaries in JSX.**
- `useState` → `createSignal` (setter with a function value: `set(() => fn)`); object state →
  `createStore` with draft setters; "state initialised from a prop" (`useState(props.x)`) → `createSeededSignal(() => props.x)`
  (`~/hooks/seeded-signal.solid`). NOT `createSignal(() => props.x)`: that is a derived signal that
  recomputes and drops local writes whenever `props.x` changes (e.g. after a revalidation). Use the
  derived form only where React reset the state on purpose (a `key`, or an effect syncing it).
- `useEffect(fn, [])` (mount) → `onSettled(() => { …; return cleanup })`. Effects with deps →
  `createEffect(() => deps, (value) => { …; return cleanup })` (two functions!). Most effects that only
  sync derived state should become memos/derivations. Never write signals in a component body or a
  memo/compute; writes go in handlers, `onSettled`, or an effect's second function.
- `useLayoutEffect` → `onSettled`, or a `ref` callback for DOM wiring.
- `useSyncExternalStore(subscribe, getClient, getServer)` → a signal initialised with the server value
  when `isServer || isHydrating()` (from `@solidjs/web` / `solid-js`) and the client value otherwise,
  synced and subscribed in `onSettled`. The server and hydration render must match React's server output.
- `useRef` for mutable instance values → a plain `let`.
- Never `untrack` to silence a warning.
- **No module-scope signals/stores for request-dependent state** (the server renders many requests in one
  process). No `window`/`document`/storage at module scope or in component bodies.
- Client-only data fetching (`swr`, fetch in `useEffect`) → a signal filled from `onSettled`, so the
  server renders the same "loading/empty" state React's server did.
- **Read a JSX-valued prop once.** Every read of `props.icon` (or a getter returning JSX) creates new
  elements; `props.icon ? <span>{props.icon}</span> : null` makes an orphan that steals a hydration key
  ("Hydration key miss" in the console, the server node never wired up). Resolve it once:
  `const icon = children(() => props.icon)`, then `icon() ? <span>{icon()}</span> : null`. Same for
  `typeof props.children === "function"` checks, and for content created eagerly but shown only later.
- A conditional (`a ? b : c`, `a && b`) written inline as a component prop compiles to a getter that creates a
  memo on **every read**, under whichever owner reads it. When server and client read it in different places (a
  provider prop read by a child's attribute), the extra memo shifts hydration ids ("Hydration key miss"). Hoist it
  into a plain function (`const theme = () => …`) and pass `theme={theme()}`.
- Don't read `useParams()`/`location.query` keys lazily in shared code: each first read creates a
  router memo that shifts hydration ids. Take params from `useRouteMatches()` or the page's loader input.
- Lists rebuilt from fresh objects (`items.map(...)`, translated option lists) need `<For keyed={(item) =>
  item.id}>`, otherwise every row is recreated when translations load after hydration.

## API conventions for twins (so twins written in parallel fit together)

**Hooks** (any `useX` you port): reactive results become accessors with the same names.
- A hook that returned one value returns an `Accessor` of it: `useUser()` → `Accessor<LoggedInUser | undefined>`
  (call as `user()?.id`), `useHydrated()` → `Accessor<boolean>`, `useMediaQuery(q)` → `Accessor<boolean>`.
- A hook that returned an object returns an object with the **same field names**: values that can change
  become accessors (`currentPage: () => number`), functions stay functions. Document it in the JSDoc.
- A hook that returned a tuple `[value, setter]` returns `[Accessor<value>, setter]`.
- Hooks take accessors for arguments that can change: `useThing(() => props.id)`. Constant arguments
  (a definition object, a string literal) stay plain.
- Context hooks follow the same rules.

**Components** keep their names, exports and props (with `className` → `class`). Render-prop children
stay functions. `children` is `JSX.Element`.

Ready-made pieces (import these, do not re-create):

| React | Solid |
| --- | --- |
| `react-i18next` `useTranslation(ns)` | `import { useTranslation } from "~/modules/i18n/useTranslation"` → `{ t, i18n }`; call `t(...)` in JSX/memos. `<Trans>`: same module, `components` is an array of `(text) => JSX`. |
| `lucide-react` icons | `import { ChevronDown, … } from "~/components/icons/lucide"` (same names; `type LucideIcon` too). If an icon is missing run `node scripts/migration/generate-solid-icons.ts`. |
| an icon passed to a button (`cloneElement` adding classes) | `IconClassContext` / `useIconClass()` from `~/components/icons/Icon.solid`: the button renders `<IconClassContext value={cls}>{props.icon}</IconClassContext>`; non-Lucide icon components read `useIconClass()` and merge it into their class. |
| `useLoaderData<typeof loader>()` | `import { useLoaderData } from "~/glue/matches"` → a read-only store of the route's loader data. Never destructure. |
| `useRouteLoaderData("root")` / root data | `useRouteLoaderData<RootLoaderData>("root")` from `~/glue/matches` (proxy store) |
| `useMatches()` | `useMatches()` from `~/glue/matches` → `Accessor<Match[]>`; `Match` has `id, pathname, params, handle, data, loaderData`. Root first. |
| `useFetcher()` / `useFetcher({ key })` | `useFetcher<T>({ key? })` from `~/glue/fetcher` → `{ state(), data(), submit(payload, { action?, method?, encType? }), load(href) }`; `key` (a string or an accessor) shares state and data between fetchers as in React Router. `<fetcher.Form method="post">` → `<form method="post" onSubmit={(e) => { e.preventDefault(); void fetcher.submit(e.currentTarget, …) }}>`. |
| `useNavigate`, `useLocation`, `useParams`, `useSearchParams` | `@solidjs/router` (location fields are reactive getters: read `location.pathname` in JSX/memos). `navigate(to, { replace, scroll: false /* preventScrollReset */, state })`. |
| `useNavigation().state !== "idle"` | `useIsRouting()()` from `@solidjs/router` |
| `useRevalidator().revalidate()` | `revalidate()` from `@solidjs/router` |
| `useBlocker` | `useBeforeLeave` from `@solidjs/router` |
| search params module hooks | `~/modules/search-params/hooks` twin is done: `useSearchParamsTyped(def)` → `[Accessor<values>, set]`, `useSearchParam(def, key)` → `[Accessor<value>, set]` |
| persisted state hooks | `~/modules/persisted-state/hooks` twin is done: `usePersistedState(def)` → `[Accessor<T>, set]`, `usePersistedMapState(def)` → `Accessor<Record<string, T>>` |
| `useHydrated`, `useMediaQuery`, `useDebounce(fn, ms, deps)` | done in `~/hooks/*` (`useDebounce(fn, ms, () => deps)`) |
| `useLatestRef`, `useIsomorphicLayoutEffect` | not needed in Solid; drop them |

Imports keep the same specifiers as the React file (`~/components/elements/Button`): the Solid build
resolves the twin. Type-only imports from `react-router` (`MetaFunction` etc.) are fine; nothing else from
`react`, `react-dom`, `react-router`, `react-i18next`, `lucide-react`, `swr` may be imported.

Route modules (`routes/X.solid.tsx`) export the default component (taking `props.children` where the React
one rendered `<Outlet />`), `handle` and `meta` (copied from the React route, unchanged logic). They do not
export `loader`/`action`/`shouldRevalidate` (the generated `X.remote.ts` reaches the loader).

## Repo rules that still apply

`AGENTS.md`: named exports, Remeda, `for…of` not `forEach`, no `&&` in JSX conditionals (ternaries), all
texts via `t`, `<LocaleTime>` for times, terse comments, curly braces on multi-line `if`. Keep the React
file's JSDoc/comments on the twin's exports.

## Keeping twins in step

Every twin's first line names its React original and the git blob id of the version it ports:
`// twin-of: Message.tsx@3f2a91c0b2e4`. `pnpm run migration:twins` (part of `checks`) fails when an
original changed since, printing the `git diff` to port; after porting it, restamp with
`pnpm run migration:twins --update <twin or original>`. A new twin gets its header from
`pnpm run migration:twins --add-missing`. Before merging main, `pnpm run migration:twins --ref=origin/main`
lists the originals main changed since the merge base.

## Checking your work

- `node scripts/migration/typecheck-solid.ts` type checks the Solid build (it reports only Solid-owned
  files). Errors in your files caused by an import whose twin another agent is still writing (a React
  component used as a Solid JSX component, a hook returning a non-accessor) are expected until they land:
  write your code against the conventions above and say so in your report.
- `npx biome format --write <your files>` (do not run repo-wide fixers).
- Re-read every ported file once against "Reactivity" above before reporting.

## Porting a feature: the workflow

Several agents port features at the same time in the same working tree. Stay inside your file list (your
feature folder, plus anything the coordinator named), never edit a React original or a `.module.css`, and
**do not commit, do not run `pnpm run checks`, `biome:fix` or e2e**: the coordinator does those.

1. Port the component and hook twins, then the route twins (`routes/X.solid.tsx`: default component,
   `handle`, `meta`). Then `pnpm run migration:routes` (regenerates `app/routes.solid.ts` and the route's
   `X.remote.ts`; safe to rerun) and `pnpm run migration:twins --add-missing` (headers).
2. Port the browser tests: `X.browser.test.tsx` → `X.browser.test.solid.tsx`, same test names. `render`
   comes from `~/utils/test-render.solid` and takes a function: `await render(() => <C />, { loaderData,
   user, path, rootData, wrapper })`; it returns Vitest locators like `vitest-browser-react` did. Solid
   diagnostics printed during a test fail it. A React test that needed `createMemoryRouter` just passes
   `path`/`loaderData`. Run them with `pnpm run test:browser:solid <files>` and the React originals with
   `pnpm run test:browser <files>`.
3. `node scripts/migration/typecheck-solid.ts` (filter the output to your files; errors in files another
   agent owns are theirs) and `npx biome check --write <your files>` (fix what it reports).
4. Run your own Solid dev server and check every route of the feature, logged out and as admin, desktop
   and mobile, with zero problems:
   ```sh
   # pick a slot number nobody else uses (the coordinator gives you one)
   VITE_CACHE_DIR=node_modules/.vite-solid-<slot> SOLID_PORT=53<slot>0 pnpm run dev:solid   # background
   node scripts/migration/diagnostics.ts --base=http://localhost:53<slot>0 /url1 /url2 …
   ```
   It fails on any `[CODE]` diagnostic, hydration message, console error or page error. Restart the dev
   server after creating a new twin file (Vite caches resolutions). Use real URLs from the dev database
   (`db.sqlite3`; `sqlite3 db.sqlite3 "select …"` to find ids). Also click through the main interactions
   (forms, tabs, dialogs, menus) with a small Playwright script under `scripts/migration/zz-*.tmp.ts` (delete
   it after) and look at the console while doing so.
5. Parity against React: start a React dev server too and run the parity sweep for the feature's URLs:
   ```sh
   VITE_CACHE_DIR=node_modules/.vite-react-<slot> PORT=53<slot>1 npx react-router dev --host   # background
   node scripts/migration/parity.ts --react=http://localhost:53<slot>1 --solid=http://localhost:53<slot>0 \
     --viewers=anon,admin --viewports=desktop,mobile --out=parity-output-<slot> /url1 …
   ```
   Fix every DOM difference that is not one of the accepted ones listed in the plan (router link state,
   generated ids). Pixel differences from data that changes between loads (times, random order) are fine
   when the DOM matches; say so in your report. Stop both servers (by their process id) when done and
   delete `parity-output-<slot>`.
6. Report: the files ported, the URLs checked, anything you could not port identically and why, and any
   shared twin (outside your folder) you believe is wrong, with the evidence.

- Elements created by JSX are cloned from a template's inert document. Moving a live media element
  (`<video>`, `<audio>`) into one adopts it into that document and resets it (readyState 0,
  currentTime 0). A holder that live media is moved into must be made with `document.createElement`.
