import * as v from "valibot";
import { BROADCAST_INK_COLORS } from "~/features/broadcast/broadcast-constants";
import * as SearchParams from "~/modules/search-params/search-params";
import { SP } from "~/modules/search-params/search-params";
import {
	BROADCAST_DASHBOARD_TABS,
	BROADCAST_DESIGN_BEST_OF,
	BROADCAST_DESIGN_BRACKET_FOCUSES,
	BROADCAST_DESIGN_BRACKETS,
	BROADCAST_DESIGN_FOOTAGE,
	BROADCAST_DESIGN_MAX_OTHER_MATCHES,
	BROADCAST_DESIGN_MAX_PLAYERS,
	BROADCAST_DESIGN_NAME_LENGTHS,
	BROADCAST_DESIGN_NOW_PLAYING,
	BROADCAST_DESIGN_SET_STAGES,
	BROADCAST_DESIGN_TRANSITIONS,
	BROADCAST_MAX_CASTERS,
	BROADCAST_SCENES,
	BROADCAST_TEAM_SHOWCASES,
} from "./broadcast-cast-constants";

export const broadcastDashboardSearchParams = SearchParams.define({
	tab: SP.param(v.picklist(BROADCAST_DASHBOARD_TABS), {
		default: "setup",
		loader: false,
	}),
});

const countBetween = (min: number, max: number) =>
	v.pipe(v.number(), v.integer(), v.minValue(min), v.maxValue(max));

/** The designer's scene and the mock scenario it shows, so a scenario can be linked to. */
export const broadcastDesignSearchParams = SearchParams.define({
	scene: SP.param(v.picklist(BROADCAST_SCENES), {
		default: "game",
		loader: false,
	}),
	/** Game feed screenshot under the overlay. */
	footage: SP.param(
		v.picklist(
			Object.keys(BROADCAST_DESIGN_FOOTAGE) as Array<
				keyof typeof BROADCAST_DESIGN_FOOTAGE
			>,
		),
		{ default: "gameplay", loader: false },
	),
	transition: SP.param(v.picklist(BROADCAST_DESIGN_TRANSITIONS), {
		default: "teamsStinger",
		loader: false,
	}),
	names: SP.param(v.picklist(BROADCAST_DESIGN_NAME_LENGTHS), {
		default: "typical",
		loader: false,
	}),
	set: SP.param(v.picklist(BROADCAST_DESIGN_SET_STAGES), {
		default: "ongoing",
		loader: false,
	}),
	bestOf: SP.param(v.picklist(BROADCAST_DESIGN_BEST_OF), {
		default: 5,
		loader: false,
	}),
	/** In-game ink colors of the game scene, `null` keeps the theme's team colors. */
	ink: SP.param(
		v.nullable(v.picklist(BROADCAST_INK_COLORS.map((color) => color.key))),
		{ loader: false },
	),
	swapSides: SP.param(v.boolean(), { default: false, loader: false }),
	seeds: SP.param(v.boolean(), { default: true, loader: false }),
	/** Team logos, without them teams show their initial. */
	logos: SP.param(v.boolean(), { default: true, loader: false }),
	/** The tournament's logo standing in for the featured teams' real logos too. */
	placeholderLogos: SP.param(v.boolean(), { default: false, loader: false }),
	players: SP.param(countBetween(1, BROADCAST_DESIGN_MAX_PLAYERS), {
		default: 4,
		loader: false,
	}),
	casters: SP.param(countBetween(0, BROADCAST_MAX_CASTERS), {
		default: 2,
		loader: false,
	}),
	/** Other matches in the "elsewhere" ticker. */
	otherMatches: SP.param(countBetween(0, BROADCAST_DESIGN_MAX_OTHER_MATCHES), {
		default: 4,
		loader: false,
	}),
	headline: SP.param(v.boolean(), { default: true, loader: false }),
	/** What the now playing line of the hold and casters scenes shows. */
	nowPlaying: SP.param(v.picklist(BROADCAST_DESIGN_NOW_PLAYING), {
		default: "track",
		loader: false,
	}),
	/** What the team scene shows next to the mode record. */
	teamShowcase: SP.param(v.picklist(BROADCAST_TEAM_SHOWCASES), {
		default: "mapPool",
		loader: false,
	}),
	bracket: SP.param(v.picklist(BROADCAST_DESIGN_BRACKETS), {
		default: "double_elimination",
		loader: false,
	}),
	bracketFocus: SP.param(v.picklist(BROADCAST_DESIGN_BRACKET_FOCUSES), {
		default: "remaining",
		loader: false,
	}),
});
