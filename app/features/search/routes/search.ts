import type { LoaderFunctionArgs } from "react-router";
import * as R from "remeda";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import { getUser } from "~/features/auth/core/user.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { type SerializeFrom, skipPlainRevalidation } from "~/utils/remix";
import { queryToUserIdentifier } from "~/utils/users";
import { searchSearchParams } from "../search-search-params";
import { SEARCH_TYPES, type SearchType } from "../search-types";

export type SearchLoaderData = SerializeFrom<typeof loader>;

export const shouldRevalidate = skipPlainRevalidation;

export const loader = async ({ request }: LoaderFunctionArgs) => {
	if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS) {
		const user = getUser();
		if (!user) {
			return null;
		}
	}

	const { q: query, type, limit } = searchSearchParams.parse(request);

	if (!query) return { results: [], query, type };

	const results =
		type === "all"
			? await searchAllTypes({ query, limit })
			: await searchByType({ query, type, limit });

	return { results, query, type };
};

async function searchAllTypes({
	query,
	limit,
}: {
	query: string;
	limit: number;
}) {
	const results: Awaited<ReturnType<typeof searchByType>>[number][] = [];
	for (const type of SEARCH_TYPES) {
		results.push(...(await searchByType({ query, type, limit })));
	}
	return results;
}

async function searchByType({
	query,
	type,
	limit,
}: {
	query: string;
	type: SearchType;
	limit: number;
}) {
	switch (type) {
		case "users": {
			const users = await searchUsers({ query, limit });
			return users.map((u) => ({
				type: "user" as const,
				id: u.id,
				name: u.username,
				inGameName: u.inGameName,
				tournamentName: u.tournamentName,
				avatarUrl: null,
				avatar: u.avatar,
				customUrl: u.customUrl,
				plusTier: u.plusTier,
			}));
		}
		case "teams": {
			const teams = await TeamRepository.searchByName({ query, limit });
			return teams.map((t) => ({
				type: "team" as const,
				id: t.id,
				name: t.name,
				avatarUrl: t.avatarUrl,
				customUrl: t.customUrl,
				members: t.members,
			}));
		}
		case "organizations": {
			const numericQuery = /^\d+$/.test(query) ? Number(query) : null;
			const orgs = numericQuery
				? await TournamentOrganizationRepository.findOneById(numericQuery).then(
						(o) => (o ? [o] : []),
					)
				: await TournamentOrganizationRepository.searchByName({
						query,
						limit,
					});

			return orgs.map((o) => ({
				type: "organization" as const,
				id: o.id,
				name: o.name,
				avatarUrl: o.avatarUrl,
				slug: o.slug,
			}));
		}
		case "tournaments": {
			const tournaments = await TournamentRepository.searchByName({
				query,
				limit,
			});
			return tournaments.map((t) => ({
				type: "tournament" as const,
				id: t.id,
				name: t.name,
				logoUrl: t.logoUrl,
				startsAt: t.startsAt,
			}));
		}
	}
}

async function searchUsers({ query, limit }: { query: string; limit: number }) {
	const identifier = queryToUserIdentifier(query);
	if (!identifier) return UserRepository.search({ query, limit });

	const exactMatches = await UserRepository.searchExact(identifier);
	// an all-digit query is a username too, not only an id
	if (!/^\d+$/.test(query)) return exactMatches;

	const nameMatches = await UserRepository.search({ query, limit });

	return R.uniqueBy([...exactMatches, ...nameMatches], (user) => user.id).slice(
		0,
		limit,
	);
}
