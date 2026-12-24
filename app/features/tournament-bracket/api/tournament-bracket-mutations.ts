"use server";

import { REVALIDATE_ALL, reload } from "@solidjs/web";
import type { PreparedMaps, TournamentRoundMaps } from "~/db/tables-json";
import * as BadgeRepository from "~/features/badges/BadgeRepository.server";
import * as CalendarRepository from "~/features/calendar/CalendarRepository.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import * as HelpdeskThread from "~/features/helpdesk/HelpdeskThread.server";
import { notify } from "~/features/notifications/core/notify.server";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import * as Standings from "~/features/tournament/core/Standings";
import {
	calculateTournamentTierFromTeams,
	MIN_TEAMS_FOR_TIERING,
} from "~/features/tournament/core/tiering";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import { defineMutation } from "~/form/mutation.server";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import {
	errorToast,
	errorToastIfErr,
	errorToastIfFalsy,
	successToast,
} from "~/utils/remix.server";
import { tournamentDivisionsPage } from "~/utils/urls";
import * as BracketRepository from "../BracketRepository.server";
import * as AbDivisions from "../core/AbDivisions";
import * as Engine from "../core/engine";
import { finalizeTournament as finalizeTournamentResults } from "../core/finalizeTournament.server";
import * as PreparedMapsUtils from "../core/PreparedMaps";
import * as Progression from "../core/Progression";
import type { Tournament } from "../core/Tournament";
import {
	clearTournamentDataCache,
	notifyTournamentStatusChanged,
	requireTournamentOrganizer,
	tournamentFromDB,
	tournamentFromParams,
} from "../core/Tournament.server";
import {
	advanceBracketSchema,
	bracketCheckInSchema,
	finalizeTournamentSchema,
	overrideBracketProgressionSchema,
	prepareMapsSchema,
	startBracketSchema,
	type TournamentBadgeReceivers,
	type TournamentTrophyReceiver,
	unadvanceBracketSchema,
} from "../tournament-bracket-schemas";
import { tournamentBracketsPage } from "../tournament-bracket-urls";
import {
	isEliminationType,
	tournamentChannel,
	validateBadgeReceivers,
	validateTrophyReceiver,
} from "../tournament-bracket-utils";
import * as queries from "./tournament-bracket-queries";

/** The brackets page refreshed with the tournament, what a change to a bracket touches. */
const BRACKET_CHANGE_KEYS = [
	queries.tournamentBracketView.key,
	...tournamentQueries.TOURNAMENT_LAYOUT_KEYS,
];

/**
 * Starts a bracket with its checked-in teams and the map list of each round, by an organizer of an opened
 * tournament. Its maps are kept as the bracket's prepared ones, the seeds persisted, a starting bracket's tier set and
 * its teams notified.
 */
export const startBracket = defineMutation(
	startBracketSchema,
	async (input, { user }) =>
		withBracketChange(input.tournamentId, async (tournament) => {
			const tournamentId = tournament.ctx.id;
			requireTournamentOrganizer(tournament, user);
			errorToastIfFalsy(
				!tournament.isDraft,
				"Tournament must be opened before starting a bracket",
			);

			const bracket = tournament.bracketByIdx(input.bracketIdx);
			invariant(bracket, "Bracket not found");

			const seeding = bracket.previewSeeding;
			errorToastIfFalsy(seeding, "Bracket already started");

			errorToastIfFalsy(
				bracket.canBeStarted,
				"Bracket is not ready to be started",
			);

			const groupCount = new Set(bracket.data.round.map((r) => r.groupId)).size;

			const hasThirdPlaceMatch = Engine.thirdPlaceMatchLinkable({
				type: bracket.type,
				settings: bracket.settings,
				participantsCount: seeding.length,
			});

			errorToastIfFalsy(
				roundModesAreIncluded(input.maps, tournament),
				"Mode order includes a mode not played in the tournament",
			);

			const isRealtime = tournament.isLeague && input.isRealtime;

			const linkedMaps = hasThirdPlaceMatch
				? adjustLinkedRounds({
						maps: input.maps,
						thirdPlaceMatchLinked: input.thirdPlaceMatchLinked,
					})
				: input.maps;
			const maps = isRealtime
				? linkedMaps.map((round) => ({ ...round, isPlayableAt: null }))
				: linkedMaps;

			const abDivisions =
				bracket.type === "round_robin" && bracket.settings?.hasAbDivisions
					? abDivisionsForSeeding(seeding, tournament, groupCount)
					: undefined;

			// rr/swiss groups share one map list per round number and can have different round counts
			const distinctRoundNumberCount = new Set(
				bracket.data.round.map((round) => round.number),
			).size;

			errorToastIfFalsy(
				bracket.type === "round_robin" || bracket.type === "swiss"
					? distinctRoundNumberCount === maps.length
					: PreparedMapsUtils.mapListRounds(bracket.data).length ===
							maps.length,
				"Invalid map count",
			);

			const createdBracket = Engine.create({
				type: bracket.type,
				seeding,
				settings: bracket.settings,
				independentRounds: tournament.isLeague && !isRealtime,
				isRealtime,
				abDivisions,
				maps,
			});

			await BracketRepository.insertBracket({
				tournamentId,
				bracketIdx: input.bracketIdx,
				name: bracket.name,
				bracket: createdBracket,
				isLeague: tournament.isLeague,
				isLan: tournament.isLan,
			});

			// persisted as prepared so sibling brackets can reuse them
			const existingPreparedMaps =
				await TournamentRepository.findPreparedMapsById(tournamentId);
			if (!existingPreparedMaps?.[input.bracketIdx]) {
				await TournamentRepository.upsertPreparedMaps({
					bracketIdx: input.bracketIdx,
					tournamentId,
					maps: {
						maps,
						eliminationTeamCount: isEliminationType(bracket.type)
							? PreparedMapsUtils.eliminationTeamCountOptions({
									type: bracket.type,
									currentCount: seeding.length,
								})[0].max
							: undefined,
					},
				});
			}

			// ensures autoseeding is disabled
			const isAllSeedsPersisted = tournament.ctx.teams.every(
				(team) => typeof team.seed === "number",
			);
			if (!isAllSeedsPersisted) {
				await TournamentRepository.updateTeamSeeds({
					tournamentId,
					teamIds: tournament.ctx.teams.map((team) => team.id),
				});
			}

			const isDivision = Progression.startingBrackets(
				tournament.ctx.settings.bracketProgression,
			).includes(input.bracketIdx);
			if (isDivision && seeding.length >= MIN_TEAMS_FOR_TIERING) {
				const checkedInTeams = tournament.ctx.teams
					.filter((team) => seeding.includes(team.id))
					.map((team) => ({ avgOrdinal: team.avgSeedingSkillOrdinal }));

				const { tierNumber } = calculateTournamentTierFromTeams(
					checkedInTeams,
					seeding.length,
				);

				if (tierNumber !== null) {
					await TournamentRepository.upsertDivisionTier({
						tournamentId,
						bracketIdx: input.bracketIdx,
						tier: tierNumber,
					});
				}
			}

			if (!tournament.isTest && !tournament.isDraft) {
				notify({
					userIds: seeding.flatMap(
						(tournamentTeamId) =>
							tournament.teamById(tournamentTeamId)!.memberUserIds,
					),
					notification: {
						type: "TO_BRACKET_STARTED",
						meta: {
							tournamentId,
							bracketIdx: input.bracketIdx,
							bracketName: bracket.name,
							tournamentName: tournament.ctx.name,
						},
					},
				});
			}

			// starting drops the teams that did not check in and can change the tier
			ShowcaseTournaments.clearCachedTournaments();

			// update RunningTournaments
			await tournamentFromDB(tournamentId);

			return {
				emitTournamentUpdate: true,
				statusChangedUserIds: seeding.flatMap(
					(tournamentTeamId) =>
						tournament.teamById(tournamentTeamId)!.memberUserIds,
				),
			};
		}),
);

/** Saves the map list of each round of a bracket yet to start, by an organizer, for starting it later. */
export const prepareMaps = defineMutation(
	prepareMapsSchema,
	async (input, { user }) =>
		withBracketChange(
			input.tournamentId,
			async (tournament) => {
				requireTournamentOrganizer(tournament, user);

				const bracket = tournament.bracketByIdx(input.bracketIdx);
				invariant(bracket, "Bracket not found");

				errorToastIfFalsy(
					bracket.preview,
					"Bracket has started, preparing maps no longer possible",
				);
				errorToastIfFalsy(
					roundModesAreIncluded(input.maps, tournament),
					"Mode order includes a mode not played in the tournament",
				);

				const hasThirdPlaceMatch = Engine.thirdPlaceMatchLinkable({
					type: bracket.type,
					settings: bracket.settings,
					participantsCount:
						input.eliminationTeamCount ?? (bracket.previewSeeding ?? []).length,
				});

				await TournamentRepository.upsertPreparedMaps({
					bracketIdx: input.bracketIdx,
					tournamentId: tournament.ctx.id,
					maps: {
						maps: hasThirdPlaceMatch
							? adjustLinkedRounds({
									maps: input.maps,
									thirdPlaceMatchLinked: input.thirdPlaceMatchLinked,
								})
							: input.maps,
						eliminationTeamCount: input.eliminationTeamCount ?? undefined,
					},
				});

				return { emitTournamentUpdate: false, statusChangedUserIds: [] };
			},
			// the prepared maps are the layout's
			[tournamentQueries.tournamentLayout.key],
		),
);

/** Generates the next round of a swiss group, by an organizer. */
export const advanceBracket = defineMutation(
	advanceBracketSchema,
	async (input, { user }) =>
		withBracketChange(input.tournamentId, async (tournament) => {
			requireTournamentOrganizer(tournament, user);

			const bracket = tournament.bracketByIdx(input.bracketIdx);
			errorToastIfFalsy(bracket, "Bracket not found");

			const round = Engine.generateRound(bracket.data, {
				groupId: input.groupId,
				standings: bracket.standings,
				settings: bracket.settings,
			});

			errorToastIfErr(round);

			const stageId = bracket.data.match.find(
				(match) => match.groupId === input.groupId,
			)?.stageId;
			errorToastIfFalsy(stageId, "No matches found for group");

			await BracketRepository.insertRoundMatches({
				tournamentId: tournament.ctx.id,
				bracketIdx: bracket.idx,
				stageId,
				round: round.value,
				hasScheduling: bracket.hasScheduling,
				isLan: tournament.isLan,
			});

			return {
				emitTournamentUpdate: true,
				statusChangedUserIds: bracket.participantTournamentTeamIds.flatMap(
					(teamId) => tournament.teamById(teamId)?.memberUserIds ?? [],
				),
			};
		}),
);

/** Deletes the matches of a swiss group's round, by an organizer while no follow-up bracket has started. */
export const unadvanceBracket = defineMutation(
	unadvanceBracketSchema,
	async (input, { user }) =>
		withBracketChange(input.tournamentId, async (tournament) => {
			requireTournamentOrganizer(tournament, user);

			const bracket = tournament.bracketByIdx(input.bracketIdx);
			errorToastIfFalsy(bracket, "Bracket not found");
			errorToastIfFalsy(
				bracket.type === "swiss",
				"Can't unadvance non-swiss bracket",
			);
			errorToastIfFalsyNoFollowUpBrackets(tournament, input.bracketIdx);
			errorToastIfFalsy(
				bracket.data.round.some(
					(round) =>
						round.id === input.roundId && round.groupId === input.groupId,
				),
				"Round not found in bracket",
			);

			await BracketRepository.deleteRoundMatches({
				stageId: bracket.id,
				groupId: input.groupId,
				roundId: input.roundId,
			});

			return {
				emitTournamentUpdate: true,
				statusChangedUserIds: bracket.participantTournamentTeamIds.flatMap(
					(teamId) => tournament.teamById(teamId)?.memberUserIds ?? [],
				),
			};
		}),
);

/** Checks the viewer's team in to a bracket that requires it. */
export const checkInToBracket = defineMutation(
	bracketCheckInSchema,
	async (input, { user }) =>
		withBracketChange(input.tournamentId, async (tournament) => {
			const bracket = tournament.bracketByIdx(input.bracketIdx);
			invariant(bracket, "Bracket not found");

			const teamMemberOf = tournament.teamMemberOfByUser(user);
			invariant(teamMemberOf, "User is not in a team");

			errorToastIfFalsy(
				tournament.canCheckInToBracket(bracket.idx, user),
				"Can't check in to the bracket",
			);

			logger.info(
				`Checking in (bracket try): tournament team id: ${teamMemberOf.id} - user id: ${user.id} - tournament id: ${tournament.ctx.id} - bracket idx: ${input.bracketIdx}`,
			);

			await TournamentTeamRepository.checkIn(teamMemberOf.id, {
				bracketIdx: input.bracketIdx,
			});
			await ShowcaseTournaments.refreshCachedTournamentCounts(
				tournament.ctx.id,
			);

			logger.info(
				`Checking in (bracket success): tournament team id: ${teamMemberOf.id} - user id: ${user.id} - tournament id: ${tournament.ctx.id} - bracket idx: ${input.bracketIdx}`,
			);

			return {
				emitTournamentUpdate: true,
				statusChangedUserIds: teamMemberOf.memberUserIds,
			};
		}),
);

/**
 * Sends a team to another follow-up bracket than its placement would (`-1`: eliminates it), by an organizer while
 * none of the follow-up brackets has started.
 */
export const overrideBracketProgression = defineMutation(
	overrideBracketProgressionSchema,
	async (input, { user }) =>
		withBracketChange(input.tournamentId, async (tournament) => {
			requireTournamentOrganizer(tournament, user);
			const team = tournament.teamById(input.tournamentTeamId);
			errorToastIfFalsy(team, "Invalid team id");

			const allDestinationBrackets = Progression.destinationsFromBracketIdx(
				input.sourceBracketIdx,
				tournament.ctx.settings.bracketProgression,
			);
			errorToastIfFalsy(
				input.destinationBracketIdx === -1 ||
					allDestinationBrackets.includes(input.destinationBracketIdx),
				"Invalid destination bracket",
			);
			errorToastIfFalsy(
				allDestinationBrackets.every(
					(bracketIdx) => tournament.bracketByIdx(bracketIdx)!.preview,
				),
				"Can't override progression if follow-up brackets are started",
			);

			await TournamentRepository.overrideTeamBracketProgression({
				tournamentTeamId: team.id,
				sourceBracketIdx: input.sourceBracketIdx,
				destinationBracketIdx: input.destinationBracketIdx,
				tournamentId: tournament.ctx.id,
			});

			return {
				emitTournamentUpdate: true,
				statusChangedUserIds: team.memberUserIds,
			};
		}),
);

/**
 * Finalizes the tournament with its results, by whoever may finalize it: the badges (or the trophy) go to the
 * receivers picked, its open helpdesk requests are closed and it lands on its brackets with a success toast.
 */
export const finalizeTournament = defineMutation(
	finalizeTournamentSchema,
	async (input, { user }) => {
		const { tournament, tournamentId } = await tournamentFromParams(
			{ id: String(input.tournamentId) },
			{ for: "action" },
		);

		errorToastIfFalsy(
			tournament.canFinalize(user),
			"Can't finalize tournament",
		);

		const event = await CalendarRepository.findById(tournament.ctx.eventId, {
			includeBadgePrizes: true,
			includeTrophy: true,
		});
		invariant(event, "Event not found for tournament");

		const badgeOwnersValid = input.badgeReceivers
			? requireValidBadgeReceivers({
					badgeReceivers: input.badgeReceivers,
					badges: event.badgePrizes ?? [],
					tournament,
				})
			: true;
		if (!badgeOwnersValid) errorToast("New badge owners invalid");

		const trophyReceiver = event.trophy ? (input.trophyReceiver ?? null) : null;
		if (event.trophy) {
			const trophyReceiverValid = requireValidTrophyReceiver({
				trophyReceiver,
				trophy: event.trophy,
				firstPlaceTeams: Standings.winners(
					Standings.tournamentStandings(tournament),
				).map((standing) => standing.team),
				tournament,
			});
			if (!trophyReceiverValid) errorToast("Invalid trophy receiver");
		}

		// everything, as the results, badges and trophies show all over the site
		const toBrackets = {
			revalidate: REVALIDATE_ALL,
			redirectTo: bracketsLandingPage(tournament),
		};

		const finalized = await finalizeTournamentResults({
			tournament,
			badgeReceivers: input.badgeReceivers ?? undefined,
			trophyReceiver: trophyReceiver ?? undefined,
		});

		if (!finalized) {
			return successToast("Tournament was already finalized", toBrackets);
		}

		await closeHelpdeskRequests(tournamentId);

		if (input.badgeReceivers) {
			logger.info(
				`Badge receivers for tournament id ${tournamentId}: ${JSON.stringify(input.badgeReceivers)}`,
			);

			notifyBadgeReceivers(input.badgeReceivers);
		}

		if (trophyReceiver) {
			logger.info(
				`Trophy receiver for tournament id ${tournamentId}: ${JSON.stringify(trophyReceiver)}`,
			);
		}

		// ensure RunningTournament = sidebar updates
		await tournamentFromDB(tournamentId);

		ChatSystemMessage.send({ channel: tournamentChannel(tournamentId) });

		return successToast("Tournament finalized", toBrackets);
	},
);

/**
 * Runs a change to the tournament's brackets, then clears its cached data, reassigns the stations, refreshes the
 * header status of the users `run` names and, unless it says otherwise, has the tournament's pages refetch.
 */
async function withBracketChange(
	tournamentId: number,
	run: (tournament: Tournament) => Promise<{
		emitTournamentUpdate: boolean;
		statusChangedUserIds: number[];
	}>,
	revalidate: string[] = BRACKET_CHANGE_KEYS,
) {
	const { tournament } = await tournamentFromParams(
		{ id: String(tournamentId) },
		{ for: "action" },
	);

	const { emitTournamentUpdate, statusChangedUserIds } = await run(tournament);

	clearTournamentDataCache(tournament.ctx.id);

	await autoAssignStations(tournament);
	await notifyTournamentStatusChanged(tournament.ctx.id, statusChangedUserIds);

	if (emitTournamentUpdate) {
		ChatSystemMessage.send([{ channel: tournamentChannel(tournament.ctx.id) }]);
	}

	return reload({ revalidate });
}

/** Where the brackets of the tournament are shown: a league of several divisions picks one on its divisions page. */
function bracketsLandingPage(tournament: Tournament) {
	return tournament.leagueDivisions.length > 1
		? tournamentDivisionsPage(tournament.ctx.id)
		: tournamentBracketsPage({ tournamentId: tournament.ctx.id });
}

function errorToastIfFalsyNoFollowUpBrackets(
	tournament: Tournament,
	bracketIdx: number,
) {
	const followUpBrackets = tournament.brackets.filter((b) =>
		b.sources?.some((source) => source.bracketIdx === bracketIdx),
	);

	errorToastIfFalsy(
		followUpBrackets.every((b) => b.preview),
		"Follow-up brackets are already started",
	);
}

function abDivisionsForSeeding(
	seeding: number[],
	tournament: Tournament,
	groupCount: number,
): (0 | 1)[] {
	const abDivisionsBySeedOrder = seeding.map((teamId) => {
		const team = tournament.teamById(teamId);
		errorToastIfFalsy(team, "Team not found when building A/B divisions");
		return team.abDivision;
	});

	const result = AbDivisions.validate({ abDivisionsBySeedOrder, groupCount });
	errorToastIfErr(result);

	return result.value;
}

function roundModesAreIncluded(
	maps: Array<Pick<TournamentRoundMaps, "modes">>,
	tournament: Tournament,
) {
	return maps.every((round) =>
		(round.modes ?? []).every((mode) =>
			tournament.modesIncluded.includes(mode),
		),
	);
}

function adjustLinkedRounds({
	maps,
	thirdPlaceMatchLinked,
}: {
	maps: Omit<PreparedMaps, "createdAt">["maps"];
	thirdPlaceMatchLinked: boolean;
}): Omit<PreparedMaps, "createdAt">["maps"] {
	if (thirdPlaceMatchLinked) {
		const finalsMaps = maps
			.filter((m) => m.section === "winners")
			.sort((a, b) => b.roundId - a.roundId)[0];
		invariant(finalsMaps, "Missing finals maps");

		return [
			...maps.filter((m) => m.section === "winners"),
			{ ...finalsMaps, section: "finals", roundId: finalsMaps.roundId + 1 },
		];
	}

	invariant(
		maps.some((m) => m.section === "finals"),
		"Missing 3rd place match maps",
	);

	return maps;
}

function requireValidBadgeReceivers({
	badgeReceivers,
	badges,
	tournament,
}: {
	badgeReceivers: TournamentBadgeReceivers;
	badges: ReadonlyArray<{ id: number }>;
	tournament: Tournament;
}) {
	const error = validateBadgeReceivers({
		badgeReceivers,
		badges,
	});

	if (error) {
		logger.warn(
			`validateBadgeOwners: Invalid badge receivers for tournament ${tournament.ctx.id}: ${error}`,
		);
		return false;
	}

	return true;
}

function requireValidTrophyReceiver({
	trophyReceiver,
	trophy,
	firstPlaceTeams,
	tournament,
}: {
	trophyReceiver: TournamentTrophyReceiver | null;
	trophy: { id: number };
	firstPlaceTeams: Array<{ memberUserIds: number[] }>;
	tournament: Tournament;
}) {
	const error = validateTrophyReceiver({
		trophyReceiver,
		trophy,
		firstPlaceTeams,
	});
	if (error) {
		logger.warn(
			`validateTrophyReceiver: Invalid trophy receiver for tournament ${tournament.ctx.id}: ${error}`,
		);
		return false;
	}

	return true;
}

async function closeHelpdeskRequests(tournamentId: number) {
	try {
		await HelpdeskThread.closeAllOfFinalizedTournament(tournamentId);
	} catch (error) {
		logger.error("Error closing helpdesk requests", error);
	}
}

async function notifyBadgeReceivers(badgeReceivers: TournamentBadgeReceivers) {
	try {
		for (const receiver of badgeReceivers) {
			const badge = await BadgeRepository.findById(receiver.badgeId);
			invariant(badge, `Badge with id ${receiver.badgeId} not found`);

			notify({
				userIds: receiver.userIds,
				notification: {
					type: "BADGE_ADDED",
					meta: {
						badgeName: badge.displayName,
						badgeId: receiver.badgeId,
					},
				},
			});
		}
	} catch (error) {
		logger.error("Error notifying badge receivers", error);
	}
}
