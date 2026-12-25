"use server";

import { redirect, reload } from "@solidjs/web";
import * as R from "remeda";
import * as v from "valibot";
import { db } from "~/db/sql";
import { DANGEROUS_CAN_ACCESS_DEV_CONTROLS } from "~/features/admin/core/dev-controls";
import * as BroadcastHub from "~/features/broadcast/core/BroadcastHub.server";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import * as frontPageQueries from "~/features/front-page/api/front-page-queries";
import * as ShowcaseTournaments from "~/features/front-page/core/ShowcaseTournaments.server";
import * as LiveStream from "~/features/live-streams/core/LiveStream";
import * as tournamentQueries from "~/features/tournament/api/tournament-queries";
import * as OrganizerTeamActions from "~/features/tournament/core/OrganizerTeamActions.server";
import * as PendingCheckIns from "~/features/tournament/core/PendingCheckIns.server";
import * as TournamentRepository from "~/features/tournament/TournamentRepository.server";
import * as TournamentTeamRepository from "~/features/tournament/TournamentTeamRepository.server";
import { TOURNAMENT } from "~/features/tournament/tournament-constants";
import { endDroppedTeamMatches } from "~/features/tournament/tournament-utils.server";
import * as bracketQueries from "~/features/tournament-bracket/api/tournament-bracket-queries";
import * as BracketRepository from "~/features/tournament-bracket/BracketRepository.server";
import type * as Engine from "~/features/tournament-bracket/core/engine";
import * as Progression from "~/features/tournament-bracket/core/Progression";
import type { Tournament } from "~/features/tournament-bracket/core/Tournament";
import {
	clearTournamentDataCache,
	notifyTournamentStatusChanged,
	requireTournamentAdmin,
	requireTournamentOrganizer,
	tournamentFromParams,
} from "~/features/tournament-bracket/core/Tournament.server";
import {
	tournamentChannel,
	tournamentTeamChannel,
} from "~/features/tournament-bracket/tournament-bracket-utils";
import { tournamentLFGChannel } from "~/features/tournament-lfg/tournament-lfg-utils";
import * as matchQueries from "~/features/tournament-match/api/tournament-match-queries";
import { tournamentMatchChannel } from "~/features/tournament-match/tournament-match-utils";
import { autoAssignStations } from "~/features/tournament-stations/core/autoAssignStations.server";
import { notifyStationsChanged } from "~/features/tournament-stations/core/notifyStationsChanged.server";
import * as StationsBoard from "~/features/tournament-stations/core/StationsBoard";
import * as TournamentStationRepository from "~/features/tournament-stations/TournamentStationRepository.server";
import {
	moveBoardMatchSchema,
	stationsFormSchema,
} from "~/features/tournament-stations/tournament-stations-schemas";
import { stationsFormRulesServer } from "~/features/tournament-stations/tournament-stations-schemas.server";
import * as streamQueueQueries from "~/features/tournament-stream-queue/api/tournament-stream-queue-queries";
import * as StreamQueue from "~/features/tournament-stream-queue/core/StreamQueue";
import * as StreamQueueBoard from "~/features/tournament-stream-queue/core/StreamQueueBoard";
import * as TournamentStreamQueueRepository from "~/features/tournament-stream-queue/TournamentStreamQueueRepository.server";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import { fieldErrorsFromIssues, resolveImageFields } from "~/form/parse.server";
import { invariant } from "~/utils/invariant";
import { logger } from "~/utils/logger";
import { errorToastIfFalsy, successToast } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import { tournamentAdminPage } from "~/utils/urls";
import { addFakeTeams as addFakeTeamsToTournament } from "../core/fakeTeams.server";
import * as Registration from "../core/Registration.server";
import * as Seeding from "../core/Seeding.server";
import { adminRegistrationFormSchema } from "../tournament-admin-registration-schemas";
import { adminRegistrationRulesServer } from "../tournament-admin-registration-schemas.server";
import {
	addFakeTeamsFormSchema,
	adminStaffRulesServer,
	adminTeamCheckInSchema,
	adminTeamSchema,
	resetBracketSchema,
	updateAbDivisionsSchema,
	updateBracketOrderSchema,
	updateSeedsSchema,
	updateStartingBracketsSchema,
	updateTournamentProgressionSchema,
} from "../tournament-admin-schemas";
import { adminStaffMutationSchema } from "../tournament-admin-staff-schemas";
import * as queries from "./tournament-admin-queries";

/** What a change to the teams, their seeding or the brackets touches: every page of the tournament but its texts. */
const TOURNAMENT_KEYS = [
	queries.tournamentAdminTeams.key,
	queries.tournamentAdminRegistration.key,
	...tournamentQueries.TOURNAMENT_ROSTER_KEYS,
	...tournamentQueries.TOURNAMENT_LAYOUT_KEYS,
	queries.tournamentAdminSeeds.key,
	queries.tournamentAdminStations.key,
	queries.tournamentStationsBoard.key,
	queries.tournamentAuditLog.key,
	bracketQueries.tournamentBracketView.key,
	bracketQueries.tournamentFinalize.key,
	matchQueries.tournamentMatches.key,
	matchQueries.tournamentMatchDetails.key,
	matchQueries.tournamentMatchReportedWeapons.key,
	matchQueries.tournamentMatchChatRooms.key,
	streamQueueQueries.tournamentAdminStream.key,
	streamQueueQueries.streamQueueBoard.key,
	tournamentQueries.tournamentResults.key,
	tournamentQueries.tournamentStreams.key,
];

/** What adding, removing or editing teams touches: also where the tournament is listed with its team count. */
const TEAMS_KEYS = [...TOURNAMENT_KEYS, ...frontPageQueries.TEAM_COUNT_KEYS];

/** Checks a team in to the event (`bracketIdx` 0) or to a bracket with its own check-in. */
export const checkIn = defineMutation(adminTeamCheckInSchema, async (input) =>
	withTeamsChange(input, async (tournament) => {
		const team = teamOf(tournament, input.teamId);

		await OrganizerTeamActions.checkIn({
			tournament,
			team,
			bracketIdx: input.bracketIdx,
		});

		return { statusChangedUserIds: team.memberUserIds };
	}),
);

/** Checks a team out of the event (`bracketIdx` 0) or of a bracket with its own check-in, before that bracket starts. */
export const checkOut = defineMutation(
	adminTeamCheckInSchema,
	async (input, { user }) =>
		withTeamsChange(input, async (tournament) => {
			const team = teamOf(tournament, input.teamId);
			const bracket = tournament.bracketByIdx(
				// 0 = event check-out, blocked only once the team's own bracket starts
				input.bracketIdx === 0
					? tournament.startingBracketIdxOfTeam(team)
					: input.bracketIdx,
			);
			invariant(bracket, "Invalid bracket idx");
			errorToastIfFalsy(bracket.preview, "Bracket has been started");

			await TournamentTeamRepository.checkOut({
				tournamentTeamId: team.id,
				// no sources = regular check in
				bracketIdx: !bracket.sources ? null : input.bracketIdx,
			});
			if (!bracket.sources) {
				PendingCheckIns.clearCache();
			}
			await ShowcaseTournaments.refreshCachedTournamentCounts(
				tournament.ctx.id,
			);
			logger.info(
				`Checked out: tournament team id: ${team.id} - user id: ${user.id} - tournament id: ${tournament.ctx.id} - bracket idx: ${input.bracketIdx}`,
			);

			return { statusChangedUserIds: team.memberUserIds };
		}),
);

/** Unregisters a team, deleting its registration, before the tournament starts. */
export const deleteTeam = defineMutation(adminTeamSchema, async (input) =>
	withTeamsChange(input, async (tournament) => {
		const team = teamOf(tournament, input.teamId);
		errorToastIfFalsy(!tournament.hasStarted, "Tournament has started");

		ChatSystemMessage.notifyRoomsChanged(
			await TournamentTeamRepository.deleteById(team.id),
		);

		for (const userId of team.memberUserIds) {
			ShowcaseTournaments.removeFromCached({
				tournamentId: tournament.ctx.id,
				type: "participant",
				userId,
			});
		}
		await ShowcaseTournaments.refreshCachedTournamentCounts(tournament.ctx.id);

		return { statusChangedUserIds: team.memberUserIds, emitLfgUpdate: true };
	}),
);

/** Drops a team out of a started tournament, ending its matches in progress. */
export const dropTeamOut = defineMutation(adminTeamSchema, async (input) =>
	withTeamsChange(input, async (tournament) => {
		const team = teamOf(tournament, input.teamId);
		errorToastIfFalsy(
			!tournament.bracketByIdx(tournament.startingBracketIdxOfTeam(team))
				?.preview,
			"Team's bracket has not started, check them out instead",
		);

		const dropped = await dropTeamOutOfTournament({
			tournament,
			teamId: team.id,
		});

		return {
			endedMatchIds: dropped.endedMatchIds,
			statusChangedUserIds: dropped.statusChangedTeamIds.flatMap(
				(teamId) => tournament.teamById(teamId)?.memberUserIds ?? [],
			),
		};
	}),
);

/** Takes a dropped out team back in. */
export const undoDropTeamOut = defineMutation(adminTeamSchema, async (input) =>
	withTeamsChange(input, async (tournament) => {
		const team = teamOf(tournament, input.teamId);

		await TournamentTeamRepository.undoDropOut(team.id);

		return { statusChangedUserIds: team.memberUserIds };
	}),
);

/** Registers teams of fake players to a test tournament, before it starts. */
export const addFakeTeams = defineFormMutation(
	addFakeTeamsFormSchema,
	async (values) =>
		withTeamsChange(values, async (tournament) => {
			errorToastIfFalsy(
				tournament.isTest,
				"Fake teams can only be added to test tournaments",
			);
			errorToastIfFalsy(!tournament.hasStarted, "Tournament has started");
			errorToastIfFalsy(
				values.count <= tournament.fakeTeamsAddableCount,
				`A tournament can have at most ${TOURNAMENT.FAKE_TEAMS_MAX_TOTAL_TEAMS} teams`,
			);

			await addFakeTeamsToTournament({ tournament, count: values.count });
			await ShowcaseTournaments.refreshCachedTournamentCounts(
				tournament.ctx.id,
			);

			return {};
		}),
);

/** Deletes the fake teams of a test tournament (every member a fake player), before it starts. */
export const deleteFakeTeams = defineMutation(id, async (tournamentId) =>
	withTeamsChange({ tournamentId }, async (tournament) => {
		errorToastIfFalsy(
			tournament.isTest,
			"Fake teams can only be deleted from test tournaments",
		);
		errorToastIfFalsy(!tournament.hasStarted, "Tournament has started");

		await TournamentTeamRepository.deleteFakeTeams(tournament.ctx.id);
		await ShowcaseTournaments.refreshCachedTournamentCounts(tournament.ctx.id);

		return { emitLfgUpdate: true };
	}),
);

/** Adds a team or saves the edits of one's registration, then shows the admin teams page. */
export const upsertRegistration = defineFormMutation(
	adminRegistrationFormSchema,
	async (values, { user }) => {
		const { tournament } = await tournamentFromParams(
			{ id: String(values.tournamentId) },
			{ for: "organizer" },
		);

		const checked = await v.safeParseAsync(
			adminRegistrationRulesServer({ tournament }),
			values,
		);
		if (!checked.success) {
			return fieldErrors(fieldErrorsFromIssues(checked.issues));
		}

		const data = await resolveImageFields({
			schema: adminRegistrationFormSchema,
			data: checked.output,
			// the team's own logo, or one imported along with a team of another tournament
			isCurrentImgId: TournamentTeamRepository.isPickupAvatarImgId,
		});

		await Registration.upsert({
			tournament,
			user,
			data,
			allowTournamentNameUpdates: true,
		});

		return redirect(tournamentAdminPage(tournament.ctx.id), {
			revalidate: TEAMS_KEYS,
		});
	},
);

/** Saves the seeding, `seeds` the team ids from the first seed on. */
export const updateSeeds = defineMutation(
	updateSeedsSchema,
	async (input, { user }) => {
		const tournament = await organizerTournament(input.tournamentId, user);

		await Seeding.updateSeeds({ tournament, seeds: input.seeds });

		return successToast("Seeds saved successfully", {
			revalidate: TOURNAMENT_KEYS,
		});
	},
);

/** Saves the bracket each team starts in. */
export const updateStartingBrackets = defineMutation(
	updateStartingBracketsSchema,
	async (input, { user }) => {
		const tournament = await organizerTournament(input.tournamentId, user);

		await Seeding.updateStartingBrackets({
			tournament,
			startingBrackets: input.startingBrackets,
		});

		return successToast("Starting brackets updated", {
			revalidate: TOURNAMENT_KEYS,
		});
	},
);

/** Saves the A/B division of each team. */
export const updateAbDivisions = defineMutation(
	updateAbDivisionsSchema,
	async (input, { user }) => {
		const tournament = await organizerTournament(input.tournamentId, user);

		await Seeding.updateAbDivisions({
			tournament,
			abDivisions: input.abDivisions,
		});

		return successToast("A/B divisions updated", {
			revalidate: TOURNAMENT_KEYS,
		});
	},
);

/** Saves who is on the tournament's staff and in which role, by its admins. The author isn't on the list. */
export const saveStaff = defineFormMutation(
	adminStaffMutationSchema,
	async (values) => {
		const { tournament } = await tournamentFromParams(
			{ id: String(values.tournamentId) },
			{ for: "admin" },
		);
		const tournamentId = tournament.ctx.id;

		const checked = v.safeParse(adminStaffRulesServer({ tournament }), values);
		if (!checked.success) {
			return fieldErrors(fieldErrorsFromIssues(checked.issues));
		}

		const submittedStaff = checked.output.staff;

		const currentOrganizerIds = tournament.ctx.staff
			.filter((staffer) => staffer.role === "ORGANIZER")
			.map((staffer) => staffer.id);
		const submittedOrganizerIds = submittedStaff
			.filter((staffer) => staffer.role === "ORGANIZER")
			.map((staffer) => staffer.userId);

		await TournamentRepository.setStaff({
			tournamentId,
			staff: submittedStaff.map((staffer) => ({
				userId: staffer.userId,
				role: staffer.role,
			})),
		});

		for (const userId of submittedOrganizerIds.filter(
			(organizerId) => !currentOrganizerIds.includes(organizerId),
		)) {
			ShowcaseTournaments.addToCached({
				tournamentId,
				type: "organizer",
				userId,
			});
		}
		for (const userId of currentOrganizerIds.filter(
			(organizerId) => !submittedOrganizerIds.includes(organizerId),
		)) {
			ShowcaseTournaments.removeFromCached({
				tournamentId,
				type: "organizer",
				userId,
			});
		}

		clearTournamentDataCache(tournamentId);

		return reload({ revalidate: tournamentQueries.TOURNAMENT_LAYOUT_KEYS });
	},
);

/** Deletes the results of a started bracket, putting it back to its preview, unless a started bracket sources teams from it. */
export const resetBracket = defineMutation(
	resetBracketSchema,
	async (input, { user }) =>
		withBracketsChange(input.tournamentId, async (tournament) => {
			requireTournamentOrganizer(tournament, user);
			errorToastIfFalsy(!tournament.ctx.isFinalized, "Tournament is finalized");

			const bracketToResetIdx = tournament.brackets.findIndex(
				(b) => b.id === input.stageId,
			);
			const bracketToReset = tournament.brackets[bracketToResetIdx];
			errorToastIfFalsy(bracketToReset, "Invalid bracket id");
			errorToastIfFalsy(!bracketToReset.preview, "Bracket has not started");

			const inProgressBrackets = tournament.brackets.filter((b) => !b.preview);
			errorToastIfFalsy(
				inProgressBrackets.every(
					(b) =>
						!b.sources ||
						b.sources.every((s) => s.bracketIdx !== bracketToResetIdx),
				),
				"Some bracket that sources teams from this bracket has started",
			);

			await BracketRepository.resetBracket(input.stageId);

			return "Bracket reset";
		}),
);

/** Changes the brackets of a started tournament that haven't started yet, its divisions staying as they are. */
export const updateTournamentProgression = defineMutation(
	updateTournamentProgressionSchema,
	async (input, { user }) =>
		withBracketsChange(input.tournamentId, async (tournament) => {
			requireTournamentOrganizer(tournament, user);
			errorToastIfFalsy(!tournament.ctx.isFinalized, "Tournament is finalized");

			errorToastIfFalsy(
				Progression.changedBracketProgression(
					tournament.ctx.settings.bracketProgression,
					input.bracketProgression,
				).every(
					(changedBracketIdx) =>
						tournament.bracketByIdx(changedBracketIdx)?.preview,
				),
				"Can't change started brackets",
			);
			errorToastIfFalsy(
				!Progression.changedStartingBrackets(
					tournament.ctx.settings.bracketProgression,
					input.bracketProgression,
				),
				"Can't add, remove or move divisions after the tournament has started",
			);

			await TournamentRepository.updateProgression({
				tournamentId: tournament.ctx.id,
				bracketProgression: input.bracketProgression,
			});

			return "Tournament progression updated";
		}),
);

/** Saves the order the brackets are shown in, every bracket once. */
export const updateBracketOrder = defineMutation(
	updateBracketOrderSchema,
	async (input, { user }) =>
		withBracketsChange(input.tournamentId, async (tournament) => {
			requireTournamentOrganizer(tournament, user);
			errorToastIfFalsy(!tournament.ctx.isFinalized, "Tournament is finalized");
			errorToastIfFalsy(
				Progression.isBracketOrder(
					input.bracketOrder,
					tournament.ctx.settings.bracketProgression,
				),
				"Bracket order must include every bracket once",
			);

			await TournamentRepository.updateBracketOrder({
				tournamentId: tournament.ctx.id,
				bracketOrder: input.bracketOrder,
			});

			return "Bracket order updated";
		}),
);

/** Reopens a finalized tournament, deleting its results (development only, to test finalizing again). */
export const reopenTournament = defineMutation(
	id,
	async (tournamentId, { user }) =>
		withBracketsChange(tournamentId, async (tournament) => {
			requireTournamentAdmin(tournament, user);
			errorToastIfFalsy(
				DANGEROUS_CAN_ACCESS_DEV_CONTROLS,
				"Only available in development",
			);
			errorToastIfFalsy(
				tournament.ctx.isFinalized,
				"Tournament is not finalized",
			);

			await TournamentRepository.reopenTournament(tournament.ctx.id);

			return "Tournament reopened";
		}),
);

/**
 * Saves the stations of an ongoing LAN and whether matches are put on them automatically. A station turning into a
 * stream station keeps its matches, now queued for its channel.
 */
export const saveStations = defineFormMutation(
	stationsFormSchema,
	async (values) => {
		const { tournament } = await tournamentFromParams(
			{ id: String(values.tournamentId) },
			{ for: "organizer" },
		);
		const tournamentId = tournament.ctx.id;
		errorToastIfFalsy(
			tournament.isLan && !tournament.ctx.isFinalized,
			"Stations can't be edited",
		);

		const checked = await v.safeParseAsync(
			stationsFormRulesServer({ tournament }),
			values,
		);
		if (!checked.success) {
			return fieldErrors(fieldErrorsFromIssues(checked.issues));
		}

		const currentStations =
			await TournamentStationRepository.findAllByTournamentId(tournamentId);
		const currentStationIds = currentStations.map((station) => station.id);
		errorToastIfFalsy(
			currentStationIds.length === values.loadedStationIds.length &&
				currentStationIds.every((stationId) =>
					values.loadedStationIds.includes(stationId),
				),
			"The stations were changed by someone else in the meantime. Reload the page and try again.",
			{ revalidate: [queries.tournamentAdminStations.key] },
		);

		const placementsBefore =
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			);
		const stations = values.stations.map((station) => {
			const castAccount = (tournament.ctx.castAccounts ?? []).find(
				(account) => LiveStream.key(account) === station.castAccount,
			);

			return {
				id: station.stationId ?? null,
				name: station.name,
				locationNote: station.locationNote,
				castAccount: castAccount
					? { platform: castAccount.platform, account: castAccount.account }
					: null,
			};
		});
		for (const current of currentStations) {
			if (!current.castAccount) continue;

			const linkedTo = stations.find(
				(station) => station.id === current.id,
			)?.castAccount;
			errorToastIfFalsy(
				(linkedTo && LiveStream.isSameAccount(linkedTo, current.castAccount)) ||
					!StreamQueue.stationEntry(
						StreamQueue.ofChannel(
							tournament.ctx.streamQueue,
							current.castAccount,
						),
					),
				`${current.name} is playing a match of its stream queue: wait for it to end or move it off the station on the stations board`,
			);
		}

		await TournamentStationRepository.setStations({
			tournamentId,
			autoAssign: values.autoAssign,
			stations,
			// a station becoming a stream station keeps its matches, now in front of its channel's queue
			queuedFromStations: stations.flatMap((station) => {
				const { castAccount } = station;
				if (station.id === null || !castAccount) return [];

				return placementsBefore.flatMap(({ stationId, matchId }) =>
					stationId === station.id &&
					tournament.matchIdToBracketIdx(matchId) !== null &&
					tournament.matchStatusById(matchId) !== "COMPLETED" &&
					!tournament.streamQueueEntryByMatchId(matchId)
						? [
								{
									channel: castAccount,
									matchId,
									pair: StreamQueueBoard.pairOfMatch(tournament, matchId),
								},
							]
						: [],
				);
			}),
		});

		clearTournamentDataCache(tournamentId);
		BroadcastHub.refreshTournament(tournamentId);
		notifyStationsChanged({
			tournament,
			matchIds: placementsBefore.map((placement) => placement.matchId),
		});
		await autoAssignStations(tournament);

		return reload({
			revalidate: [
				queries.tournamentAdminStations.key,
				...tournamentQueries.TOURNAMENT_LAYOUT_KEYS,
			],
		});
	},
);

/**
 * Moves an unfinished match on the stations board of an ongoing LAN, by its organizers and streamers: onto a station
 * at `index` of its queue, or back to the Waiting lane. Onto a stream station it joins that channel's stream queue;
 * off the stream station playing it only once the mover confirmed.
 */
export const moveBoardMatch = defineMutation(
	moveBoardMatchSchema,
	async (input, { user }) => {
		const { tournament } = await tournamentFromParams(
			{ id: String(input.tournamentId) },
			{ for: "action" },
		);
		const tournamentId = tournament.ctx.id;
		errorToastIfFalsy(
			tournament.isOrganizerOrStreamer(user),
			"Only organizers and streamers can move matches",
		);
		errorToastIfFalsy(
			tournament.isLan && !tournament.ctx.isFinalized,
			"Stations can't be edited",
		);

		errorToastIfFalsy(
			tournament.matchIdToBracketIdx(input.matchId) !== null &&
				tournament.matchStatusById(input.matchId) !== "COMPLETED",
			"Match not found or already finished",
		);

		const stations =
			await TournamentStationRepository.findAllByTournamentId(tournamentId);
		const stationId = input.stationId ?? null;
		const station =
			stationId !== null
				? stations.find((candidate) => candidate.id === stationId)
				: null;
		errorToastIfFalsy(station !== undefined, "Unknown station");

		const placements =
			await TournamentStationRepository.findMatchPlacementsByTournamentId(
				tournamentId,
			);
		const fromStationId =
			placements.find((placement) => placement.matchId === input.matchId)
				?.stationId ?? null;
		const streamEntry = tournament.streamQueueEntryByMatchId(input.matchId);
		const fromStreamStation = streamEntry
			? stations.find(
					(candidate) =>
						candidate.castAccount &&
						LiveStream.isSameAccount(candidate.castAccount, streamEntry),
				)
			: undefined;
		const matchName = StationsBoard.matchName(tournament, input.matchId);

		const isPlayedOnStreamStation =
			streamEntry !== undefined &&
			fromStreamStation !== undefined &&
			StreamQueue.stationEntry(
				StreamQueue.ofChannel(tournament.ctx.streamQueue, streamEntry),
			)?.id === streamEntry.id;
		errorToastIfFalsy(
			!isPlayedOnStreamStation ||
				stationId === fromStreamStation.id ||
				input.isConfirmed,
			"The match is being played on the stream station, confirm taking it off",
		);

		if (station?.castAccount) {
			const channel = station.castAccount;
			errorToastIfFalsy(
				!streamEntry?.isOnStream ||
					LiveStream.isSameAccount(streamEntry, channel) ||
					fromStreamStation,
				"The match is on stream on another channel",
			);

			await TournamentStreamQueueRepository.placeOnStreamStation({
				tournamentId,
				queued: {
					channel,
					matchId: input.matchId,
					pair: StreamQueueBoard.pairOfMatch(tournament, input.matchId),
				},
				beforeEntryId: entryIdAtBoardIndex({
					tournament,
					columnMatchIds: placements.flatMap((placement) =>
						placement.stationId === station.id ? [placement.matchId] : [],
					),
					movedMatchId: input.matchId,
					index: input.index,
				}),
				audit: {
					matchName,
					fromStationName:
						stations.find((candidate) => candidate.id === fromStationId)
							?.name ?? null,
					toStationName: station.name,
				},
			});
		} else {
			const moved = await TournamentStationRepository.moveMatch({
				matchId: input.matchId,
				stationId,
				index: input.index,
				audit: { tournamentId, matchName },
				fromStreamQueue:
					fromStreamStation && streamEntry
						? { entryId: streamEntry.id, stationId: fromStreamStation.id }
						: undefined,
			});
			errorToastIfFalsy(moved, "Unknown station");
		}

		if (streamEntry || station?.castAccount) {
			clearTournamentDataCache(tournamentId);
			BroadcastHub.refreshTournament(tournamentId);
		}
		notifyStationsChanged({ tournament, matchIds: [input.matchId] });
		await autoAssignStations(tournament);

		return reload({
			revalidate: [
				queries.tournamentStationsBoard.key,
				...tournamentQueries.TOURNAMENT_LAYOUT_KEYS,
			],
		});
	},
);

async function withTeamsChange(
	input: { tournamentId: number; teamId?: number },
	run: (tournament: Tournament) => Promise<{
		statusChangedUserIds?: number[];
		endedMatchIds?: number[];
		emitLfgUpdate?: boolean;
	}>,
) {
	const { tournament } = await tournamentFromParams(
		{ id: String(input.tournamentId) },
		{ for: "organizer" },
	);
	const tournamentId = tournament.ctx.id;

	const {
		statusChangedUserIds = [],
		endedMatchIds = [],
		emitLfgUpdate = false,
	} = await run(tournament);

	clearTournamentDataCache(tournamentId);

	await autoAssignStations(tournament);
	await notifyTournamentStatusChanged(tournamentId, statusChangedUserIds);

	ChatSystemMessage.send(
		endedMatchIds.map((matchId) => ({
			channel: tournamentMatchChannel(matchId),
		})),
	);
	ChatSystemMessage.send({ channel: tournamentChannel(tournamentId) });
	if (input.teamId !== undefined) {
		ChatSystemMessage.send({
			channel: tournamentTeamChannel({ tournamentId, teamId: input.teamId }),
		});
	}
	if (emitLfgUpdate) {
		ChatSystemMessage.send({ channel: tournamentLFGChannel(tournamentId) });
	}

	return reload({ revalidate: TEAMS_KEYS });
}

/** Runs a change to the brackets by an organizer, answering with a success toast of the message `run` returns. */
async function withBracketsChange(
	tournamentId: number,
	run: (tournament: Tournament) => Promise<string>,
) {
	const { tournament } = await tournamentFromParams(
		{ id: String(tournamentId) },
		{ for: "action" },
	);

	const message = await run(tournament);

	clearTournamentDataCache(tournament.ctx.id);
	await autoAssignStations(tournament);

	ChatSystemMessage.send({ channel: tournamentChannel(tournament.ctx.id) });

	return successToast(message, { revalidate: TOURNAMENT_KEYS });
}

function teamOf(tournament: Tournament, teamId: number) {
	const team = tournament.teamById(teamId);
	errorToastIfFalsy(team, "Invalid team id");

	return team;
}

async function organizerTournament(
	tournamentId: number,
	user: Parameters<typeof requireTournamentOrganizer>[1],
) {
	const { tournament } = await tournamentFromParams(
		{ id: String(tournamentId) },
		{ for: "action" },
	);
	requireTournamentOrganizer(tournament, user);

	return tournament;
}

/**
 * Drops a team out: random active roster for teams with subs, ends their in-progress matches,
 * marks them dropped. Returns the ended match ids for one batch of chat messages and the ids of
 * the teams whose header status the drop moved.
 */
async function dropTeamOutOfTournament({
	tournament,
	teamId,
}: {
	tournament: Tournament;
	teamId: number;
}) {
	const droppingTeam = tournament.teamById(teamId);
	invariant(droppingTeam, "Invalid team id");

	// only teams with subs need an active roster set, the summarizer infers the rest trivially
	const hasSubs =
		droppingTeam.memberUserIds.length > tournament.minMembersPerTeam;
	if (hasSubs && !droppingTeam.activeRosterUserIds) {
		const randomRoster = R.sample(
			droppingTeam.memberUserIds,
			tournament.minMembersPerTeam,
		);
		await TournamentTeamRepository.setActiveRoster({
			teamId,
			activeRosterUserIds: randomRoster,
		});
	}

	const { endedMatchIds, changedChatRoomIds, statusChangedTeamIds } = await db
		.transaction()
		.execute(async (trx) => {
			const bracketData = await BracketRepository.findByTournamentId(
				tournament.ctx.id,
				trx,
			);
			const droppedResult = endDroppedTeamMatches({
				tournament,
				data: bracketData,
				droppedTeamId: teamId,
			});
			const chatRoomIds = await BracketRepository.applyMatchChanges(
				{
					previousData: bracketData,
					result: droppedResult,
					isLeague: tournament.isLeague,
				},
				trx,
			);

			return {
				endedMatchIds: droppedResult.endedMatchIds,
				changedChatRoomIds: chatRoomIds,
				statusChangedTeamIds: teamIdsAffectedByDrop({
					droppedTeamId: teamId,
					changedMatches: droppedResult.changedMatches,
				}),
			};
		});

	// after the commit so the refetch it prompts can not read the pre-commit state
	ChatSystemMessage.notifyRoomsChangedByRoomIds(changedChatRoomIds);

	await TournamentTeamRepository.dropOut(teamId);

	return { endedMatchIds, statusChangedTeamIds };
}

/**
 * The dropped team plus the teams whose header status the drop moves. Read off the propagation's
 * own changed matches: the follow-up match a walkover fills only shares a participant with the
 * ended match once the winner has been written into it.
 */
function teamIdsAffectedByDrop({
	droppedTeamId,
	changedMatches,
}: {
	droppedTeamId: number;
	changedMatches: Engine.MatchData[];
}) {
	const teamIds = new Set([droppedTeamId]);

	for (const match of changedMatches) {
		for (const opponentId of [match.opponent1?.id, match.opponent2?.id]) {
			if (typeof opponentId === "number") teamIds.add(opponentId);
		}
	}

	return Array.from(teamIds);
}

/**
 * The entry the match goes in front of when dropped at `index` of the stream station's column, which lists the
 * station's unfinished matches (the on-stream one first). `null` = last.
 */
function entryIdAtBoardIndex({
	tournament,
	columnMatchIds,
	movedMatchId,
	index,
}: {
	tournament: Tournament;
	/** The station's queue in order, see `TournamentStationRepository.findMatchPlacementsByTournamentId`. */
	columnMatchIds: number[];
	movedMatchId: number;
	index: number;
}) {
	const column = columnMatchIds.flatMap((matchId) => {
		const entry = tournament.streamQueueEntryByMatchId(matchId);

		return entry &&
			matchId !== movedMatchId &&
			tournament.matchIdToBracketIdx(matchId) !== null &&
			tournament.matchStatusById(matchId) !== "COMPLETED"
			? [entry]
			: [];
	});

	const target = column[index];
	if (!target) return null;
	if (!target.isOnStream) return target.id;

	return (
		StreamQueue.ofChannel(tournament.ctx.streamQueue, target).find(
			(entry) => !entry.isOnStream && entry.matchId !== movedMatchId,
		)?.id ?? null
	);
}
