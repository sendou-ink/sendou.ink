import type { LoaderFunctionArgs } from "react-router";
import * as R from "remeda";
import type { WindowSchedule } from "~/features/availability/availability-types";
import * as Availability from "~/features/availability/core/Availability";
import * as Schedules from "~/features/availability/core/Schedules.server";
import type { RouteChatRoomInput } from "~/features/chat/chat-types";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as MapNoteRepository from "~/features/map-notes/MapNoteRepository.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as ScannerIngestRepository from "~/features/scanner-ingest/ScannerIngestRepository.server";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import type { Bracket } from "~/features/tournament-bracket/core/Bracket";
import { matchEndedEarly } from "~/features/tournament-bracket/core/engine";
import * as PickBan from "~/features/tournament-bracket/core/PickBan";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	canSeeTournamentFriendCodes,
	tournamentFromParams,
	tournamentTeamsFullCached,
} from "~/features/tournament-bracket/core/Tournament.server";
import { matchPageParamsSchema } from "~/features/tournament-bracket/tournament-bracket-schemas";
import { showsOneGroupAtATime } from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentStationsState } from "~/features/tournament-stations/core/tournamentStationsState.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import { databaseTimestampNow } from "~/utils/dates";
import type { SerializeFrom } from "~/utils/remix";
import { notFound, notFoundIfNullish, parseParams } from "~/utils/remix.server";
import { executeRoll } from "../core/executeRoll.server";
import * as LeagueScheduling from "../core/LeagueScheduling";
import {
	mapListFromResults,
	resolveMatchMapList,
} from "../core/mapList.server";
import { cachedMatchNoScreen } from "../core/matchNoScreen.server";
import type { FindMatchById } from "../TournamentMatchRepository.server";
import * as TournamentMatchRepository from "../TournamentMatchRepository.server";

export type TournamentMatchLoaderData = SerializeFrom<typeof loader>;

export const loader = async ({ params }: LoaderFunctionArgs) => {
	const { mid: matchId } = parseParams({
		params,
		schema: matchPageParamsSchema,
	});
	const { tournament, tournamentId, user } = await tournamentFromParams(
		params,
		{ for: "view" },
	);

	const teamsFull = await tournamentTeamsFullCached({ tournamentId, user });
	const teamFullById = (tournamentTeamId: number) =>
		teamsFull.find((team) => team.id === tournamentTeamId);

	const match = notFoundIfNullish(
		await TournamentMatchRepository.findMatchById(matchId),
	);

	if (match.tournamentId !== tournamentId) {
		notFound();
	}

	const isBye = !match.opponentOne || !match.opponentTwo;
	if (isBye) {
		notFound();
	}

	let pickBanEvents = match.roundMaps?.pickBan
		? await TournamentRepository.findPickBanEventsByMatchId(match.id)
		: [];

	const results = await TournamentMatchRepository.findResultsByMatchId(matchId);

	const reportedWeapons =
		await ReportedWeaponRepository.findByTournamentMatchId(matchId);

	const ingestedScoreboards =
		await ScannerIngestRepository.findScoreboardsByTournamentMatchId(matchId);

	const matchIsOver = Boolean(match.winnerSide);

	if (
		!matchIsOver &&
		match.roundMaps?.pickBan === "CUSTOM" &&
		match.roundMaps.customFlow &&
		match.opponentOne?.id &&
		match.opponentTwo?.id
	) {
		const currentStep = PickBan.resolveCurrentStep({
			eventCount: pickBanEvents.length,
			preSet: match.roundMaps.customFlow.preSet,
			postGame: match.roundMaps.customFlow.postGame,
			resultsCount: results.length,
		});
		if (currentStep?.action === "ROLL") {
			const teamOne = teamFullById(match.opponentOne.id);
			const teamTwo = teamFullById(match.opponentTwo.id);
			if (teamOne && teamTwo) {
				const rollExecuted = await executeRoll({
					matchId,
					maps: match.roundMaps,
					pickBanEvents,
					results,
					teams: [teamOne, teamTwo],
					toSetMapPool: tournament.organizerPickedMapPool,
				});
				if (rollExecuted) {
					pickBanEvents = await TournamentRepository.findPickBanEventsByMatchId(
						match.id,
					);
				}
			}
		}
	}

	const noScreen =
		match.opponentOne?.id && match.opponentTwo?.id
			? await cachedMatchNoScreen({
					matchId,
					opponentOneId: match.opponentOne.id,
					opponentTwoId: match.opponentTwo.id,
					playerIds: match.players.map((p) => p.id),
				})
			: null;

	const mapList = matchIsOver
		? match.opponentOne?.id && match.opponentTwo?.id
			? mapListFromResults(results)
			: null
		: await resolveMatchMapList({
				match,
				tournament,
				pickBanEvents,
				mapPoolByTeamId: (teamId) => teamFullById(teamId)?.mapPool ?? [],
			});

	const currentMap = matchIsOver
		? undefined
		: mapList?.filter((map) => !map.bannedByTournamentTeamId)[
				(match.opponentOne?.score ?? 0) + (match.opponentTwo?.score ?? 0)
			];

	const endedEarly = matchIsOver
		? matchEndedEarly({
				opponentOne: match.opponentOne,
				opponentTwo: match.opponentTwo,
				winnerSide: match.winnerSide,
				count: match.roundMaps.count,
				countType: match.roundMaps.type,
			})
		: false;

	const status = tournament.matchStatusById(matchId);

	const isSiteStaff = user?.roles.includes("STAFF") ?? false;
	const isTournamentStaff = tournament.isOrganizer(user);

	const isParticipant = match.players.some((p) => p.id === user?.id);

	const bracketIdx = tournament.matchIdToBracketIdx(matchId);
	const bracket =
		typeof bracketIdx === "number" ? tournament.bracketByIdx(bracketIdx) : null;

	const schedule = await resolveLeagueSchedule({
		tournament,
		match,
		bracket,
		user,
		isParticipant,
	});

	const stationsState = await tournamentStationsState(tournament);
	const matchStation = matchIsOver
		? null
		: (stationsState?.stationByMatchId.get(matchId) ?? null);

	const streamEntry = tournament.streamQueueEntryByMatchId(matchId);
	const streamStation = streamEntry
		? stationsState?.stations.find(
				(station) =>
					station.castAccount &&
					LiveStream.isSameAccount(station.castAccount, streamEntry),
			)
		: undefined;

	// station notices go to the teams only
	if (tournament.isLan && user && isParticipant) {
		for (const type of [
			"TO_MATCH_STATION_ASSIGNED",
			"TO_MATCH_STATION_MOVED",
		] as const) {
			await resolveNotifications({
				userIds: [user.id],
				type,
				meta: { matchId },
			});
		}
	}

	const canJoin =
		!matchIsOver &&
		R.isNonNullish(match.opponentOne?.id) &&
		R.isNonNullish(match.opponentTwo?.id) &&
		(isParticipant || tournament.isOrganizerOrStreamer(user)) &&
		!LeagueScheduling.blocksPlay(schedule.phase);

	return {
		...(await UserCardRepository.findAllByUserIdsCached({
			userIds: match.players.map((p) => p.id),
			include: {
				friendCode:
					isParticipant ||
					isSiteStaff ||
					canSeeTournamentFriendCodes({ ctx: tournament.ctx, user }),
			},
		})),
		match: {
			...match,
			status,
			chatRoomId: undefined,
		},
		results,
		reportedWeapons,
		viewerWeaponPoolIds:
			user && isParticipant
				? (await MatchProfileRepository.findWeaponPoolByUserId(user.id)).map(
						(weapon) => weapon.weaponSplId,
					)
				: null,
		ingestedScoreboards,
		mapList,
		// of the map played next, which gives the viewer the notes tab
		hasMapNotes: currentMap
			? await MapNoteRepository.existsVisibleByStageId(currentMap.stageId)
			: false,
		teams: [match.opponentOne?.id, match.opponentTwo?.id].flatMap(
			(tournamentTeamId) => {
				const team = tournamentTeamId ? teamFullById(tournamentTeamId) : null;
				return team ? [team] : [];
			},
		),
		matchIsOver,
		endedEarly,
		noScreen,
		chatRooms: await RouteChatRooms.resolve(
			user,
			await chatRoomInputs({
				match,
				userId: user?.id,
				canChatInMatch:
					isParticipant ||
					isSiteStaff ||
					tournament.isOrganizerOrStreamer(user),
				canReadTeamChats: isSiteStaff || isTournamentStaff,
				teamName: (tournamentTeamId) => teamFullById(tournamentTeamId)?.name,
			}),
		),
		canJoin,
		schedule,
		toRequest:
			(await TournamentMatchRepository.findOpenToRequestByMatchId(matchId)) ??
			null,
		// LAN only
		station: matchStation,
		// the station playing the stream queue the match is in, which puts its matches on stream by itself
		streamStation:
			streamEntry && streamStation
				? {
						name: streamStation.name,
						isPlayingMatch:
							StreamQueue.stationEntry(
								StreamQueue.ofChannel(tournament.ctx.streamQueue, streamEntry),
							)?.id === streamEntry.id,
					}
				: null,
		// the match played now on its station needs no countdown
		eta:
			matchIsOver || matchStation?.isNow
				? null
				: (stationsState?.etas.matchStarts.get(matchId) ?? null),
		// the views can't derive these themselves, the layout ships no bracket match data
		bracketContext: {
			bracketIdx,
			bracketType: bracket?.type ?? null,
			collectsKos: bracket?.collectsKos ?? false,
			groupNumber:
				bracket?.data.group.find((group) => group.id === match.groupId)
					?.number ?? null,
			bracketsPageGroupId:
				bracket && showsOneGroupAtATime(bracket) ? match.groupId : null,
			hasRoundRobin: tournament.bracketsMeta.some(
				(meta) => meta.type === "round_robin",
			),
			names: tournament.matchContextNamesById(matchId),
			canBeReopened: tournament.matchCanBeReopened(matchId),
		},
		pickBanEventCount: pickBanEvents.length,
		pickBanEvents: pickBanEvents.map((e) => ({
			type: e.type,
			stageId: e.stageId,
			mode: e.mode,
			createdAt: e.createdAt,
		})),
	};
};

const WEEK_SECONDS = 7 * 24 * 60 * 60;

/**
 * Where the set is in the league scheduling flow. The candidate board is only for the two teams
 * and organizers/streamers, the availability panel only for the viewer's own team.
 */
async function resolveLeagueSchedule({
	tournament,
	match,
	bracket,
	user,
	isParticipant,
}: {
	tournament: Tournament;
	match: NonNullable<TournamentMatchRepository.FindMatchById>;
	bracket: Bracket | null;
	user: { id: number } | undefined;
	isParticipant: boolean;
}) {
	const now = databaseTimestampNow();
	const hasScheduling = bracket?.hasScheduling ?? false;
	const isPlayableAt = hasScheduling ? match.roundIsPlayableAt : null;
	const phase = LeagueScheduling.phaseOfMatch({ match, hasScheduling, now });
	const ownTeamId =
		match.players.find((player) => player.id === user?.id)?.tournamentTeamId ??
		null;
	const canSeeBoard =
		hasScheduling && (isParticipant || tournament.isOrganizerOrStreamer(user));
	const boardOpen = LeagueScheduling.isBoardOpen(phase);

	if (hasScheduling && user) {
		for (const type of [
			"TO_LEAGUE_TIMES_PROPOSED",
			"TO_LEAGUE_MATCH_SCHEDULED",
			"TO_LEAGUE_MATCH_STARTING_SOON",
		] as const) {
			await resolveNotifications({
				userIds: [user.id],
				type,
				meta: { matchId: match.id },
			});
		}
	}

	return {
		hasScheduling,
		phase,
		now,
		isPlayableAt,
		opensAt: LeagueScheduling.opensAt(isPlayableAt),
		scheduledAt: match.scheduledAt,
		scheduleSetByOrganizer: Boolean(match.scheduleSetByOrganizer),
		ownTeamId,
		canSeeBoard,
		proposals:
			canSeeBoard && boardOpen
				? await TournamentMatchRepository.findScheduleProposalsByMatchId(
						match.id,
					)
				: [],
		availability:
			user && ownTeamId && boardOpen
				? await ownTeamAvailability({
						tournament,
						viewerId: user.id,
						ownTeamId,
						window: LeagueScheduling.availabilityWindow({
							now,
							isPlayableAt,
							nextIsPlayableAt: nextRoundPlayableAt(bracket, match),
						}),
					})
				: null,
	};
}

function nextRoundPlayableAt(
	bracket: Bracket | null,
	match: NonNullable<TournamentMatchRepository.FindMatchById>,
) {
	const round = bracket?.data.round.find((r) => r.id === match.roundId);
	if (!round) return null;

	return (
		bracket?.data.round.find(
			(r) =>
				r.groupId === round.groupId &&
				r.section === round.section &&
				r.number === round.number + 1,
		)?.isPlayableAt ?? null
	);
}

/** Every member of the viewer's own team, sharing implied by the roster. The set's own league doesn't count as busy. */
async function ownTeamAvailability({
	tournament,
	viewerId,
	ownTeamId,
	window,
}: {
	tournament: Tournament;
	viewerId: number;
	ownTeamId: number;
	window: { startsAt: number; endsAt: number };
}) {
	const memberUserIds = tournament.teamById(ownTeamId)?.memberUserIds ?? [];

	const { reportedWeeks, busyByUserId } = await Schedules.findVisibleByUserIds({
		userIds: memberUserIds,
		viewerId,
		...window,
		excludeTournamentId: tournament.ctx.id,
		bypassVisibility: true,
	});

	return {
		window,
		minPlayers: tournament.minMembersPerTeam,
		members: memberUserIds.map((userId): WindowSchedule => {
			const memberWeeks = reportedWeeks.filter(
				(week) => week.userId === userId,
			);
			const busy = busyByUserId.get(userId) ?? [];

			return {
				userId,
				reported: memberWeeks.some(
					(week) =>
						week.weekStartsAt < window.endsAt &&
						week.weekStartsAt + WEEK_SECONDS > window.startsAt,
				),
				ranges: Availability.subtract(
					Availability.clip(
						memberWeeks.flatMap((week) => week.slots),
						window,
					),
					busy,
				),
				busy: busy.filter((block) => Availability.overlaps(block, window)),
			};
		}),
	};
}

/** Team rooms are pickups only. A participant's opens with the match chat as tabs or split view, organizers read both. */
async function chatRoomInputs({
	match,
	userId,
	canChatInMatch,
	canReadTeamChats,
	teamName,
}: {
	match: Pick<
		FindMatchById,
		"chatRoomId" | "players" | "opponentOne" | "opponentTwo"
	>;
	userId: number | undefined;
	canChatInMatch: boolean;
	canReadTeamChats: boolean;
	teamName: (tournamentTeamId: number) => string | undefined;
}): Promise<RouteChatRoomInput[]> {
	if (!match.chatRoomId || !canChatInMatch) return [];

	const ownTeamId = match.players.find(
		(player) => player.id === userId,
	)?.tournamentTeamId;
	const teamIds = ownTeamId
		? [ownTeamId]
		: canReadTeamChats
			? [match.opponentOne?.id, match.opponentTwo?.id].filter(
					(id): id is number => typeof id === "number",
				)
			: [];
	const teamRooms =
		await TournamentTeamRepository.findAllChatRoomIdsByIds(teamIds);

	return [
		{ roomId: match.chatRoomId, autoOpen: true },
		...teamIds.flatMap((teamId) => {
			const teamRoom = teamRooms.find((room) => room.id === teamId);
			if (!teamRoom) return [];

			return ownTeamId
				? [{ roomId: teamRoom.chatRoomId, autoOpen: true }]
				: [
						{
							roomId: teamRoom.chatRoomId,
							autoOpen: false,
							label: teamName(teamId),
						},
					];
		}),
	];
}
