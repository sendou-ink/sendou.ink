import * as R from "remeda";
import { db } from "~/db/sql";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import type { SystemMessageType } from "~/features/chat/chat-types";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import type { StreamAccount } from "~/features/live-streams/live-streams-constants";
import { notify } from "~/features/notifications/core/notify.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import { linkStoredMatches } from "~/features/scanner-ingest/core/relink.server";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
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
	matchPageParamsSchema,
	matchSchema,
} from "~/features/tournament-bracket/tournament-bracket-schemas";
import {
	showsOneGroupAtATime,
	tournamentBracketChannel,
	tournamentChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import * as TournamentMatchRepository from "~/features/tournament-match/TournamentMatchRepository.server";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import { requeueReopenedMatch } from "~/features/tournament-stations/core/requeueReopenedMatch.server";
import { defineAction } from "~/form/define-action.server";
import { databaseTimestampNow, dateToDatabaseTimestamp } from "~/utils/dates";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import {
	errorToastIfFalsy,
	notFound,
	notFoundIfNullish,
	parseParams,
} from "~/utils/remix.server";
import { noDuplicates } from "~/utils/schema";
import { errorIsSqliteUniqueConstraintFailure } from "~/utils/sql";
import { assertUnreachable } from "~/utils/types";
import { executeRoll } from "../core/executeRoll.server";
import * as LeagueScheduling from "../core/LeagueScheduling";
import { resolveMatchMapList } from "../core/mapList.server";
import {
	reportScore,
	requireCanReportScore,
	requireLeagueSetPlayable,
} from "../core/reportScore.server";
import type { FindMatchById } from "../TournamentMatchRepository.server";
import { tournamentMatchChannel } from "../tournament-match-utils";

export const action = defineAction(
	{ body: matchSchema },
	async ({ params, body }) => {
		const { tournament, tournamentId, user } = await tournamentFromParams(
			params,
			{ for: "action" },
		);
		const { mid: matchId } = parseParams({
			params,
			schema: matchPageParamsSchema,
		});
		const match = notFoundIfNullish(
			await TournamentMatchRepository.findMatchById(matchId),
		);

		if (match.tournamentId !== tournamentId) {
			notFound();
		}

		const scores: [number, number] = [
			match.opponentOne?.score ?? 0,
			match.opponentTwo?.score ?? 0,
		];

		let emitMatchUpdate = false;
		let emitTournamentUpdate = false;
		// lets broadcast receivers skip revalidating the tournament layout and root loaders
		let onlyMatchResultsChanged = false;
		let setIsOver = false;
		let emitStatusUpdate = false;
		let rostersChanged = false;
		let endedDroppedMatchIds: number[] = [];
		let followingMatchIds: number[] = [];
		let isReopened = false;

		switch (body._action) {
			case "REPORT_SCORE": {
				const reported = await reportScore({
					match,
					tournament,
					mapList: await resolveMatchMapList({ match, tournament }),
					user,
					position: body.position,
					winnerTeamId: body.winnerTeamId,
					ko: body.ko,
				});

				// the game was already reported, let their page refresh to pick it up
				if (!reported) return null;

				await linkStoredMatches({
					type: "tournament",
					tournamentId,
					tournamentMatchId: match.id,
				});

				endedDroppedMatchIds = reported.endedMatchIds;
				setIsOver = reported.setOver;

				emitMatchUpdate = true;
				emitTournamentUpdate = true;
				// a set ending (or dropped teams' matches ending) changes the layout's bracketsMeta
				onlyMatchResultsChanged =
					!setIsOver && endedDroppedMatchIds.length === 0;

				break;
			}
			case "SET_ACTIVE_ROSTER": {
				errorToastIfFalsy(!tournament.everyBracketOver, "Tournament is over");
				errorToastIfFalsy(
					tournament.canReportAnyScore(user) ||
						tournament.teamMemberOfByUser(user)?.id === body.teamId,
					"Unauthorized",
				);
				errorToastIfFalsy(
					body.roster.length === tournament.minMembersPerTeam,
					"Invalid roster length",
				);

				const team = tournament.teamById(body.teamId);
				errorToastIfFalsy(team, "Invalid team id");
				errorToastIfFalsy(
					noDuplicates(body.roster) &&
						body.roster.every((userId) => team.memberUserIds.includes(userId)),
					"Invalid roster",
				);

				await TournamentTeamRepository.setActiveRoster({
					teamId: body.teamId,
					activeRosterUserIds: body.roster,
				});

				emitMatchUpdate = true;
				rostersChanged = true;

				break;
			}
			case "UNDO_REPORT_SCORE": {
				requireCanReportScore({ match, tournament, user });
				// they are trying to remove score from the past
				if (body.position !== scores[0] + scores[1] - 1) {
					return null;
				}

				const results =
					await TournamentMatchRepository.findResultsByMatchId(matchId);
				const lastResult = results[results.length - 1];
				invariant(lastResult, "Last result is missing");

				logger.info(
					`Undoing score: Position: ${body.position}; User ID: ${user.id}; Match ID: ${match.id}`,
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
						await TournamentMatchRepository.deleteResultById(
							lastResult.id,
							trx,
						);

						for (const number of pickBanEventNumbersToDelete) {
							await TournamentMatchRepository.deletePickBanEvent(
								{ matchId, number },
								trx,
							);
						}
					},
				});

				emitMatchUpdate = true;
				emitTournamentUpdate = true;

				break;
			}
			case "UPDATE_REPORTED_SCORE": {
				requireTournamentOrganizer(tournament, user);
				errorToastIfFalsy(
					!tournament.ctx.isFinalized,
					"Tournament is finalized",
				);

				const result = await TournamentMatchRepository.findResultById(
					body.resultId,
				);
				errorToastIfFalsy(result, "Result not found");
				errorToastIfFalsy(
					result.matchId === matchId,
					"Result does not belong to this match",
				);
				errorToastIfFalsy(
					body.rosters[0].length === tournament.minMembersPerTeam &&
						body.rosters[1].length === tournament.minMembersPerTeam,
					"Invalid roster length",
				);

				const teamOne = tournament.teamById(match.opponentOne!.id!)!;
				const teamTwo = tournament.teamById(match.opponentTwo!.id!)!;
				errorToastIfFalsy(
					body.rosters[0].every((userId) =>
						teamOne.memberUserIds.includes(userId),
					) &&
						body.rosters[1].every((userId) =>
							teamTwo.memberUserIds.includes(userId),
						),
					"Invalid roster",
				);

				const bracket = tournament.bracketByIdx(
					tournament.matchIdToBracketIdx(match.id)!,
				)!;
				errorToastIfFalsy(
					!bracket.collectsKos || typeof body.ko === "boolean",
					"KO status is required for this bracket",
				);

				const wasKo = Boolean(result.ko);
				if (typeof body.ko === "boolean" && body.ko !== wasKo) {
					// changing the KO status at this point could retroactively change who advanced from the group
					errorToastIfFalsy(
						tournament.matchCanBeReopened(match.id),
						"Bracket has progressed",
					);
				}

				await db.transaction().execute(async (trx) => {
					if (typeof body.ko === "boolean") {
						await TournamentMatchRepository.updateResultKo(
							{ id: result.id, ko: body.ko },
							trx,
						);
					}

					await TournamentMatchRepository.setParticipants(
						{
							resultId: result.id,
							participants: [
								...body.rosters[0].map((userId) => ({
									userId,
									tournamentTeamId: match.opponentOne!.id!,
								})),
								...body.rosters[1].map((userId) => ({
									userId,
									tournamentTeamId: match.opponentTwo!.id!,
								})),
							],
						},
						trx,
					);
				});

				emitMatchUpdate = true;
				emitTournamentUpdate = true;

				break;
			}
			case "BAN_PICK": {
				requireLeagueSetPlayable({ match, tournament });

				const results =
					await TournamentMatchRepository.findResultsByMatchId(matchId);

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
					teams: [teamOne, teamTwo] as [
						PickBan.MapPoolTeam,
						PickBan.MapPoolTeam,
					],
					pickerTeamId,
					pickBanEvents: currentPickBanEvents,
				};

				if (isModeAction) {
					errorToastIfFalsy(body.mode, "Mode is required for mode actions");
					errorToastIfFalsy(
						PickBan.isModeLegal({
							mode: body.mode,
							...pickBanLegalityArgs,
						}),
						"Illegal mode",
					);
				} else if (isCustomStageBan) {
					errorToastIfFalsy(
						typeof body.stageId === "number",
						"Stage is required for stage ban",
					);
					errorToastIfFalsy(
						PickBan.isStageLegal({
							stageId: body.stageId,
							...pickBanLegalityArgs,
						}),
						"Illegal stage ban",
					);
				} else if (isMapListBan) {
					errorToastIfFalsy(
						typeof body.mapListIndex === "number",
						"Map list index is required for map list bans",
					);
					errorToastIfFalsy(
						PickBan.isMapListIndexLegal({
							mapListIndex: body.mapListIndex,
							...pickBanLegalityArgs,
						}),
						"Illegal ban",
					);
				} else {
					errorToastIfFalsy(
						typeof body.stageId === "number" && body.mode,
						"Stage and mode are required for map actions",
					);
					errorToastIfFalsy(
						PickBan.isLegal({
							map: { stageId: body.stageId, mode: body.mode },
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
					? mapList?.[body.mapListIndex!]
					: undefined;

				try {
					await TournamentRepository.insertPickBanEvent({
						authorId: user.id,
						matchId: match.id,
						stageId:
							bannedMapListMap?.stageId ??
							(isModeAction ? null : body.stageId!),
						mode:
							bannedMapListMap?.mode ??
							(isCustomStageBan ? null : (body.mode ?? null)),
						mapListIndex: isMapListBan ? body.mapListIndex! : null,
						number: currentPickBanEvents.length + 1,
						type: eventType,
					});
				} catch (error) {
					// another request already recorded this pick/ban, let their page refresh to pick it up
					if (errorIsSqliteUniqueConstraintFailure(error)) {
						return null;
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

				if (
					match.roundMaps.pickBan === "CUSTOM" &&
					match.roundMaps.customFlow
				) {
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

				emitMatchUpdate = true;
				onlyMatchResultsChanged = true;

				break;
			}
			case "REOPEN_MATCH": {
				requireTournamentOrganizer(tournament, user);
				errorToastIfFalsy(
					tournament.matchCanBeReopened(match.id),
					"Match can't be reopened, bracket has progressed",
				);

				const results =
					await TournamentMatchRepository.findResultsByMatchId(matchId);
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

				// teams pulled back out of following matches: their "waiting for teams" pages revalidate too
				followingMatchIds = followingMatches.map(
					(followingMatch) => followingMatch.id,
				);

				emitMatchUpdate = true;
				emitTournamentUpdate = true;
				emitStatusUpdate = true;
				isReopened = true;

				break;
			}
			case "SET_AS_CASTED": {
				errorToastIfFalsy(
					tournament.isOrganizerOrStreamer(user),
					"Not an organizer or streamer",
				);
				errorToastIfFalsy(
					body.castAccount === null ||
						isCastAccountOf(tournament, body.castAccount),
					"Invalid cast account",
				);
				// casting it on another channel would take it off that channel's broadcast without telling anyone there
				const castElsewhere = body.castAccount
					? castAccountElsewhere({
							tournament,
							matchId: match.id,
							castAccount: body.castAccount,
						})
					: null;
				errorToastIfFalsy(
					!castElsewhere,
					`This match is already cast on ${castElsewhere?.name}. Set it as not casted first to cast it on another channel.`,
				);

				await TournamentRepository.setMatchAsCasted({
					matchId: match.id,
					tournamentId: tournament.ctx.id,
					castAccount: body.castAccount,
				});

				emitTournamentUpdate = true;

				break;
			}
			case "LOCK": {
				errorToastIfFalsy(
					tournament.isOrganizerOrStreamer(user),
					"Not an organizer or streamer",
				);
				errorToastIfFalsy(
					!tournament.isLan,
					"LAN matches can't be locked to be casted",
				);
				errorToastIfFalsy(
					isCastAccountOf(tournament, body.castAccount),
					"Invalid cast account",
				);

				// can't lock if the match can already be played, let's update their view to reflect that
				if (tournament.matchStatusById(match.id) !== "PENDING") {
					return null;
				}

				await TournamentRepository.lockMatch({
					matchId: match.id,
					tournamentId: tournament.ctx.id,
					castAccount: body.castAccount,
				});

				emitMatchUpdate = true;
				emitStatusUpdate = true;
				emitTournamentUpdate = true;

				break;
			}
			case "UNLOCK": {
				errorToastIfFalsy(
					tournament.isOrganizerOrStreamer(user),
					"Not an organizer or streamer",
				);

				await TournamentRepository.unlockMatch({
					matchId: match.id,
					tournamentId: tournament.ctx.id,
				});

				emitMatchUpdate = true;
				emitStatusUpdate = true;
				emitTournamentUpdate = true;

				break;
			}
			case "END_SET": {
				requireTournamentOrganizer(tournament, user);
				errorToastIfFalsy(
					match.opponentOne?.id && match.opponentTwo?.id,
					"Teams are missing",
				);
				errorToastIfFalsy(!match.winnerSide, "Match is already over");

				const winnerTeamId = (() => {
					if (body.winnerTeamId) {
						errorToastIfFalsy(
							body.winnerTeamId === match.opponentOne.id ||
								body.winnerTeamId === match.opponentTwo.id,
							"Invalid winner team id",
						);
						return body.winnerTeamId;
					}

					return Math.random() < 0.5
						? match.opponentOne.id
						: match.opponentTwo.id;
				})();

				logger.info(
					`Ending set by organizer: User ID: ${user.id}; Match ID: ${match.id}; Winner: ${winnerTeamId}; Random: ${!body.winnerTeamId}`,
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
				endedDroppedMatchIds = endedMatchIds;

				// no further games: trim weapons reported in advance for maps beyond the games played
				const playedResults =
					await TournamentMatchRepository.findResultsByMatchId(matchId);
				await ReportedWeaponRepository.deleteExtraByTournamentMatchId({
					tournamentMatchId: matchId,
					gameCount: playedResults.length,
				});

				emitMatchUpdate = true;
				emitTournamentUpdate = true;
				setIsOver = true;

				break;
			}
			case "REPORT_WEAPON": {
				const isMemberOfATeamInTheMatch = match.players.some(
					(p) => p.id === user.id,
				);
				errorToastIfFalsy(isMemberOfATeamInTheMatch, "Unauthorized");
				errorToastIfFalsy(
					tournament.weaponReportingOpen,
					"Weapon reporting is closed",
				);

				await ReportedWeaponRepository.upsertOwnTournament({
					tournamentMatchId: matchId,
					mapIndex: body.mapIndex,
					weaponSplId: body.weaponSplId,
					createdAt: dateToDatabaseTimestamp(tournament.ctx.startsAt),
				});

				emitMatchUpdate = true;

				break;
			}
			case "UNDO_WEAPON_REPORT": {
				const isMemberOfATeamInTheMatch = match.players.some(
					(p) => p.id === user.id,
				);
				errorToastIfFalsy(isMemberOfATeamInTheMatch, "Unauthorized");
				errorToastIfFalsy(
					tournament.weaponReportingOpen,
					"Weapon reporting is closed",
				);

				await ReportedWeaponRepository.deleteOwnByMapIndexTournament({
					tournamentMatchId: matchId,
					mapIndex: body.mapIndex,
				});

				emitMatchUpdate = true;

				break;
			}
			case "PROPOSE_TIMES": {
				const team = leagueTeamOfUser(tournament, match, user.id);
				errorToastIfFalsy(team, "Not a member of either team");

				const schedule = leagueSchedule(tournament, match);
				const proposals =
					await TournamentMatchRepository.findScheduleProposalsByMatchId(
						match.id,
					);
				const proposedAts = R.unique(body.times.map(dateToDatabaseTimestamp));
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

				emitMatchUpdate = true;
				emitTournamentUpdate = true;

				if (added.length === 0) break;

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
					sendLeagueChatMessage(match, "LEAGUE_TIMES_PROPOSED", user.id);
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

				break;
			}
			case "ACCEPT_PROPOSAL": {
				const schedule = leagueSchedule(tournament, match);
				errorToastIfFalsy(
					LeagueScheduling.isBoardOpen(schedule.phase),
					"Set can't be scheduled",
				);

				const proposal = notFoundIfNullish(
					await TournamentMatchRepository.findScheduleProposalById(
						body.proposalId,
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

				sendLeagueChatMessage(
					match,
					setByOrganizer
						? "LEAGUE_TIME_SET_BY_ORGANIZER"
						: "LEAGUE_TIME_PICKED",
					user.id,
				);
				await notifyLeagueMatchScheduled({
					tournament,
					match,
					actorId: user.id,
				});

				emitMatchUpdate = true;
				emitTournamentUpdate = true;

				break;
			}
			case "REJECT_RESCHEDULE": {
				const team = leagueTeamOfUser(tournament, match, user.id);
				errorToastIfFalsy(team, "Not a member of either team");
				errorToastIfFalsy(match.scheduledAt !== null, "Set has no time yet");

				const deletedCount =
					await TournamentMatchRepository.deleteScheduleProposalsByTeam({
						matchId: match.id,
						tournamentTeamId: team.opponent.id,
					});
				if (deletedCount === 0) break;

				sendLeagueChatMessage(match, "LEAGUE_RESCHEDULE_DECLINED", user.id);

				emitMatchUpdate = true;
				emitTournamentUpdate = true;

				break;
			}
			case "ORGANIZER_SET_TIME": {
				requireTournamentOrganizer(tournament, user);
				errorToastIfFalsy(
					leagueSchedule(tournament, match).phase !== "CLOSED",
					"Set can't be scheduled",
				);

				await TournamentMatchRepository.scheduleMatch({
					matchId: match.id,
					scheduledAt: dateToDatabaseTimestamp(body.scheduledAt),
					setByOrganizer: true,
				});

				sendLeagueChatMessage(match, "LEAGUE_TIME_SET_BY_ORGANIZER", user.id);
				await notifyLeagueMatchScheduled({
					tournament,
					match,
					actorId: user.id,
				});

				emitMatchUpdate = true;
				emitTournamentUpdate = true;

				break;
			}
			default: {
				assertUnreachable(body);
			}
		}

		clearTournamentDataCache(tournamentId, { keepRosters: !rostersChanged });

		if (isReopened) {
			await requeueReopenedMatch({
				tournament: await refreshTournamentCache(tournamentId),
				matchId: match.id,
			});
		}

		if (emitTournamentUpdate) {
			await autoAssignStations(tournament);
		}

		// refresh RunningTournaments so the sidebar doesn't show stale matches while the TO delays finalizing
		if (setIsOver || emitStatusUpdate) {
			const refreshedTournament = await refreshTournamentCache(tournamentId);
			const followingMatches = refreshedTournament.followingMatches(match.id);

			if (setIsOver) {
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

		const revalidateScope = onlyMatchResultsChanged
			? ("MATCH_RESULTS" as const)
			: undefined;

		if (emitMatchUpdate) {
			const otherMatchIdsToRevalidate = Array.from(
				new Set([...endedDroppedMatchIds, ...followingMatchIds]),
			).filter((id) => id !== matchId);

			ChatSystemMessage.send([
				{
					channel: tournamentMatchChannel(matchId),
					revalidateScope,
				},
				...otherMatchIdsToRevalidate.map((id) => ({
					channel: tournamentMatchChannel(id),
					revalidateScope,
				})),
			]);
		}
		if (emitTournamentUpdate) {
			ChatSystemMessage.send([
				{
					channel: onlyMatchResultsChanged
						? matchResultsRoom(tournament, match)
						: tournamentChannel(tournament.ctx.id),
					revalidateScope,
				},
			]);
		}

		return null;
	},
);

const PROPOSAL_ERROR_MESSAGES: Record<LeagueScheduling.ProposalError, string> =
	{
		NOT_OPEN: "Scheduling is not open for this set",
		BEFORE_PLAYABLE: "The round is not playable that early",
		IN_PAST: "Candidate times must be in the future",
		TOO_MANY: "Too many candidate times",
		ORGANIZER_LOCKED: "The organizer set the time of this set",
	};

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

function sendLeagueChatMessage(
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

/** The other cast account the match is cast on (or held back for), `null` when none. */
function castAccountElsewhere({
	tournament,
	matchId,
	castAccount,
}: {
	tournament: Tournament;
	matchId: number;
	castAccount: StreamAccount;
}) {
	const info = tournament.ctx.castedMatchesInfo;
	const other = [
		...(info?.castedMatches ?? []),
		...(info?.lockedMatches ?? []),
	].find(
		(entry) =>
			entry.matchId === matchId &&
			!LiveStream.isSameAccount(entry, castAccount),
	);
	if (!other) return null;

	return {
		name:
			(tournament.ctx.castAccounts ?? []).find((account) =>
				LiveStream.isSameAccount(account, other),
			)?.name ?? other.account,
	};
}

function isCastAccountOf(tournament: Tournament, account: StreamAccount) {
	return (tournament.ctx.castAccounts ?? []).some((castAccount) =>
		LiveStream.isSameAccount(castAccount, account),
	);
}
