/**
 * Which links to this site a chat message embeds as a card under the message: users (their
 * season or results page included), tournaments (a team, a match or a bracket of one included),
 * teams, organizations, SendouQ matches, scrims, lobbies, articles, VODs, badges, trophies and
 * builds (analyzer links). A link's path is parsed into a target here, the same way on the client
 * (picking the cards) and on the server (resolving their data from `/link-embed/*`).
 */
import { analyzerSearchParams } from "~/features/build-analyzer/analyzer-search-params";
import { lobbySearchParams } from "~/features/lobbies/lobbies-search-params";
import { tournamentBracketsSearchParams } from "~/features/tournament-bracket/tournament-bracket-search-params";
import type {
	BuildAbilitiesTupleWithUnknown,
	MainWeaponId,
} from "~/modules/in-game-lists/types";
import * as MessageLinks from "./MessageLinks";

/** How many cards a message gets at most, the first of its links to this site. */
export const MAX_EMBEDS_PER_MESSAGE = 2;
const ID_PATTERN = /^[1-9]\d{0,15}$/;
const RESOURCE_ROUTE_PREFIX = "/link-embed";

export type Target =
	| { type: "user"; identifier: string }
	| { type: "userSeasons"; identifier: string }
	| { type: "userResults"; identifier: string }
	| { type: "tournament"; tournamentId: number }
	| { type: "tournamentTeam"; tournamentId: number; tournamentTeamId: number }
	| { type: "tournamentMatch"; tournamentId: number; matchId: number }
	/** `bracketIdx` `null` for the brackets page without one picked. */
	| {
			type: "tournamentBracket";
			tournamentId: number;
			bracketIdx: number | null;
	  }
	| { type: "team"; customUrl: string }
	| { type: "organization"; slug: string }
	| { type: "sendouqMatch"; matchId: number }
	| { type: "scrim"; scrimId: number }
	/** `shareKey` of a link-only lobby's share link, which lets those not in it see it. */
	| { type: "lobby"; lobbyId: number; shareKey: string | null }
	| { type: "article"; slug: string }
	| { type: "vod"; vodId: number }
	| { type: "badge"; badgeId: number }
	| { type: "trophy"; trophyId: number }
	| {
			type: "build";
			weaponId: MainWeaponId;
			build: BuildAbilitiesTupleWithUnknown;
	  };

/** A target drawn from the link alone, no data to load. */
type LocalTarget = Extract<Target, { type: "build" }>;

/** A target whose card data comes from the server. */
export type RemoteTarget = Exclude<Target, LocalTarget>;

/** One card of a message. */
export interface MessageEmbed {
	target: Target;
	/** The site path the link pointed to, where the card leads. */
	path: string;
	/** Same for every link to the same target, e.g. `/to/1` for `/to/1/brackets` and `/to/1/teams`. */
	key: string;
}

/**
 * The cards a message's text gets: one per distinct target of its links to this site, in order,
 * at most two.
 */
export function forText(text: string, siteDomain: string): MessageEmbed[] {
	return everyEmbedOf(text, siteDomain).slice(0, MAX_EMBEDS_PER_MESSAGE);
}

/** How many distinct targets the text's links to this site have, past the limit too. */
export function countForText(text: string, siteDomain: string) {
	return everyEmbedOf(text, siteDomain).length;
}

/**
 * The embed target of a site path (as in a `site` link's `path`), `null` for a page that gets no
 * card. `/u/:identifier/…` (`…/seasons`, `…/results` for those pages), `/to/:id/…` (`…/teams/:tid`,
 * `…/matches/:mid`, `…/brackets?idx=…`), `/t/:customUrl/…`, `/org/:slug/…`, `/q/match/:id`,
 * `/scrims/:id`, `/lobbies/:id`, `/a/:slug`, `/vods/:id`, `/badges/:id`, `/trophies/:id` and
 * `/analyzer?weapon=…&build=…`.
 */
export function targetOf(path: string): Target | null {
	if (!URL.canParse(path, "https://localhost")) return null;
	const url = new URL(path, "https://localhost");

	const segments = pathSegments(url.pathname);
	if (!segments) return null;

	const [section, first, second, third] = segments;

	switch (section) {
		case "u": {
			if (!first) return null;
			if (second === "seasons")
				return { type: "userSeasons", identifier: first };
			if (second === "results")
				return { type: "userResults", identifier: first };

			return { type: "user", identifier: first };
		}
		case "t":
			return first ? { type: "team", customUrl: first } : null;
		case "org":
			return first ? { type: "organization", slug: first } : null;
		case "a":
			return first && segments.length === 2
				? { type: "article", slug: first }
				: null;
		case "q": {
			const matchId = idOf(second);
			return first === "match" && matchId !== null
				? { type: "sendouqMatch", matchId }
				: null;
		}
		case "scrims":
			return withId(first, (scrimId) => ({ type: "scrim", scrimId }));
		case "lobbies":
			return withId(first, (lobbyId) => ({
				type: "lobby",
				lobbyId,
				shareKey: lobbySearchParams.parse(url.searchParams).key,
			}));
		case "vods":
			return withId(first, (vodId) => ({ type: "vod", vodId }));
		case "badges":
			return withId(first, (badgeId) => ({ type: "badge", badgeId }));
		case "trophies":
			return withId(first, (trophyId) => ({ type: "trophy", trophyId }));
		case "to": {
			const tournamentId = idOf(first);
			if (tournamentId === null) return null;

			const childId = idOf(third);
			if (second === "teams" && childId !== null) {
				return {
					type: "tournamentTeam",
					tournamentId,
					tournamentTeamId: childId,
				};
			}
			if (second === "matches" && childId !== null) {
				return { type: "tournamentMatch", tournamentId, matchId: childId };
			}
			if (second === "brackets" && third === undefined) {
				return {
					type: "tournamentBracket",
					tournamentId,
					bracketIdx: tournamentBracketsSearchParams.parse(url.searchParams)
						.idx,
				};
			}

			return { type: "tournament", tournamentId };
		}
		case "analyzer": {
			if (segments.length > 1) return null;

			const { weapon, build } = analyzerSearchParams.parse(url.searchParams);
			return weapon === null
				? null
				: { type: "build", weaponId: weapon, build };
		}
		default:
			return null;
	}
}

/** Whether a target's card needs data from the server. */
export function isRemote(target: Target): target is RemoteTarget {
	return target.type !== "build";
}

/** Where a remote target's card data is loaded from: the resource route plus its canonical path. */
export function resourceUrl(target: RemoteTarget) {
	return `${RESOURCE_ROUTE_PREFIX}${canonicalPath(target)}`;
}

function everyEmbedOf(text: string, siteDomain: string) {
	const result: MessageEmbed[] = [];

	for (const link of MessageLinks.find(text, siteDomain)) {
		if (link.type !== "site") continue;

		const target = targetOf(link.path);
		if (!target) continue;

		const key = canonicalPath(target);
		if (result.some((embed) => embed.key === key)) continue;

		result.push({ target, path: link.path, key });
	}

	return result;
}

function withId(segment: string | undefined, toTarget: (id: number) => Target) {
	const id = idOf(segment);
	return id === null ? null : toTarget(id);
}

function pathSegments(pathname: string) {
	try {
		return pathname
			.split("/")
			.filter((segment) => segment !== "")
			.map((segment) => decodeURIComponent(segment));
	} catch {
		return null;
	}
}

function idOf(segment: string | undefined) {
	if (!segment || !ID_PATTERN.test(segment)) return null;

	const id = Number(segment);
	return Number.isSafeInteger(id) ? id : null;
}

// the shortest path of the page a target is about, e.g. `/to/1/matches/2`
function canonicalPath(target: Target): string {
	switch (target.type) {
		case "user":
			return `/u/${encodeURIComponent(target.identifier)}`;
		case "userSeasons":
			return `/u/${encodeURIComponent(target.identifier)}/seasons`;
		case "userResults":
			return `/u/${encodeURIComponent(target.identifier)}/results`;
		case "team":
			return `/t/${encodeURIComponent(target.customUrl)}`;
		case "organization":
			return `/org/${encodeURIComponent(target.slug)}`;
		case "article":
			return `/a/${encodeURIComponent(target.slug)}`;
		case "sendouqMatch":
			return `/q/match/${target.matchId}`;
		case "scrim":
			return `/scrims/${target.scrimId}`;
		case "lobby":
			return lobbySearchParams.href(`/lobbies/${target.lobbyId}`, {
				key: target.shareKey,
			});
		case "vod":
			return `/vods/${target.vodId}`;
		case "badge":
			return `/badges/${target.badgeId}`;
		case "trophy":
			return `/trophies/${target.trophyId}`;
		case "tournamentBracket":
			return tournamentBracketsSearchParams.href(
				`/to/${target.tournamentId}/brackets`,
				{ idx: target.bracketIdx },
			);
		case "tournament":
			return `/to/${target.tournamentId}`;
		case "tournamentTeam":
			return `/to/${target.tournamentId}/teams/${target.tournamentTeamId}`;
		case "tournamentMatch":
			return `/to/${target.tournamentId}/matches/${target.matchId}`;
		case "build":
			return analyzerSearchParams.href("/analyzer", {
				weapon: target.weaponId,
				build: target.build,
			});
	}
}
