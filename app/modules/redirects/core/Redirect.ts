import { tournamentBracketsSearchParams } from "~/features/tournament-bracket/tournament-bracket-search-params";
import * as SearchParams from "~/modules/search-params/search-params";
import { matchPattern } from "~/utils/route-patterns";

type RedirectRule = {
	/** Path to redirect from, possibly with `:params`, or one ending with `/*`, matching the path and anything below it. */
	from: string;
	/** Ends with `/*` if `from` does (matched suffix appended). A query string here is merged with the original. */
	to: string;
	/** Rewrites the original query string, for params whose meaning changed with the move. */
	search?: (searchParams: URLSearchParams) => URLSearchParams;
};

const WILDCARD_SUFFIX = "/*";

/** A season's divisions in order, two brackets each (group stage and playoffs) like the division tournaments had. */
const leagueDivisionRedirects = (args: {
	firstDivisionTournamentId: number;
	divisionsCount: number;
	seasonTournamentId: number;
}): RedirectRule[] =>
	Array.from({ length: args.divisionsCount }, (_, idx) => {
		const divisionTournamentId = args.firstDivisionTournamentId + idx;
		const groupStageBracketIdx = idx * 2;

		return [
			{
				from: `/to/${divisionTournamentId}/brackets`,
				to: `/to/${args.seasonTournamentId}/brackets`,
				search: (searchParams: URLSearchParams) =>
					seasonBracketsSearch(searchParams, groupStageBracketIdx),
			},
			{
				from: `/to/${divisionTournamentId}/*`,
				to: `/to/${args.seasonTournamentId}/*`,
			},
		];
	}).flat();

const REDIRECTS: RedirectRule[] = [
	// LUTI seasons used to be one tournament per division, now they are one tournament per season
	...leagueDivisionRedirects({
		firstDivisionTournamentId: 1241,
		divisionsCount: 13,
		seasonTournamentId: 1066,
	}),
	...leagueDivisionRedirects({
		firstDivisionTournamentId: 3325,
		divisionsCount: 13,
		seasonTournamentId: 3192,
	}),
	// update once per season
	{ from: "/luti", to: "/to/3192" },
	// pages that used to have a route of their own
	{ from: "/play", to: "/q" },
	{ from: "/q/settings", to: "/settings?tab=match-profile" },
	{ from: "/u/:identifier/edit", to: "/settings?tab=profile" },
	{ from: "/u/:identifier/edit-widgets", to: "/settings?tab=widgets" },
	{ from: "/user-card/edit", to: "/settings?tab=user-card" },
	{ from: "/plus", to: "/plus/suggestions" },
	{ from: "/u", to: "/?search=open&type=users" },
	{ from: "/t", to: "/?search=open&type=teams" },
	{ from: "/upload/admin", to: "/admin?tab=IMAGES" },
];

/**
 * Where a location redirects to, or null to serve as is. Query string and wildcard-matched path are preserved,
 * e.g. `/to/3325/teams/58397` → `/to/3192/teams/58397`.
 */
export function resolve(location: {
	pathname: string;
	search?: string;
}): string | null {
	const pathname = normalizedPathname(location.pathname);

	for (const redirect of REDIRECTS) {
		const target = resolvedTarget(redirect, pathname);
		if (!target) continue;

		const search = redirect.search
			? `?${redirect.search(new URLSearchParams(location.search))}`
			: location.search;

		return withSearch(target, search);
	}

	return null;
}

/** The division tournament's bracket `idx` (0 group stage, 1 playoffs) as the season's, else the division's page. */
function seasonBracketsSearch(
	searchParams: URLSearchParams,
	groupStageBracketIdx: number,
) {
	const { idx, group } = tournamentBracketsSearchParams.parse(searchParams);
	const isDivisionBracketIdx = idx === 0 || idx === 1;

	return SearchParams.applyToSearchParams(
		tournamentBracketsSearchParams,
		searchParams,
		isDivisionBracketIdx
			? { idx: groupStageBracketIdx + idx, group }
			: { division: groupStageBracketIdx },
	);
}

function withSearch(target: string, search?: string) {
	if (!search || search === "?") return target;

	return target.includes("?")
		? `${target}&${search.slice(1)}`
		: `${target}${search}`;
}

function resolvedTarget(redirect: RedirectRule, pathname: string) {
	if (!redirect.from.endsWith(WILDCARD_SUFFIX)) {
		return matchPattern(redirect.from, pathname) ? redirect.to : null;
	}

	const prefix = redirect.from.slice(0, -WILDCARD_SUFFIX.length);
	if (pathname !== prefix && !pathname.startsWith(`${prefix}/`)) return null;

	if (!redirect.to.endsWith(WILDCARD_SUFFIX)) return redirect.to;

	return (
		redirect.to.slice(0, -WILDCARD_SUFFIX.length) +
		pathname.slice(prefix.length)
	);
}

function normalizedPathname(pathname: string) {
	return pathname.length > 1 && pathname.endsWith("/")
		? pathname.slice(0, -1)
		: pathname;
}
