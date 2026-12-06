# Code Review

_epic/rebuild-the-map-planner-on-konva-without-tldraw — 2026-12-06_

Reviewed against the merge base with `main` (`06f0a8409`): 20 commits, about 35 700 changed lines of code and tests outside the generated map data and images.

**13 issues left for you** (2 warnings that affect users, 3 release tasks, 8 lower). Another 12 were fixed in the working tree, listed at the end.

## 1. [bug] Public notes are shown to nobody but their author

`app/features/map-notes/MapNoteRepository.server.ts:131` — warning

`visibleTo` matches the viewer's own notes and `TEAM` notes of the viewer's teams. There is no branch for `PUBLIC`, so `findAllVisibleByStageId` and `existsVisibleByStageId` never return a public note to anyone else. The planner offers "Public" / "Public (supporters only)", the list shows a globe badge for it, the admin page grants the role and the changelog says "Supporters can also make public notes".

**Suggestion**: decide where public notes are meant to be seen. If on the match page Notes tab, add the `PUBLIC` branch to `visibleTo` and rethink the 30 note listing cap, since public notes would crowd out the viewer's own. If on a browse page that isn't built yet, take the option, the role and the changelog line out until it is.

## 2. [bug] Opening a link replaces the autosaved plan for good

`app/features/map-planner/components/MapPlanner.tsx:363` — warning

`openPlan` applies the linked plan over the restored autosave as an undoable step, and `startAutosave` (line 405) saves at once. The plan the user was working on is then only in the undo stack of that page view. This happens for a share link, for "Open in planner" on a note and for a bare `?stage=&mode=` link, which replaces a multi tab plan with one empty tab.

**Suggestion**: keep the replaced plan somewhere it survives a reload, for example a second persisted key restored by a "Bring back my plan" toast action, or ask before replacing a plan that has anything on it.

## 3. [release] Changelog entries hold placeholders, and the planner itself has none

`changelog/2026-12-04-map-planner-notes.md:5`, `changelog/2026-12-06-map-planner-special-reach.md:5` — warning

`XXX: write this better` and `XXX: merge` are the first body lines, so they would be the headlines on the update image. They also fail `pnpm run checks`: `entries.server.test.ts` rejects the notes entry with "more than one headline paragraph" (4 tests, the only failures of the run, with or without this pass's changes). No entry announces the new planner, its tabs, ink, objectives or labels. The notes entry reads "in the new map planner", which only makes sense next to such an entry.

**Suggestion**: write the launch entry, fold the special reach and Rainmaker carry entries into it if they ship together, and reword the notes entry.

## 4. [release] Open XXX tasks that gate the release

- `app/features/map-planner/plans-urls.ts:20`: cutouts are served from `public/` without a content hash. The same holds for the ink masks, Rainmaker counts and zone hatchings next to them (25 MB in the repo together), which the XXX does not mention.
- `app/features/map-planner/canvas/TokenLook.ts`: `rainmaker.avif` is to move to the assets repo.
- `app/features/map-planner/core/PlanCallouts.ts`: the callouts credit's name and link are unconfirmed.
- `app/features/map-planner/routes/plans.next.tsx:11` and `:26`, `plans-urls.ts:7`, `plans-search-params.ts:39`, `app/components/layout/TopNavMenus.tsx:34`: the swap to `/plans`, the `plans.json` namespace and the removal of the tldraw planner. Until the swap, merging puts "Planner (new)" in the nav for everyone.
- `app/features/map-planner/core/PlanDocument.ts`: team colours from the game's ink pairs.
- `app/features/map-planner/canvas/PlanCanvas.ts:162`: objectives don't fade or glide on a tab switch like zones and tokens do.

## 5. [test-coverage] No e2e covers the new planner or the Notes tab

`e2e/map-tools.spec.ts` — warning

The spec and `e2e/pages/plans/map-planner-page.ts` drive the tldraw planner only. `/plans/next` and the Notes tab of the SendouQ and tournament match pages are covered by unit and browser tests, not end to end. The existing spec breaks on the day `/plans` is swapped.

**Suggestion**: one spec that picks a stage, places a weapon, reloads to see the autosave restored and round trips a plan file; one that saves a note and finds it on a match page of that stage.

## 6. [bug] Admin account migrate deletes the migrated account's map notes

`app/features/admin/AdminRepository.server.ts:81` — info

`mergeAccountRows` does not move `MapNote` rows, and `MapNote.authorId` cascades on the user delete that follows. Builds are dropped the same way on purpose, private user notes are moved, so either may be what you want.

**Suggestion**: `update MapNote set authorId = oldUserId where authorId = newUserId` in `mergeAccountRows` if they should be kept.

## 7. [polish] The map image failing to load is silent and never retried

`app/features/map-planner/canvas/PlanCanvas.ts:281` — info

A cutout that fails to load leaves the previous map's image (or a blank board) under the new map's objectives, with no message. `wantedMap` is already set, so nothing loads it again until the map changes.

**Suggestion**: on a failed image, clear `wantedMap` and show an error toast.

## 8. [polish] The cursor stays "grab" after a hovered token or marker is removed with a key

`app/features/map-planner/canvas/MarkerLayer.ts:127`, `TokenLayer.ts:117`, `AimLayer.ts:71` — info

Konva fires no `mouseleave` on a destroyed node. Removing the player or marker under the pointer with Delete, or undoing its placement, leaves the canvas cursor as "grab" until another piece is hovered.

**Suggestion**: reset the container cursor when a node is destroyed in `render`.

## 9. [dead code] `MarkLayer.setKindShown` is only called from its test

`app/features/map-planner/canvas/MarkLayer.ts:218` — info

Nothing in `PlanCanvas` or the components can hide a kind of mark, so `hiddenKinds` is always empty in the app.

**Suggestion**: wire it to a toggle or delete it with its test.

## 10. [abstraction] Helpers written several times over

- Image loading as a promise: `PlanCanvas.ts:770`, `ObjectivePiece.ts:83`, `MarkLayer.ts:101`, `ZoneLayer.ts` (`loaded`), `RainmakerCountLayer.ts` (`loadCountImage`). They differ in resolving `null` or nothing and in `crossOrigin`.
- Distance between two points: one private `distance` in `PlanCanvas.ts`, about 20 inline `Math.hypot(a[0] - b[0], a[1] - b[1])` across the canvas layers, `MapContours`, `MapMarks`, `PlanInk` and `PlanReach`. `PlanGeometry` is the natural home.
- Clamping a point to the map: `clampedToMap` in `PlanCommands.ts` and `onMap` in `DrawingTools.ts` are the same function.
- `SNAP_DISTANCE = 9` in both `TowerLayer.ts` and `RainmakerLayer.ts`; `#rrggbb` parsing in `Color.ts`, `DrawingLook.ts` and `MapMarks.ts`.
- `WeaponPicker.tsx:57` hand builds the search field that `app/components/Input.tsx` renders with `icon` and `type="search"`, and holds the third copy of the group and filter weapon categories pipeline (`WeaponGrid.tsx`, `WeaponSelect.tsx`).
- `to.$id.matches.$mid.server.ts:149` repeats the current map expression of `match-page-context.tsx:83`.

## 11. [conventions] Comment volume

Many JSDoc blocks across the branch are several lines of rationale (for example `useFullScreen`, `usePlanFileActions`, `openPlan`, `SlotBar`, most canvas module headers), against your one line, no rationale preference. Not touched: which rationale is worth keeping is yours to judge.

## 12. [conventions] The stage picker's pressed segment looks unlike the other pressed states

`app/features/map-planner/components/StagePicker.module.css:81` — info

The mode and tide segments use `--color-bg` with a `--color-border-high` ring. The stage tile in the same file, the tool sidebar and the action bar toggles use `--color-bg-accent-subtle` with `--color-fg-accent`.

## 13. [test-coverage] Exported core functions without a direct unit test

`PlanDocument` (`teamOfSlot`, `rainmakerCarrier`, `emptyObjective`), `PlanTools` (`nextInk`, `shownStyle`, `applyStyle`), `PlanSelection`, `PlanTabs` (`single`, `tabOf`, `targetOf`), `PlanMap` (`keyOfPlan`, `boundsOfPlan`), `PlanGeometry` (`boxFromCorners`, `translated`, `anchorsOf`, `boxOutline`), `PlanKit` (`subOf`, `specialOf`), `PlanOperation.targetOf` — info. Most are exercised through other modules' tests.

## Suggestions

- `locales/en/common.json` `mapNotes.description`: "You'll find it on the match page when a stage of it is played, in any mode." → "You'll find it in the Notes tab of a match page when one of its stages is played, in any mode."
- `plans.actionLabel.rainmakerCount`: "RM count" → "Rainmaker count" if it fits the bar.
- `plans.tabs.add`: "New tab, a copy of this one" reads the same as "Duplicate tab" in the tab menu; one wording for both.
- `plans.tabs.full`: "A plan has at most {{max}} tabs" → "A plan can have up to {{max}} tabs".
- `changelog/2026-12-06-comp-analyzer-thrown-special-range.md`: "Trizooka's range and Booyah Bomb, …" → "The ranges of Trizooka, Booyah Bomb, Ultra Stamp, Triple Inkstrike and Super Chump in the composition analyzer now match the game".
- `PlanCanvas.ts`: about 17 listeners are removed one by one in `destroy()`; one `AbortController` signal would replace the bookkeeping.
- `PlanEncoding.test.ts`: the "nine tabs" row would sit on the boundary as "seven tabs" now that `MAX_TABS` is 6.

## Fixed in the working tree

1. **Crash from a link, file or note with a layout variant its stage doesn't have** (`PlanEncoding.ts`): the decoder accepted e.g. `lowTide` on any stage and `PlanMap.boundsOf` then threw. The decoder now rejects it and the encoder leaves it out. Test row added.
2. **Japanese, Chinese and Korean input**: the Enter that confirms an IME composition saved the text label, tab name or player label mid word, and Escape threw the edit away (`TextEditor.ts`, `TabBar.tsx`, `SlotBar.tsx`). Shared `isComposing` in `plans-utils.ts`, with a test.
3. **A plan file that can't be read** gave an unhandled rejection and no message (`ActionBar.tsx`); it now shows the "not a plan" toast.
4. **A failed clipboard write** on "Copy link" showed nothing; it now shows an error toast.
5. 37 module headers in `core/`, `canvas/` and `plans-map-files.server.ts` turned from `//` blocks into the JSDoc block the module rule asks for.
6. The stale `knip.ts` ignore of the planner core removed: `Owner` deleted, three patch types un-exported, `PLAN_FORMAT_VERSION` tagged `@internal`.
7. Braces added to 13 multi-line `if`/`else` statements.
8. Stale "a ninth tab" comment in `PlanTabs.ts`; a JSDoc line parted from its declaration by an XXX in `PlanCanvas.ts`.
9. `R.isEmpty` and `toReversed()` in place of the hand written forms (`PlanCommands.ts`, `MapMarks.ts`, `MapTower.ts`).
10. `999px` → `var(--radius-full)` (7 places) and `0.6rem` → `var(--font-3xs)` in the planner's CSS modules.
11. Three keys used only as `aria-label` (`plans.tabs.menu`, `plans.menu.drawings`, `plans.tabs.title`) hardcoded in English and removed from `locales/en/common.json`.
12. Two comma splices in toasts and "team A, team B" → "Team A, Team B" in the hotkey sheet.

## Checked and dismissed

- `Hotkeys.isMac` reported as unused: `ToolSidebar.tsx` uses it.
- A full scan of `MapNote` in the visibility queries: only on the 10 row dev database. With 50 000 rows the plan is a multi-index OR over `map_note_author_id` and `map_note_team_id`, then the unique `(noteId, position)` index for the tab check.
- The dev-only map tool routes: registered only under `NODE_ENV === "development"` and guarded by `requireDevTools`.

## Gap report: tldraw planner (`/plans`) vs the new planner (`/plans/next`)

What the old planner does that the new one does not, most felt first.

| # | Old planner | New planner | Note |
|---|---|---|---|
| 1 | Any number of weapon, sub, special and mode icons dragged anywhere | 8 player slots (4v4), plus each player's thrown sub and placed special | A ninth weapon or an icon without an owner has no place |
| 2 | Scanner coach view "open in planner": the video frame as background with both teams' weapons (`PlanImport.openInNewTab`, `CoachView.tsx:743`) | No image background and no import | Still points at the tldraw planner, so it breaks when tldraw is removed |
| 3 | Overhead (`OVER`) background next to the minimap one | Minimap cutout only | |
| 4 | Paste, drop or upload any image | None | |
| 5 | Copy, paste, duplicate, rotate, group, lock, flip, align (tldraw's shortcuts) | Move, resize, restyle, reorder, delete, select all | |
| 6 | tldraw's toolbar: sticky note, highlighter, laser, frame, a dozen shapes | Pen, eraser, arrow, line, text, rectangle, ellipse | |
| 7 | tldraw's style panel: its full palette, 4 sizes, fill, dash, opacity, fonts | 6 colours, 3 sizes | |
| 8 | One "Ranges" toggle for everything on the canvas | "Show radius" per player | |
| 9 | Opens `.tldr` files; its autosave lives in IndexedDB (`map-planner`) | Refuses `.tldr` with a message; reads only its own autosave | A plan in progress in the old planner is gone after the swap |
| 10 | tldraw's own UI is translated | About 110 new strings, English only until translated | |
| 11 | Stage, mode and style kept in the URL as the map changes | "Copy link" carries the whole plan; the URL is cleared after opening | Deliberate |
| 12 | Top and weapon panels collapse | Full screen | Deliberate |
| 13 | `e2e/map-tools.spec.ts` | No e2e | See finding 5 |

What only the new planner has: players with status, labels and kits, special reach and aim, map control ink, the mode objectives (zones, tower, Rainmaker with its count, clams), callouts, tabs with animated switching, share links, a hotkey sheet, the touch layout, layout variants beyond Mahi-Mahi's low tide, and map notes.
