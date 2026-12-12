# Accepted parity differences

What `parity.ts` over `urls.txt` (viewers `anon,admin,user:2` plus the participants listed in the file, viewports
`desktop,mobile`) still reports, or normalizes away, with the reason each one is not a migration bug.

## Normalized away by `parity.ts`

- Framework attributes (`_hk`, `data-hk`, React/Solid internals) → markers of the framework, not the page.
- Solid router link state and options on anchors (`data-active`, `aria-current="page"`, `noscroll`, `replace`, `state`, `preload`) → router bookkeeping; its styling still shows in the pixels. `aria-current="false"` (how `ListLink` opts out of the router's) counts as none.
- `xmlns` on `<svg>` → an svg Solid creates on the client is namespaced without the attribute.
- Scripts, styles, stylesheet/module preloads, React's `/locales/` fetch preloads and image preload hints, dev overlays → bundling detail; the Solid client has its translations compiled in.
- Generated ids (React `useId`, Solid `createUniqueId`, dnd-kit `DndDescribedBy-N`/`DndLiveRegion-N`) and the attributes referring to them → mapped to stable tokens by first appearance; both builds number them differently.
- Form controls compared by live value/checked state, an empty `value=""` on inputs dropped → React writes them as attributes on the client, Solid sets properties.
- Style declarations sorted, numbers of 3+ decimals rounded to 2, a `0ms` transition duration dropped, hex colors as `rgb()` → serialization of the same style (a style the CSSOM wrote vs. one the server wrote as an attribute).
- Comments removed and adjacent text nodes merged → React splits interpolated text into several text nodes.
- Class tokens sorted → order of the same classes.
- Hashed asset file names, `?t=` HMR stamps, `blob:` object URLs → per build / per document.
- Body-level hidden `FormWithConfirm` forms sorted by action and fields → portal mount order differs, same forms.
- Head `<meta>` tags sorted → after a client navigation each router appends the page's metas in its own order.

## Reported but accepted

- Animated badge GIFs (`/badges/*`, user pages with badges, `/calendar/2` badge prizes) → pixel-only; screenshot catches a different frame.
- 3D trophy renderer (`/trophies/*`, user trophy showcase) → WebGL canvas pixel noise and canvas→snapshot swap timing.
- 3D trophy previews in `/trophies/new`'s closed picker (React still `aria-busy`) → offscreen renders finish at different times.
- `/plans/map-gallery` → its 182 canvases draw progressively (the counter differs at capture) and each plan link encodes randomly generated element ids.
- `/plus/voting` → the candidates are shuffled and the tip picked at random per load.
- `/admin/changelog-image` → shows the current time.
- `/q`, `/q/looking`, `/q/preparing`, `/q/ready` timezone clocks (`<time datetime>` seconds) → render the current time; the two loads are seconds apart.
- Elapsed/countdown durations (`datetime="PT0H…M"`, Next LAN countdown) → minute boundary between the two loads.
- Footer patrons marquee (still its placeholder on one side) and mobile header slide (`translateY`) → animation position at screenshot time.
- `/org/leagues-under-the-ink` tabs `class="… undefined"` → bug in the React original (a missing class name stringified); Solid is clean.
- `autofocus=""` on a dialog's initial focus sink (Solid) → Solid declares the initial focus, React focuses in JS; same focus.
- `style="display:none !important"` on a hidden tab panel's portaled form (React) → React `<Activity>` hiding; Solid unmounts it.
- Broadcast channel OBS connection status → depends on a real OBS websocket on port 4455 at load time.
- `/comp-analyzer/all-ranges` one bar at `57.21%` vs `57.22%` → the CSSOM stores the computed `57.215%` as a float, the server writes the exact value; rounding lands on both sides of the boundary.
- `/bracket-test` → 500 in both builds (`matchExitDestinations is not a function`, shared code), the same error page.

## Open (not accepted, real differences)

- `/u/no-such-user-anywhere` (a middleware 404 before any loader, `beforeLoaders`) → the Solid document does not hydrate: hydration key misses from `PWALinks` on (client one id ahead of the server inside `Document`'s head, around `ThemeHead`), then `REACTIVITY_HALTED`.
- `/to/21/admin/staff`, `/to/21/admin/brackets` (client redirect to the loader-only `/to/21`, whose loader read redirects to `/to/21/info`) → same page as React, but the redirected `_server/data/load-…` response's body is never read, so the request never finishes and `networkidle` never comes.
