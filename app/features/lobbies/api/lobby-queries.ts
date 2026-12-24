import { query } from "@solidjs/router";
import * as R from "remeda";
import * as v from "valibot";
import * as AssociationRepository from "~/features/associations/AssociationRepository.server";
import * as Visibility from "~/features/associations/core/Visibility";
import { getUser, requireUser } from "~/features/auth/core/user.server";
import * as RouteChatRooms from "~/features/chat/RouteChatRooms.server";
import * as MatchProfileRepository from "~/features/match-profile/MatchProfileRepository.server";
import { resolveNotifications } from "~/features/notifications/core/resolve.server";
import * as ScannerIngestRepository from "~/features/scanner-ingest/ScannerIngestRepository.server";
import * as ReportedWeaponRepository from "~/features/sendouq-match/ReportedWeaponRepository.server";
import * as UserCardRepository from "~/features/user-card/UserCardRepository.server";
import { requirePermission } from "~/modules/permissions/guards.server";
import { databaseTimestampNow } from "~/utils/dates";
import { redirect } from "~/utils/http";
import { forbidden, notFound, notFoundIfNullish } from "~/utils/remix.server";
import { id } from "~/utils/schema";
import type { NoArgsQueryData } from "~/utils/types";
import * as Leaderboard from "../core/Leaderboard";
import * as LobbyMapList from "../core/LobbyMapList.server";
import * as LobbySet from "../core/LobbySet";
import * as LobbyState from "../core/LobbyState";
import * as ScoreboardAttribution from "../core/ScoreboardAttribution";
import * as LobbyMatchRepository from "../LobbyMatchRepository.server";
import * as LobbyRepository from "../LobbyRepository.server";
import { LOBBY_SIDE_TEAM_ID } from "../lobbies-constants";
import { lobbyPagePath, mapsFormValues } from "../lobbies-utils";

export type LobbiesData = NoArgsQueryData<typeof lobbies>;

export type LobbyData = Awaited<ReturnType<typeof lobbyView>>;

export type LobbyWeaponsData = Awaited<ReturnType<typeof lobbyWeapons>>;

export type LobbyFormData = Awaited<ReturnType<typeof lobbyForm>>;

const RESOLVED_NOTIFICATION_TYPES = [
	"LOBBY_CHECK_IN_OPENED",
	"LOBBY_STARTED",
	"LOBBY_PROMOTED",
	"LOBBY_HOST",
	"LOBBY_READY_CHECK",
	"LOBBY_APPLICATION_RECEIVED",
	"LOBBY_APPLICATION_APPROVED",
] as const;

const shareKeySchema = v.nullable(v.string());

/** The lobbies of `/lobbies` the viewer may see, divided into running, upcoming and ended ones. */
export const lobbies = query(async () => {
	"use server";

	return LobbyRepository.findAllForIndex();
}, "lobbies");

/**
 * The lobby of the `/lobbies/:id` page as the viewer sees it, reached with its share key (`shareKey`, the page's
 * `key` search param) when they may only see it through that: its participants and sets, its status and what the
 * viewer can do in it, with the user cards of everyone in it. Its scoreboards, reported weapons and leaderboard are
 * {@link lobbyWeapons}. A link-only lobby opened without its link answers with a 403, the page telling it is invite
 * only, and one of its viewers opening it without its share key is redirected to the URL with it, keeping the
 * address bar a working invite link. Viewing it resolves the participant's lobby notifications.
 */
export const lobbyView = query(
	async (lobbyId: string, shareKey: string | null) => {
		"use server";

		const user = getUser();
		const { id: parsedLobbyId, lobby } = await findLobby(lobbyId, shareKey);

		const sets = await LobbyMatchRepository.findAllSetsByLobbyId(parsedLobbyId);
		const progression =
			await LobbyRepository.findProgressionStateById(parsedLobbyId);

		const viewer = user
			? (lobby.participants.find((participant) => participant.id === user.id) ??
				null)
			: null;

		if (viewer) {
			for (const type of RESOLVED_NOTIFICATION_TYPES) {
				await resolveNotifications({
					userIds: [viewer.id],
					type,
					meta: { lobbyId: parsedLobbyId },
				});
			}
		}

		const latestSet = sets.at(-1) ?? null;
		const {
			status,
			isCheckInOpen,
			side: viewerSide,
			isPlayingUnfinishedSet,
			actions: viewerActions,
		} = LobbyState.viewerState({
			lobby,
			sets,
			viewer,
			hasFriendCode: Boolean(user?.friendCode),
			now: databaseTimestampNow(),
		});

		const userIds = R.unique([
			...lobby.participants.map((participant) => participant.id),
			...lobby.applications.map((application) => application.id),
			...sets.flatMap((set) => set.participants.map((p) => p.userId)),
		]);

		return {
			...(await UserCardRepository.findAllByUserIds({
				userIds,
				include: { friendCode: Boolean(viewer) },
			})),
			lobby,
			status,
			isCheckInOpen,
			sets,
			/** Players of the current set who voted for the map being played */
			currentMapVoterIds: await currentMapVoterIds(latestSet),
			readyChecks: progression?.readyChecks ?? [],
			viewer: viewer
				? {
						...viewer,
						side: viewerSide,
						isPlayingUnfinishedSet,
					}
				: null,
			viewerActions,
			/** The viewer's team chat while they play a set, a voice call in their previous one follows them into it. */
			teamChatRoomId: viewerTeamChatRoomId({
				latestSet,
				isPlayingUnfinishedSet,
				viewerSide,
			}),
		};
	},
	"lobbyView",
);

/**
 * The weapons the players of the `/lobbies/:id` page's lobby reported for its maps, the scoreboards the scanner read
 * of them, and the leaderboard counting the weapons of both: apart from {@link lobbyView} as reporting a weapon
 * changes nothing else. The scoreboards' samples are {@link lobbyScannedTimelines}.
 */
export const lobbyWeapons = query(
	async (lobbyId: string, shareKey: string | null) => {
		"use server";

		const { id: parsedLobbyId, lobby } = await findLobby(lobbyId, shareKey);

		const sets = await LobbyMatchRepository.findAllSetsByLobbyId(parsedLobbyId);
		const reportedWeapons =
			await ReportedWeaponRepository.findAllByLobbyId(parsedLobbyId);
		const ingestedScoreboards =
			await ScannerIngestRepository.findScoreboardsByLobbyId(parsedLobbyId);

		return {
			reportedWeapons,
			ingestedScoreboards: ingestedScoreboards.map((scoreboard) => ({
				...scoreboard,
				data: R.omit(scoreboard.data, ["objective", "playerStatus"]),
			})),
			leaderboard: Leaderboard.rows({
				sets,
				weapons: playedWeapons({ sets, reportedWeapons, ingestedScoreboards }),
				roomMemberIds: lobby.participants
					.filter((participant) => participant.status === "IN_ROOM")
					.map((participant) => participant.id),
			}),
		};
	},
	"lobbyWeapons",
);

/**
 * The samples the scanner read of the maps of a set of the `/lobbies/:id` page's lobby, charted in a map's opened
 * details.
 */
export const lobbyScannedTimelines = query(
	async (lobbyId: string, shareKey: string | null, setId: number) => {
		"use server";

		const { id: parsedLobbyId } = await findLobby(lobbyId, shareKey);

		const scoreboards = await ScannerIngestRepository.findScoreboardsByLobbyId(
			parsedLobbyId,
			{ setId: parsedId(setId) ?? notFound() },
		);

		return scoreboards.map(({ mapIndex, data }) => ({
			mapIndex,
			...R.pick(data, ["objective", "playerStatus"]),
		}));
	},
	"lobbyScannedTimelines",
);

/**
 * The chat rooms the `/lobbies/:id` page surfaces: for a participant, or one who left it, the lobby's and, while
 * they play a set, their team's, side by side and opening on arrival. Empty for anyone else: the chat reads it
 * outside the page, where nothing may throw.
 */
export const lobbyChatRooms = query(async (lobbyId: string) => {
	"use server";

	const user = getUser();
	const parsedLobbyId = parsedId(lobbyId);
	if (!user || !parsedLobbyId) return [];

	const lobby = await LobbyRepository.findById(parsedLobbyId);
	if (!lobby) return [];

	const viewer =
		lobby.participants.find((participant) => participant.id === user.id) ??
		null;
	if (!viewer && !lobby.hasViewerLeft) return [];

	const sets = await LobbyMatchRepository.findAllSetsByLobbyId(parsedLobbyId);
	const { side: viewerSide, isPlayingUnfinishedSet } = LobbyState.viewerState({
		lobby,
		sets,
		viewer,
		hasFriendCode: Boolean(user.friendCode),
		now: databaseTimestampNow(),
	});

	return RouteChatRooms.resolve(
		user,
		[
			lobby.chatRoomId,
			viewerTeamChatRoomId({
				latestSet: sets.at(-1) ?? null,
				isPlayingUnfinishedSet,
				viewerSide,
			}),
		]
			.filter((roomId) => typeof roomId === "number")
			.map((roomId) => ({ roomId, autoOpen: true })),
	);
}, "lobbyChatRooms");

/**
 * What the form of `/lobbies/new` offers the viewer: the associations they can limit the lobby's visibility to and,
 * with `lobbyId`, the lobby of theirs they edit there.
 */
export const lobbyForm = query(async (lobbyId: number | null) => {
	"use server";

	const user = requireUser();
	const parsedLobbyId = lobbyId === null ? null : parsedId(lobbyId);
	if (lobbyId !== null && parsedLobbyId === null) notFound();

	const associations =
		await AssociationRepository.findVisibilityOptionsByUserId(user.id);

	if (parsedLobbyId === null) {
		return { associations, lobbyToEdit: null };
	}

	const lobby = notFoundIfNullish(
		await LobbyRepository.findById(parsedLobbyId),
	);
	requirePermission(lobby, "MANAGE");

	const visibilityRows = await LobbyRepository.findVisibilityRowsById(lobby.id);

	return {
		associations: Visibility.withAudiencesOf(associations, visibilityRows),
		lobbyToEdit: {
			id: lobby.id,
			name: lobby.name,
			description: lobby.description,
			label: lobby.label,
			bestOf: lobby.bestOf,
			maps: mapsFormValues(lobby),
			weaponRandomizer: lobby.weaponRandomizer,
			isApplicationRequired: lobby.isApplicationRequired,
			hasStarted: databaseTimestampNow() >= lobby.startsAt,
			visibility: lobby.isLinkOnly
				? {
						baseVisibility: "LINK_ONLY" as const,
						notFoundVisibility: { at: null, forAssociation: "PUBLIC" as const },
					}
				: Visibility.toForm(visibilityRows),
		},
	};
}, "lobbyForm");

/** The keys of the lobby page's queries: what changing the lobby, its status or a broadcast about it refreshes. */
export const LOBBY_PAGE_KEYS = [
	lobbyView.key,
	lobbyWeapons.key,
	lobbyScannedTimelines.key,
	lobbyChatRooms.key,
];

function parsedId(value: unknown) {
	const parsed = v.safeParse(id, value);

	return parsed.success ? parsed.output : null;
}

async function findLobby(lobbyId: string, shareKey: string | null) {
	const parsedLobbyId = parsedId(lobbyId) ?? notFound();
	const parsedShareKey = v.safeParse(shareKeySchema, shareKey);
	const key = parsedShareKey.success ? parsedShareKey.output : null;

	const lobby = await LobbyRepository.findById(parsedLobbyId, {
		shareKey: key,
	});
	if (!lobby) {
		if (await LobbyRepository.isLinkOnlyById(parsedLobbyId)) forbidden();
		notFound();
	}

	// keeps the address bar a working invite link
	if (lobby.isLinkOnly && lobby.shareKey !== null && key !== lobby.shareKey) {
		throw redirect(lobbyPagePath(lobby));
	}

	return { id: parsedLobbyId, lobby };
}

function viewerTeamChatRoomId({
	latestSet,
	isPlayingUnfinishedSet,
	viewerSide,
}: {
	latestSet: LobbyMatchRepository.LobbySetWithGames | null;
	isPlayingUnfinishedSet: boolean;
	viewerSide: ReturnType<typeof LobbyState.viewerState>["side"];
}) {
	if (!latestSet || !isPlayingUnfinishedSet) return null;

	return viewerSide === "ALPHA"
		? latestSet.alphaChatRoomId
		: latestSet.bravoChatRoomId;
}

async function currentMapVoterIds(
	set: LobbyMatchRepository.LobbySetWithGames | null,
) {
	const index = set ? LobbySet.currentGameIndex(set) : null;
	if (!set || index === null) return [];

	const map = set.games[index];
	if (map.source === null || map.source === "DEFAULT") return [];

	return LobbyMapList.voters({
		map,
		participants: set.participants,
		profiles: await MatchProfileRepository.findAllMapModePreferencesByUserIds(
			set.participants
				.filter((participant) => participant.side !== null)
				.map((participant) => participant.userId),
		),
	});
}

/**
 * One weapon per player per reported map: reported by hand or by the scanner, else read from a linked scoreboard's
 * row, attributed to the player by their scan's POV seat or by the names the lobby's scoreboards show them under.
 */
function playedWeapons({
	sets,
	reportedWeapons,
	ingestedScoreboards,
}: {
	sets: Awaited<ReturnType<typeof LobbyMatchRepository.findAllSetsByLobbyId>>;
	reportedWeapons: Awaited<
		ReturnType<typeof ReportedWeaponRepository.findAllByLobbyId>
	>;
	ingestedScoreboards: Awaited<
		ReturnType<typeof ScannerIngestRepository.findScoreboardsByLobbyId>
	>;
}) {
	const reportedWeaponOf = (
		set: (typeof sets)[number],
		game: (typeof set.games)[number],
		userId: number,
	) =>
		reportedWeapons.find(
			(weapon) =>
				weapon.lobbySetId === set.id &&
				weapon.mapIndex === game.index &&
				weapon.userId === userId,
		)?.weaponSplId ?? null;

	const scoreboardGames = sets.flatMap((set) =>
		set.games.flatMap((game) => {
			const scoreboard = ingestedScoreboards.find(
				(candidate) =>
					candidate.lobbySetId === set.id && candidate.mapIndex === game.index,
			);

			return game.winnerSide && scoreboard ? [{ set, game, scoreboard }] : [];
		}),
	);
	const rowUserIds = ScoreboardAttribution.rowUserIds(
		scoreboardGames.map(({ set, game, scoreboard }) => ({
			rows: scoreboard.data.players.map((player) => ({
				name: player.name,
				side:
					player.tournamentTeamId === LOBBY_SIDE_TEAM_ID.ALPHA
						? "ALPHA"
						: "BRAVO",
				weaponSplId: player.weaponSplId,
				userId: player.userId,
			})),
			players: set.participants.flatMap((participant) =>
				participant.side
					? [
							{
								userId: participant.userId,
								side: participant.side,
								inGameName: participant.inGameName,
								reportedWeaponSplId: reportedWeaponOf(
									set,
									game,
									participant.userId,
								),
							},
						]
					: [],
			),
		})),
	);

	return sets.flatMap((set) =>
		set.games.flatMap((game) => {
			if (!game.winnerSide) return [];

			const scoreboardIdx = scoreboardGames.findIndex(
				(candidate) => candidate.game === game,
			);
			const scoreboardWeaponOf = (userId: number) => {
				if (scoreboardIdx === -1) return null;

				const rowIdx = rowUserIds[scoreboardIdx]!.indexOf(userId);
				if (rowIdx === -1) return null;

				return (
					scoreboardGames[scoreboardIdx]!.scoreboard.data.players[rowIdx]!
						.weaponSplId ?? null
				);
			};

			return set.participants.flatMap((participant) => {
				if (!participant.side) return [];

				const weaponSplId =
					reportedWeaponOf(set, game, participant.userId) ??
					scoreboardWeaponOf(participant.userId);

				return weaponSplId !== null
					? [{ userId: participant.userId, weaponSplId }]
					: [];
			});
		}),
	);
}
