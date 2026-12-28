import { query } from "@solidjs/router";
import * as R from "remeda";
import * as v from "valibot";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import { getUser } from "~/features/auth/core/user.server";
import * as TeamRepository from "~/features/team/TeamRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import { queryToUserIdentifier } from "~/utils/users";
import {
	SEARCH_PARAM_TYPES,
	SEARCH_TYPES,
	type SearchType,
} from "../search-types";

const searchArgsSchema = v.object({
	query: v.pipe(v.string(), v.maxLength(100)),
	type: v.picklist(SEARCH_PARAM_TYPES),
	limit: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(25)),
});

/** What {@link search} answers, `null` for a logged out viewer. */
export type SearchData = Awaited<ReturnType<typeof search>>;

const readSearch = async (args: v.InferInput<typeof searchArgsSchema>) => {
	"use server";
	const { query: text, type, limit } = v.parse(searchArgsSchema, args);

	if (!DANGEROUS_CAN_ACCESS_DEV_CONTROLS && !getUser()) return null;

	if (!text) return { results: [], query: text, type };

	const results =
		type === "all"
			? await searchAllTypes({ text, limit })
			: await searchByType({ text, type, limit });

	return { results, query: text, type };
};

/**
 * Users, teams, organizations and tournaments matching `query` (of every type for `"all"`, `limit` of each), for the
 * header's global search and the entity search selects. The answer repeats the query and type, so a caller can tell
 * which of its searches it is.
 */
export const search = query(readSearch, "search");

/** The server function of {@link search}, which the ban check lets a banned user call. */
export const SEARCH_FUNCTION = readSearch;

async function searchAllTypes({
	text,
	limit,
}: {
	text: string;
	limit: number;
}) {
	const results: Awaited<ReturnType<typeof searchByType>>[number][] = [];
	for (const type of SEARCH_TYPES) {
		results.push(...(await searchByType({ text, type, limit })));
	}
	return results;
}

async function searchByType({
	text,
	type,
	limit,
}: {
	text: string;
	type: SearchType;
	limit: number;
}) {
	switch (type) {
		case "users": {
			const users = await searchUsers({ text, limit });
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
			const teams = await TeamRepository.searchByName({ query: text, limit });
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
			const numericQuery = /^\d+$/.test(text) ? Number(text) : null;
			const orgs = numericQuery
				? await TournamentOrganizationRepository.findOneById(numericQuery).then(
						(o) => (o ? [o] : []),
					)
				: await TournamentOrganizationRepository.searchByName({
						query: text,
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
				query: text,
				limit,
			});
			return tournaments.map((t) => ({
				type: "tournament" as const,
				id: t.id,
				name: t.name,
				logoUrl: t.logoUrl,
				startsAt: t.startsAt,
				status: t.tournamentStatus,
			}));
		}
	}
}

async function searchUsers({ text, limit }: { text: string; limit: number }) {
	const identifier = queryToUserIdentifier(text);
	if (!identifier) return UserRepository.search({ query: text, limit });

	const exactMatches = await UserRepository.searchExact(identifier);
	// an all-digit query is a username too, not only an id
	if (!/^\d+$/.test(text)) return exactMatches;

	const nameMatches = await UserRepository.search({ query: text, limit });

	return R.uniqueBy([...exactMatches, ...nameMatches], (user) => user.id).slice(
		0,
		limit,
	);
}
