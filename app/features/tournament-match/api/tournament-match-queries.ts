import { query } from "@solidjs/router";
import * as R from "remeda";
import * as v from "valibot";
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
import { tournamentBracketsPage } from "~/features/tournament-bracket/tournament-bracket-urls";
import { showsOneGroupAtATime } from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentStationsState } from "~/features/tournament-stations/core/tournamentStationsState.server";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import { databaseTimestampNow } from "~/utils/dates";
import { redirect } from "~/utils/http";
import { notFound, notFoundIfNullish } from "~/utils/http-errors.server";
import { executeRoll } from "../core/executeRoll.server";
import * as LeagueScheduling from "../core/LeagueScheduling";
import {
	mapListFromResults,
	resolveMatchMapList,
} from "../core/mapList.server";
import type { FindMatchById } from "../TournamentMatchRepository.server";
import * as TournamentMatchRepository from "../TournamentMatchRepository.server";
import {
	ALL_DIVISIONS,
	type TournamentMatchesDivision,
	tournamentMatchesDivisionSchema,
} from "../tournament-matches-search-params";

export type TournamentMatchQueryData = Awaited<
	ReturnType<typeof tournamentMatchDetails>
>;

export type TournamentMatchReportedWeapons = Awaited<
	ReturnType<typeof tournamentMatchReportedWeapons>
>;

type TournamentMatchesData = Awaited<ReturnType<typeof tournamentMatches>>;

export type TournamentMatchesMatch = TournamentMatchesData["matches"][number];

const WEEK_SECONDS = 7 * 24 * 60 * 60;

/**
 * The set of the `/to/:id/matches/:mid` page as the viewer sees it: its map list (rolling the next map first when a
 * custom pick/ban flow is at a roll), results, pick/bans, league schedule, station, ETA and stream station, the two
 * teams' rosters and the user cards of its players (friend codes for whom may see them). Viewing it resolves the
 * viewer's station and league scheduling notifications of the set. Its reported weapons are
 * {@link tournamentMatchReportedWeapons}, its chat rooms {@link tournamentMatchChatRooms} and the samples of its
 * scoreboards {@link tournamentScannedTimelines}.
 */
export const tournamentMatchDetails = query(
	async (tournamentId: string, matchId: string) => {
		"use server";

		const {
			tournament,
			tournamentId: parsedTournamentId,
			user,
			match,
		} = await findMatchOfTournament(tournamentId, matchId);

		const teamsFull = await tournamentTeamsFullCached({
			tournamentId: parsedTournamentId,
			user,
		});
		const teamFullById = (tournamentTeamId: number) =>
			teamsFull.find((team) => team.id === tournamentTeamId);

		let pickBanEvents = match.roundMaps?.pickBan
			? await TournamentRepository.findPickBanEventsByMatchId(match.id)
			: [];

		const results = await TournamentMatchRepository.findResultsByMatchId(
			match.id,
		);

		const ingestedScoreboards =
			await ScannerIngestRepository.findScoreboardsByTournamentMatchId(
				match.id,
			);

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
						matchId: match.id,
						maps: match.roundMaps,
						pickBanEvents,
						results,
						teams: [teamOne, teamTwo],
						toSetMapPool: tournament.organizerPickedMapPool,
					});
					if (rollExecuted) {
						pickBanEvents =
							await TournamentRepository.findPickBanEventsByMatchId(match.id);
					}
				}
			}
		}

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

		const status = tournament.matchStatusById(match.id);

		const isSiteStaff = user?.roles.includes("STAFF") ?? false;

		const isParticipant = match.players.some((p) => p.id === user?.id);

		const bracketIdx = tournament.matchIdToBracketIdx(match.id);
		const bracket =
			typeof bracketIdx === "number"
				? tournament.bracketByIdx(bracketIdx)
				: null;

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
			: (stationsState?.stationByMatchId.get(match.id) ?? null);

		const streamEntry = tournament.streamQueueEntryByMatchId(match.id);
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
					meta: { matchId: match.id },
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
			viewerWeaponPoolIds:
				user && isParticipant
					? (await MatchProfileRepository.findWeaponPoolByUserId(user.id)).map(
							(weapon) => weapon.weaponSplId,
						)
					: null,
			ingestedScoreboards: ingestedScoreboards.map((scoreboard) => ({
				...scoreboard,
				data: R.omit(scoreboard.data, ["objective", "playerStatus"]),
			})),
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
			noScreen: match.noScreen === null ? null : Boolean(match.noScreen),
			canJoin,
			schedule,
			toRequest:
				(await TournamentMatchRepository.findOpenToRequestByMatchId(
					match.id,
				)) ?? null,
			// LAN only
			station: matchStation,
			// the station playing the stream queue the match is in, which puts its matches on stream by itself
			streamStation:
				streamEntry && streamStation
					? {
							name: streamStation.name,
							isPlayingMatch:
								StreamQueue.stationEntry(
									StreamQueue.ofChannel(
										tournament.ctx.streamQueue,
										streamEntry,
									),
								)?.id === streamEntry.id,
						}
					: null,
			// the match played now on its station needs no countdown
			eta:
				matchIsOver || matchStation?.isNow
					? null
					: (stationsState?.etas.matchStarts.get(match.id) ?? null),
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
				names: tournament.matchContextNamesById(match.id),
				canBeReopened: tournament.matchCanBeReopened(match.id),
			},
			pickBanEventCount: pickBanEvents.length,
			pickBanEvents: pickBanEvents.map((e) => ({
				type: e.type,
				stageId: e.stageId,
				mode: e.mode,
				createdAt: e.createdAt,
			})),
		};
	},
	"tournamentMatchDetails",
);

/** The weapons the players reported for the maps of the `/to/:id/matches/:mid` page's set, `null` when none. */
export const tournamentMatchReportedWeapons = query(
	async (tournamentId: string, matchId: string) => {
		"use server";

		const { match } = await findMatchOfTournament(tournamentId, matchId);

		return ReportedWeaponRepository.findByTournamentMatchId(match.id);
	},
	"tournamentMatchReportedWeapons",
);

/**
 * The samples the scanner read of the maps of the `/to/:id/matches/:mid` page's set, charted in a map's opened
 * details.
 */
export const tournamentScannedTimelines = query(
	async (tournamentId: string, matchId: string) => {
		"use server";

		const { match } = await findMatchOfTournament(tournamentId, matchId);

		const scoreboards =
			await ScannerIngestRepository.findScoreboardsByTournamentMatchId(
				match.id,
			);

		return scoreboards.map(({ mapIndex, data }) => ({
			mapIndex,
			...R.pick(data, ["objective", "playerStatus"]),
		}));
	},
	"tournamentScannedTimelines",
);

/**
 * The chat rooms the `/to/:id/matches/:mid` page surfaces: the set's for its players, organizers, streamers and
 * staff, with a player's own team's room (pickups only), both opening on arrival, and both teams' rooms listed for
 * organizers and staff to read. Empty for anyone else: the chat reads it outside the page, where nothing may throw.
 */
export const tournamentMatchChatRooms = query(
	async (tournamentId: string, matchId: string) => {
		"use server";

		const found = await findMatchOfTournament(tournamentId, matchId).catch(
			(error) => {
				if (error instanceof Response) return null;
				throw error;
			},
		);
		if (!found) return [];

		const { tournament, user, match } = found;
		const isSiteStaff = user?.roles.includes("STAFF") ?? false;
		const isParticipant = match.players.some((p) => p.id === user?.id);
		const teamName = (tournamentTeamId: number) =>
			tournament.teamById(tournamentTeamId)?.name;

		return RouteChatRooms.resolve(
			user,
			await chatRoomInputs({
				match,
				userId: user?.id,
				canChatInMatch:
					isParticipant ||
					isSiteStaff ||
					tournament.isOrganizerOrStreamer(user),
				canReadTeamChats: isSiteStaff || tournament.isOrganizer(user),
				teamName,
			}),
		);
	},
	"tournamentMatchChatRooms",
);

/**
 * Every set of one league division of the `/to/:id/matches` page, or of all of them (`division` `"all"`), with where
 * it is in the scheduling flow. Without a division (`null`) the viewer's own is shown, or the first one for anyone
 * else. Redirects to the brackets page unless the tournament is a league that has started.
 */
export const tournamentMatches = query(
	async (tournamentId: string, division: TournamentMatchesDivision) => {
		"use server";

		const {
			tournament,
			tournamentId: parsedTournamentId,
			user,
		} = await tournamentFromParams({ id: tournamentId }, { for: "view" });

		if (!tournament.isLeague || !tournament.hasStarted) {
			throw redirect(
				tournamentBracketsPage({ tournamentId: parsedTournamentId }),
			);
		}

		const parsedDivision = v.safeParse(
			tournamentMatchesDivisionSchema,
			division,
		);
		if (!parsedDivision.success) notFound();

		const ownTeam = tournament.teamMemberOfByUser(user);
		const divisionIdx =
			parsedDivision.output === ALL_DIVISIONS
				? null
				: resolveDivisionIdx({
						tournament,
						requested: parsedDivision.output,
						ownDivisionIdx: ownTeam ? (ownTeam.startingBracketIdx ?? 0) : null,
					});

		const lastResultAts = new Map(
			(
				await TournamentMatchRepository.findLastResultAtsByTournamentId(
					parsedTournamentId,
				)
			).map((row) => [row.id, row.lastResultAt]),
		);
		const now = databaseTimestampNow();
		const streamingParticipantIds = tournament.streamingParticipantIds;

		const matches = tournament.brackets.flatMap((bracket, bracketIdx) => {
			if (bracket.preview || !bracket.hasScheduling) return [];
			if (
				divisionIdx !== null &&
				tournament.leagueDivisionOfBracket(bracketIdx) !== divisionIdx
			) {
				return [];
			}

			return bracket.data.match.flatMap((match) => {
				const teamOne = match.opponent1?.id
					? tournament.teamById(match.opponent1.id)
					: null;
				const teamTwo = match.opponent2?.id
					? tournament.teamById(match.opponent2.id)
					: null;
				if (!teamOne || !teamTwo) return [];

				const round = bracket.data.round.find((r) => r.id === match.roundId);
				const scheduledAt = match.scheduledAt ?? null;
				const members = [...teamOne.memberUserIds, ...teamTwo.memberUserIds];

				return [
					{
						id: match.id,
						bracketIdx,
						bracketName: bracket.name,
						roundName:
							tournament.matchContextNamesById(match.id)
								?.roundNameWithoutMatchIdentifier ?? "",
						roundNumber: round?.number ?? 0,
						teams: [teamOne, teamTwo].map((team) => ({
							id: team.id,
							name: team.name,
							logoUrl: team.logoUrl,
							score:
								(team.id === teamOne.id ? match.opponent1 : match.opponent2)
									?.score ?? 0,
						})),
						winnerTeamId:
							match.winnerSide === "opponent1"
								? teamOne.id
								: match.winnerSide === "opponent2"
									? teamTwo.id
									: null,
						scheduledAt,
						isSchedulable:
							LeagueScheduling.phase({
								hasScheduling: true,
								isOver: match.winnerSide !== null,
								hasBothTeams: true,
								isPlayableAt: round?.isPlayableAt ?? null,
								scheduledAt,
								now,
							}) === "UNSCHEDULED",
						lastResultAt: lastResultAts.get(match.id) ?? null,
						isCasted: Boolean(
							tournament.publicStreamQueueEntryByMatchId(match.id),
						),
						isLive:
							scheduledAt !== null &&
							LeagueScheduling.isLive({
								scheduledAt,
								hasWinner: match.winnerSide !== null,
								now,
							}) &&
							members.some((userId) =>
								streamingParticipantIds.includes(userId),
							),
						isOwn: ownTeam
							? teamOne.id === ownTeam.id || teamTwo.id === ownTeam.id
							: false,
					},
				];
			});
		});

		return {
			divisionIdx,
			matches: R.sortBy(
				matches,
				(match) => match.scheduledAt ?? Number.POSITIVE_INFINITY,
			),
		};
	},
	"tournamentMatches",
);

/** The set of a visible tournament, a 404 for one of another tournament or a bye. */
async function findMatchOfTournament(tournamentId: string, matchId: string) {
	const parsedIds = v.safeParse(matchPageParamsSchema, {
		id: tournamentId,
		mid: matchId,
	});
	if (!parsedIds.success) notFound();

	const {
		tournament,
		tournamentId: parsedTournamentId,
		user,
	} = await tournamentFromParams({ id: tournamentId }, { for: "view" });

	const match = notFoundIfNullish(
		await TournamentMatchRepository.findMatchById(parsedIds.output.mid),
	);

	if (match.tournamentId !== parsedTournamentId) {
		notFound();
	}

	const isBye = !match.opponentOne || !match.opponentTwo;
	if (isBye) {
		notFound();
	}

	return { tournament, tournamentId: parsedTournamentId, user, match };
}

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
	match: NonNullable<FindMatchById>;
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
	match: NonNullable<FindMatchById>,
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

function resolveDivisionIdx({
	tournament,
	requested,
	ownDivisionIdx,
}: {
	tournament: Tournament;
	requested: number | null;
	ownDivisionIdx: number | null;
}) {
	const divisions = tournament.leagueDivisions;
	const isDivision = (idx: number | null) =>
		idx !== null && divisions.some((division) => division.idx === idx);

	if (isDivision(requested)) return requested;
	if (isDivision(ownDivisionIdx)) return ownDivisionIdx;

	return divisions[0]?.idx ?? 0;
}
