---
name: search-params
description: Work with URL search param state via the unified app/modules/search-params system. Use when reading or writing query strings, URL-backed state, filters-in-URL, pagination, share links, or which loaders a search param change refetches (a route's `search` in app/routes.ts).
---

# Search params

All URL search param handling goes through `app/modules/search-params/`.

**Read [docs/site/src/content/docs/dev/search-params.mdx](../../../docs/site/src/content/docs/dev/search-params.mdx) now** — it is the single source of truth for the conventions (hard rules, defining params, the codec derivation table, loader/client APIs, href building, revalidation, testing).
