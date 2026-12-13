import { beforeEach, describe, expect, test } from "vitest";
import { actAs } from "~/db/seed/core/actAs";
import * as HelpdeskPostFactory from "~/db/seed/factories/HelpdeskPostFactory";
import * as TournamentFactory from "~/db/seed/factories/TournamentFactory";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as HelpdeskInbox from "./HelpdeskInbox.server";
import { INBOX_RESOLVED_PAGE_SIZE } from "./HelpdeskRepository.server";

const users = UserFactory.pool();
// ADMIN_ID is 1 under NODE_ENV=test, so the first pool user is the admin
const adminId = () => users.id(1);
const requesterId = () => users.id(2);
const supporterId = () => users.id(3);

const HOUR = 60 * 60 * 1000;
const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR);

const loadInbox = (userId: number, search = "") =>
	actAs(userId, () =>
		HelpdeskInbox.load({
			request: new Request(`http://localhost/admin${search}`),
			user: { id: userId, roles: ["STAFF"] },
			tournamentId: null,
		}),
	);

beforeEach(async () => {
	await users.create(3);
	await UserFactory.grant(supporterId(), { patronTier: 2 });
});

describe("HelpdeskInbox.load", () => {
	const createQueue = async () => {
		const oldest = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ createdAt: hoursAgo(3) },
		);
		const bySupporter = await HelpdeskPostFactory.create(
			{ authorId: supporterId() },
			{ createdAt: hoursAgo(2) },
		);
		const escalated = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ createdAt: hoursAgo(1), escalated: true },
		);

		return { oldest, bySupporter, escalated };
	};

	test("staff get the open posts oldest first", async () => {
		const { oldest, bySupporter, escalated } = await createQueue();
		const staff = await UserFactory.createStaff();

		const inbox = await loadInbox(staff.id);

		expect(inbox.posts.map((post) => post.id)).toEqual([
			oldest.id,
			bySupporter.id,
			escalated.id,
		]);
	});

	test("the admin gets escalated posts first, then supporters' posts", async () => {
		const { oldest, bySupporter, escalated } = await createQueue();

		const inbox = await loadInbox(adminId());

		expect(inbox.posts.map((post) => post.id)).toEqual([
			escalated.id,
			bySupporter.id,
			oldest.id,
		]);
	});

	test("only the admin is told which posts are by supporters", async () => {
		const { bySupporter } = await createQueue();
		const staff = await UserFactory.createStaff();
		const supporterPostIds = async (userId: number) =>
			(await loadInbox(userId)).posts
				.filter((post) => post.isBySupporter)
				.map((post) => post.id);

		expect(await supporterPostIds(adminId())).toEqual([bySupporter.id]);
		expect(await supporterPostIds(staff.id)).toEqual([]);
	});

	test("each tab lists its own posts and the counts cover every tab", async () => {
		const open = await HelpdeskPostFactory.create({ authorId: requesterId() });
		const assigned = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ assignedUserId: adminId() },
		);
		const resolved = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ resolved: { outcome: "CANCELED" } },
		);

		const ids = async (status: string) =>
			(await loadInbox(adminId(), `?status=${status}`)).posts.map(
				(post) => post.id,
			);

		expect(await ids("OPEN")).toEqual([open.id]);
		expect(await ids("ASSIGNED")).toEqual([assigned.id]);
		expect(await ids("RESOLVED")).toEqual([resolved.id]);
		expect((await loadInbox(adminId())).counts).toEqual({
			OPEN: 1,
			ASSIGNED: 1,
			RESOLVED: 1,
		});
	});

	test("the Resolved tab lists the latest resolved first", async () => {
		const resolvedFirst = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ resolved: { outcome: "RESOLVED", at: hoursAgo(3) } },
		);
		const resolvedLast = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ resolved: { outcome: "RESOLVED", at: hoursAgo(1) } },
		);
		const resolvedBetween = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ resolved: { outcome: "CANCELED", at: hoursAgo(2) } },
		);

		const inbox = await loadInbox(adminId(), "?status=RESOLVED");

		expect(inbox.posts.map((post) => post.id)).toEqual([
			resolvedLast.id,
			resolvedBetween.id,
			resolvedFirst.id,
		]);
	});

	test("the Resolved tab comes a page at a time", async () => {
		const posts = await HelpdeskPostFactory.createMany(
			INBOX_RESOLVED_PAGE_SIZE + 1,
			{ authorId: requesterId() },
			{ resolved: { outcome: "RESOLVED", at: hoursAgo(1) } },
		);

		const firstPage = await loadInbox(adminId(), "?status=RESOLVED");
		const secondPage = await loadInbox(adminId(), "?status=RESOLVED&page=2");

		expect(firstPage.posts).toHaveLength(INBOX_RESOLVED_PAGE_SIZE);
		expect(firstPage.pagesCount).toBe(2);
		expect(secondPage.posts.map((post) => post.id)).toEqual([posts.at(-1)?.id]);
		expect(secondPage.selectedPost?.post.id).toBe(posts.at(-1)?.id);
	});

	test("a page past the Resolved tab's last redirects to the last", async () => {
		await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ resolved: { outcome: "RESOLVED", at: hoursAgo(1) } },
		);

		const thrown = await loadInbox(adminId(), "?status=RESOLVED&page=3").catch(
			(error: unknown) => error,
		);

		expect((thrown as Response).status).toBe(302);
		expect((thrown as Response).headers.get("Location")).toContain("page=1");
	});

	test("the category filter narrows the posts and the counts", async () => {
		const bug = await HelpdeskPostFactory.create({
			authorId: requesterId(),
			category: "BUG_REPORT",
		});
		await HelpdeskPostFactory.create({ authorId: requesterId() });

		const inbox = await loadInbox(adminId(), "?category=BUG_REPORT");

		expect(inbox.posts.map((post) => post.id)).toEqual([bug.id]);
		expect(inbox.counts.OPEN).toBe(1);
		expect(inbox.openCount).toBe(2);
	});

	test("leaves out tournament posts", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: adminId(),
		});
		const sitePost = await HelpdeskPostFactory.create({
			authorId: requesterId(),
		});
		await HelpdeskPostFactory.create({ authorId: requesterId(), tournamentId });

		const inbox = await loadInbox(adminId());

		expect(inbox.posts.map((post) => post.id)).toEqual([sitePost.id]);
		expect(inbox.counts.OPEN).toBe(1);
	});

	test("counts the handler's unread messages of the thread and the notes", async () => {
		const post = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ notes: true },
		);
		const staff = await UserFactory.createStaff();

		const inbox = await loadInbox(staff.id);

		// the thread's "created" line, the notes room has no messages yet
		expect(inbox.posts.find((p) => p.id === post.id)?.unreadCount).toBe(1);
	});

	test("brings the selected post with its rooms", async () => {
		const post = await HelpdeskPostFactory.create({ authorId: requesterId() });

		const inbox = await loadInbox(adminId(), `?post=${post.id}`);

		expect(inbox.selectedPost?.post.id).toBe(post.id);
		expect(inbox.chatRooms.map((entry) => entry.room.id)).toEqual([
			post.chatRoomId,
		]);
	});

	test("shows the first listed post until another is picked", async () => {
		const first = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ createdAt: hoursAgo(2) },
		);
		await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ createdAt: hoursAgo(1) },
		);

		const inbox = await loadInbox(adminId());

		expect(inbox.selectedPost?.post.id).toBe(first.id);
	});

	test("an empty tab shows no post", async () => {
		await HelpdeskPostFactory.create({ authorId: requesterId() });

		const inbox = await loadInbox(adminId(), "?status=RESOLVED");

		expect(inbox.selectedPost).toBeNull();
	});

	test("a selected post that doesn't exist selects nothing", async () => {
		const inbox = await loadInbox(adminId(), "?post=999999");

		expect(inbox.selectedPost).toBeNull();
		expect(inbox.chatRooms).toEqual([]);
	});
});
