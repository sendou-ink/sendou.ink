import type { LoaderFunctionArgs } from "react-router";
import * as R from "remeda";
import { requireUser } from "~/features/auth/core/user.server";
import * as RunComps from "~/features/img-export/core/RunComps";
import * as ScannerIngestRepository from "~/features/scanner-ingest/ScannerIngestRepository.server";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import { tournamentDataCached } from "~/features/tournament-bracket/core/Tournament.server";
import { tournamentTeamPageParamsSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import * as Series from "~/features/tournament-organization/core/Series";
import * as TournamentOrganizationRepository from "~/features/tournament-organization/TournamentOrganizationRepository.server";
import type { MainWeaponId } from "~/modules/in-game-lists/types";
import type { SerializeFrom } from "~/utils/remix";
import {
	forbidden,
	notFoundIfNullish,
	parseParams,
} from "~/utils/remix.server";

export type TournamentTeamCompsLoaderData = SerializeFrom<typeof loader>;

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const user = requireUser();
	const { id: tournamentId, tid: tournamentTeamId } = parseParams({
		params,
		schema: tournamentTeamPageParamsSchema,
	});

	const tournament = await tournamentDataCached(tournamentId);
	const team = notFoundIfNullish(
		tournament.ctx.teams.find((candidate) => candidate.id === tournamentTeamId),
	);

	if (!team.memberUserIds.includes(user.id)) {
		forbidden();
	}

	const minMembersPerTeam = tournament.ctx.settings.minMembersPerTeam ?? 4;

	const teamIdByUserId = new Map<number, number>();
	for (const eachTeam of tournament.ctx.teams) {
		for (const userId of eachTeam.memberUserIds) {
			teamIdByUserId.set(userId, eachTeam.id);
		}
	}

	const sets =
		await TournamentMatchRepository.findByTournamentTeamId(tournamentTeamId);
	const tournamentMatchIds = sets.map((set) => set.tournamentMatchId);
	const reportedByMatchId = R.groupBy(
		await ReportedWeaponRepository.findByTournamentMatchIds(tournamentMatchIds),
		(row) => row.tournamentMatchId,
	);
	const scoreboardsByMatchId = R.groupBy(
		await ScannerIngestRepository.findScoreboardsByTournamentMatchIds(
			tournamentMatchIds,
		),
		(scoreboard) => scoreboard.tournamentMatchId,
	);

	const ownObservations: RunComps.CompObservation[] = [];
	const opponentComps: Array<{
		tournamentMatchId: number;
		comp: MainWeaponId[];
	}> = [];
	let mapOrderOffset = 0;

	for (const set of sets) {
		const reported = reportedByMatchId[set.tournamentMatchId] ?? [];
		const scoreboards = scoreboardsByMatchId[set.tournamentMatchId] ?? [];

		const opponentObservations: RunComps.CompObservation[] = [];

		for (let mapIndex = 0; mapIndex < set.matches.length; mapIndex++) {
			const mapOrder = mapOrderOffset + mapIndex;
			const ingestedPlayers =
				scoreboards.find((scoreboard) => scoreboard.mapIndex === mapIndex)?.data
					.players ?? [];
			const reportedForMap = reported.filter(
				(row) => row.mapIndex === mapIndex,
			);

			const observationsFor = (teamId: number) =>
				RunComps.mapObservations({
					mapOrder,
					reported: reportedForMap.filter(
						(row) => teamIdByUserId.get(row.userId) === teamId,
					),
					ingested: ingestedPlayers.filter(
						(player) => player.tournamentTeamId === teamId,
					),
				});

			ownObservations.push(...observationsFor(tournamentTeamId));
			opponentObservations.push(...observationsFor(set.otherTeamId));
		}

		mapOrderOffset += set.matches.length;

		opponentComps.push({
			tournamentMatchId: set.tournamentMatchId,
			comp: fullCompOnly(RunComps.buildComp(opponentObservations)),
		});
	}

	return {
		ownComp: fullCompOnly(RunComps.buildComp(ownObservations)),
		opponentComps,
		previousSeriesWins: await previousSeriesWins({
			organizationId: tournament.ctx.organization?.id,
			tournamentName: tournament.ctx.name,
			tournamentId,
			userId: user.id,
		}),
	};

	function fullCompOnly(comp: MainWeaponId[]) {
		return comp.length >= minMembersPerTeam ? comp : [];
	}
};

/** Wins of the user in the series this tournament belongs to, `null` if it belongs to none. */
async function previousSeriesWins({
	organizationId,
	tournamentName,
	tournamentId,
	userId,
}: {
	organizationId?: number;
	tournamentName: string;
	tournamentId: number;
	userId: number;
}) {
	if (!organizationId) return null;

	const organizationSeries =
		await TournamentOrganizationRepository.findAllSeriesByOrganizationIds([
			organizationId,
		]);
	const series = Series.findByEventName({
		series: organizationSeries,
		eventName: tournamentName,
	});
	if (!series) return null;

	return TournamentOrganizationRepository.findAllSeriesWinsByUserId({
		organizationId,
		eventNameFilter: Series.eventNameFilter({ series, organizationSeries }),
		userId,
		excludeTournamentId: tournamentId,
	});
}
