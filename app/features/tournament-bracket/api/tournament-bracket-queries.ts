import { query } from "@solidjs/router";
import * as v from "valibot";
import * as CalendarRepository from "~/features/calendar/CalendarRepository.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as Standings from "~/features/tournament/core/Standings";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import type * as MatchStations from "~/features/tournament-stations/core/MatchStations";
import { tournamentStationsState } from "~/features/tournament-stations/core/tournamentStationsState.server";
import { redirect } from "~/utils/http";
import { invariant } from "~/utils/invariant";
import { notFound } from "~/utils/remix.server";
import { tournamentDivisionsPage } from "~/utils/urls";
import type { Bracket } from "../core/Bracket";
import { setParticipationByUserId } from "../core/summarizer.server";
import type { Tournament } from "../core/Tournament";
import {
	serializeBracket,
	tournamentFromParams,
} from "../core/Tournament.server";
import {
	type TournamentBracketsView,
	tournamentBracketsViewSchema,
} from "../tournament-bracket-schemas";
import { tournamentBracketsPage } from "../tournament-bracket-urls";
import { showsOneGroupAtATime } from "../tournament-bracket-utils";

export type TournamentBracketData = Awaited<
	ReturnType<typeof tournamentBracket>
>;

export type TournamentFinalizeData = Awaited<
	ReturnType<typeof tournamentFinalize>
>;

/**
 * Match data of the one bracket (`view.idx`; swiss: one group, `view.group`) the `/to/:id/brackets` page renders,
 * the others are represented by the layout's bracket state. A league shows one division (`view.division`), without
 * one the divisions page is shown instead. Viewing it resolves the viewer's notification of the bracket starting.
 */
export const tournamentBracket = query(
	async (tournamentId: string, view: TournamentBracketsView) => {
		"use server";

		const { tournament, user } = await tournamentFromParams(
			{ id: tournamentId },
			{ for: "view" },
		);

		const parsedView = v.safeParse(tournamentBracketsViewSchema, view);
		if (!parsedView.success) notFound();

		const divisionIdx = resolveDivisionIdx(tournament, parsedView.output);
		const hasDivisionToShow =
			divisionIdx !== null &&
			tournament.visibleBracketsMetaOfDivision(divisionIdx).length > 0;
		if (tournament.leagueDivisions.length > 1 && !hasDivisionToShow) {
			throw redirect(tournamentDivisionsPage(tournament.ctx.id));
		}

		const bracketIdx = tournament.resolveBracketIdx(
			parsedView.output.idx,
			divisionIdx,
		);
		const bracket = tournament.bracketByIdx(bracketIdx);
		const groupId = resolveGroupId(bracket, parsedView.output.group);

		if (user) {
			await resolveNotifications({
				userIds: [user.id],
				type: "TO_BRACKET_STARTED",
				meta: { tournamentId: tournament.ctx.id, bracketIdx },
			});
		}

		return {
			bracketIdx,
			divisionIdx,
			groupId,
			bracket: bracket
				? serializeBracket(bracket, {
						// a preview bracket is generated whole and small, its team counts read from that
						groupId: bracket.preview ? null : groupId,
					})
				: null,
			// destination brackets' match data is not shipped, so their groups are resolved here
			exitGroups: Object.fromEntries(bracket?.matchExitGroups() ?? []),
			// the layout does not ship these, standings derived in the view need them
			participatedUserIds: tournament.participatedUserIds
				? [...tournament.participatedUserIds]
				: null,
			// only its bracket check-in is acted on here, the header status indicator covers the rest
			teamProgressStatus: tournament.teamMemberOfProgressStatus(user),
			// the match cards' LIVE badges need these, also not shipped by the layout
			streams: tournament.streams,
			matchStations: await resolveMatchStations(tournament, bracket),
		};
	},
	"tournamentBracket",
);

/**
 * The prizes (badges or a trophy) of the `/to/:id/brackets/finalize` dialog and the final standings with each
 * member's sets, for whoever may finalize the tournament; anyone else is redirected to the brackets.
 */
export const tournamentFinalize = query(async (tournamentId: string) => {
	"use server";

	const { tournament, user } = await tournamentFromParams(
		{ id: tournamentId },
		{ for: "action" },
	);

	if (!tournament.canFinalize(user)) {
		throw redirect(tournamentBracketsPage({ tournamentId: tournament.ctx.id }));
	}

	const event = await CalendarRepository.findById(tournament.ctx.eventId, {
		includeBadgePrizes: true,
		includeTrophy: true,
	});

	invariant(
		event?.badgePrizes,
		`Tournament ${tournament.ctx.id} event not found for badges`,
	);

	const badges = event.badgePrizes.sort((a, b) => a.id - b.id);
	const standingsResult = Standings.tournamentStandings(tournament);

	return {
		badges,
		trophy: event.trophy,
		standings: await standingsWithSetParticipation({
			tournament,
			standingsResult,
		}),
		winnerTournamentTeamIds: Standings.winners(standingsResult).map(
			(standing) => standing.team.id,
		),
	};
}, "tournamentFinalize");

/** Stations the bracket's unfinished matches are queued on (LAN only), for the match cards' station chips. */
async function resolveMatchStations(
	tournament: Tournament,
	bracket: Bracket | null,
): Promise<Partial<Record<number, MatchStations.MatchStation>>> {
	if (!bracket || bracket.preview) return {};

	const state = await tournamentStationsState(tournament);
	if (!state) return {};

	return Object.fromEntries(
		bracket.data.match.flatMap((match) => {
			const station = state.stationByMatchId.get(match.id);
			return station ? [[match.id, station]] : [];
		}),
	);
}

/** Falls back to the selected bracket's division, so a link to one bracket works without naming it. */
function resolveDivisionIdx(
	tournament: Tournament,
	view: { division: number | null; idx: number | null },
) {
	if (!tournament.isLeague) return null;

	const isDivision = tournament.leagueDivisions.some(
		(division) => division.idx === view.division,
	);
	if (isDivision) {
		return view.division;
	}

	return view.idx !== null
		? tournament.leagueDivisionOfBracket(view.idx)
		: null;
}

/** Always one with a tab. Without a valid `idx` the first bracket, unless it is over and followed by one the tournament continues in. */
function resolveGroupId(bracket: Bracket | null, groupId: number | null) {
	if (!bracket || !showsOneGroupAtATime(bracket)) return null;

	const groupIds = bracket.data.group.map((group) => group.id);

	return groupId !== null && groupIds.includes(groupId)
		? groupId
		: (groupIds[0] ?? null);
}

async function standingsWithSetParticipation({
	tournament,
	standingsResult,
}: {
	tournament: Tournament;
	standingsResult: Standings.TournamentStandingsResult;
}) {
	const finalStandings = Standings.flattenStandings(standingsResult);

	const results = await TournamentMatchRepository.findAllResultsByTournamentId(
		tournament.ctx.id,
	);
	invariant(results.length > 0, "No results found");

	const setResults = setParticipationByUserId({
		results,
		teams: tournament.ctx.teams,
	});

	const rostersByTeamId = new Map(
		(
			await TournamentRepository.findTeamsFullByTournamentId(tournament.ctx.id)
		).map((team) => [team.id, team.members]),
	);

	return finalStandings.map((standing) => ({
		placement: standing.placement,
		tournamentTeamId: standing.team.id,
		name: standing.team.name,
		members: (rostersByTeamId.get(standing.team.id) ?? [])
			.filter((member) => standing.team.memberUserIds.includes(member.userId))
			.map((member) => ({
				...member,
				setResults: setResults.get(member.userId) ?? [],
			})),
	}));
}
