import * as R from "remeda";
import type * as v from "valibot";
import { USER } from "~/features/user-page/user-page-constants";
import type { FormObjectSchema } from "~/form/types";
import { isDeepEqual } from "~/utils/deep-equal";
import { TIMEZONES } from "~/utils/timezones";
import type { ExtractWidgetSettings, StoredWidget, WidgetId } from "./types";
import {
	artSchema,
	badgesOwnedSchema,
	bioMdSchema,
	bioSchema,
	countdownSchema,
	customKitsSchema,
	favoriteStageSchema,
	gameBadgesSchema,
	gameBadgesSmallSchema,
	linksSchema,
	lobbyResultsSchema,
	markdownSchema,
	peakXpUnverifiedSchema,
	peakXpWeaponSchema,
	placementResultsSchema,
	sensSchema,
	tierListSchema,
	timezoneSchema,
	trophiesAuthoredSchema,
	trophiesOwnedSchema,
	weaponPoolWidgetSchema,
	xRankPeaksSchema,
} from "./widget-form-schemas";

export const ALL_WIDGETS = {
	misc: [
		defineWidget({
			id: "bio",
			slot: "main",
			schema: bioSchema,
			defaultSettings: { bio: null },
		}),
		defineWidget({
			id: "bio-md",
			slot: "main",
			supporterOnly: true,
			schema: bioMdSchema,
			defaultSettings: { bio: null },
		}),
		defineWidget({ id: "organizations", slot: "side", navItem: "medal" }),
		defineWidget({ id: "patron-since", slot: "side", supporterOnly: true }),
		defineWidget({ id: "join-date", slot: "side" }),
		defineWidget({
			id: "timezone",
			slot: "side",
			schema: timezoneSchema,
			defaultSettings: { timezone: TIMEZONES[0] },
		}),
		defineWidget({
			id: "favorite-stage",
			slot: "side",
			navItem: "maps",
			supporterOnly: true,
			schema: favoriteStageSchema,
			defaultSettings: { stageId: 1 },
		}),
		defineWidget({
			id: "weapon-pool",
			slot: "main",
			schema: weaponPoolWidgetSchema,
			defaultSettings: { weaponPool: [] },
		}),
		defineWidget({
			id: "custom-kits",
			slot: "side",
			schema: customKitsSchema,
			defaultSettings: { kits: [] },
		}),
		defineWidget({ id: "lfg-posts", slot: "main", navItem: "lfg" }),
		defineWidget({
			id: "sens",
			slot: "side",
			schema: sensSchema,
			defaultSettings: {
				controller: "s1-pro-con",
				motionSens: 0,
				stickSens: 0,
			},
		}),
		defineWidget({ id: "commissions", slot: "side", navItem: "art" }),
		defineWidget({ id: "social-links", slot: "side" }),
		defineWidget({
			id: "links",
			slot: "side",
			navItem: "links",
			supporterOnly: true,
			schema: linksSchema,
			defaultSettings: { links: [] },
		}),
		defineWidget({
			id: "tier-list",
			slot: "side",
			navItem: "tier-list-maker",
			schema: tierListSchema,
			defaultSettings: { searchParams: "" },
		}),
		defineWidget({ id: "luti-div", slot: "side" }),
		defineWidget({ id: "map-mode-preferences", slot: "main" }),
		defineWidget({ id: "live-stream", slot: "side", supporterOnly: true }),
		defineWidget({
			id: "countdown",
			slot: "side",
			schema: countdownSchema,
			defaultSettings: { title: "", date: Temporal.Now.instant() },
		}),
		defineWidget({
			id: "markdown",
			slot: "side",
			supporterOnly: true,
			schema: markdownSchema,
			defaultSettings: { content: "" },
		}),
	],
	trophies: [
		defineWidget({
			id: "trophies-owned",
			slot: "main",
			navItem: "trophies",
			schema: trophiesOwnedSchema,
			defaultSettings: { favoriteTrophyIds: [], hiddenTrophyIds: [] },
		}),
		defineWidget({
			id: "trophies-authored",
			slot: "main",
			navItem: "trophies",
			schema: trophiesAuthoredSchema,
			defaultSettings: { favoriteTrophyIds: [] },
		}),
	],
	badges: [
		defineWidget({
			id: "badges-owned",
			slot: "main",
			navItem: "badges",
			schema: badgesOwnedSchema,
			defaultSettings: { favoriteBadgeIds: [] },
		}),
		defineWidget({ id: "badges-authored", slot: "main", navItem: "badges" }),
		defineWidget({ id: "badges-managed", slot: "main", navItem: "badges" }),
	],
	teams: [defineWidget({ id: "teams", slot: "side", navItem: "t" })],
	friends: [defineWidget({ id: "friends", slot: "side" })],
	sendouq: [
		defineWidget({ id: "peak-sp", slot: "side", navItem: "sendouq" }),
		defineWidget({ id: "top-10-seasons", slot: "side", navItem: "sendouq" }),
		defineWidget({ id: "top-100-seasons", slot: "side", navItem: "sendouq" }),
	],
	xrank: [
		defineWidget({ id: "peak-xp", slot: "side", navItem: "xsearch" }),
		defineWidget({
			id: "peak-xp-unverified",
			slot: "side",
			navItem: "xsearch",
			supporterOnly: true,
			schema: peakXpUnverifiedSchema,
			defaultSettings: { peakXp: 2000, division: "tentatek" },
		}),
		defineWidget({
			id: "peak-xp-weapon",
			slot: "side",
			navItem: "xsearch",
			schema: peakXpWeaponSchema,
			defaultSettings: { weaponSplId: 0 },
		}),
		defineWidget({
			id: "x-rank-peaks",
			slot: "main",
			navItem: "xsearch",
			schema: xRankPeaksSchema,
			defaultSettings: { division: "both" },
		}),
		defineWidget({ id: "top-500-weapons", slot: "side", navItem: "xsearch" }),
		defineWidget({
			id: "top-500-weapons-shooters",
			slot: "side",
			navItem: "xsearch",
		}),
		defineWidget({
			id: "top-500-weapons-blasters",
			slot: "side",
			navItem: "xsearch",
		}),
		defineWidget({
			id: "top-500-weapons-rollers",
			slot: "side",
			navItem: "xsearch",
		}),
		defineWidget({
			id: "top-500-weapons-brushes",
			slot: "side",
			navItem: "xsearch",
		}),
		defineWidget({
			id: "top-500-weapons-chargers",
			slot: "side",
			navItem: "xsearch",
		}),
		defineWidget({
			id: "top-500-weapons-sloshers",
			slot: "side",
			navItem: "xsearch",
		}),
		defineWidget({
			id: "top-500-weapons-splatlings",
			slot: "side",
			navItem: "xsearch",
		}),
		defineWidget({
			id: "top-500-weapons-dualies",
			slot: "side",
			navItem: "xsearch",
		}),
		defineWidget({
			id: "top-500-weapons-brellas",
			slot: "side",
			navItem: "xsearch",
		}),
		defineWidget({
			id: "top-500-weapons-stringers",
			slot: "side",
			navItem: "xsearch",
		}),
		defineWidget({
			id: "top-500-weapons-splatanas",
			slot: "side",
			navItem: "xsearch",
		}),
	],
	tournaments: [
		defineWidget({ id: "highlighted-results", slot: "side", navItem: "medal" }),
		defineWidget({
			id: "placement-results",
			slot: "side",
			navItem: "medal",
			schema: placementResultsSchema,
			defaultSettings: { showTotal: false },
		}),
	],
	lobbies: [
		defineWidget({
			id: "lobby-results",
			slot: "side",
			navItem: "lobbies",
			schema: lobbyResultsSchema,
			defaultSettings: { showTotal: true },
		}),
	],
	vods: [defineWidget({ id: "videos", slot: "main", navItem: "vods" })],
	builds: [defineWidget({ id: "builds", slot: "main", navItem: "builds" })],
	art: [
		defineWidget({
			id: "art",
			slot: "main",
			navItem: "art",
			schema: artSchema,
			defaultSettings: { source: "ALL" },
		}),
	],
	"game-badges": [
		defineWidget({
			id: "game-badges",
			slot: "main",
			supporterOnly: true,
			schema: gameBadgesSchema,
			defaultSettings: { badgeIds: [] },
		}),
		defineWidget({
			id: "game-badges-small",
			slot: "side",
			schema: gameBadgesSmallSchema,
			defaultSettings: { badgeIds: [] },
		}),
	],
} as const;

/**
 * Layout of a user who has not saved their own, matching what the profile page
 * showed before it was widget based.
 */
export const DEFAULT_WIDGETS: StoredWidget[] = [
	{ id: "weapon-pool", settings: { weaponPool: [] } },
	{ id: "x-rank-peaks", settings: { division: "both" } },
	{
		id: "trophies-owned",
		settings: { favoriteTrophyIds: [], hiddenTrophyIds: [] },
	},
	{ id: "bio", settings: { bio: null } },
	{ id: "teams" },
	{
		id: "sens",
		settings: { controller: "s1-pro-con", motionSens: null, stickSens: null },
	},
	{ id: "join-date" },
];

export function allWidgetsFlat() {
	return Object.values(ALL_WIDGETS).flat();
}

export function findWidgetById(widgetId: string) {
	return allWidgetsFlat().find((w) => w.id === widgetId);
}

export function hasSettings(definition: ReturnType<typeof findWidgetById>) {
	return Boolean(definition && "schema" in definition);
}

export function maxWidgetsPerSlot(isSupporter: boolean) {
	return isSupporter
		? {
				main: USER.MAX_MAIN_WIDGETS_SUPPORTER,
				side: USER.MAX_SIDE_WIDGETS_SUPPORTER,
			}
		: { main: USER.MAX_MAIN_WIDGETS, side: USER.MAX_SIDE_WIDGETS };
}

/** Drops supporter only widgets and widgets past the slot limits e.g. when supporter status lapsed. */
export function widgetsAvailableTo(
	widgets: StoredWidget[],
	isSupporter: boolean,
): StoredWidget[] {
	const max = maxWidgetsPerSlot(isSupporter);
	const result: StoredWidget[] = [];
	let mainCount = 0;
	let sideCount = 0;

	for (const widget of widgets) {
		const definition = findWidgetById(widget.id);

		if (!isSupporter && definition?.supporterOnly) continue;

		const slot = definition?.slot;

		if (slot === "main") {
			mainCount++;
			if (mainCount > max.main) continue;
		} else if (slot === "side") {
			sideCount++;
			if (sideCount > max.side) continue;
		}

		result.push(widget);
	}

	return result;
}

/**
 * A saved layout with the trophy widget added for a new trophy winner: right above the badge widget,
 * else after the last main slot widget. `null` when it's already there or the main slot is full.
 * Mirrors the placement of the `20261129204500-trophy-profile-widget` migration.
 */
export function withTrophyWidget(
	widgets: StoredWidget[],
	isSupporter: boolean,
): StoredWidget[] | null {
	if (widgets.some((widget) => widget.id === "trophies-owned")) return null;

	const mainIndexes = widgets.flatMap((widget, index) =>
		findWidgetById(widget.id)?.slot === "main" ? [index] : [],
	);
	if (mainIndexes.length >= maxWidgetsPerSlot(isSupporter).main) return null;

	const badgesIndex = widgets.findIndex(
		(widget) => widget.id === "badges-owned",
	);
	const insertAt =
		badgesIndex !== -1 ? badgesIndex : (R.last(mainIndexes) ?? -1) + 1;

	return [
		...widgets.slice(0, insertAt),
		defaultStoredWidget("trophies-owned"),
		...widgets.slice(insertAt),
	];
}

/**
 * The trophy widget's settings with trophy ids swapped by `replacements` (old id → new id), so a favorite or
 * hidden X Power trophy stays that way when its owner moves to another milestone. `null` when nothing changed.
 */
export function trophySettingsWithReplacedIds(
	settings: ExtractWidgetSettings<"trophies-owned">,
	replacements: ReadonlyMap<number, number>,
): ExtractWidgetSettings<"trophies-owned"> | null {
	const replace = (trophyIds: number[]) =>
		R.unique(
			trophyIds.map((trophyId) => replacements.get(trophyId) ?? trophyId),
		);

	const result = {
		favoriteTrophyIds: replace(settings.favoriteTrophyIds),
		hiddenTrophyIds: replace(settings.hiddenTrophyIds),
	};

	return isDeepEqual(result, settings) ? null : result;
}

function defineWidget<
	const Id extends string,
	const Slot extends "main" | "side",
	S extends FormObjectSchema,
>(def: {
	id: Id;
	slot: Slot;
	supporterOnly?: true;
	navItem?: string;
	schema: S;
	defaultSettings: v.InferOutput<S>;
}): typeof def;

function defineWidget<
	const Id extends string,
	const Slot extends "main" | "side",
>(def: {
	id: Id;
	slot: Slot;
	supporterOnly?: true;
	navItem?: string;
	schema?: never;
}): typeof def;
function defineWidget(def: Record<string, unknown>) {
	return def;
}

export function defaultStoredWidget(widgetId: string): StoredWidget {
	const widget = findWidgetById(widgetId);
	if (!widget) throw new Error(`Unknown widget: ${widgetId}`);

	if ("defaultSettings" in widget) {
		return { id: widget.id, settings: widget.defaultSettings } as StoredWidget;
	}

	return { id: widget.id } as StoredWidget;
}

/** Widgets whose name is shared with another one, spelled out so the editor lists stay unambiguous. */
const EDITOR_WIDGET_NAME_KEYS = {
	"bio-md": "user:widgets.editorName.bio-md",
	"game-badges-small": "user:widgets.editorName.game-badges-small",
} as const;

export function widgetNameKey(widgetId: WidgetId) {
	return widgetId in EDITOR_WIDGET_NAME_KEYS
		? EDITOR_WIDGET_NAME_KEYS[widgetId as keyof typeof EDITOR_WIDGET_NAME_KEYS]
		: (`user:widget.${widgetId}` as const);
}
