# Map planner cutouts, zones and callouts

Each map is cut out of its MINI render, which shows the map sharp over a heavily blurred backdrop: every hard edge is a barrier, what the render's border reaches without crossing one is backdrop, the rest is the map (`app/features/map-planner/core/MapCutout.ts`). The Splat Zones of each SZ map are detected from the same render, see [Zones](#zones). The callouts are placed by hand, see [Callouts](#callouts).

## The map tool

`/plans/map-tool` on the dev server is where a map's cutout and a stage's callouts are tweaked, with the result shown live. Saving writes the checkout's files:

- **Cutout**: how hard an edge has to be (the one setting most maps need: lower it when walls go missing next to a bright backdrop, raise it when blobs of the backdrop are kept), how far the edges are sealed, the rim's shrink, feather and defringe, and fixes of single regions: click a region to cut it out (a blob of backdrop, a gap the backdrop shows through) or bring it back. Saved into `app/features/map-planner/map-cutout-settings.json` (only what differs from the defaults, a fix as a point inside its region), along with what follows from the settings: the cutout image in `public/planner-cutouts/`, its box in `map-cutouts.json` and the map's outline (the ink's mask) in `maps/<key>.json`. A stage's modes line up, so one map's settings can be saved for all of them.
- **Callouts**: drag to move (Shift moves all of them), click to edit the text and the modes a callout is limited to, add and remove. Saved into `app/features/map-planner/callouts/<stage id>.json`.

After a change to the cutting itself, every map is cut again with its saved settings (`<renders>` is the assets repo's `assets/planner-maps` folder):

```bash
pnpm planner:export-cutouts <renders> [keys...]   # ~8 min for all
```

Edges that bound nothing are dropped by the cutting itself: narrow non-white lines, left where the backdrop got around a soft edge such as the fading bottom of a map's base, and thin pieces reaching far from the rest of the map. What the edges can't tell, a fix or a setting does: the backdrop's own sharp spots (a dotted bokeh ball on Undertow Spillway and Urchin Underpass) are kept until cut out by a click, and a white wall in front of a white patch of backdrop has no edge to stop at.

## Zones

```bash
pnpm planner:draft-zones <renders>             # zones and anchors into the SZ maps' JSON files, sheet in scripts/output/planner-review/zones.png (~2 min)
```

The zones are only looked for inside the map's outline, so the map needs its cutout first. A zone's id in a plan is its index in the file (left to right), so redrafting must keep the order.

The SZ render shows a zone as dotted hatching on the floor, purple on most maps (`zone-detection.ts`). The hatching is found by its hue on the render blurred over the dots; the spawn rings, which are the same hue as the low tide zone's blue, are left out by position (team A's yellow ring and its mirror image). The maps are point symmetric, so the hatching is added to its own mirror image through the point that overlaps the two most: what a wall hides on one side shows on the other (skipped when too little overlaps, Lemuria Hub isn't point symmetric). Pieces are grouped until there are as many as the map has zones, closed over what stands on them (walls, grates, the anchor icon) and traced.

Each zone's anchor icon is found too (`zone-anchor.ts`): a copy cut out of Mahi-Mahi low tide's render (its pedestal left out) is matched over each zone at sizes from 0.7 to 1.5 times (normalized cross-correlation over the copy's pixels). The planner's icon, `app/features/map-planner/zone-anchor.png`, is built from all of them: each render's anchor is the same icon at a slightly different size and sub-pixel offset, so the anchors are lined up with the icon to a quarter pixel (twice, rebuilding the icon in between) and the icon is their median at 8× the size, kept where 93% of them show the anchor (grey floor behind some is outvoted). From that median the light body is taken (its edge smoothed, specks dropped, holes filled) and drawn in the median's own greys, sharpened, so the shading on the arms and the rope stays; the black outline is drawn at one width around it (a distance transform), wide enough to cover the render's anchor. A single copy looked blurred, stretching its greys flat or posterizing them lost the detail, and an outline taken from the median itself was wobbly. Because the icon comes from every anchor, the script always drafts every map.

`map-zones.ts` holds what is known per map: the hue when it isn't purple (Scorch Gorge green, Mahi-Mahi low tide blue), the zone count when it is two, `convex` for zones cut by something wider than the closing bridges (grated walkways, pillars on the corners), and zones drawn by hand where the render hides them (Undertow Spillway's are under platforms).

## Callouts

The callouts come from the community's callout images, one screenshot of the in-game overhead map per stage with the names written on it (Mahi-Mahi Resort has three, by mode). They were converted once: the names read off each image (the bracketed mode notes such as `[SZ, TC]` became the callout's `modes`, the notes and "also known as" lines were left out), the screenshot lined up with the stage's MINI render (the two are different projections, so the positions were rough) and each name placed where it lands. From there on the files are edited in the map tool, also to add a new stage's callouts.
