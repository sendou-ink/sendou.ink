import { addDays, subMinutes } from "date-fns";
import type * as v from "valibot";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { instantToSeconds } from "~/db/database-time";
import * as AssociationFactory from "~/db/seed/factories/AssociationFactory";
import * as LobbyFactory from "~/db/seed/factories/LobbyFactory";
import * as SQGroupFactory from "~/db/seed/factories/SQGroupFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as associationQueries from "~/features/associations/api/association-queries";
import * as ChatSystemMessage from "~/features/chat/ChatSystemMessage.server";
import { notify } from "~/features/notifications/core/notify.server";
import { refreshSendouQInstance } from "~/features/sendouq/core/SendouQ.server";
import { dateToDatabaseTimestamp } from "~/utils/dates";
import {
	assertResponseErrored,
	callMutation,
	callMutationAnswer,
	withUserId,
} from "~/utils/Test";
import { lobbiesPage, lobbyPage } from "~/utils/urls";
import * as LobbyActivity from "../core/LobbyActivity.server";
import * as LobbySet from "../core/LobbySet";
import * as LobbyMatchRepository from "../LobbyMatchRepository.server";
import * as LobbyRepository from "../LobbyRepository.server";
import { LOBBIES_CHANNEL } from "../lobbies-constants";
import type { editLobbySchema } from "../lobbies-schemas";
import { lobbyChannel } from "../lobbies-utils";
import * as mutations from "./lobby-mutations";

vi.mock("~/features/chat/ChatSystemMessage.server", async (importOriginal) => ({
	...(await importOriginal<
		typeof import("~/features/chat/ChatSystemMessage.server")
	>()),
	send: vi.fn(),
	sendPersisted: vi.fn(),
}));

vi.mock("~/features/notifications/core/notify.server", () => ({
	notify: vi.fn(),
}));

const users = UserFactory.pool();

const hostId = () => users.id(1);
const visitorId = () => users.id(2);

type EditValues = v.InferOutput<typeof editLobbySchema>;

const lobbyRef = (lobbyId: number, shareKey: string | null = null) => ({
	lobbyId,
	shareKey,
});

const actAs = <T>(user: number, call: () => Promise<T>) =>
	callMutation(call, { user });

const editBody = (
	lobbyId: number,
	overrides: Partial<EditValues> = {},
): EditValues => ({
	lobbyId,
	name: "Lobby",
	description: null,
	label: "CASUAL",
	bestOf: "3",
	maps: "RANKED",
	mapsTournamentId: null,
	weaponRandomizer: "OFF",
	isApplicationRequired: false,
	baseVisibility: "PUBLIC",
	notFoundVisibility: { at: null, forAssociation: "PUBLIC" },
	...overrides,
});

const locationOf = (response: unknown) =>
	response instanceof Response ? response.headers.get("Location") : null;

const participantsOf = async (lobbyId: number) =>
	(await LobbyRepository.findProgressionStateById(lobbyId))?.participants ?? [];

describe("lobby mutations", () => {
	beforeEach(async () => {
		await users.create(10);
	});

	test("signs up", async () => {
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });

		await actAs(visitorId(), () => mutations.signUp(lobbyRef(lobby.id)));

		expect(
			(await participantsOf(lobby.id)).find((p) => p.userId === visitorId())
				?.status,
		).toBe("REGISTERED");
	});

	test("signing up past the room size waitlists", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: users.ids(9).slice(2) },
		);

		await actAs(visitorId(), () => mutations.signUp(lobbyRef(lobby.id)));

		expect(
			(await participantsOf(lobby.id)).find((p) => p.userId === visitorId())
				?.status,
		).toBe("WAITLISTED");
	});

	test("check-in isn't open long before the start", async () => {
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });

		assertResponseErrored(
			await callMutationAnswer(() => mutations.checkIn(lobbyRef(lobby.id)), {
				user: hostId(),
			}),
		);

		expect((await participantsOf(lobby.id))[0].status).toBe("REGISTERED");
	});

	test("checking in at the start with 8 starts the lobby", async () => {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: hostId(),
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
			},
			{
				signedUpUserIds: users.ids(8).slice(1),
				checkedInUserIds: users.ids(7),
			},
		);

		await actAs(users.id(8), () => mutations.checkIn(lobbyRef(lobby.id)));

		expect(
			(await participantsOf(lobby.id)).every((p) => p.status === "IN_ROOM"),
		).toBe(true);
	});

	test("confirming ready with no ready check open doesn't check in", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: users.ids(9).slice(1) },
		);

		assertResponseErrored(
			await callMutationAnswer(
				() => mutations.confirmReady(lobbyRef(lobby.id)),
				{ user: users.id(9) },
			),
		);

		expect(
			(await participantsOf(lobby.id)).find((p) => p.userId === users.id(9))
				?.status,
		).toBe("WAITLISTED");
	});

	test("signing up to a started lobby before check-in opens doesn't check in", async () => {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: hostId(),
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
			},
			{ signedUpUserIds: users.ids(7).slice(2) },
		);

		await actAs(visitorId(), () => mutations.signUp(lobbyRef(lobby.id)));

		expect(
			(await participantsOf(lobby.id)).find((p) => p.userId === visitorId())
				?.status,
		).toBe("REGISTERED");
	});

	test("the 8th to sign up to a started lobby opens check-in, checked in right away", async () => {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: hostId(),
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
			},
			{ signedUpUserIds: users.ids(8).slice(2) },
		);

		await actAs(visitorId(), () => mutations.signUp(lobbyRef(lobby.id)));

		const state = await LobbyRepository.findProgressionStateById(lobby.id);
		expect(state?.checkInOpenedAt).not.toBeNull();
		expect(
			state?.participants.find((p) => p.userId === visitorId())?.status,
		).toBe("CHECKED_IN");
	});

	test("signing up to a started lobby with check-in open and room to spare checks in right away", async () => {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: hostId(),
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
			},
			{
				signedUpUserIds: users.ids(5).slice(2),
				checkedInUserIds: [hostId()],
			},
		);

		await actAs(visitorId(), () => mutations.signUp(lobbyRef(lobby.id)));

		expect(
			(await participantsOf(lobby.id)).find((p) => p.userId === visitorId())
				?.status,
		).toBe("CHECKED_IN");
	});

	test("signing up to a started lobby with check-in open and a full room waitlists", async () => {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: hostId(),
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
			},
			{
				signedUpUserIds: users.ids(8).slice(1),
				checkedInUserIds: users.ids(8),
			},
		);

		await actAs(users.id(9), () => mutations.signUp(lobbyRef(lobby.id)));

		expect(
			(await participantsOf(lobby.id)).find((p) => p.userId === users.id(9))
				?.status,
		).toBe("WAITLISTED");
	});

	test("signing up to a started lobby while in SendouQ is rejected", async () => {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: hostId(),
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
			},
			{ checkedInUserIds: [hostId()] },
		);
		await SQGroupFactory.create({ memberUserIds: [visitorId()] });
		await refreshSendouQInstance();

		assertResponseErrored(
			await callMutationAnswer(() => mutations.signUp(lobbyRef(lobby.id)), {
				user: visitorId(),
			}),
		);

		expect(
			(await participantsOf(lobby.id)).some((p) => p.userId === visitorId()),
		).toBe(false);
	});

	test("signing up to a started lobby while in another lobby is rejected", async () => {
		const startedAt = dateToDatabaseTimestamp(subMinutes(new Date(), 1));
		await LobbyFactory.create(
			{ hostUserId: visitorId(), startsAt: startedAt },
			{ checkedInUserIds: [visitorId()] },
		);
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId(), startsAt: startedAt },
			{ checkedInUserIds: [hostId()] },
		);
		await LobbyActivity.refresh();

		assertResponseErrored(
			await callMutationAnswer(() => mutations.signUp(lobbyRef(lobby.id)), {
				user: visitorId(),
			}),
		);

		expect(
			(await participantsOf(lobby.id)).some((p) => p.userId === visitorId()),
		).toBe(false);
	});

	test("a kicked player can't sign up again", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: [visitorId()] },
		);
		await actAs(hostId(), () =>
			mutations.kick({ ...lobbyRef(lobby.id), userId: visitorId() }),
		);

		assertResponseErrored(
			await callMutationAnswer(() => mutations.signUp(lobbyRef(lobby.id)), {
				user: visitorId(),
			}),
		);

		expect(
			(await participantsOf(lobby.id)).some((p) => p.userId === visitorId()),
		).toBe(false);
	});

	test("the host kicks a player who left, taking away the lobby's chat", async () => {
		const playerIds = users.ids(8);
		const lobby = await LobbyFactory.create(
			{
				hostUserId: hostId(),
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 30)),
			},
			{
				signedUpUserIds: playerIds.slice(1),
				checkedInUserIds: playerIds,
				playedSetCount: 1,
			},
		);
		await actAs(visitorId(), () => mutations.leave(lobbyRef(lobby.id)));
		const leftUserIds = (
			await withUserId(hostId(), () => LobbyRepository.findById(lobby.id))
		)?.leftUsers.map((user) => user.id);

		await actAs(hostId(), () =>
			mutations.kick({ ...lobbyRef(lobby.id), userId: visitorId() }),
		);

		const found = await withUserId(visitorId(), () =>
			LobbyRepository.findById(lobby.id),
		);
		expect(leftUserIds).toEqual([visitorId()]);
		expect(found?.isViewerKicked).toBe(true);
		expect(found?.hasViewerLeft).toBe(false);
	});

	test("the last one leaving before the start deletes the lobby", async () => {
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });

		const response = await actAs(hostId(), () =>
			mutations.leave(lobbyRef(lobby.id)),
		);

		expect(locationOf(response)).toBe(lobbiesPage());
		expect(
			await LobbyRepository.findProgressionStateById(lobby.id),
		).toBeUndefined();
	});

	test("the last one leaving after the start ends the lobby", async () => {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: hostId(),
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)),
			},
			{ checkedInUserIds: [hostId()] },
		);

		await actAs(hostId(), () => mutations.leave(lobbyRef(lobby.id)));

		expect(
			(await LobbyRepository.findProgressionStateById(lobby.id))?.endedAt,
		).not.toBeNull();
	});

	test("leaving before playing is noted in the lobby's chat", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: [visitorId()] },
		);
		vi.mocked(ChatSystemMessage.sendPersisted).mockClear();

		await actAs(visitorId(), () => mutations.leave(lobbyRef(lobby.id)));

		expect(ChatSystemMessage.sendPersisted).toHaveBeenCalledWith(
			expect.objectContaining({
				type: "USER_LEFT_LOBBY",
				authorUserId: visitorId(),
			}),
		);
	});

	test("only the host confirms a disputed set", async () => {
		const playerIds = users.ids(8);
		const lobby = await LobbyFactory.create(
			{
				hostUserId: playerIds[0],
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 30)),
			},
			{
				signedUpUserIds: playerIds.slice(1),
				checkedInUserIds: playerIds,
				reportedMapCount: 2,
				isDisputed: true,
			},
		);
		const [set] = await LobbyMatchRepository.findAllSetsByLobbyId(lobby.id);
		const nonHostId = playerIds[1];

		await expect(
			actAs(nonHostId, () =>
				mutations.hostConfirmSet({
					...lobbyRef(lobby.id),
					setId: set.id,
					...LobbySet.shownResult(set),
				}),
			),
		).rejects.toBeTruthy();

		await actAs(playerIds[0], () =>
			mutations.hostConfirmSet({
				...lobbyRef(lobby.id),
				setId: set.id,
				...LobbySet.shownResult(set),
			}),
		);
		const [confirmed] = await LobbyMatchRepository.findAllSetsByLobbyId(
			lobby.id,
		);
		expect(LobbySet.status(confirmed)).toBe("CONFIRMED");
	});

	test("reporting a map someone else just reported is ignored", async () => {
		const playerIds = users.ids(8);
		const lobby = await LobbyFactory.create(
			{
				hostUserId: playerIds[0],
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 30)),
			},
			{
				signedUpUserIds: playerIds.slice(1),
				checkedInUserIds: playerIds,
				reportedMapCount: 1,
			},
		);
		const [set] = await LobbyMatchRepository.findAllSetsByLobbyId(lobby.id);
		const [firstReporterId, secondReporterId] = LobbySet.playersOf(
			set,
			"ALPHA",
		);
		const report = (userId: number) =>
			actAs(userId, () =>
				mutations.reportMap({
					...lobbyRef(lobby.id),
					setId: set.id,
					winnerSide: "ALPHA",
					reportedCount: 1,
				}),
			);

		await report(firstReporterId);

		await report(secondReporterId);
		const [decided] = await LobbyMatchRepository.findAllSetsByLobbyId(lobby.id);
		expect(LobbySet.reportedCount(decided)).toBe(2);
	});

	test("confirming an already confirmed set is ignored", async () => {
		const playerIds = users.ids(8);
		const lobby = await LobbyFactory.create(
			{
				hostUserId: playerIds[0],
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 30)),
			},
			{
				signedUpUserIds: playerIds.slice(1),
				checkedInUserIds: playerIds,
				reportedMapCount: 2,
			},
		);
		const [set] = await LobbyMatchRepository.findAllSetsByLobbyId(lobby.id);
		const [firstConfirmerId, secondConfirmerId] = LobbySet.playersOf(
			set,
			"BRAVO",
		);
		const confirm = (userId: number) =>
			actAs(userId, () =>
				mutations.confirmSet({
					...lobbyRef(lobby.id),
					setId: set.id,
					...LobbySet.shownResult(set),
				}),
			);

		await confirm(firstConfirmerId);

		await expect(confirm(secondConfirmerId)).resolves.toBeInstanceOf(Response);
	});

	test("confirming a result that changed since the page showed it changes nothing", async () => {
		const playerIds = users.ids(8);
		const lobby = await LobbyFactory.create(
			{
				hostUserId: playerIds[0],
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 30)),
			},
			{
				signedUpUserIds: playerIds.slice(1),
				checkedInUserIds: playerIds,
				reportedMapCount: 2,
			},
		);
		const [set] = await LobbyMatchRepository.findAllSetsByLobbyId(lobby.id);
		const shownToConfirmer = LobbySet.shownResult(set);
		const [reporterId] = LobbySet.playersOf(set, "ALPHA");
		const [confirmerId] = LobbySet.playersOf(set, "BRAVO");

		await actAs(reporterId, () =>
			mutations.undoMapReport({
				...lobbyRef(lobby.id),
				setId: set.id,
				reportedCount: 2,
			}),
		);
		for (const [reportedCount, winnerSide] of [
			[1, "BRAVO"],
			[2, "ALPHA"],
		] as const) {
			await actAs(reporterId, () =>
				mutations.reportMap({
					...lobbyRef(lobby.id),
					setId: set.id,
					winnerSide,
					reportedCount,
				}),
			);
		}

		await actAs(confirmerId, () =>
			mutations.confirmSet({
				...lobbyRef(lobby.id),
				setId: set.id,
				...shownToConfirmer,
			}),
		);

		const [unconfirmed] = await LobbyMatchRepository.findAllSetsByLobbyId(
			lobby.id,
		);
		expect(LobbySet.status(unconfirmed)).toBe("AWAITING_CONFIRMATION");
	});

	test("only the host can end the lobby", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: [visitorId()] },
		);

		await expect(
			actAs(visitorId(), () => mutations.endLobby(lobbyRef(lobby.id))),
		).rejects.toBeTruthy();

		await actAs(hostId(), () => mutations.endLobby(lobbyRef(lobby.id)));
		expect(
			(await LobbyRepository.findProgressionStateById(lobby.id))?.endedAt,
		).not.toBeNull();
	});

	test("ending the lobby refreshes the associations, which can't be deleted while it is open", async () => {
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });

		const response = await actAs(hostId(), () =>
			mutations.endLobby(lobbyRef(lobby.id)),
		);

		expect(
			(response as unknown as Response).headers.get("X-Revalidate")?.split(","),
		).toContain(associationQueries.ownAssociations.key);
	});

	test("a participant can't make themselves the host", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: [visitorId()] },
		);

		await expect(
			actAs(visitorId(), () =>
				mutations.makeHost({ ...lobbyRef(lobby.id), userId: visitorId() }),
			),
		).rejects.toBeTruthy();
		expect(
			(await LobbyRepository.findProgressionStateById(lobby.id))?.hostUserId,
		).toBe(hostId());
	});

	test("an outsider signs up to a lobby limited to an association through its invite link", async () => {
		const association = await AssociationFactory.create({ userId: hostId() });
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			visibility: { forAssociation: association.id },
		});
		const shareKey = (
			await withUserId(hostId(), () => LobbyRepository.findById(lobby.id))
		)?.shareKey;

		await actAs(visitorId(), () =>
			mutations.signUp(lobbyRef(lobby.id, shareKey ?? null)),
		);

		expect(
			(await participantsOf(lobby.id)).some((p) => p.userId === visitorId()),
		).toBe(true);
	});

	test("an outsider leaving a lobby limited to an association is taken to the lobbies page", async () => {
		const association = await AssociationFactory.create({ userId: hostId() });
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId(), visibility: { forAssociation: association.id } },
			{ signedUpUserIds: [visitorId()] },
		);

		const response = await actAs(visitorId(), () =>
			mutations.leave(lobbyRef(lobby.id)),
		);

		expect(locationOf(response)).toBe(lobbiesPage());
		expect(
			await LobbyRepository.findProgressionStateById(lobby.id),
		).toBeDefined();
	});

	test("the host edits the lobby's settings and is taken back to it", async () => {
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });

		const response = await actAs(hostId(), () =>
			mutations.editLobby(
				editBody(lobby.id, {
					name: "Edited lobby",
					description: "New description",
					label: "TRYHARD",
					bestOf: "5",
					maps: "SZ",
					weaponRandomizer: "CHAOTIC",
				}),
			),
		);

		expect(locationOf(response)).toBe(lobbyPage(lobby.id));
		expect(
			await withUserId(hostId(), () => LobbyRepository.findById(lobby.id)),
		).toMatchObject({
			name: "Edited lobby",
			description: "New description",
			label: "TRYHARD",
			bestOf: 5,
			modes: ["SZ"],
			weaponRandomizer: "CHAOTIC",
		});
	});

	test("an emptied name renames the lobby after its current host", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: [visitorId()] },
		);
		await actAs(hostId(), () =>
			mutations.makeHost({ ...lobbyRef(lobby.id), userId: visitorId() }),
		);

		await actAs(visitorId(), () =>
			mutations.editLobby(editBody(lobby.id, { name: null })),
		);

		const edited = await withUserId(visitorId(), () =>
			LobbyRepository.findById(lobby.id),
		);
		expect(edited?.name).toBe(`${edited?.hostUsername}'s lobby`);
		expect(edited?.hostUserId).toBe(visitorId());
	});

	test("the host can't take the map pool of someone else's draft tournament", async () => {
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });
		const draft = await TournamentFactory.create({
			authorId: visitorId(),
			isDraft: true,
		});

		await expect(
			actAs(hostId(), () =>
				mutations.editLobby(
					editBody(lobby.id, {
						maps: "TOURNAMENT",
						mapsTournamentId: draft.id,
					}),
				),
			),
		).rejects.toMatchObject({ status: 404 });
		expect(
			(await withUserId(hostId(), () => LobbyRepository.findById(lobby.id)))
				?.mapsTournamentId,
		).toBeNull();
	});

	test("only the host can edit the lobby", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: [visitorId()] },
		);

		await expect(
			actAs(visitorId(), () =>
				mutations.editLobby(editBody(lobby.id, { name: "Hijacked" })),
			),
		).rejects.toBeTruthy();
		expect(
			(await withUserId(hostId(), () => LobbyRepository.findById(lobby.id)))
				?.name,
		).not.toBe("Hijacked");
	});

	test("the host opens a lobby limited to an association to everyone", async () => {
		const association = await AssociationFactory.create({ userId: hostId() });
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			visibility: { forAssociation: association.id },
		});

		await actAs(hostId(), () =>
			mutations.editLobby(editBody(lobby.id, { baseVisibility: "PUBLIC" })),
		);

		expect(
			await withUserId(visitorId(), () => LobbyRepository.findById(lobby.id)),
		).toBeDefined();
	});

	test("widening the visibility after the lobby's start is a field error", async () => {
		const association = await AssociationFactory.create({ userId: hostId() });
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });

		const result = await actAs(hostId(), () =>
			mutations.editLobby(
				editBody(lobby.id, {
					baseVisibility: association.id,
					notFoundVisibility: {
						at: Temporal.Now.instant().add({ hours: 2 }),
						forAssociation: "PUBLIC",
					},
				}),
			),
		);

		expect(result).toEqual({
			fieldErrors: { notFoundVisibility: "forms:errors.dateAfterLobbyStart" },
		});
	});

	test("refuses limiting a lobby to an association the host is not in", async () => {
		const association = await AssociationFactory.create({
			userId: visitorId(),
		});
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });

		await expect(
			actAs(hostId(), () =>
				mutations.editLobby(
					editBody(lobby.id, { baseVisibility: association.id }),
				),
			),
		).rejects.toBeTruthy();
		expect(
			await withUserId(users.id(3), () => LobbyRepository.findById(lobby.id)),
		).toBeDefined();
	});

	test("the host edits a lobby whose staged audience came into effect over a day ago", async () => {
		const association = await AssociationFactory.create({ userId: hostId() });
		const stagedAt = Temporal.Now.instant().subtract({ hours: 48 });
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			startsAt: dateToDatabaseTimestamp(addDays(new Date(), 7)),
			visibility: {
				forAssociation: association.id,
				notFoundInstructions: [
					{ at: instantToSeconds(stagedAt), forAssociation: null },
				],
			},
		});

		const result = await actAs(hostId(), () =>
			mutations.editLobby(
				editBody(lobby.id, {
					description: "Bring snacks",
					baseVisibility: association.id,
					notFoundVisibility: { at: stagedAt, forAssociation: "PUBLIC" },
				}),
			),
		).catch((error) => error);

		expect(result).not.toHaveProperty("fieldErrors");
		expect(
			(await withUserId(hostId(), () => LobbyRepository.findById(lobby.id)))
				?.description,
		).toBe("Bring snacks");
	});

	test("only the host can reset the invite link", async () => {
		const lobby = await LobbyFactory.create(
			{ hostUserId: hostId() },
			{ signedUpUserIds: [visitorId()] },
		);
		const shareKeyOf = async () =>
			(await withUserId(hostId(), () => LobbyRepository.findById(lobby.id)))
				?.shareKey;
		const oldShareKey = await shareKeyOf();

		await expect(
			actAs(visitorId(), () => mutations.resetShareKey(lobbyRef(lobby.id))),
		).rejects.toBeTruthy();
		expect(await shareKeyOf()).toBe(oldShareKey);

		await actAs(hostId(), () => mutations.resetShareKey(lobbyRef(lobby.id)));
		expect(await shareKeyOf()).not.toBe(oldShareKey);
	});

	test.each([
		{ why: "a link-only lobby answers with its new key", isLinkOnly: true },
		{ why: "any other lobby answers with no key", isLinkOnly: false },
	])("resetting the invite link of $why", async ({ isLinkOnly }) => {
		const lobby = await LobbyFactory.create({
			hostUserId: hostId(),
			visibility: isLinkOnly ? "LINK_ONLY" : null,
		});

		const result = await actAs(hostId(), () =>
			mutations.resetShareKey(lobbyRef(lobby.id)),
		);

		const newShareKey = (
			await withUserId(hostId(), () => LobbyRepository.findById(lobby.id))
		)?.shareKey;
		expect(newShareKey).toBeTruthy();
		expect(result).toEqual({
			linkOnlyShareKey: isLinkOnly ? newShareKey : null,
		});
	});
});

describe("lobby mutations: applications", () => {
	beforeEach(async () => {
		await users.create(10);
		vi.mocked(notify).mockClear();
	});

	const applicationLobby = (
		options: Parameters<typeof LobbyFactory.create>[1] = {},
		args: Partial<Parameters<typeof LobbyFactory.create>[0]> = {},
	) =>
		LobbyFactory.create(
			{ hostUserId: hostId(), isApplicationRequired: true, ...args },
			options,
		);
	const viewOf = (lobbyId: number, userId: number) =>
		withUserId(userId, () => LobbyRepository.findById(lobbyId));

	test("signing up to a lobby requiring it applies, notifying the host", async () => {
		const lobby = await applicationLobby();

		await actAs(visitorId(), () => mutations.signUp(lobbyRef(lobby.id)));

		expect(
			(await participantsOf(lobby.id)).some((p) => p.userId === visitorId()),
		).toBe(false);
		expect((await viewOf(lobby.id, visitorId()))?.viewerApplication).toBe(
			"PENDING",
		);
		expect(
			(await viewOf(lobby.id, hostId()))?.applications.map((a) => a.id),
		).toEqual([visitorId()]);
		expect(vi.mocked(notify)).toHaveBeenCalledWith(
			expect.objectContaining({
				userIds: [hostId()],
				notification: expect.objectContaining({
					type: "LOBBY_APPLICATION_RECEIVED",
				}),
			}),
		);
	});

	test("only the host sees the applications", async () => {
		const lobby = await applicationLobby({
			signedUpUserIds: [users.id(3)],
			appliedUserIds: [visitorId()],
		});

		expect((await viewOf(lobby.id, users.id(3)))?.applications).toEqual([]);
	});

	test("the host accepting an application signs the applicant up, notifying them", async () => {
		const lobby = await applicationLobby({ appliedUserIds: [visitorId()] });

		await actAs(hostId(), () =>
			mutations.approveApplication({
				...lobbyRef(lobby.id),
				userId: visitorId(),
			}),
		);

		expect(
			(await participantsOf(lobby.id)).find((p) => p.userId === visitorId())
				?.status,
		).toBe("REGISTERED");
		expect((await viewOf(lobby.id, visitorId()))?.viewerApplication).toBeNull();
		expect(vi.mocked(notify)).toHaveBeenCalledWith(
			expect.objectContaining({
				userIds: [visitorId()],
				notification: expect.objectContaining({
					type: "LOBBY_APPLICATION_APPROVED",
				}),
			}),
		);
	});

	test("accepting an application into a full lobby waitlists", async () => {
		const lobby = await applicationLobby({
			signedUpUserIds: users.ids(9).slice(2),
			appliedUserIds: [visitorId()],
		});

		await actAs(hostId(), () =>
			mutations.approveApplication({
				...lobbyRef(lobby.id),
				userId: visitorId(),
			}),
		);

		expect(
			(await participantsOf(lobby.id)).find((p) => p.userId === visitorId())
				?.status,
		).toBe("WAITLISTED");
	});

	test("accepting an applicant in SendouQ after the start signs them up without checking them in", async () => {
		const lobby = await applicationLobby(
			{ checkedInUserIds: [hostId()], appliedUserIds: [visitorId()] },
			{ startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 1)) },
		);
		await SQGroupFactory.create({ memberUserIds: [visitorId()] });
		await refreshSendouQInstance();

		await actAs(hostId(), () =>
			mutations.approveApplication({
				...lobbyRef(lobby.id),
				userId: visitorId(),
			}),
		);

		expect(
			(await participantsOf(lobby.id)).find((p) => p.userId === visitorId())
				?.status,
		).toBe("WAITLISTED");
	});

	test("only the host accepts applications", async () => {
		const lobby = await applicationLobby({
			signedUpUserIds: [users.id(3)],
			appliedUserIds: [visitorId()],
		});

		await expect(
			actAs(users.id(3), () =>
				mutations.approveApplication({
					...lobbyRef(lobby.id),
					userId: visitorId(),
				}),
			),
		).rejects.toBeTruthy();

		expect(
			(await participantsOf(lobby.id)).some((p) => p.userId === visitorId()),
		).toBe(false);
	});

	test("a declined applicant can't apply again", async () => {
		const lobby = await applicationLobby({ appliedUserIds: [visitorId()] });
		await actAs(hostId(), () =>
			mutations.denyApplication({ ...lobbyRef(lobby.id), userId: visitorId() }),
		);

		assertResponseErrored(
			await callMutationAnswer(() => mutations.signUp(lobbyRef(lobby.id)), {
				user: visitorId(),
			}),
		);

		expect((await viewOf(lobby.id, visitorId()))?.viewerApplication).toBe(
			"DENIED",
		);
		expect((await viewOf(lobby.id, hostId()))?.applications).toEqual([]);
	});

	test("a kicked player can't apply", async () => {
		const lobby = await applicationLobby({ signedUpUserIds: [visitorId()] });
		await actAs(hostId(), () =>
			mutations.kick({ ...lobbyRef(lobby.id), userId: visitorId() }),
		);

		assertResponseErrored(
			await callMutationAnswer(() => mutations.signUp(lobbyRef(lobby.id)), {
				user: visitorId(),
			}),
		);

		expect((await viewOf(lobby.id, visitorId()))?.viewerApplication).toBeNull();
	});

	test("withdrawing an application removes it", async () => {
		const lobby = await applicationLobby({ appliedUserIds: [visitorId()] });

		await actAs(visitorId(), () =>
			mutations.withdrawApplication(lobbyRef(lobby.id)),
		);

		expect((await viewOf(lobby.id, visitorId()))?.viewerApplication).toBeNull();
	});

	test("no longer requiring applying accepts the pending applicants in order, past the room size waitlisted", async () => {
		const applicantIds = users.ids(10).slice(1);
		const lobby = await applicationLobby({
			appliedUserIds: applicantIds,
		});

		await actAs(hostId(), () =>
			mutations.editLobby(editBody(lobby.id, { isApplicationRequired: false })),
		);

		const participants = await participantsOf(lobby.id);
		expect(participants.map((p) => p.status)).toEqual([
			...Array(8).fill("REGISTERED"),
			"WAITLISTED",
			"WAITLISTED",
		]);
		expect(participants.at(-1)?.userId).toBe(applicantIds.at(-1));
		expect(vi.mocked(notify)).toHaveBeenCalledWith(
			expect.objectContaining({
				userIds: [visitorId()],
				notification: expect.objectContaining({
					type: "LOBBY_APPLICATION_APPROVED",
				}),
			}),
		);
	});

	test("no longer requiring applying lets a declined applicant sign up", async () => {
		const lobby = await applicationLobby({ deniedUserIds: [visitorId()] });
		await actAs(hostId(), () =>
			mutations.editLobby(editBody(lobby.id, { isApplicationRequired: false })),
		);
		expect(
			(await participantsOf(lobby.id)).some((p) => p.userId === visitorId()),
		).toBe(false);

		await actAs(visitorId(), () => mutations.signUp(lobbyRef(lobby.id)));

		expect(
			(await participantsOf(lobby.id)).find((p) => p.userId === visitorId())
				?.status,
		).toBe("REGISTERED");
	});

	test("ending the lobby drops its applications", async () => {
		const lobby = await applicationLobby({ appliedUserIds: [visitorId()] });

		await actAs(hostId(), () => mutations.endLobby(lobbyRef(lobby.id)));

		expect((await viewOf(lobby.id, visitorId()))?.viewerApplication).toBeNull();
	});
});

describe("lobby mutations: weapon reports", () => {
	beforeEach(async () => {
		await users.create(8);
	});

	const lobbyPlaying = async () => {
		const lobby = await LobbyFactory.create(
			{
				hostUserId: hostId(),
				startsAt: dateToDatabaseTimestamp(subMinutes(new Date(), 30)),
			},
			{
				signedUpUserIds: users.ids(8).slice(1),
				checkedInUserIds: users.ids(8),
				reportedMapCount: 1,
			},
		);
		vi.mocked(ChatSystemMessage.send).mockClear();

		return lobby;
	};

	const report = (lobbyId: number) =>
		mutations.reportWeapon({
			...lobbyRef(lobbyId),
			mapIndex: 0,
			weaponSplId: 40,
		});
	const undo = (lobbyId: number) =>
		mutations.undoWeaponReport({ ...lobbyRef(lobbyId), mapIndex: 0 });

	test.each([
		{ why: "reporting", change: report },
		{ why: "undoing", change: undo },
	])(
		"$why a weapon only refreshes the reported weapons of the lobby's viewers",
		async ({ change }) => {
			const lobby = await lobbyPlaying();

			await actAs(hostId(), () => change(lobby.id));

			expect(vi.mocked(ChatSystemMessage.send).mock.calls).toEqual([
				[
					{
						channel: lobbyChannel(lobby.id),
						revalidateScope: "REPORTED_WEAPONS",
					},
				],
			]);
		},
	);
});

describe("lobby mutations: lobbies list broadcast", () => {
	beforeEach(async () => {
		await users.create(10);
	});

	const sentChannels = () =>
		vi
			.mocked(ChatSystemMessage.send)
			.mock.calls.flat(2)
			.map((broadcast) => broadcast.channel);

	test("signing up refreshes the lobbies list", async () => {
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });
		vi.mocked(ChatSystemMessage.send).mockClear();

		await actAs(visitorId(), () => mutations.signUp(lobbyRef(lobby.id)));

		expect(sentChannels()).toContain(LOBBIES_CHANNEL);
	});

	test("resetting the invite link leaves the lobbies list alone", async () => {
		const lobby = await LobbyFactory.create({ hostUserId: hostId() });
		vi.mocked(ChatSystemMessage.send).mockClear();

		await actAs(hostId(), () => mutations.resetShareKey(lobbyRef(lobby.id)));

		expect(sentChannels()).not.toContain(LOBBIES_CHANNEL);
	});
});
