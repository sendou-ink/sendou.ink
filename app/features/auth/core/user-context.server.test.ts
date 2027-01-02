import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import { OWN_BAN_FUNCTION } from "~/features/ban/api/suspended-queries";
import * as Bans from "~/features/ban/core/Bans.server";
import { CHAT_QUERY_FUNCTIONS } from "~/features/chat/api/chat-queries";
import * as helpdeskMutations from "~/features/helpdesk/api/helpdesk-mutations";
import { HELPDESK_QUERY_FUNCTIONS } from "~/features/helpdesk/api/helpdesk-queries";
import * as layoutMutations from "~/features/layout/api/layout-mutations";
import * as notificationMutations from "~/features/notifications/api/notification-mutations";
import { SEARCH_FUNCTION } from "~/features/search/api/search-queries";
import { USER_CARD_FRIENDSHIP_FUNCTION } from "~/features/user-card/api/user-card-friendship-queries";
import { USER_CARDS_FUNCTION } from "~/features/user-card/api/user-card-queries";
import { authSessionStorage, SESSION_KEY } from "./session.server";
import { getUserFromRequest } from "./user-context.server";

// `userCards` declares its method on the reference the build makes of a server function
vi.mock("@solidjs/web/server-functions", async (importOriginal) => ({
	...(await importOriginal<object>()),
	GET: (fn: unknown) => fn,
}));

const REQUESTER_MUTATIONS = ["createPost", "cancelPost", "addPostImages"];
const OPEN_MUTATIONS = [
	...REQUESTER_MUTATIONS,
	"markNotificationsSeen",
	"setSideNavCollapsed",
];
const HANDLER_MUTATIONS = Object.keys(helpdeskMutations).filter(
	(name) => !REQUESTER_MUTATIONS.includes(name),
);
/** The queries of the helpdesk's pages: its own, the chats' (with their authors' cards) and the header's search. */
const OPEN_QUERY_FUNCTIONS = [
	...HELPDESK_QUERY_FUNCTIONS,
	...CHAT_QUERY_FUNCTIONS,
	SEARCH_FUNCTION,
	USER_CARDS_FUNCTION,
	USER_CARD_FRIENDSHIP_FUNCTION,
];
const OPEN_QUERY_IDS = OPEN_QUERY_FUNCTIONS.map(
	(_, index) => `openQuery${index}-id`,
);
const OWN_BAN_ID = "ownBan-id";

const users = UserFactory.pool();
const staffId = () => users.id(1);
const bannedId = () => users.id(2);

const callQuery = (functionId: string) =>
	answerTo(`/_server/data/${functionId}`, "GET");
const callMutation = (functionId: string) =>
	answerTo(`/_server/${functionId}`, "POST");

describe("getUserFromRequest", () => {
	beforeAll(() => {
		// the build gives server functions their ids
		for (const [name, mutation] of Object.entries({
			...helpdeskMutations,
			...layoutMutations,
			...notificationMutations,
		})) {
			Object.assign(mutation, { id: `${name}-id` });
		}
		for (const [index, read] of OPEN_QUERY_FUNCTIONS.entries()) {
			Object.assign(read, { id: OPEN_QUERY_IDS[index] });
		}
		Object.assign(OWN_BAN_FUNCTION, { id: OWN_BAN_ID });
	});

	beforeEach(async () => {
		await users.create(2);
		await UserFactory.grant(bannedId(), {
			ban: { bannedUntil: null, bannedReason: null, bannedByUserId: staffId() },
		});
		await Bans.refresh();
	});

	describe("of a banned user", () => {
		test.each(OPEN_MUTATIONS)(
			"lets through the mutation %s of the helpdesk's pages",
			async (name) => {
				expect(await callMutation(`${name}-id`)).toBe(bannedId());
			},
		);

		test.each(HANDLER_MUTATIONS)(
			"sends the handler's helpdesk mutation %s to the suspended page",
			async (name) => {
				expect(await callMutation(`${name}-id`)).toBe("/suspended");
			},
		);

		test.each([OWN_BAN_ID, ...OPEN_QUERY_IDS])(
			"lets through the query %s",
			async (functionId) => {
				expect(await callQuery(functionId)).toBe(bannedId());
			},
		);

		test("sends a helpdesk query called as a mutation to the suspended page", async () => {
			expect(await callMutation(OPEN_QUERY_IDS[0])).toBe("/suspended");
		});

		test("sends a requester's mutation called as a query to the suspended page", async () => {
			expect(await callQuery("createPost-id")).toBe("/suspended");
		});

		test("sends any other server function to the suspended page", async () => {
			expect(await callQuery("friendsPage-id")).toBe("/suspended");
		});
	});

	describe("of a banned user whose helpdesk access was revoked", () => {
		beforeEach(async () => {
			await AdminRepository.revokeHelpdeskAccess(bannedId());
			await Bans.refresh();
		});

		test("lets through the query of their own ban", async () => {
			expect(await callQuery(OWN_BAN_ID)).toBe(bannedId());
		});

		test.each(OPEN_MUTATIONS)(
			"sends the mutation %s to the suspended page",
			async (name) => {
				expect(await callMutation(`${name}-id`)).toBe("/suspended");
			},
		);

		test.each(OPEN_QUERY_IDS)(
			"sends the query %s to the suspended page",
			async (functionId) => {
				expect(await callQuery(functionId)).toBe("/suspended");
			},
		);
	});
});

/** The id of the user the banned user's request goes through as, or where it is redirected. */
async function answerTo(path: string, method: "GET" | "POST") {
	const session = await authSessionStorage.getSession();
	session.set(SESSION_KEY, bannedId());
	const request = new Request(`http://app.com${path}`, {
		method,
		headers: { Cookie: await authSessionStorage.commitSession(session) },
	});

	try {
		const { user } = await getUserFromRequest(request, new URL(request.url));

		return user?.id;
	} catch (thrown) {
		if (thrown instanceof Response) return thrown.headers.get("Location");
		throw thrown;
	}
}
