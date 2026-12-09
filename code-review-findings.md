# Code Review

_uncommitted changes on main — 2026-12-09_

**2 issues found**

## 1. [bug] Reordering after a filter change isn't animated

`app/features/tournament-lfg/routes/to.$id.looking.tsx:146` — info

`LookingColumns` still gets `flipKey={data}`. The filter params are `loader: false`, so they are written through `history.replaceState`, and the loader data keeps the same object. The cards re-render in their new order, but `Flipper` only animates when `flipKey` changes. So changing a filter makes the cards jump into place, while reordering after a loader revalidation is animated.

**Suggestion**: Pass a `flipKey` that also changes with the sort result, e.g. `flipKey={compatibleGroups.map((group) => group.id).join()}` (or `[data, filters, matchMode]`).

## 2. [abstraction] Fourth copy of the tier-name formatting

`app/features/tournament-lfg/components/TournamentLFGFilterBar.tsx:198` — info

The new `tierLabel` helper repeats `R.capitalize(tier.toLowerCase())`. `app/features/lfg/routes/lfg.tsx` already has it three times (pill values and `TierSelect` options), so this crosses the three-strikes threshold.

**Suggestion**: Add one exported `tierLabel(tier: TierName)` (e.g. in `app/features/mmr/mmr-utils.ts`). Use it in both `lfg.tsx` and `TournamentLFGFilterBar.tsx`.

## Suggestions

- **[copy]** `changelog/2026-12-08-tournament-lfg-sort-filters.md:5`: AGENTS.md asks for a short one-line headline, but this one has two sentences and no final period. A shorter version: "Sort tournament LFG and sub lists by weapon, plus tier, div and SendouQ rank, with matching players highlighted".
