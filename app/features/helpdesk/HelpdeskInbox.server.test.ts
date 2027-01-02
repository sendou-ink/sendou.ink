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
const hoursAgo = (hours: number) =>
	Temporal.Now.instant().subtract({
		milliseconds: hours * HOUR,
	});

interface LoadOptions {
	isPageLoad?: boolean;
	/** The tournament's inbox instead of the site's. */
	tournamentId?: number | null;
}

const inboxPathOf = (tournamentId: number | null) =>
	tournamentId === null ? "/admin" : `/to/${tournamentId}/helpdesk`;

const loadInboxRaw = (
	userId: number,
	search: string,
	{ isPageLoad = false, tournamentId = null }: LoadOptions = {},
) => {
	const url = `http://localhost${inboxPathOf(tournamentId)}${search}`;

	return actAs(userId, () =>
		HelpdeskInbox.load({
			request: new Request(url, {
				headers: isPageLoad ? { "Sec-Fetch-Dest": "document" } : {},
			}),
			url: new URL(url),
			user: { id: userId, roles: ["STAFF"] },
			tournamentId,
		}),
	);
};

const locationOf = (error: unknown) =>
	error instanceof Response ? error.headers.get("Location") : null;

/** Loads the inbox the way a client-side navigation does, following its redirects. */
const loadInbox = async (userId: number, search = "") => {
	let currentSearch = search;
	for (let redirects = 0; redirects < 5; redirects++) {
		try {
			return await loadInboxRaw(userId, currentSearch);
		} catch (error) {
			const location = locationOf(error);
			if (!location) throw error;
			currentSearch = new URL(location, "http://localhost").search;
		}
	}

	throw new Error("Too many redirects");
};

/** Where loading the inbox redirects to, `null` when it doesn't. */
const redirectOf = async (
	userId: number,
	search: string,
	options: LoadOptions = {},
) => {
	try {
		await loadInboxRaw(userId, search, options);
		return null;
	} catch (error) {
		const location = locationOf(error);
		if (!location) throw error;
		return location;
	}
};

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

		expect(await redirectOf(adminId(), "?status=RESOLVED&page=3")).toBe(
			"/admin?status=RESOLVED",
		);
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
		expect(await HelpdeskInbox.openCountOfSite()).toBe(2);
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

	test("brings the selected post", async () => {
		const post = await HelpdeskPostFactory.create({ authorId: requesterId() });

		const inbox = await loadInbox(adminId(), `?post=${post.id}`);

		expect(inbox.selectedPost?.post.id).toBe(post.id);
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

	test("names the first listed post in the URL when none is, keeping the other params", async () => {
		await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ createdAt: hoursAgo(1) },
		);
		const first = await HelpdeskPostFactory.create(
			{ authorId: requesterId(), category: "BUG_REPORT" },
			{ createdAt: hoursAgo(2), assignedUserId: adminId() },
		);

		expect(
			await redirectOf(
				adminId(),
				"?tab=HELPDESK&status=ASSIGNED&category=BUG_REPORT",
			),
		).toBe(
			`/admin?tab=HELPDESK&status=ASSIGNED&category=BUG_REPORT&post=${first.id}`,
		);
	});

	test("an empty tab shows no post", async () => {
		await HelpdeskPostFactory.create({ authorId: requesterId() });

		expect(await redirectOf(adminId(), "?status=RESOLVED")).toBeNull();
		expect(
			(await loadInbox(adminId(), "?status=RESOLVED")).selectedPost,
		).toBeNull();
	});

	test("a link opened afresh whose post changed status opens on the post's tab", async () => {
		const post = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ resolved: { outcome: "RESOLVED" } },
		);

		expect(
			await redirectOf(adminId(), `?post=${post.id}`, { isPageLoad: true }),
		).toBe(`/admin?status=RESOLVED&post=${post.id}`);
	});

	test("a link opened afresh keeps its category only if the post is of it", async () => {
		const post = await HelpdeskPostFactory.create(
			{ authorId: requesterId(), category: "BUG_REPORT" },
			{ assignedUserId: adminId() },
		);
		const pageLoadRedirectOf = (search: string) =>
			redirectOf(adminId(), search, { isPageLoad: true });

		expect(
			await pageLoadRedirectOf(`?category=BUG_REPORT&post=${post.id}`),
		).toBe(`/admin?status=ASSIGNED&category=BUG_REPORT&post=${post.id}`);
		expect(
			await pageLoadRedirectOf(
				`?status=ASSIGNED&category=QUESTION&post=${post.id}`,
			),
		).toBe(`/admin?status=ASSIGNED&post=${post.id}`);
	});

	test("a link opened afresh opens on the Resolved page its post is on now", async () => {
		const posts = await HelpdeskPostFactory.createMany(
			INBOX_RESOLVED_PAGE_SIZE + 1,
			{ authorId: requesterId() },
			{ resolved: { outcome: "RESOLVED", at: hoursAgo(1) } },
		);
		const lastId = posts.at(-1)?.id;
		const pageLoadRedirectOf = (search: string) =>
			redirectOf(adminId(), search, { isPageLoad: true });

		expect(await pageLoadRedirectOf(`?status=RESOLVED&post=${lastId}`)).toBe(
			`/admin?status=RESOLVED&page=2&post=${lastId}`,
		);
		expect(
			await pageLoadRedirectOf(`?status=RESOLVED&page=2&post=${lastId}`),
		).toBeNull();
	});

	test("a link opened afresh opens on the Resolved page of the post's resolve time", async () => {
		const resolvedAt = (hours: number) => ({
			resolved: { outcome: "RESOLVED" as const, at: hoursAgo(hours) },
		});
		// created first, so only the resolve times can put them on their pages
		const earliest = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			resolvedAt(3),
		);
		const latest = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			resolvedAt(1),
		);
		await HelpdeskPostFactory.createMany(
			INBOX_RESOLVED_PAGE_SIZE - 1,
			{ authorId: requesterId() },
			resolvedAt(2),
		);
		const pageLoadRedirectOf = (search: string) =>
			redirectOf(adminId(), search, { isPageLoad: true });

		expect(await pageLoadRedirectOf(`?post=${earliest.id}`)).toBe(
			`/admin?status=RESOLVED&page=2&post=${earliest.id}`,
		);
		expect(
			await pageLoadRedirectOf(`?status=RESOLVED&page=2&post=${latest.id}`),
		).toBe(`/admin?status=RESOLVED&post=${latest.id}`);
	});

	test("another helpdesk's resolved posts don't count toward a post's Resolved page", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: adminId(),
		});
		await HelpdeskPostFactory.createMany(
			INBOX_RESOLVED_PAGE_SIZE,
			{ authorId: requesterId(), tournamentId },
			{ resolved: { outcome: "RESOLVED", at: hoursAgo(1) } },
		);
		const sitePost = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ resolved: { outcome: "RESOLVED", at: hoursAgo(2) } },
		);

		expect(
			await redirectOf(adminId(), `?post=${sitePost.id}`, {
				isPageLoad: true,
			}),
		).toBe(`/admin?status=RESOLVED&post=${sitePost.id}`);
	});

	test("a tournament inbox redirects within its own page", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: adminId(),
		});
		const first = await HelpdeskPostFactory.create(
			{ authorId: requesterId(), tournamentId },
			{ createdAt: hoursAgo(2) },
		);
		const resolved = await HelpdeskPostFactory.create(
			{ authorId: requesterId(), tournamentId },
			{ resolved: { outcome: "RESOLVED" } },
		);

		expect(await redirectOf(adminId(), "", { tournamentId })).toBe(
			`/to/${tournamentId}/helpdesk?post=${first.id}`,
		);
		expect(
			await redirectOf(adminId(), `?post=${resolved.id}`, {
				tournamentId,
				isPageLoad: true,
			}),
		).toBe(`/to/${tournamentId}/helpdesk?status=RESOLVED&post=${resolved.id}`);
	});

	test("a post leaving the list while the inbox is open stays shown beside it", async () => {
		const open = await HelpdeskPostFactory.create({ authorId: requesterId() });
		const left = await HelpdeskPostFactory.create(
			{ authorId: requesterId() },
			{ resolved: { outcome: "RESOLVED" } },
		);

		const inbox = await loadInbox(adminId(), `?post=${left.id}`);

		expect(inbox.posts.map((post) => post.id)).toEqual([open.id]);
		expect(inbox.selectedPost?.post.id).toBe(left.id);
	});

	test("a link opened afresh to another helpdesk's post stays put", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: adminId(),
		});
		const post = await HelpdeskPostFactory.create(
			{ authorId: requesterId(), tournamentId },
			{ resolved: { outcome: "RESOLVED" } },
		);

		expect(
			await redirectOf(adminId(), `?post=${post.id}`, { isPageLoad: true }),
		).toBeNull();
	});

	test("a selected post that doesn't exist selects nothing", async () => {
		const inbox = await loadInbox(adminId(), "?post=999999");

		expect(inbox.selectedPost).toBeNull();
	});
});

describe("HelpdeskInbox.chatRoomsOf", () => {
	const roomIdsOf = async (postId: number, tournamentId: number | null) =>
		(
			await actAs(adminId(), () =>
				HelpdeskInbox.chatRoomsOf({
					postId,
					user: { id: adminId(), roles: ["STAFF"] },
					tournamentId,
				}),
			)
		).map((entry) => entry.room.id);

	test("gives the rooms of the inbox's own post only", async () => {
		const { id: tournamentId } = await TournamentFactory.create({
			authorId: adminId(),
		});
		const post = await HelpdeskPostFactory.create({ authorId: requesterId() });

		expect(await roomIdsOf(post.id, null)).toEqual([post.chatRoomId]);
		expect(await roomIdsOf(post.id, tournamentId)).toEqual([]);
		expect(await roomIdsOf(999_999, null)).toEqual([]);
	});
});
