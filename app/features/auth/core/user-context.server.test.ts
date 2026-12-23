import { beforeAll, beforeEach, describe, expect, test } from "vitest";
import * as UserFactory from "~/db/seed/factories/UserFactory";
import * as AdminRepository from "~/features/admin/AdminRepository.server";
import { OWN_BAN_FUNCTION } from "~/features/ban/api/suspended-queries";
import * as Bans from "~/features/ban/core/Bans.server";
import * as helpdeskMutations from "~/features/helpdesk/api/helpdesk-mutations";
import { HELPDESK_QUERY_FUNCTIONS } from "~/features/helpdesk/api/helpdesk-queries";
import { authSessionStorage, SESSION_KEY } from "./session.server";
import { getUserFromRequest } from "./user-context.server";

const REQUESTER_MUTATIONS = ["createPost", "cancelPost", "addPostImages"];
const HANDLER_MUTATIONS = Object.keys(helpdeskMutations).filter(
	(name) => !REQUESTER_MUTATIONS.includes(name),
);
const HELPDESK_QUERY_IDS = HELPDESK_QUERY_FUNCTIONS.map(
	(_, index) => `helpdeskQuery${index}-id`,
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
		for (const [name, mutation] of Object.entries(helpdeskMutations)) {
			Object.assign(mutation, { id: `${name}-id` });
		}
		for (const [index, read] of HELPDESK_QUERY_FUNCTIONS.entries()) {
			Object.assign(read, { id: HELPDESK_QUERY_IDS[index] });
		}
		Object.assign(OWN_BAN_FUNCTION, { id: OWN_BAN_ID });
	});

	beforeEach(async () => {
		await users.create(2);
		await UserFactory.grant(bannedId(), {
			ban: { banned: 1, bannedReason: null, bannedByUserId: staffId() },
		});
		await Bans.refresh();
	});

	describe("of a banned user", () => {
		test.each(REQUESTER_MUTATIONS)(
			"lets through the requester's helpdesk mutation %s",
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

		test.each([OWN_BAN_ID, ...HELPDESK_QUERY_IDS])(
			"lets through the query %s",
			async (functionId) => {
				expect(await callQuery(functionId)).toBe(bannedId());
			},
		);

		test("sends a helpdesk query called as a mutation to the suspended page", async () => {
			expect(await callMutation(HELPDESK_QUERY_IDS[0])).toBe("/suspended");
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

		test.each(REQUESTER_MUTATIONS)(
			"sends the helpdesk mutation %s to the suspended page",
			async (name) => {
				expect(await callMutation(`${name}-id`)).toBe("/suspended");
			},
		);

		test.each(HELPDESK_QUERY_IDS)(
			"sends the helpdesk query %s to the suspended page",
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
