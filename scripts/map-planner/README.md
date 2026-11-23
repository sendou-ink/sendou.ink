# Map planner cutouts and zones

Each map's outline is detected from its MINI render, then the cutout image is cut along it. The Splat Zones of each SZ map are detected from the same render, see [Zones](#zones). Nothing is drawn by hand: a misread is fixed in the detection when it is general, or with a one-line setting in `map-outlines.ts` when it is one map's quirk (`HOLES` for gaps the backdrop shows through, `BOUNDED_BY` for a sharp backdrop object touching the map).

`<renders>` is the assets repo's `assets/planner-maps` folder.

```bash
pnpm planner:draft-outlines <renders> [keys...]   # outlines into app/features/map-planner/maps/*.json (~10 min for all)
pnpm planner:export-cutouts <renders> [keys...]   # cutouts into public/planner-cutouts/ (~3 min)
pnpm planner:review-cutouts <renders> [--keys=19-SZ,2-TW] [--trace=19-SZ:1068,765]
```

The review writes sheets into `scripts/output/planner-review/`:

- `spots.png` / `spots.txt`: every spot in `review-spots.json`, zoomed: render with the outline, the cutout as last reviewed, the cutout now. These are the misreads found so far, each with what is right there (`map`, `backdrop`, or `open` when undecided). Add one for every new misread, so a later fix can't quietly break it.
- `audit.png` / `audit.txt`: clusters of opaque, colourful pixels near the cutouts' edges, biggest first. Mostly spawn rings and decals (fine); the rest is backdrop left in. Compare the printed cluster count between runs.
- `overview-N.png`: every cutout whole.
- `trace.png` (with `--trace`): the shape after each stage of the detection around a point, to find the stage that goes wrong.

A round of fixing: add the spot to `review-spots.json`, trace it, change the detection, redraft and export the affected maps (`[keys...]`), review, then redraft and export all maps and review once more.

## How the detection works

The map is drawn sharp over a blurred backdrop. A rough shape from colour-Laplacian edges is refined by the backdrop colour predicted around its border, then a graph cut (`min-cut.ts`) settles a ±14 px band: each pixel leans to whichever colour model fits it better (`colour-models.ts`), and cutting between similar pixels is expensive. Then sub-pixel edges from the anti-aliasing, straight runs snapped onto the render's edges (`line-snapping.ts`), and the `HOLES` cut out. The export (`cutout-image.ts`) unmixes the anti-aliased edge pixels from the backdrop's colour.

Lessons, each from a misread:

- Learn the models only from pixels surely one or the other. Judging by the backdrop right outside the current guess made a wall the guess left out look like backdrop, and the error confirmed itself (Hagglefish's wall).
- Surely backdrop means a little outside the shape and with no detail of the render near, even faint: the backdrop is blurred, walls have rivets. "Far outside" alone landed on bokeh blobs (Undertow, Crableg).
- The map's palette is local (per 32 px tile): a global one contained a purple spawn, so purple backdrop next to a grey wall fitted "map" (Shipshape).

Tried and dropped: a texture rule (bokeh is sharp enough to count as texture), detecting see-through gaps automatically (floors, pools, spawn pads look the same: 73 hits, 2 real), comparing a stage's modes pixel by pixel (lighting and mode-specific pieces differ), peeling through edge-free pixels and dropping thick smooth patches (both ate walls and floors), an opacity matte in the export (holes in white walls).

## Zones

```bash
pnpm planner:draft-zones <renders>             # zones and anchors into the SZ maps' JSON files, sheet in scripts/output/planner-review/zones.png (~1 min)
```

Draft the outlines first: the zones are only looked for inside the map. A zone's id in a plan is its index in the file (left to right), so redrafting must keep the order.

The SZ render shows a zone as dotted hatching on the floor, purple on most maps (`zone-detection.ts`). The hatching is found by its hue on the render blurred over the dots; the spawn rings, which are the same hue as the low tide zone's blue, are left out by position (team A's yellow ring and its mirror image). The maps are point symmetric, so the hatching is added to its own mirror image through the point that overlaps the two most: what a wall hides on one side shows on the other (skipped when too little overlaps, Lemuria Hub isn't point symmetric). Pieces are grouped until there are as many as the map has zones, closed over what stands on them (walls, grates, the anchor icon) and traced.

Each zone's anchor icon is found too (`zone-anchor.ts`): a copy cut out of Mahi-Mahi low tide's render (its pedestal left out) is matched over each zone at sizes from 0.7 to 1.5 times (normalized cross-correlation over the copy's pixels). The planner's icon, `app/features/map-planner/zone-anchor.png`, is built from all of them: each render's anchor is the same icon at a slightly different size and sub-pixel offset, so the anchors are lined up with the icon to a quarter pixel (twice, rebuilding the icon in between) and the icon is their median at 8× the size, kept where 93% of them show the anchor (grey floor behind some is outvoted). From that median the light body is taken (its edge smoothed, specks dropped, holes filled) and drawn in the median's own greys, sharpened, so the shading on the arms and the rope stays; the black outline is drawn at one width around it (a distance transform), wide enough to cover the render's anchor. A single copy looked blurred, stretching its greys flat or posterizing them lost the detail, and an outline taken from the median itself was wobbly. Because the icon comes from every anchor, the script always drafts every map.

`map-zones.ts` holds what is known per map: the hue when it isn't purple (Scorch Gorge green, Mahi-Mahi low tide blue), the zone count when it is two, `convex` for zones cut by something wider than the closing bridges (grated walkways, pillars on the corners), and zones drawn by hand where the render hides them (Undertow Spillway's are under platforms).

