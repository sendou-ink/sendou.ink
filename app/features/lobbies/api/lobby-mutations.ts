"use server";

import { redirect, reload, respond } from "@solidjs/web";
import type * as v from "valibot";
import { instantToSeconds } from "~/db/database-time";
import * as AssociationRepository from "~/features/associations/AssociationRepository.server";
import * as associationQueries from "~/features/associations/api/association-queries";
import * as Visibility from "~/features/associations/core/Visibility";
import type { AuthenticatedUser } from "~/features/auth/core/user.server";
import { OWN_EVENTS_KEYS } from "~/features/availability/api/schedule-queries";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { notify } from "~/features/notifications/core/notify.server";
import { linkStoredMatches } from "~/features/scanner-ingest/core/relink.server";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import * as UserActivity from "~/features/user-activity/core/UserActivity.server";
import {
	defineFormMutation,
	defineMutation,
	fieldErrors,
} from "~/form/mutation.server";
import {
	requirePermission,
	requireRole,
} from "~/modules/permissions/guards.server";
import { hasPermission } from "~/modules/permissions/utils";
import {
	databaseTimestampNow,
	databaseTimestampToInstant,
} from "~/utils/dates";
import { notFoundIfNullish } from "~/utils/http-errors.server";
import { errorToast, errorToastIfFalsy } from "~/utils/toasts.server";
import { lobbiesPage } from "~/utils/urls";
import * as LobbyProgression from "../core/LobbyProgression.server";
import * as LobbySet from "../core/LobbySet";
import * as LobbyState from "../core/LobbyState";
import * as LobbyMatchRepository from "../LobbyMatchRepository.server";
import * as LobbyRepository from "../LobbyRepository.server";
import {
	type LobbyBestOf,
	type LobbyRoomSize,
	PLAYERS_PER_SET,
} from "../lobbies-constants";
import {
	editLobbySchema,
	LOBBY_VISIBILITY_ISSUE_MESSAGES,
	lobbySchema,
	lobbyUserSchema,
	newLobbySchema,
	reportMapSchema,
	reportWeaponSchema,
	shownSetResultSchema,
	undoMapReportSchema,
	undoWeaponReportSchema,
} from "../lobbies-schemas";
import {
	lobbyChannel,
	lobbyPagePath,
	visibilityFromForm,
} from "../lobbies-utils";
import { mapsFromForm } from "../lobbies-utils.server";
import * as queries from "./lobby-queries";

/** Where the viewer's lobbies show besides their own pages. */
const OWN_LOBBIES_LISTED_KEYS = [
	queries.lobbies.key,
	// an association can't be deleted while open lobbies are limited to it
	associationQueries.ownAssociations.key,
	...OWN_EVENTS_KEYS,
];

/** What a lobby the viewer is in being made, edited, joined, left or ended changes. */
const OWN_LOBBY_KEYS = [...queries.LOBBY_PAGE_KEYS, ...OWN_LOBBIES_LISTED_KEYS];

const AUDIENCE_NOT_OFFERED_MESSAGE =
	"You can't limit the lobby to that audience anymore, pick another one";

const CONFLICT_MESSAGES = {
	SENDOUQ: "Leave SendouQ before checking in to a lobby",
	TOURNAMENT: "You can't check in to a lobby while playing in a tournament",
	LOBBY: "Leave the other lobby before checking in to this one",
} as const;

export const createLobby = defineFormMutation(
	newLobbySchema,
	async (values, { user }) => {
		requireRole("LOBBY_ADDER");

		errorToastIfFalsy(user.friendCode, "Set your friend code first");
		errorToastIfFalsy(
			Visibility.isOffered(
				values,
				await AssociationRepository.findVisibilityOptionsByUserId(user.id),
			),
			AUDIENCE_NOT_OFFERED_MESSAGE,
		);

		const maps = await mapsFromForm(values);

		const lobbyId = await LobbyRepository.insert({
			hostUserId: user.id,
			name: values.name ?? `${user.username}'s lobby`,
			description: values.description,
			label: values.label,
			startsAt: instantToSeconds(values.startsAt),
			bestOf: Number(values.bestOf) as LobbyBestOf,
			...maps,
			weaponRandomizer: values.weaponRandomizer,
			isApplicationRequired: values.isApplicationRequired,
			roomSize: (PLAYERS_PER_SET + Number(values.spectators)) as LobbyRoomSize,
			visibility: visibilityFromForm(values),
		});

		await LobbyProgression.advance(lobbyId, {
			hasChanged: true,
			listingChanged: true,
		});

		return redirect(
			lobbyPagePath(notFoundIfNullish(await LobbyRepository.findById(lobbyId))),
			{ revalidate: OWN_LOBBY_KEYS },
		);
	},
);

export const signUp = defineMutation(lobbySchema, async (input, { user }) =>
	withLobby(input, user, async ({ lobby, viewer, viewerActions }) => {
		errorToastIfFalsy(!viewer, "Already signed up");
		errorToastIfFalsy(viewerActions().SIGN_UP, "Can't sign up");

		if (lobby.isApplicationRequired) {
			await LobbyRepository.insertApplication({
				lobbyId: lobby.id,
				userId: user.id,
			});
			if (lobby.viewerApplication === null) {
				void notify({
					userIds: [lobby.hostUserId],
					notification: {
						type: "LOBBY_APPLICATION_RECEIVED",
						meta: {
							lobbyId: lobby.id,
							lobbyName: lobby.name,
							applicantUsername: user.username,
						},
					},
				});
			}
		} else {
			await signUpUser({ lobby, userId: user.id, onConflict: "REJECT" });
		}

		await advanced(lobby.id, {
			// an application shows only to its applicant on the list
			listingChanged: !lobby.isApplicationRequired,
			affectedUserIds: [user.id],
		});

		return reload({ revalidate: OWN_LOBBY_KEYS });
	}),
);

export const withdrawApplication = defineMutation(
	lobbySchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby }) => {
			await LobbyRepository.deletePendingApplication({
				lobbyId: lobby.id,
				userId: user.id,
			});

			return lobbyAdvanced(lobby.id);
		}),
);

/** Lets the applicant in, as the host, signing them up as they'd have signed up themselves. */
export const approveApplication = defineMutation(
	lobbyUserSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby }) => {
			requirePermission(lobby, "MANAGE");
			const application = notFoundIfNullish(
				lobby.applications.find((candidate) => candidate.id === input.userId),
			);

			await acceptApplication({ lobby, userId: application.id });

			return lobbyAdvanced(lobby.id, {
				listingChanged: true,
				affectedUserIds: [input.userId],
			});
		}),
);

/** Declines the application, as the host. */
export const denyApplication = defineMutation(
	lobbyUserSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby }) => {
			requirePermission(lobby, "MANAGE");
			notFoundIfNullish(
				lobby.applications.find((candidate) => candidate.id === input.userId),
			);

			await LobbyRepository.denyApplication({
				lobbyId: lobby.id,
				userId: input.userId,
			});

			return lobbyAdvanced(lobby.id);
		}),
);

/** Checks the viewer in, confirming their ready check too once the lobby has started. */
export const checkIn = defineMutation(lobbySchema, async (input, { user }) =>
	withLobby(
		input,
		user,
		async ({ lobby, viewer, viewerActions, hasStarted }) => {
			errorToastIfFalsy(viewer, "Not signed up");
			errorToastIfFalsy(viewerActions().CHECK_IN, "Can't check in right now");
			errorToastIfConflict({ userId: user.id, lobbyId: lobby.id });

			await LobbyRepository.updateParticipant({
				lobbyId: lobby.id,
				userId: user.id,
				status: "CHECKED_IN",
			});
			if (hasStarted) {
				await LobbyMatchRepository.confirmReadyChecks({
					lobbyId: lobby.id,
					userId: user.id,
				});
			}

			return lobbyAdvanced(lobby.id, { listingChanged: true });
		},
	),
);

/** Confirms the viewer's ready check, taking the spot that opened up for them (checking them in if they weren't). */
export const confirmReady = defineMutation(
	lobbySchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby, viewer }) => {
			errorToastIfFalsy(viewer, "Not signed up");
			errorToastIfConflict({ userId: user.id, lobbyId: lobby.id });

			const hasConfirmed = await LobbyMatchRepository.confirmReadyChecks({
				lobbyId: lobby.id,
				userId: user.id,
			});
			errorToastIfFalsy(hasConfirmed, "No ready check to confirm");

			if (viewer.status === "REGISTERED" || viewer.status === "WAITLISTED") {
				await LobbyRepository.updateParticipant({
					lobbyId: lobby.id,
					userId: user.id,
					status: "CHECKED_IN",
				});
			}

			return lobbyAdvanced(lobby.id, { listingChanged: true });
		}),
);

/**
 * Takes the viewer out of the lobby, forfeiting (or calling off) the set they play. A lobby left by its last
 * participant is deleted, sending them to the lobby list.
 */
export const leave = defineMutation(lobbySchema, async (input, { user }) =>
	withLobby(input, user, async ({ lobby, sets, viewer, unfinishedSetIdOf }) => {
		errorToastIfFalsy(viewer, "Not signed up");

		const setEnding = await LobbyRepository.removeParticipant({
			lobbyId: lobby.id,
			userId: user.id,
			unfinishedSetId: unfinishedSetIdOf(viewer),
		});
		if (lobby.chatRoomId) {
			void ChatSystemMessage.sendPersisted({
				roomId: lobby.chatRoomId,
				type: setEndingMessageType(setEnding) ?? "USER_LEFT_LOBBY",
				authorUserId: user.id,
			});
		}
		LobbyProgression.ejectLeaversFromCalls({
			lobby: {
				chatRoomId: lobby.chatRoomId,
				participantUserIds: lobby.participants.map(
					(participant) => participant.id,
				),
			},
			latestSet: sets.at(-1),
			userIds: [user.id],
		});

		await advanced(lobby.id, {
			listingChanged: true,
			affectedUserIds: [user.id],
		});

		// deleted with its last player, or one the viewer saw only as its player
		const isGoneForViewer = !(await LobbyRepository.findById(lobby.id, {
			shareKey: input.shareKey,
		}));
		if (isGoneForViewer) {
			return redirect(lobbiesPage(), { revalidate: OWN_LOBBIES_LISTED_KEYS });
		}

		return reload({ revalidate: OWN_LOBBY_KEYS });
	}),
);

export const toggleDropAfterSet = defineMutation(
	lobbySchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby, viewer, viewerActions }) => {
			errorToastIfFalsy(viewer, "Not signed up");
			errorToastIfFalsy(
				viewer.isDroppingAfterSet || viewerActions().DROP_AFTER_SET,
				"Not playing a set",
			);

			await LobbyRepository.updateParticipant({
				lobbyId: lobby.id,
				userId: user.id,
				isDroppingAfterSet: !viewer.isDroppingAfterSet,
			});
			if (lobby.chatRoomId) {
				void ChatSystemMessage.sendPersisted({
					roomId: lobby.chatRoomId,
					type: viewer.isDroppingAfterSet
						? "STAYING_AFTER_SET"
						: "LEAVING_AFTER_SET",
					authorUserId: user.id,
				});
			}

			return lobbyAdvanced(lobby.id);
		}),
);

/** Reports the winner of the set's current map, `reportedCount` the maps reported as the viewer saw it. */
export const reportMap = defineMutation(
	reportMapSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby, setOfLobby }) => {
			const set = setOfLobby(input.setId);
			const result = await LobbyMatchRepository.reportGame({
				setId: set.id,
				winnerSide: input.winnerSide,
				reportedCount: input.reportedCount,
			});
			if (result === "STALE") return lobbyRefreshed();
			if (result === "NOT_ALLOWED") errorToast("Can't report");

			await linkStoredMatches({ type: "lobby", lobbySetId: set.id });

			return lobbyAdvanced(lobby.id);
		}),
);

/** Takes back the latest reported map of the set, the host's even after the set was confirmed. */
export const undoMapReport = defineMutation(
	undoMapReportSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby, setOfLobby }) => {
			const set = setOfLobby(input.setId);
			const result = await LobbyMatchRepository.undoLatestReport({
				setId: set.id,
				reportedCount: input.reportedCount,
				isHost: hasPermission(lobby, "MANAGE", user),
			});
			if (result === "STALE") return lobbyRefreshed();
			if (result === "NOT_ALLOWED") errorToast("Can't undo");

			return lobbyAdvanced(lobby.id);
		}),
);

/** Confirms the set's result the other side reported, as the viewer was shown it. */
export const confirmSet = defineMutation(
	shownSetResultSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby, setOfLobby }) => {
			const set = setOfLobby(input.setId);
			const result = await LobbyMatchRepository.confirmSet({
				setId: set.id,
				shown: {
					reportedCount: input.reportedCount,
					lastReportedAt: input.lastReportedAt,
				},
			});
			if (result === "STALE") return lobbyRefreshed();
			if (result === "NOT_ALLOWED") errorToast("Can't confirm");

			return lobbyAdvanced(lobby.id);
		}),
);

/** Disputes the set's result the other side reported, as the viewer was shown it, leaving it to the host. */
export const disputeSet = defineMutation(
	shownSetResultSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby, setOfLobby }) => {
			const set = setOfLobby(input.setId);
			const result = await LobbyMatchRepository.disputeSet({
				setId: set.id,
				shown: {
					reportedCount: input.reportedCount,
					lastReportedAt: input.lastReportedAt,
				},
			});
			if (result === "STALE") return lobbyRefreshed();
			if (result === "NOT_ALLOWED") errorToast("Can't dispute");

			return lobbyAdvanced(lobby.id);
		}),
);

/** Settles a disputed set with its reported result, as the host. */
export const hostConfirmSet = defineMutation(
	shownSetResultSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby, setOfLobby }) => {
			requirePermission(lobby, "MANAGE");
			const set = setOfLobby(input.setId);
			const result = await LobbyMatchRepository.confirmDisputedSet({
				setId: set.id,
				shown: {
					reportedCount: input.reportedCount,
					lastReportedAt: input.lastReportedAt,
				},
			});
			if (result === "STALE") return lobbyRefreshed();
			if (result === "NOT_ALLOWED") errorToast("Can't confirm");

			return lobbyAdvanced(lobby.id);
		}),
);

export const reportWeapon = defineMutation(
	reportWeaponSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby, sets }) => {
			const set = notFoundIfNullish(latestPlayedSetOf(sets, user.id));
			errorToastIfFalsy(input.mapIndex < set.games.length, "Map out of range");

			await ReportedWeaponRepository.upsertOwnLobby({
				lobbySetId: set.id,
				mapIndex: input.mapIndex,
				weaponSplId: input.weaponSplId,
			});

			return weaponsReported(lobby.id);
		}),
);

export const undoWeaponReport = defineMutation(
	undoWeaponReportSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby, sets }) => {
			const set = notFoundIfNullish(latestPlayedSetOf(sets, user.id));

			await ReportedWeaponRepository.deleteOwnByLobbySetMapIndex({
				lobbySetId: set.id,
				mapIndex: input.mapIndex,
			});

			return weaponsReported(lobby.id);
		}),
);

/**
 * Saves the lobby's settings, as the host, and opens its page. Once it no longer requires applying, those who applied
 * are let in.
 */
export const editLobby = defineFormMutation(
	editLobbySchema,
	async (values, { user }) =>
		withLobby(
			{ lobbyId: values.lobbyId, shareKey: null },
			user,
			async ({ lobby }) => {
				requirePermission(lobby, "MANAGE");
				const [issue] = Visibility.formIssues(values, {
					startsAt: databaseTimestampToInstant(lobby.startsAt),
					isEdit: true,
					messages: LOBBY_VISIBILITY_ISSUE_MESSAGES,
				});
				if (issue) return fieldErrors({ [issue.path[0]]: issue.message });
				errorToastIfFalsy(
					Visibility.isOffered(
						values,
						// the audiences it has stay, also ones the host has left since
						Visibility.withAudiencesOf(
							await AssociationRepository.findVisibilityOptionsByUserId(
								user.id,
							),
							await LobbyRepository.findVisibilityRowsById(lobby.id),
						),
					),
					AUDIENCE_NOT_OFFERED_MESSAGE,
				);

				const maps = await mapsFromForm(values);

				const name = values.name ?? `${lobby.hostUsername}'s lobby`;

				await LobbyRepository.edit({
					id: lobby.id,
					name,
					description: values.description,
					label: values.label,
					bestOf: Number(values.bestOf) as LobbyBestOf,
					weaponRandomizer: values.weaponRandomizer,
					isApplicationRequired: values.isApplicationRequired,
					...maps,
					visibility: visibilityFromForm(values),
					ownerId: lobby.hostUserId,
				});

				// anyone may join now, so those waiting on the host are let in
				const autoAcceptedUserIds: number[] = [];
				if (!values.isApplicationRequired) {
					for (const application of lobby.applications) {
						await acceptApplication({
							lobby: notFoundIfNullish(
								await LobbyRepository.findById(lobby.id),
							),
							userId: application.id,
						});
						autoAcceptedUserIds.push(application.id);
					}
				}

				// the lobby's name is the title of its chat rooms
				const renamedForUserIds =
					name !== lobby.name
						? [...lobby.participants, ...lobby.leftUsers].map(
								(participant) => participant.id,
							)
						: [];

				await advanced(lobby.id, {
					listingChanged: true,
					affectedUserIds: [...autoAcceptedUserIds, ...renamedForUserIds],
				});

				return redirect(
					lobbyPagePath(
						notFoundIfNullish(await LobbyRepository.findById(lobby.id)),
					),
					{
						revalidate: [...OWN_LOBBY_KEYS, queries.lobbyForm.key],
					},
				);
			},
		),
);

/**
 * Replaces the lobby's share key, as the host, the old invite link no longer working. Answers with the new key of a
 * link-only lobby, which its page's address has to carry.
 */
export const resetShareKey = defineMutation(
	lobbySchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby }) => {
			requirePermission(lobby, "MANAGE");

			await LobbyRepository.resetShareKey(lobby.id);

			await advanced(lobby.id);

			const updated = notFoundIfNullish(
				await LobbyRepository.findById(lobby.id),
			);

			return respond(
				{ linkOnlyShareKey: updated.isLinkOnly ? updated.shareKey : null },
				// the page reads the lobby with its share key, so a link-only one is read again at its new address
				{ revalidate: updated.isLinkOnly ? [] : queries.LOBBY_PAGE_KEYS },
			);
		}),
);

/** Removes the participant, or one who left after playing a set, from the lobby as the host, for good. */
export const kick = defineMutation(lobbyUserSchema, async (input, { user }) =>
	withLobby(input, user, async ({ lobby, sets, unfinishedSetIdOf }) => {
		requirePermission(lobby, "MANAGE");
		const target = lobby.participants.find(
			(participant) => participant.id === input.userId,
		);
		if (!target) {
			const leftUser = notFoundIfNullish(
				lobby.leftUsers.find((candidate) => candidate.id === input.userId),
			);

			await LobbyRepository.kickParticipant({
				lobbyId: lobby.id,
				userId: leftUser.id,
				unfinishedSetId: null,
			});

			return lobbyAdvanced(lobby.id, {
				listingChanged: true,
				affectedUserIds: [input.userId],
			});
		}

		const setEnding = await LobbyRepository.kickParticipant({
			lobbyId: lobby.id,
			userId: target.id,
			unfinishedSetId: unfinishedSetIdOf(target),
		});
		sendSetEndingMessage({
			chatRoomId: lobby.chatRoomId,
			userId: target.id,
			setEnding,
		});
		LobbyProgression.ejectLeaversFromCalls({
			lobby: {
				chatRoomId: lobby.chatRoomId,
				participantUserIds: lobby.participants.map(
					(participant) => participant.id,
				),
			},
			latestSet: sets.at(-1),
			userIds: [target.id],
		});

		return lobbyAdvanced(lobby.id, {
			listingChanged: true,
			affectedUserIds: [input.userId],
		});
	}),
);

export const toggleSitOut = defineMutation(
	lobbyUserSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby }) => {
			requirePermission(lobby, "MANAGE");
			const target = notFoundIfNullish(
				lobby.participants.find(
					(participant) => participant.id === input.userId,
				),
			);

			await LobbyRepository.updateParticipant({
				lobbyId: lobby.id,
				userId: target.id,
				isSittingOut: !target.isSittingOut,
			});

			return lobbyAdvanced(lobby.id);
		}),
);

/** Hands hosting the lobby over to the participant, as the host. */
export const makeHost = defineMutation(
	lobbyUserSchema,
	async (input, { user }) =>
		withLobby(input, user, async ({ lobby }) => {
			requirePermission(lobby, "MANAGE");
			const target = notFoundIfNullish(
				lobby.participants.find(
					(participant) => participant.id === input.userId,
				),
			);
			errorToastIfFalsy(
				target.id !== lobby.hostUserId,
				"They are already the host",
			);

			await LobbyRepository.update({ id: lobby.id, hostUserId: target.id });
			if (lobby.chatRoomId) {
				void ChatSystemMessage.sendPersisted({
					roomId: lobby.chatRoomId,
					type: "HOST_CHANGED",
					authorUserId: target.id,
				});
			}

			return lobbyAdvanced(lobby.id, { listingChanged: true });
		}),
);

/** Ends the lobby for everyone, as the host. */
export const endLobby = defineMutation(lobbySchema, async (input, { user }) =>
	withLobby(input, user, async ({ lobby }) => {
		requirePermission(lobby, "MANAGE");

		await LobbyRepository.end(lobby.id);

		// ending it makes everyone's chat rooms of it inactive
		await advanced(lobby.id, {
			listingChanged: true,
			affectedUserIds: [...lobby.participants, ...lobby.leftUsers].map(
				(participant) => participant.id,
			),
		});

		return reload({ revalidate: OWN_LOBBY_KEYS });
	}),
);

/**
 * Runs a mutation's work on the lobby as the viewer sees it, reached with the page's share key: not found for one
 * who may not see it, and an error once it has ended.
 */
async function withLobby<T>(
	{ lobbyId, shareKey }: v.InferOutput<typeof lobbySchema>,
	user: AuthenticatedUser,
	work: (context: {
		lobby: LobbyRepository.LobbyById;
		sets: LobbyMatchRepository.LobbySetWithGames[];
		viewer: LobbyRepository.LobbyById["participants"][number] | undefined;
		hasStarted: boolean;
		/** The viewer's possible actions in the lobby as it is now, see `LobbyState.viewerState` */
		viewerActions: () => ReturnType<typeof LobbyState.viewerState>["actions"];
		setOfLobby: (setId: number) => LobbyMatchRepository.LobbySetWithGames;
		/** The participant's set being played, `null` when they play none */
		unfinishedSetIdOf: (participant: { id: number }) => number | null;
	}) => Promise<T>,
): Promise<T> {
	const lobby = notFoundIfNullish(
		await LobbyRepository.findById(lobbyId, { shareKey }),
	);
	errorToastIfFalsy(lobby.endedAt === null, "The lobby has ended");

	const sets = await LobbyMatchRepository.findAllSetsByLobbyId(lobbyId);
	const viewer = lobby.participants.find(
		(participant) => participant.id === user.id,
	);
	const now = databaseTimestampNow();

	return work({
		lobby,
		sets,
		viewer,
		hasStarted: now >= lobby.startsAt,
		viewerActions: () =>
			LobbyState.viewerState({
				lobby,
				sets,
				viewer: viewer ?? null,
				hasFriendCode: Boolean(user.friendCode),
				now,
			}).actions,
		setOfLobby: (setId) =>
			notFoundIfNullish(sets.find((set) => set.id === setId)),
		unfinishedSetIdOf: (participant) => {
			const set = sets.at(-1);
			if (!set || LobbySet.isFinished(set)) return null;

			return LobbySet.sideOf(set, participant.id) ? set.id : null;
		},
	});
}

/**
 * Moves the lobby on after a change (forming the room, starting the next set…) and tells everyone on its page.
 * `listingChanged` for changes to what the lobby list shows (see `LobbyCard`), `affectedUserIds` for those whose
 * chat rooms changed.
 */
function advanced(
	lobbyId: number,
	options: { listingChanged?: boolean; affectedUserIds?: number[] } = {},
) {
	return LobbyProgression.advance(lobbyId, {
		hasChanged: true,
		listingChanged: options.listingChanged ?? false,
		affectedUserIds: options.affectedUserIds ?? [],
	});
}

/** {@link advanced}, refreshing the lobby's page. */
async function lobbyAdvanced(
	lobbyId: number,
	options?: Parameters<typeof advanced>[1],
) {
	await advanced(lobbyId, options);

	return lobbyRefreshed();
}

/** Refreshes the reported weapons for everyone on the lobby's page. No progress of the lobby depends on them. */
function weaponsReported(lobbyId: number) {
	ChatSystemMessage.send({
		channel: lobbyChannel(lobbyId),
		revalidateScope: "REPORTED_WEAPONS",
	});

	return reload({ revalidate: [queries.lobbyWeapons.key] });
}

/** Refreshes the lobby's page, e.g. for a viewer acting on a result someone changed meanwhile. */
function lobbyRefreshed() {
	return reload({ revalidate: queries.LOBBY_PAGE_KEYS });
}

function errorToastIfConflict({
	userId,
	lobbyId,
}: {
	userId: number;
	lobbyId: number;
}) {
	const conflict = UserActivity.lobbyConflict(
		UserActivity.resolve(userId),
		lobbyId,
	);
	if (conflict) errorToast(CONFLICT_MESSAGES[conflict]);
}

/**
 * Makes a participant of the user, as signing up or the host approving their application does. Before the start
 * they get a spot if one is free, else they're waitlisted. After it, with check-in open, they're present right away
 * if the room has space, the sign-up opening check-in counting too.
 */
async function signUpUser({
	lobby,
	userId,
	onConflict,
}: {
	lobby: LobbyRepository.LobbyById;
	userId: number;
	/** What happens when they'd be present right away but are active elsewhere (e.g. SendouQ): `REJECT` errors out, `SIGN_UP_ABSENT` signs them up without checking them in */
	onConflict: "REJECT" | "SIGN_UP_ABSENT";
}) {
	const now = databaseTimestampNow();
	const hasStarted = now >= lobby.startsAt;

	const withSpotCount = LobbyState.signedUpCount(lobby.participants);
	const isLate =
		hasStarted &&
		LobbyState.isCheckInOpen({
			lobby,
			participants: [...lobby.participants, { status: "REGISTERED" }],
			now,
		});

	let isPresentRightAway =
		isLate && LobbyState.activeCount(lobby.participants) < lobby.roomSize;
	if (isPresentRightAway && onConflict === "REJECT") {
		errorToastIfConflict({ userId, lobbyId: lobby.id });
	} else if (isPresentRightAway) {
		isPresentRightAway =
			UserActivity.lobbyConflict(UserActivity.resolve(userId), lobby.id) ===
			null;
	}

	await LobbyRepository.insertParticipant({
		lobbyId: lobby.id,
		userId,
		status: isPresentRightAway
			? "CHECKED_IN"
			: !isLate && withSpotCount < lobby.roomSize
				? "REGISTERED"
				: "WAITLISTED",
	});
	if (isPresentRightAway) {
		await LobbyMatchRepository.confirmReadyChecks({
			lobbyId: lobby.id,
			userId,
		});
	}
	if (hasStarted && lobby.chatRoomId) {
		void ChatSystemMessage.sendPersisted({
			roomId: lobby.chatRoomId,
			type: "USER_JOINED",
			authorUserId: userId,
		});
	}
}

/** Signs the applicant up as {@link signUpUser} would, even if busy elsewhere, and tells them they got in. */
async function acceptApplication({
	lobby,
	userId,
}: {
	lobby: LobbyRepository.LobbyById;
	userId: number;
}) {
	await signUpUser({ lobby, userId, onConflict: "SIGN_UP_ABSENT" });
	void notify({
		userIds: [userId],
		notification: {
			type: "LOBBY_APPLICATION_APPROVED",
			meta: { lobbyId: lobby.id, lobbyName: lobby.name },
		},
	});
}

function sendSetEndingMessage({
	chatRoomId,
	userId,
	setEnding,
}: {
	chatRoomId: number | null;
	userId: number;
	setEnding: LobbyMatchRepository.LeftSetEnding | null;
}) {
	const type = setEndingMessageType(setEnding);
	if (!chatRoomId || !type) return;

	void ChatSystemMessage.sendPersisted({
		roomId: chatRoomId,
		type,
		authorUserId: userId,
	});
}

function setEndingMessageType(
	setEnding: LobbyMatchRepository.LeftSetEnding | null,
) {
	if (setEnding === "FORFEITED") return "SET_FORFEITED";
	if (setEnding === "CALLED_OFF") return "SET_CALLED_OFF";

	return null;
}

function latestPlayedSetOf(
	sets: LobbyMatchRepository.LobbySetWithGames[],
	userId: number,
) {
	return sets.findLast((set) => LobbySet.sideOf(set, userId) !== null);
}
