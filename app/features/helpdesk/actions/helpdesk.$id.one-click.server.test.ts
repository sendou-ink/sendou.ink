import { beforeEach, describe, expect, test } from "vitest";
import { STAFF_TEST_ID } from "~/db/seed/constants";
import * as BadgeFactory from "~/db/seed/factories/BadgeFactory";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as XRankPlacementFactory from "~/db/seed/factories/XRankPlacementFactory";
import { db } from "~/db/sql";
import { SPLATOON_3_XP_BADGE_VALUES } from "~/features/badges/badges-constants";
import * as ChatRepository from "~/features/chat/ChatRepository.server";
import * as XRankPlacementRepository from "~/features/top-search/XRankPlacementRepository.server";
import * as UserRepository from "~/features/user-page/UserRepository.server";
import {
	assertResponseErrored,
	wrappedAction,
	wrappedLoader,
} from "~/utils/Test";
import * as HelpdeskOneClick from "../HelpdeskOneClick.server";
import * as HelpdeskRepository from "../HelpdeskRepository.server";
import type { helpdeskPostActionSchema } from "../helpdesk-schemas";
import { loader } from "../loaders/helpdesk.$id.server";
import { action } from "./helpdesk.$id.server";

const postAction = wrappedAction<typeof helpdeskPostActionSchema>({ action });
const loadPost = wrappedLoader<Awaited<ReturnType<typeof loader>>>({ loader });

const users = UserFactory.pool();
// ADMIN_ID is 1 under NODE_ENV=test, so the first pool user is left out
const requesterId = () => users.id(2);
const otherUserId = () => users.id(3);

const staffId = STAFF_TEST_ID;

beforeEach(async () => {
	await users.create(3);
	await UserFactory.createStaff();
});

const act = (postId: number, userId = staffId) =>
	postAction(
		{ _action: "RUN_ONE_CLICK" },
		{ user: userId, params: { id: String(postId) } },
	);

const findPost = async (postId: number) =>
	(await HelpdeskRepository.findById(postId))!;

const lastThreadLine = async (chatRoomId: number) =>
	(await ChatRepository.findAllMessagesByRoomId(chatRoomId)).at(-1)?.type;

const requesterHasRole = async (role: "ARTIST" | "VIDEO_ADDER") =>
	Boolean(
		(await UserRepository.findLeanById(requesterId()))?.roles.includes(role),
	);
const isArtist = () => requesterHasRole("ARTIST");

const modLog = () =>
	db
		.selectFrom("ModActionLog")
		.select([
			"ModActionLog.type",
			"ModActionLog.actorUserId",
			"ModActionLog.targetUserId",
			"ModActionLog.metadata",
		])
		.execute();

const requestArtistRole = () =>
	HelpdeskPostFactory.create({
		authorId: requesterId(),
		category: "REQUEST_ROLE",
		fields: { role: "ARTIST", workUrl: null },
	});

describe("one-click actions", () => {
	test.each([
		{ role: "ARTIST", otherRole: "VIDEO_ADDER" },
		{ role: "VIDEO_ADDER", otherRole: "ARTIST" },
	] as const)(
		"granting the requested $role role resolves the post",
		async ({ role, otherRole }) => {
			const post = await HelpdeskPostFactory.create({
				authorId: requesterId(),
				category: "REQUEST_ROLE",
				fields: { role, workUrl: null },
			});

			await act(post.id);

			expect(await requesterHasRole(role)).toBe(true);
			expect(await requesterHasRole(otherRole)).toBe(false);
			expect(await modLog()).toEqual([
				{
					type: "GIVE_ROLE",
					actorUserId: staffId,
					targetUserId: requesterId(),
					metadata: { role },
				},
			]);
			expect((await findPost(post.id)).outcome).toBe("RESOLVED");
			expect(await lastThreadLine(post.chatRoomId)).toBe("HELPDESK_RESOLVED");
		},
	);

	test("is refused on a resolved post", async () => {
		const post = await HelpdeskPostFactory.create(
			{
				authorId: requesterId(),
				category: "REQUEST_ROLE",
				fields: { role: "ARTIST", workUrl: null },
			},
			{ resolved: { outcome: "RESOLVED", resolvedByUserId: staffId } },
		);

		const response = await act(post.id);

		assertResponseErrored(response, "already resolved");
		expect(await isArtist()).toBe(false);
	});

	test("updates the requester's friend code", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: requesterId(),
			category: "CHANGE_FRIEND_CODE",
			fields: { friendCode: "1234-5678-9012" },
		});

		await act(post.id);

		expect(
			(await UserRepository.findFriendCodesByUserId(requesterId())).map(
				(row) => row.friendCode,
			),
		).toContain("1234-5678-9012");
		expect(await modLog()).toEqual([
			{
				type: "UPDATE_FRIEND_CODE",
				actorUserId: staffId,
				targetUserId: requesterId(),
				metadata: { friendCode: "1234-5678-9012" },
			},
		]);
	});

	test("links the requester to the X Rank player, moving it from another user", async () => {
		await BadgeFactory.createMany(SPLATOON_3_XP_BADGE_VALUES.length, (i) => ({
			code: String(SPLATOON_3_XP_BADGE_VALUES[i]),
		}));
		await XRankPlacementFactory.create({ playerUserId: otherUserId() });
		const [placement] = await XRankPlacementRepository.findPlacementsByUserId(
			otherUserId(),
		);
		const post = await HelpdeskPostFactory.create({
			authorId: requesterId(),
			category: "LINK_X_RANK",
			fields: { playerId: String(placement.playerId) },
		});

		await act(post.id);

		expect(
			await XRankPlacementRepository.findPlacementsByUserId(requesterId()),
		).toHaveLength(1);
		expect(
			await XRankPlacementRepository.findPlacementsByUserId(otherUserId()),
		).toHaveLength(0);
		expect(await modLog()).toEqual([
			{
				type: "LINK_PLAYER",
				actorUserId: staffId,
				targetUserId: requesterId(),
				metadata: { playerId: placement.playerId },
			},
		]);
	});

	test("is refused for an X Rank player that doesn't exist", async () => {
		const post = await HelpdeskPostFactory.create({
			authorId: requesterId(),
			category: "LINK_X_RANK",
			fields: { playerId: "999999" },
		});

		const response = await act(post.id);

		assertResponseErrored(response, "No X Rank player");
		expect((await findPost(post.id)).resolvedAt).toBeNull();
	});

	test("the requester can't run it", async () => {
		const post = await requestArtistRole();

		await expect(act(post.id, requesterId())).rejects.toThrow("403");
		expect(await isArtist()).toBe(false);
	});

	test("a post without a one-click action is refused", async () => {
		const post = await HelpdeskPostFactory.create({ authorId: requesterId() });

		const response = await act(post.id);

		assertResponseErrored(response);
		expect((await findPost(post.id)).resolvedAt).toBeNull();
	});

	test("the handler's page offers the action", async () => {
		const post = await requestArtistRole();

		const data = await loadPost({
			user: staffId,
			params: { id: String(post.id) },
		});

		expect(data.oneClickAction).toBe("GRANT_ARTIST");
	});

	test("the requester's page has no action", async () => {
		const post = await requestArtistRole();

		const data = await loadPost({
			user: requesterId(),
			params: { id: String(post.id) },
		});

		expect(data.oneClickAction).toBeNull();
	});

	test("isn't offered on a resolved post", async () => {
		const post = await HelpdeskPostFactory.create(
			{
				authorId: requesterId(),
				category: "REQUEST_ROLE",
				fields: { role: "ARTIST", workUrl: null },
			},
			{ resolved: { outcome: "RESOLVED", resolvedByUserId: staffId } },
		);

		const data = await loadPost({
			user: staffId,
			params: { id: String(post.id) },
		});

		expect(data.oneClickAction).toBeNull();
	});

	test("isn't offered to a handler without the role it needs in /admin", async () => {
		const post = await requestArtistRole();

		expect(
			HelpdeskOneClick.actionFor(await findPost(post.id), { roles: [] }),
		).toBeNull();
	});
});
