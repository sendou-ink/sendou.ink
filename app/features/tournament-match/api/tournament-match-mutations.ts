"use server";

import { reload, respond } from "@solidjs/web";
import * as R from "remeda";
import { instantToSeconds } from "~/db/database-time";
import { db } from "~/db/sql";
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import { OWN_EVENTS_KEYS } from "~/features/availability/api/schedule-queries";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import type {
	RevalidateScope,
	SystemMessageType,
} from "~/features/chat/chat-types";
import * as TournamentHelpdesk from "~/features/helpdesk/core/TournamentHelpdesk";
import * as HelpdeskInbox from "~/features/helpdesk/HelpdeskInbox.server";
import * as HelpdeskTournamentWebhook from "~/features/helpdesk/HelpdeskTournamentWebhook.server";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import { linkStoredMatches } from "~/features/scanner-ingest/core/relink.server";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import * as bracketQueries from "~/features/tournament-bracket/api/tournament-bracket-queries";
import * as Engine from "~/features/tournament-bracket/core/engine";
import { executeBracketOperation } from "~/features/tournament-bracket/core/executeBracketOperation.server";
import * as PickBan from "~/features/tournament-bracket/core/PickBan";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	clearTournamentDataCache,
	refreshTournamentCache,
	requireTournamentOrganizer,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import {
	showsOneGroupAtATime,
	tournamentBracketChannel,
	tournamentChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import { requeueReopenedMatch } from "~/features/tournament-stations/core/requeueReopenedMatch.server";
import { defineFormMutation, defineMutation } from "~/form/mutation.server";
import { databaseTimestampNow, dateToDatabaseTimestamp } from "~/utils/dates";
import { notFound, notFoundIfNullish } from "~/utils/http-errors.server";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import { noDuplicates } from "~/utils/schema";
import { errorIsSqliteUniqueConstraintFailure } from "~/utils/sql";
import { errorToastIfFalsy } from "~/utils/toasts.server";
import { assertUnreachable } from "~/utils/types";
import { executeRoll } from "../core/executeRoll.server";
import * as LeagueScheduling from "../core/LeagueScheduling";
import { resolveMatchMapList } from "../core/mapList.server";
import {
	reportScore as reportGameScore,
	requireCanReportScore,
	requireLeagueSetPlayable,
} from "../core/reportScore.server";
import * as ToRequest from "../core/ToRequest";
import type { FindMatchById } from "../TournamentMatchRepository.server";
import * as TournamentMatchRepository from "../TournamentMatchRepository.server";
import {
	acceptProposalSchema,
	banPickSchema,
	endSetSchema,
	matchRefSchema,
	organizerSetLeagueTimeSchema,
	proposeLeagueTimesSchema,
	reportScoreSchema,
	reportWeaponSchema,
	setActiveRosterSchema,
	undoReportScoreSchema,
	undoWeaponReportSchema,
	updateReportedScoreSchema,
} from "../tournament-match-schemas";
import { tournamentMatchChannel } from "../tournament-match-utils";
import * as queries from "./tournament-match-queries";

/** The set and the list of its league's sets, which shows its score and when it is played. */
const SET_KEYS = [
	queries.tournamentMatchDetails.key,
	queries.tournamentMatches.key,
];

/** The brackets, standings and teams' records, which a set's result changes. */
const RESULTS_SHOWN_KEYS = [
	bracketQueries.tournamentBracketView.key,
	tournamentQueries.tournamentResults.key,
	tournamentQueries.tournamentTeamPage.key,
];

const PROPOSAL_ERROR_MESSAGES: Record<LeagueScheduling.ProposalError, string> =
	{
		NOT_OPEN: "Scheduling is not open for this set",
		BEFORE_PLAYABLE: "The round is not playable that early",
		IN_PAST: "Candidate times must be in the future",
		TOO_MANY: "Too many candidate times",
		ORGANIZER_LOCKED: "The organizer set the time of this set",
	};

/**
 * Reports the winner of the set's current game (`position`, a page out of date just refreshes), advancing the
 * bracket once the game ends the set.
 */
export const reportScore = defineMutation(
	reportScoreSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, tournamentId, match }) => {
			const reported = await reportGameScore({
				match,
				tournament,
				mapList: await resolveMatchMapList({ match, tournament }),
				user,
				position: input.position,
				winnerTeamId: input.winnerTeamId,
				ko: input.ko,
			});

			// the game was already reported, refresh to pick it up
			if (!reported) return matchRefreshed();

			await linkStoredMatches({
				type: "tournament",
				tournamentId,
				tournamentMatchId: match.id,
			});

			// a set ending (or dropped teams' matches ending) changes the layout's bracket state
			const bracketProgressed =
				reported.setOver || reported.endedMatchIds.length > 0;

			await afterMatchChange(
				{ tournament, match },
				{
					emitMatchUpdate: true,
					emitTournamentUpdate: true,
					revalidateScope: bracketProgressed
						? "BRACKET_PROGRESS"
						: "MATCH_RESULTS",
					setIsOver: reported.setOver,
					endedDroppedMatchIds: reported.endedMatchIds,
				},
			);

			return reload({
				revalidate: [
					...SET_KEYS,
					...RESULTS_SHOWN_KEYS,
					queries.tournamentMatchReportedWeapons.key,
					...(bracketProgressed
						? [tournamentQueries.tournamentBracketsState.key]
						: []),
				],
			});
		}),
);

/** Sets which members of a team with subs play the set, by a member of the team or who may report any score. */
export const setActiveRoster = defineMutation(
	setActiveRosterSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, match }) => {
			errorToastIfFalsy(!tournament.everyBracketOver, "Tournament is over");
			errorToastIfFalsy(
				tournament.canReportAnyScore(user) ||
					tournament.teamMemberOfByUser(user)?.id === input.teamId,
				"Unauthorized",
			);
			errorToastIfFalsy(
				input.roster.length === tournament.minMembersPerTeam,
				"Invalid roster length",
			);

			const team = tournament.teamById(input.teamId);
			errorToastIfFalsy(team, "Invalid team id");
			errorToastIfFalsy(
				noDuplicates(input.roster) &&
					input.roster.every((userId) => team.memberUserIds.includes(userId)),
				"Invalid roster",
			);

			await TournamentTeamRepository.setActiveRoster({
				teamId: input.teamId,
				activeRosterUserIds: input.roster,
			});

			await afterMatchChange(
				{ tournament, match },
				{ emitMatchUpdate: true, rostersChanged: true },
			);

			// the active rosters are the tournament's, read by the layout
			return reload({
				revalidate: [
					queries.tournamentMatchDetails.key,
					tournamentQueries.tournamentLayout.key,
				],
			});
		}),
);

/** Undoes the set's last reported game (`position`, a page out of date just refreshes) with its pick/bans. */
export const undoReportScore = defineMutation(
	undoReportScoreSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, tournamentId, match }) => {
			requireCanReportScore({ match, tournament, user });

			const scores = matchScores(match);
			// they are trying to remove score from the past
			if (input.position !== scores[0] + scores[1] - 1) {
				return matchRefreshed();
			}

			const results = await TournamentMatchRepository.findResultsByMatchId(
				match.id,
			);
			const lastResult = results[results.length - 1];
			invariant(lastResult, "Last result is missing");

			logger.info(
				`Undoing score: Position: ${input.position}; User ID: ${user.id}; Match ID: ${match.id}`,
			);

			const pickBanEventNumbersToDelete = await (async () => {
				if (!match.roundMaps?.pickBan) return [];

				const pickBanEvents =
					await TournamentRepository.findPickBanEventsByMatchId(match.id);

				if (match.roundMaps.pickBan === "CUSTOM") {
					const customFlow = match.roundMaps.customFlow;
					if (!customFlow) return [];

					// event DB numbers are 1-indexed
					const threshold =
						customFlow.preSet.length +
						(results.length - 1) * customFlow.postGame.length +
						1;
					return pickBanEvents
						.filter((e) => e.number >= threshold)
						.map((e) => e.number);
				}

				const unplayedPicks = pickBanEvents
					.filter((e) => e.type === "PICK")
					.filter(
						(e) =>
							!results.some(
								(r) => r.stageId === e.stageId && r.mode === e.mode,
							),
					);
				invariant(unplayedPicks.length <= 1, "Too many unplayed picks");

				return unplayedPicks[0] ? [unplayedPicks[0].number] : [];
			})();

			await executeBracketOperation({
				tournamentId,
				tournament,
				operation: (bracketData) =>
					Engine.undoGameResult(bracketData, {
						matchId: match.id,
						lastGameWinnerTeamId: lastResult.winnerTeamId,
					}),
				endDroppedTeams: false,
				inTransaction: async (_result, trx) => {
					await TournamentMatchRepository.deleteResultById(lastResult.id, trx);

					for (const number of pickBanEventNumbersToDelete) {
						await TournamentMatchRepository.deletePickBanEvent(
							{ matchId: match.id, number },
							trx,
						);
					}
				},
			});

			await afterMatchChange(
				{ tournament, match },
				{
					emitMatchUpdate: true,
					emitTournamentUpdate: true,
					revalidateScope: "MATCH_RESULTS",
				},
			);

			return reload({ revalidate: [...SET_KEYS, ...RESULTS_SHOWN_KEYS] });
		}),
);

/**
 * Changes who played a reported game, and in a bracket collecting KOs whether it was one (only while the bracket
 * hasn't progressed past the set), by an organizer. Answers `{ saved: true }`.
 */
export const updateReportedScore = defineMutation(
	updateReportedScoreSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, match }) => {
			requireTournamentOrganizer(tournament, user);
			errorToastIfFalsy(!tournament.ctx.isFinalized, "Tournament is finalized");

			const result = await TournamentMatchRepository.findResultById(
				input.resultId,
			);
			errorToastIfFalsy(result, "Result not found");
			errorToastIfFalsy(
				result.matchId === match.id,
				"Result does not belong to this match",
			);
			errorToastIfFalsy(
				input.rosters[0].length === tournament.minMembersPerTeam &&
					input.rosters[1].length === tournament.minMembersPerTeam,
				"Invalid roster length",
			);

			const teamOne = tournament.teamById(match.opponentOne!.id!)!;
			const teamTwo = tournament.teamById(match.opponentTwo!.id!)!;
			errorToastIfFalsy(
				input.rosters[0].every((userId) =>
					teamOne.memberUserIds.includes(userId),
				) &&
					input.rosters[1].every((userId) =>
						teamTwo.memberUserIds.includes(userId),
					),
				"Invalid roster",
			);

			const bracket = tournament.bracketByIdx(
				tournament.matchIdToBracketIdx(match.id)!,
			)!;
			errorToastIfFalsy(
				!bracket.collectsKos || typeof input.ko === "boolean",
				"KO status is required for this bracket",
			);

			const wasKo = Boolean(result.ko);
			if (typeof input.ko === "boolean" && input.ko !== wasKo) {
				// changing the KO status at this point could retroactively change who advanced from the group
				errorToastIfFalsy(
					tournament.matchCanBeReopened(match.id),
					"Bracket has progressed",
				);
			}

			await db.transaction().execute(async (trx) => {
				if (typeof input.ko === "boolean") {
					await TournamentMatchRepository.updateResultKo(
						{ id: result.id, ko: input.ko },
						trx,
					);
				}

				await TournamentMatchRepository.setParticipants(
					{
						resultId: result.id,
						participants: [
							...input.rosters[0].map((userId) => ({
								userId,
								tournamentTeamId: match.opponentOne!.id!,
							})),
							...input.rosters[1].map((userId) => ({
								userId,
								tournamentTeamId: match.opponentTwo!.id!,
							})),
						],
					},
					trx,
				);
			});

			await afterMatchChange(
				{ tournament, match },
				{ emitMatchUpdate: true, emitTournamentUpdate: true },
			);

			// a changed KO can change the group's standings
			return respond(
				{ saved: true },
				{
					revalidate: [
						queries.tournamentMatchDetails.key,
						...RESULTS_SHOWN_KEYS,
						...tournamentQueries.TOURNAMENT_LAYOUT_KEYS,
					],
				},
			);
		}),
);

/**
 * Records the picking team's pick or ban (a mode, a stage or a map of the map list depending on the round's pick/ban
 * style), by a member of the team or an organizer. `pickBanEventCount` is how many the page showed: a page out of
 * date, or another request recording it first, just refreshes. A custom flow then rolls its next map if it's time.
 */
export const banPick = defineMutation(banPickSchema, async (input, { user }) =>
	withMatch(input, async ({ tournament, match }) => {
		requireLeagueSetPlayable({ match, tournament });

		const results = await TournamentMatchRepository.findResultsByMatchId(
			match.id,
		);

		invariant(
			match.opponentOne?.id && match.opponentTwo?.id,
			"Teams are missing",
		);
		const mapPools = await TournamentTeamRepository.findMapPoolsByTeamIds([
			match.opponentOne.id,
			match.opponentTwo.id,
		]);
		const teamOneCtx = tournament.teamById(match.opponentOne.id);
		const teamTwoCtx = tournament.teamById(match.opponentTwo.id);
		invariant(teamOneCtx && teamTwoCtx, "Teams are missing");
		const teamOne = {
			...teamOneCtx,
			mapPool: mapPools.get(match.opponentOne.id) ?? [],
		};
		const teamTwo = {
			...teamTwoCtx,
			mapPool: mapPools.get(match.opponentTwo.id) ?? [],
		};

		invariant(match.roundMaps, "Missing fields to pick/ban");

		const currentPickBanEvents =
			await TournamentRepository.findPickBanEventsByMatchId(match.id);
		if (input.pickBanEventCount !== currentPickBanEvents.length) {
			return matchRefreshed();
		}

		const mapList = await resolveMatchMapList({
			match,
			tournament,
			pickBanEvents: currentPickBanEvents,
			mapPoolByTeamId: (teamId) => mapPools.get(teamId) ?? [],
		});

		const turnOfResult = PickBan.turnOf({
			results,
			maps: match.roundMaps,
			teams: [
				{ id: match.opponentOne.id, seed: teamOne.seed },
				{ id: match.opponentTwo.id, seed: teamTwo.seed },
			],
			mapList,
			pickBanEventCount: currentPickBanEvents.length,
			matchId: match.id,
		});
		errorToastIfFalsy(turnOfResult, "Not time to pick/ban");
		const pickerTeamId = turnOfResult.teamId;
		const actionType = turnOfResult.action;
		const pickerTeam = pickerTeamId === teamOne.id ? teamOne : teamTwo;
		errorToastIfFalsy(
			tournament.isOrganizer(user) ||
				pickerTeam.memberUserIds.includes(user.id),
			"Unauthorized",
		);

		const isModeAction =
			actionType === "MODE_PICK" || actionType === "MODE_BAN";
		const isCustomStageBan =
			match.roundMaps.pickBan === "CUSTOM" && actionType === "BAN";
		const isMapListBan = match.roundMaps.pickBan === "BAN_2";

		const pickBanLegalityArgs = {
			results,
			maps: match.roundMaps,
			toSetMapPool: tournament.organizerPickedMapPool,
			mapList,
			teams: [teamOne, teamTwo] as [PickBan.MapPoolTeam, PickBan.MapPoolTeam],
			pickerTeamId,
			pickBanEvents: currentPickBanEvents,
		};

		if (isModeAction) {
			errorToastIfFalsy(input.mode, "Mode is required for mode actions");
			errorToastIfFalsy(
				PickBan.isModeLegal({
					mode: input.mode,
					...pickBanLegalityArgs,
				}),
				"Illegal mode",
			);
		} else if (isCustomStageBan) {
			errorToastIfFalsy(
				typeof input.stageId === "number",
				"Stage is required for stage ban",
			);
			errorToastIfFalsy(
				PickBan.isStageLegal({
					stageId: input.stageId,
					...pickBanLegalityArgs,
				}),
				"Illegal stage ban",
			);
		} else if (isMapListBan) {
			errorToastIfFalsy(
				typeof input.mapListIndex === "number",
				"Map list index is required for map list bans",
			);
			errorToastIfFalsy(
				PickBan.isMapListIndexLegal({
					mapListIndex: input.mapListIndex,
					...pickBanLegalityArgs,
				}),
				"Illegal ban",
			);
		} else {
			errorToastIfFalsy(
				typeof input.stageId === "number" && input.mode,
				"Stage and mode are required for map actions",
			);
			errorToastIfFalsy(
				PickBan.isLegal({
					map: { stageId: input.stageId, mode: input.mode },
					...pickBanLegalityArgs,
				}),
				"Illegal pick",
			);
		}

		const eventType = (() => {
			if (match.roundMaps.pickBan === "CUSTOM") {
				// the no-mode-repeat restriction only applies while choosing, not to the stored event
				return actionType === "PICK_NO_MODE_REPEAT"
					? ("PICK" as const)
					: actionType;
			}
			if (isMapListBan) return "BAN" as const;
			return "PICK" as const;
		})();

		const bannedMapListMap = isMapListBan
			? mapList?.[input.mapListIndex!]
			: undefined;

		try {
			await TournamentRepository.insertPickBanEvent({
				authorId: user.id,
				matchId: match.id,
				stageId:
					bannedMapListMap?.stageId ?? (isModeAction ? null : input.stageId!),
				mode:
					bannedMapListMap?.mode ??
					(isCustomStageBan ? null : (input.mode ?? null)),
				mapListIndex: isMapListBan ? input.mapListIndex! : null,
				number: currentPickBanEvents.length + 1,
				type: eventType,
			});
		} catch (error) {
			// another request already recorded this pick/ban, refresh to pick it up
			if (errorIsSqliteUniqueConstraintFailure(error)) {
				return matchRefreshed();
			}
			throw error;
		}

		const chatMessageType = pickBanChatMessageType(actionType);
		if (match.chatRoomId && chatMessageType) {
			void ChatSystemMessage.sendPersisted({
				roomId: match.chatRoomId,
				type: chatMessageType,
				authorUserId: user.id,
			});
		}

		if (match.roundMaps.pickBan === "CUSTOM" && match.roundMaps.customFlow) {
			const updatedEvents =
				await TournamentRepository.findPickBanEventsByMatchId(match.id);
			await executeRoll({
				matchId: match.id,
				maps: match.roundMaps,
				pickBanEvents: updatedEvents,
				results,
				teams: [teamOne, teamTwo],
				toSetMapPool: tournament.organizerPickedMapPool,
			});
		}

		await afterMatchChange(
			{ tournament, match },
			{ emitMatchUpdate: true, revalidateScope: "MATCH_RESULTS" },
		);

		return matchRefreshed();
	}),
);

/**
 * Reopens a finished set by undoing its deciding game (a set ended by an organizer keeps its games), by an organizer
 * while the bracket hasn't progressed past it.
 */
export const reopenMatch = defineMutation(
	matchRefSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, tournamentId, match }) => {
			requireTournamentOrganizer(tournament, user);
			errorToastIfFalsy(
				tournament.matchCanBeReopened(match.id),
				"Match can't be reopened, bracket has progressed",
			);

			const results = await TournamentMatchRepository.findResultsByMatchId(
				match.id,
			);
			const lastResult = results[results.length - 1];

			const followingMatches = tournament.followingMatches(match.id);
			const bracketFormat = tournament.bracketByIdx(
				tournament.matchIdToBracketIdx(match.id)!,
			)!.type;
			const { result: reopened } = await executeBracketOperation({
				tournamentId,
				tournament,
				operation: (bracketData) =>
					Engine.reopenMatch(bracketData, {
						matchId: match.id,
						lastGameWinnerTeamId: lastResult?.winnerTeamId ?? null,
					}),
				endDroppedTeams: false,
				inTransaction: async (result, trx) => {
					// round robin edge case: leave the match as is, lock it and unlock later to continue (should not really ever happen)
					if (bracketFormat !== "round_robin") {
						for (const followingMatch of followingMatches) {
							await TournamentMatchRepository.deletePickBanEventsByMatchId(
								followingMatch.id,
								trx,
							);
						}
					}

					// a force-ended set inserted no result for the forced win, so its last result is a
					// played game that must stay or the score desyncs from the results
					if (!result.endedEarly) {
						invariant(lastResult, "Last result is missing");
						await TournamentMatchRepository.deleteResultById(
							lastResult.id,
							trx,
						);
					}
				},
			});

			logger.info(
				`Reopening match: User ID: ${user.id}; Match ID: ${match.id}; Ended early: ${reopened.endedEarly}`,
			);

			await afterMatchChange(
				{ tournament, match },
				{
					emitMatchUpdate: true,
					emitTournamentUpdate: true,
					emitStatusUpdate: true,
					isReopened: true,
					// teams pulled back out of following matches: their "waiting for teams" pages revalidate too
					followingMatchIds: followingMatches.map(
						(followingMatch) => followingMatch.id,
					),
				},
			);

			return reload({
				revalidate: [
					...SET_KEYS,
					...RESULTS_SHOWN_KEYS,
					...tournamentQueries.TOURNAMENT_LAYOUT_KEYS,
				],
			});
		}),
);

/**
 * Ends an ongoing set for the given winner (`null`: one at random), by an organizer. Weapons reported in advance for
 * maps beyond the games played are dropped.
 */
export const endSet = defineMutation(endSetSchema, async (input, { user }) =>
	withMatch(input, async ({ tournament, tournamentId, match }) => {
		requireTournamentOrganizer(tournament, user);
		errorToastIfFalsy(
			match.opponentOne?.id && match.opponentTwo?.id,
			"Teams are missing",
		);
		errorToastIfFalsy(!match.winnerSide, "Match is already over");

		const winnerTeamId = (() => {
			if (input.winnerTeamId) {
				errorToastIfFalsy(
					input.winnerTeamId === match.opponentOne.id ||
						input.winnerTeamId === match.opponentTwo.id,
					"Invalid winner team id",
				);
				return input.winnerTeamId;
			}

			return Math.random() < 0.5 ? match.opponentOne.id : match.opponentTwo.id;
		})();

		logger.info(
			`Ending set by organizer: User ID: ${user.id}; Match ID: ${match.id}; Winner: ${winnerTeamId}; Random: ${!input.winnerTeamId}`,
		);

		const { endedMatchIds } = await executeBracketOperation({
			tournamentId,
			tournament,
			operation: (bracketData) =>
				Engine.endSet(bracketData, {
					matchId: match.id,
					winnerTeamId,
				}),
			endDroppedTeams: true,
		});

		// no further games: trim weapons reported in advance for maps beyond the games played
		const playedResults = await TournamentMatchRepository.findResultsByMatchId(
			match.id,
		);
		await ReportedWeaponRepository.deleteExtraByTournamentMatchId({
			tournamentMatchId: match.id,
			gameCount: playedResults.length,
		});

		await afterMatchChange(
			{ tournament, match },
			{
				emitMatchUpdate: true,
				emitTournamentUpdate: true,
				setIsOver: true,
				revalidateScope: "BRACKET_PROGRESS",
				endedDroppedMatchIds: endedMatchIds,
			},
		);

		return reload({
			revalidate: [
				...SET_KEYS,
				...RESULTS_SHOWN_KEYS,
				queries.tournamentMatchReportedWeapons.key,
				tournamentQueries.tournamentBracketsState.key,
			],
		});
	}),
);

/** Reports the weapon the viewer played a map of the set with, while the tournament takes weapon reports. */
export const reportWeapon = defineMutation(
	reportWeaponSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, match }) => {
			requireWeaponReportingOpen({ tournament, match, user });
			errorToastIfFalsy(
				input.mapIndex < match.roundMaps.count,
				"Map out of range",
			);

			await ReportedWeaponRepository.upsertOwnTournament({
				tournamentMatchId: match.id,
				mapIndex: input.mapIndex,
				weaponSplId: input.weaponSplId,
				createdAt: dateToDatabaseTimestamp(tournament.ctx.startsAt),
			});

			broadcastReportedWeapons(match.id);

			return reportedWeaponsRefreshed();
		}),
);

export const undoWeaponReport = defineMutation(
	undoWeaponReportSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, match }) => {
			requireWeaponReportingOpen({ tournament, match, user });

			await ReportedWeaponRepository.deleteOwnByMapIndexTournament({
				tournamentMatchId: match.id,
				mapIndex: input.mapIndex,
			});

			broadcastReportedWeapons(match.id);

			return reportedWeaponsRefreshed();
		}),
);

/**
 * Puts up the viewer's team's candidate times for its league set, replacing the ones it had up. The other team is
 * notified, and the match chat told unless the team announced candidates just now.
 */
export const proposeTimes = defineFormMutation(
	proposeLeagueTimesSchema,
	async (values, { user }) =>
		withMatch(values, async ({ tournament, tournamentId, match }) => {
			const team = leagueTeamOfUser(tournament, match, user.id);
			errorToastIfFalsy(team, "Not a member of either team");

			const schedule = leagueSchedule(tournament, match);
			const proposals =
				await TournamentMatchRepository.findScheduleProposalsByMatchId(
					match.id,
				);
			const proposedAts = R.unique(values.times.map(instantToSeconds));
			const error = LeagueScheduling.validateProposals({
				proposedAts,
				existingProposedAts: proposals
					.filter((proposal) => proposal.tournamentTeamId === team.id)
					.map((proposal) => proposal.proposedAt),
				phase: schedule.phase,
				isPlayableAt: match.roundIsPlayableAt,
				now: schedule.now,
				setByOrganizer: Boolean(match.scheduleSetByOrganizer),
			});
			errorToastIfFalsy(!error, PROPOSAL_ERROR_MESSAGES[error ?? "NOT_OPEN"]);

			const added = await TournamentMatchRepository.replaceScheduleProposals({
				matchId: match.id,
				tournamentTeamId: team.id,
				authorId: user.id,
				proposedAts,
			});

			if (added.length > 0) {
				const [latestMessage] = match.chatRoomId
					? await ChatRepository.findAllMessagesByRoomId(match.chatRoomId, {
							limit: 1,
						})
					: [];
				if (
					LeagueScheduling.shouldAnnounceProposals({
						latestMessage,
						teamMemberUserIds: team.memberUserIds,
						now: schedule.now,
					})
				) {
					sendMatchChatMessage(match, "LEAGUE_TIMES_PROPOSED", user.id);
				}
				notify({
					userIds: team.opponent.memberUserIds,
					notification: {
						type: "TO_LEAGUE_TIMES_PROPOSED",
						meta: {
							tournamentId,
							matchId: match.id,
							opponentTeamName: team.name,
						},
						pictureUrl: tournament.ctx.logoUrl,
					},
				});
			}

			await afterMatchChange({ tournament, match }, { emitMatchUpdate: true });

			return matchRefreshed();
		}),
);

/**
 * Schedules the league set at a candidate time, picked by the other team than the one that put it up or set by an
 * organizer. Once an organizer has set the time, only an organizer can change it.
 */
export const acceptProposal = defineMutation(
	acceptProposalSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, match }) => {
			const schedule = leagueSchedule(tournament, match);
			errorToastIfFalsy(
				LeagueScheduling.isBoardOpen(schedule.phase),
				"Set can't be scheduled",
			);

			const proposal = notFoundIfNullish(
				await TournamentMatchRepository.findScheduleProposalById(
					input.proposalId,
				),
			);
			errorToastIfFalsy(
				proposal.matchId === match.id,
				"Not this set's candidate",
			);

			const team = leagueTeamOfUser(tournament, match, user.id);
			const isOtherTeamsCandidate =
				team !== null && proposal.tournamentTeamId !== team.id;
			const isOrganizer = tournament.isOrganizer(user);
			errorToastIfFalsy(
				isOtherTeamsCandidate || isOrganizer,
				"Only the other team can pick a candidate",
			);
			errorToastIfFalsy(
				!match.scheduleSetByOrganizer || isOrganizer,
				"The organizer set the time of this set",
			);
			errorToastIfFalsy(
				LeagueScheduling.isAcceptableProposal({
					proposedAt: proposal.proposedAt,
					now: schedule.now,
				}),
				"The time has already passed",
			);

			const setByOrganizer = !isOtherTeamsCandidate;
			await TournamentMatchRepository.scheduleMatch({
				matchId: match.id,
				scheduledAt: proposal.proposedAt,
				setByOrganizer,
			});

			sendMatchChatMessage(
				match,
				setByOrganizer ? "LEAGUE_TIME_SET_BY_ORGANIZER" : "LEAGUE_TIME_PICKED",
				user.id,
			);
			await notifyLeagueMatchScheduled({
				tournament,
				match,
				actorId: user.id,
			});

			await afterMatchChange({ tournament, match }, { emitMatchUpdate: true });

			return setScheduled();
		}),
);

/** Keeps the league set's agreed time, turning down the other team's candidates for moving it. */
export const rejectReschedule = defineMutation(
	matchRefSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, match }) => {
			const team = leagueTeamOfUser(tournament, match, user.id);
			errorToastIfFalsy(team, "Not a member of either team");
			errorToastIfFalsy(match.scheduledAt !== null, "Set has no time yet");

			const deletedCount =
				await TournamentMatchRepository.deleteScheduleProposalsByTeam({
					matchId: match.id,
					tournamentTeamId: team.opponent.id,
				});

			if (deletedCount > 0) {
				sendMatchChatMessage(match, "LEAGUE_RESCHEDULE_DECLINED", user.id);
			}

			await afterMatchChange(
				{ tournament, match },
				{ emitMatchUpdate: deletedCount > 0 },
			);

			return matchRefreshed();
		}),
);

/** Sets when the league set is played, by an organizer, which closes the candidate board for the teams. */
export const organizerSetTime = defineFormMutation(
	organizerSetLeagueTimeSchema,
	async (values, { user }) =>
		withMatch(values, async ({ tournament, match }) => {
			requireTournamentOrganizer(tournament, user);
			errorToastIfFalsy(
				leagueSchedule(tournament, match).phase !== "CLOSED",
				"Set can't be scheduled",
			);

			await TournamentMatchRepository.scheduleMatch({
				matchId: match.id,
				scheduledAt: instantToSeconds(values.scheduledAt),
				setByOrganizer: true,
			});

			sendMatchChatMessage(match, "LEAGUE_TIME_SET_BY_ORGANIZER", user.id);
			await notifyLeagueMatchScheduled({
				tournament,
				match,
				actorId: user.id,
			});

			await afterMatchChange({ tournament, match }, { emitMatchUpdate: true });

			return setScheduled();
		}),
);

/**
 * Asks for a tournament organizer to come to the set, by a player of it: the match chat, the helpdesk inbox and the
 * tournament's helpdesk webhook are told. A request the other team made first just refreshes.
 */
export const requestTo = defineMutation(
	matchRefSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, tournamentId, match }) => {
			const requestingTeamId = teamIdOfPlayer(match, user.id);
			errorToastIfFalsy(
				ToRequest.canRequest({
					helpdeskEnabled: TournamentHelpdesk.settingsOf(
						tournament.ctx.settings,
					).enabled,
					isFinalized: Boolean(tournament.ctx.isFinalized),
					matchStatus: tournament.matchStatusById(match.id),
					viewerTeamId: requestingTeamId,
				}),
				"Can't request a TO to this match",
			);

			try {
				await TournamentMatchRepository.insertToRequest({
					matchId: match.id,
					tournamentTeamId: requestingTeamId!,
				});
			} catch (error) {
				// the other team asked first, refresh to pick it up
				if (errorIsSqliteUniqueConstraintFailure(error)) {
					return matchRefreshed();
				}
				throw error;
			}

			sendMatchChatMessage(match, "TO_REQUESTED", user.id);
			HelpdeskInbox.notifyChanged({ tournamentId });
			await HelpdeskTournamentWebhook.sendToRequest({
				tournament,
				matchId: match.id,
				tournamentTeamId: requestingTeamId!,
				requester: user,
			});

			await afterMatchChange({ tournament, match }, { emitMatchUpdate: true });

			return matchRefreshed();
		}),
);

/** Takes the set's open TO request ("I'm on it"), by an organizer. */
export const clearToRequest = defineMutation(
	matchRefSchema,
	async (input, { user }) =>
		withMatch(input, async ({ tournament, tournamentId, match }) => {
			requireTournamentOrganizer(tournament, user);

			const cleared =
				await TournamentMatchRepository.clearOpenToRequestByMatchId(match.id);
			if (!cleared) return matchRefreshed();

			sendMatchChatMessage(match, "TO_REQUEST_TAKEN", user.id);
			HelpdeskInbox.notifyChanged({ tournamentId });

			await afterMatchChange({ tournament, match }, { emitMatchUpdate: true });

			// the helpdesk tab's count of the layout
			return reload({
				revalidate: [
					queries.tournamentMatchDetails.key,
					tournamentQueries.tournamentLayout.key,
				],
			});
		}),
);

/** What a change to the set touched, for {@link afterMatchChange}. */
interface MatchChange {
	/** Refetch the pages showing the set (and the matches named by the fields below). */
	emitMatchUpdate?: boolean;
	/** Refetch the tournament's pages showing it, and reassign the stations. */
	emitTournamentUpdate?: boolean;
	/** Lets broadcast receivers skip refetching the tournament layout's queries the change can't touch. */
	revalidateScope?: RevalidateScope;
	setIsOver?: boolean;
	emitStatusUpdate?: boolean;
	rostersChanged?: boolean;
	/** Matches of teams that dropped out, ended as a side effect of the bracket advancing. */
	endedDroppedMatchIds?: number[];
	/** Matches teams were pulled back out of by a reopen. */
	followingMatchIds?: number[];
	isReopened?: boolean;
}

/** Runs `handler` with the tournament and the set of `input`, a 404 for a set of another tournament. */
async function withMatch<T>(
	input: { tournamentId: number; matchId: number },
	handler: (args: {
		tournament: Tournament;
		tournamentId: number;
		match: NonNullable<FindMatchById>;
	}) => Promise<T>,
) {
	const { tournament, tournamentId } = await tournamentFromParams(
		{ id: String(input.tournamentId) },
		{ for: "action" },
	);
	const match = notFoundIfNullish(
		await TournamentMatchRepository.findMatchById(input.matchId),
	);

	if (match.tournamentId !== tournamentId) {
		notFound();
	}

	return handler({ tournament, tournamentId, match });
}

/**
 * After a change to the set: clears the tournament's cached data, requeues a reopened set on its stream, reassigns
 * the stations, refreshes the header status of everyone whose set started or ended, and has the pages showing what
 * changed refetch.
 */
async function afterMatchChange(
	{
		tournament,
		match,
	}: { tournament: Tournament; match: NonNullable<FindMatchById> },
	change: MatchChange,
) {
	const tournamentId = tournament.ctx.id;
	let followingMatchIds = change.followingMatchIds ?? [];

	clearTournamentDataCache(tournamentId, {
		keepRosters: !change.rostersChanged,
	});

	if (change.isReopened) {
		await requeueReopenedMatch({
			tournament: await refreshTournamentCache(tournamentId),
			matchId: match.id,
		});
	}

	if (change.emitTournamentUpdate) {
		await autoAssignStations(tournament);
	}

	// refresh RunningTournaments so the sidebar doesn't show stale matches while the TO delays finalizing
	if (change.setIsOver || change.emitStatusUpdate) {
		const refreshedTournament = await refreshTournamentCache(tournamentId);
		const followingMatches = refreshedTournament.followingMatches(match.id);

		if (change.setIsOver) {
			// teams just advanced into following matches: their "waiting for teams" pages revalidate too
			followingMatchIds = followingMatches.map(
				(followingMatch) => followingMatch.id,
			);
		}

		ChatSystemMessage.notifyStatusChanged([
			...match.players.map((player) => player.id),
			...followingMatches.flatMap((followingMatch) =>
				[followingMatch.opponent1?.id, followingMatch.opponent2?.id].flatMap(
					(teamId) =>
						typeof teamId === "number"
							? (refreshedTournament.teamById(teamId)?.memberUserIds ?? [])
							: [],
				),
			),
		]);
	}

	const revalidateScope = change.revalidateScope;

	if (change.emitMatchUpdate) {
		const otherMatchIdsToRevalidate = Array.from(
			new Set([...(change.endedDroppedMatchIds ?? []), ...followingMatchIds]),
		).filter((id) => id !== match.id);

		ChatSystemMessage.send([
			{
				channel: tournamentMatchChannel(match.id),
				revalidateScope,
			},
			...otherMatchIdsToRevalidate.map((id) => ({
				channel: tournamentMatchChannel(id),
				revalidateScope,
			})),
		]);
	}
	if (change.emitTournamentUpdate) {
		ChatSystemMessage.send([
			{
				channel:
					revalidateScope === "MATCH_RESULTS"
						? matchResultsRoom(tournament, match)
						: tournamentChannel(tournamentId),
				revalidateScope,
			},
		]);
	}
}

/** Weapon reports are read by their own query only: unlike in {@link afterMatchChange} the tournament's cached data stands. */
function broadcastReportedWeapons(matchId: number) {
	ChatSystemMessage.send({
		channel: tournamentMatchChannel(matchId),
		revalidateScope: "REPORTED_WEAPONS",
	});
}

function matchRefreshed() {
	return reload({ revalidate: [queries.tournamentMatchDetails.key] });
}

/** The set refreshed with where else its time shows, the viewer's own events included when they play it. */
function setScheduled() {
	return reload({ revalidate: [...SET_KEYS, ...OWN_EVENTS_KEYS] });
}

function reportedWeaponsRefreshed() {
	return reload({ revalidate: [queries.tournamentMatchReportedWeapons.key] });
}

function matchScores(match: NonNullable<FindMatchById>): [number, number] {
	return [match.opponentOne?.score ?? 0, match.opponentTwo?.score ?? 0];
}

function requireWeaponReportingOpen({
	tournament,
	match,
	user,
}: {
	tournament: Tournament;
	match: NonNullable<FindMatchById>;
	user: AuthenticatedUser;
}) {
	errorToastIfFalsy(
		match.players.some((p) => p.id === user.id),
		"Unauthorized",
	);
	errorToastIfFalsy(
		tournament.weaponReportingOpen,
		"Weapon reporting is closed",
	);
}

function leagueSchedule(
	tournament: Tournament,
	match: NonNullable<FindMatchById>,
) {
	const now = databaseTimestampNow();

	return {
		now,
		phase: LeagueScheduling.phaseOfMatch({
			match,
			hasScheduling: tournament.matchHasScheduling(match.id),
			now,
		}),
	};
}

/** The user's team of the set with the opposing team's roster next to it, null when they play for neither. */
function leagueTeamOfUser(
	tournament: Tournament,
	match: NonNullable<FindMatchById>,
	userId: number,
) {
	const teamIds = [match.opponentOne?.id, match.opponentTwo?.id];
	const ownTeamId = match.players.find(
		(player) => player.id === userId,
	)?.tournamentTeamId;
	const opponentId = teamIds.find(
		(teamId) => typeof teamId === "number" && teamId !== ownTeamId,
	);
	if (typeof ownTeamId !== "number" || typeof opponentId !== "number") {
		return null;
	}

	const nameOf = (teamId: number) => tournament.teamById(teamId)?.name ?? "";

	const memberUserIdsOf = (teamId: number) =>
		match.players
			.filter((player) => player.tournamentTeamId === teamId)
			.map((player) => player.id);

	return {
		id: ownTeamId,
		name: nameOf(ownTeamId),
		memberUserIds: memberUserIdsOf(ownTeamId),
		opponent: {
			id: opponentId,
			name: nameOf(opponentId),
			memberUserIds: memberUserIdsOf(opponentId),
		},
	};
}

/** The team of the match the user plays for, `null` when they play for neither. */
function teamIdOfPlayer(match: NonNullable<FindMatchById>, userId: number) {
	return (
		match.players.find((player) => player.id === userId)?.tournamentTeamId ??
		null
	);
}

function sendMatchChatMessage(
	match: NonNullable<FindMatchById>,
	type: SystemMessageType,
	authorUserId: number,
) {
	if (!match.chatRoomId) return;

	void ChatSystemMessage.sendPersisted({
		roomId: match.chatRoomId,
		type,
		authorUserId,
	});
}

/** Both rosters learn the set has a time; each is told the other team's name. */
async function notifyLeagueMatchScheduled({
	tournament,
	match,
	actorId,
}: {
	tournament: Tournament;
	match: NonNullable<FindMatchById>;
	actorId: number;
}) {
	await resolveNotifications({
		userIds: match.players.map((player) => player.id),
		type: "TO_LEAGUE_MATCH_STARTING_SOON",
		meta: { matchId: match.id },
	});

	for (const player of match.players) {
		const team = leagueTeamOfUser(tournament, match, player.id);
		if (!team) continue;

		notify({
			userIds: [player.id],
			defaultSeenUserIds: [actorId],
			notification: {
				type: "TO_LEAGUE_MATCH_SCHEDULED",
				meta: {
					tournamentId: tournament.ctx.id,
					matchId: match.id,
					opponentTeamName: team.opponent.name,
				},
				pictureUrl: tournament.ctx.logoUrl,
			},
		});
	}
}

/** Room of the brackets page views rendering this match; the whole tournament's room if its bracket can't be resolved. */
function matchResultsRoom(
	tournament: Tournament,
	match: NonNullable<FindMatchById>,
) {
	const bracketIdx = tournament.matchIdToBracketIdx(match.id);

	if (typeof bracketIdx !== "number") {
		logger.error("matchResultsRoom: Bracket not found");
		return tournamentChannel(tournament.ctx.id);
	}

	const { type, settings } =
		tournament.ctx.settings.bracketProgression[bracketIdx];

	return tournamentBracketChannel({
		tournamentId: tournament.ctx.id,
		bracketIdx,
		groupId: showsOneGroupAtATime({ type, settings }) ? match.groupId : null,
	});
}

/** What the match chat reports the pick/ban as, so both teams see who on the picking team acted. */
function pickBanChatMessageType(
	actionType: PickBan.TurnOfResult["action"],
): SystemMessageType | null {
	switch (actionType) {
		case "PICK":
		case "PICK_NO_MODE_REPEAT":
			return "MAP_PICKED";
		case "BAN":
			return "MAP_BANNED";
		case "MODE_PICK":
			return "MODE_PICKED";
		case "MODE_BAN":
			return "MODE_BANNED";
		// the server's own step, never a team's turn
		case "ROLL":
			return null;
		default:
			assertUnreachable(actionType);
	}
}
